"""Adapt authorized travel reports to the original Lab's item-level contract."""
from decimal import Decimal
from datetime import date as date_type
from types import SimpleNamespace
from django.db.models import Prefetch
from django.urls import reverse

from relatorios.models import (
    Cliente, ItemSolicitacaoCorporativa, SolicitacaoCorporativa, TipoDocumentoComprovante,
    StatusRelatorio, StatusSolicitacaoCorporativa,
)
from relatorios.services.autorizacao_service import usuario_pode_ver_dados_financeiros_relatorio
from relatorios.services.permissoes_service import CodigoPermissao, usuario_tem_permissao
from relatorios.services.dashboard_service import filtros_dashboard, get_dashboard_queryset
from relatorios.services.km_financeiro_service import clientes_do_trecho, ratear_km_trecho
from relatorios.services.politica_valor_service import cache_valor_km_control_sul_na_operacao


def cents(amount):
    return int(Decimal(str(amount or 0)) * 100)


def dashboard_rows(user, *, financial=False):
    with cache_valor_km_control_sul_na_operacao():
        yield from _dashboard_rows(user, financial=financial)


def _dashboard_rows(user, *, financial=False):
    filters = filtros_dashboard(user, {})
    filters.update(data_inicio=None, data_fim=None)
    reports = get_dashboard_queryset(user, filters).select_related(
        "municipio_atendimento", "cidade_internacional_atendimento__pais",
        "tecnico_reembolso", "tecnico_responsavel__setor", "snapshot_financeiro",
    )
    client_names = dict(Cliente.objects.values_list("pk", "nome")) if financial else {}
    for report in reports:
        if not financial or usuario_pode_ver_dados_financeiros_relatorio(user, report):
            yield from report_rows(report, financial=financial, client_names=client_names)
    yield from corporate_rows(user, financial=financial)


def corporate_rows(user, *, financial=False):
    """Adapt submitted corporate requests to the common item analytics contract.

    Corporate expenses are company costs, never client allocations. Visibility is
    evaluated per request and financial amounts are independently permission-gated.
    """
    from relatorios.corporate_reports_views import _pode_acessar_solicitacao
    from relatorios.services import corporate_review

    requests = SolicitacaoCorporativa.objects.exclude(
        status=StatusSolicitacaoCorporativa.RASCUNHO
    ).select_related("beneficiario").prefetch_related(
        "participantes", Prefetch("itens", queryset=ItemSolicitacaoCorporativa.objects.prefetch_related("anexos")),
        "historico",
    )
    for doc in requests:
        if not _pode_acessar_solicitacao(user, doc):
            continue
        can_see_finance = financial and usuario_tem_permissao(
            user, CodigoPermissao.FINANCEIRO_ACESSAR, doc
        )
        if financial and not can_see_finance:
            continue
        final = doc.status in (StatusSolicitacaoCorporativa.APROVADO, StatusSolicitacaoCorporativa.REJEITADO)
        snapshot = corporate_review.latest_final_snapshot(doc) if final else None
        if final and snapshot is None:
            raise ValueError(f"Solicitação final {doc.pk} sem snapshot financeiro.")
        frozen = snapshot.payload if snapshot else None
        entries = frozen["decisions"] if frozen else (corporate_review.decisions(doc) if can_see_finance else {})
        participants = frozen.get("participants", []) if frozen else list(doc.participantes.values_list("nome", flat=True))
        beneficiary = (frozen.get("beneficiary", {}).get("name") or "Não informado") if frozen else (doc.beneficiario.nome if doc.beneficiario_id else "Não informado")
        team = list(dict.fromkeys(([beneficiary] if beneficiary != "Não informado" else []) + participants))
        report_id = frozen.get("identifier", doc.identificador) if frozen else doc.identificador
        date = (frozen.get("period") or [None])[0] if frozen else doc.periodo_inicio
        if isinstance(date, str):
            date = date_type.fromisoformat(date)
        date = date or doc.criado_em.date()
        if frozen:
            lines = []
            for row in frozen["items"]:
                line = SimpleNamespace(**row)
                line.pk = row["id"]
                line.data = date_type.fromisoformat(row["data"]) if row.get("data") else None
                line.get_categoria_display = lambda row=row: row.get("categoriaLabel", row.get("categoria", ""))
                line.get_pagador_display = lambda row=row: row.get("pagadorLabel", row.get("pagador", ""))
                lines.append(line)
        else:
            lines = list(doc.itens.all())
        first_item_id = lines[0].pk if lines else None
        attachments_by_id = {}
        for attachment in doc.anexos.all():
            attachments_by_id[attachment.pk] = attachment
        for line in lines:
            row_id = -(2 * 10**12 + doc.pk * 10000 + line.pk)
            if frozen:
                frozen_attachments = [entry for entry in frozen.get("attachments", [])
                                      if entry.get("item_id") == line.pk
                                      or entry.get("chave_formulario") == line.chave_formulario]
                attachments = [attachments_by_id[entry["id"]] for entry in frozen_attachments
                               if entry.get("id") in attachments_by_id]
            else:
                frozen_attachments = []
                attachments = list(line.anexos.all())
            row = {
                "id": row_id,
                "report": report_id,
                "requestId": doc.pk,
                "identifier": report_id,
                "source": "Solicitação corporativa",
                "sourceLabel": "Solicitação corporativa",
                "origin": frozen.get("originLabel", doc.get_origem_display()) if frozen else doc.get_origem_display(),
                "modality": frozen.get("modalityLabel", doc.get_modalidade_display()) if frozen else doc.get_modalidade_display(),
                "modalityCode": frozen.get("modality", doc.modalidade) if frozen else doc.modalidade,
                "trip": report_id,
                "visit": report_id,
                "date": date,
                "expenseDate": line.data or date,
                "tech": beneficiary,
                "team": team,
                "beneficiary": beneficiary,
                "city": frozen.get("city") or "Não informado" if frozen else (doc.cidade or "Não informado"),
                "uf": "",
                "company": frozen.get("companyLabel", "Não informada") if frozen else (doc.get_empresa_grupo_display() or "Não informada"),
                "area": "Corporativo",
                "center": "Não informado",
                "status": frozen.get("statusLabel", doc.get_status_display()) if frozen else doc.get_status_display(),
                "refund": "Custo empresarial",
                "type": doc.get_origem_display(),
                "category": line.get_categoria_display(),
                "description": line.descricao or line.local or line.get_categoria_display(),
                "payer": line.get_pagador_display(),
                "client": "",
                "clientNames": [],
                "clientAllocations": [],
                "km": float(line.km_percorrido or 0),
                "observation": line.observacoes,
                "reportPurpose": frozen.get("purpose", "") if frozen else doc.finalidade,
                "reportObservation": "",
                "documentType": getattr(
                    line,
                    "tipo_documento_label",
                    dict(TipoDocumentoComprovante.choices).get(
                        line.tipo_documento, line.tipo_documento or ""
                    ),
                ),
                "documentNumber": line.numero_documento,
                "attachments": ([{
                    "name": file.nome_original,
                    "type": file.tipo_mime,
                    "size": file.tamanho_bytes,
                    "source": "Solicitação corporativa",
                    "url": reverse("relatorios:corporate_attachment_preview", args=[doc.pk, file.pk]),
                } for file in attachments] if can_see_finance else []),
                "hasReceipt": bool(frozen_attachments) if frozen else bool(attachments),
                "receiptStatus": "Comprovante anexado" if (frozen_attachments if frozen else attachments) else "Sem comprovante",
                "corporateRequest": True,
            }
            if can_see_finance:
                entry = entries.get(str(line.pk))
                requested = cents(line.valor_solicitado)
                decided = cents(entry.get("amount")) if entry and doc.status not in (
                    StatusSolicitacaoCorporativa.REJEITADO, StatusSolicitacaoCorporativa.AJUSTE
                ) else 0
                is_final = doc.status in (
                    StatusSolicitacaoCorporativa.APROVADO, StatusSolicitacaoCorporativa.REJEITADO
                )
                approved = decided if doc.status == StatusSolicitacaoCorporativa.APROVADO else 0
                if doc.status == StatusSolicitacaoCorporativa.REJEITADO:
                    removed = requested
                elif doc.status == StatusSolicitacaoCorporativa.APROVADO and entry:
                    removed = requested - approved
                else:
                    removed = 0
                provisional_approved = decided if not is_final else 0
                provisional_removed = requested - decided if entry and not is_final else 0
                row.update(
                    cents=requested,
                    corporateCostCents=requested,
                    approvedCents=approved,
                    removedCents=removed,
                    provisionalApprovedCents=provisional_approved,
                    provisionalRemovedCents=provisional_removed,
                    financeDecision=("rejected" if (removed == requested and requested) or
                                     (entry and entry.get("action") == "remove") else
                                     "approved" if entry and doc.status == StatusSolicitacaoCorporativa.APROVADO else
                                     "partial" if entry else "undecided"),
                    financeProvisional=doc.status not in (
                        StatusSolicitacaoCorporativa.APROVADO, StatusSolicitacaoCorporativa.REJEITADO
                    ) and bool(entry),
                    companyPaidCents=approved if line.pagador == "empresa" else 0,
                    employeeReimbursementCents=approved if line.pagador != "empresa" else 0,
                    provisionalCompanyPaidCents=provisional_approved if line.pagador == "empresa" else 0,
                    provisionalEmployeeReimbursementCents=provisional_approved if line.pagador != "empresa" else 0,
                    advanceCents=cents(frozen["totals"]["advance"] if frozen else doc.adiantamento_informado)
                    if line.pk == first_item_id else 0,
                    refusalReason=entry.get("note", "") if entry else "",
                    rejectionReason="Solicitação rejeitada" if doc.status == StatusSolicitacaoCorporativa.REJEITADO else "",
                )
            yield row


def report_rows(rv, *, financial=True, client_names=None):
    tech = rv.tecnico_responsavel
    municipality = rv.municipio_atendimento
    international = rv.cidade_internacional_atendimento
    approved = rv.status == StatusRelatorio.APROVADO
    rejected = rv.status == StatusRelatorio.REJEITADO
    team = [tech.nome] if tech else []
    team.extend(t.tecnico.nome for t in rv.equipe.all() if t.tecnico.nome not in team)
    common = dict(
        report=int(rv.numero) if str(rv.numero or "").isascii() and str(rv.numero or "").isdigit() else -rv.pk,
        source="Relatório de viagem", origin="Relatório de viagem", modality="Relatório de viagem",
        identifier=rv.identificador, trip=rv.pk, visit=rv.pk,
        date=rv.data_inicio, tech=tech.nome if tech else "Não informado", team=team,
        city=(f"{international.nome} · {international.pais_id}" if international else
              str(municipality.codigo_ibge) if municipality else rv.cidade_atendimento or "Não informado"),
        uf="" if international else municipality.uf if municipality else rv.uf_atendimento,
        company=rv.get_empresa_grupo_display() or "Não informada",
        area=tech.setor.nome if tech and tech.setor else "Não informada",
        center=rv.centro_custo or "Não informado", status=rv.get_status_display(),
        refund=rv.get_tipo_reembolso_display(), type=rv.get_tipo_relatorio_display(),
        beneficiary=rv.tecnico_reembolso.nome if rv.tecnico_reembolso else "Não informado",
        attachments=[], hasReceipt=False,
        receiptStatus="Anexos não importados", documentType="", documentNumber="",
        observation="", refusalReason="", rejectionReason="",
    )
    report_clients = [link.cliente.nome for link in rv.clientes_vinculados.all()]
    if not report_clients and rv.cliente_id:
        report_clients = [rv.cliente.nome]

    def operational(key, date, category, links, **fields):
        names = list(dict.fromkeys(links or report_clients))
        return dict(common, id=key, expenseDate=date or rv.data_inicio, category=category,
                    client=(names[0] if len(names) == 1 else "Múltiplos clientes" if names else "Não informado"),
                    clientNames=names, **fields)

    if not financial:
        for d in rv.despesas.all():
            yield operational(d.pk*3, d.data, d.get_tipo_display(),
                              [link.cliente.nome for link in d.clientes_vinculados.all()],
                              km=0, description=d.get_tipo_display(), payer=d.get_quem_pagou_display())
        for leg in rv.trechos.all():
            yield operational(leg.pk*3+1, leg.data, "Quilometragem",
                              [link.cliente.nome for link in leg.clientes_vinculados.all()],
                              km=float(leg.km), description="Deslocamento", payer="Técnico")
        if rv.km_excedente_interno:
            yield operational(rv.pk*3+2, rv.data_inicio, "Quilometragem", [],
                              km=float(rv.km_excedente_interno), description="KM interno", payer="Técnico")
        elif not rv.despesas.all() and not rv.trechos.all():
            yield operational(rv.pk*3+2, None, "Sem lançamentos", [], km=0,
                              description="Relatório sem lançamentos", payer="", reportOnly=True)
        return

    common.update(advanceCents=cents(rv.valor_adiantamento), reportPurpose=rv.motivo,
                  reportObservation=rv.observacoes, rejectionReason=rv.motivo_rejeicao)
    advance_assigned = False

    def item(key, date, category, amount, final, parts, **fields):
        nonlocal advance_assigned
        requested = cents(amount)
        authorized = cents(final) if approved else 0
        removed = requested - authorized if approved or rejected else 0
        if not parts or sum(p[1] for p in parts) != requested or (
            approved and sum(p[2] for p in parts) != authorized
        ):
            parts = [("Sem rateio conciliado", requested, authorized)]
        allocations = []
        for name, original, value in parts:
            value = value if approved else 0
            cut = original - value if approved or rejected else 0
            allocations.append(dict(client=name, requestedCents=original, approvedCents=value,
                                    removedCents=cut, undecidedCents=original-value-cut, source="ERP"))
        row = dict(common, id=key, expenseDate=date or rv.data_inicio, category=category,
                   client=parts[0][0] if len(parts)==1 else "Múltiplos clientes",
                   clientAllocations=allocations, cents=requested, approvedCents=authorized,
                   removedCents=removed,
                   corporateCostCents=0,
                   companyPaidCents=authorized if fields.get("payer") == "Empresa" else 0,
                   employeeReimbursementCents=authorized if fields.get("payer") != "Empresa" else 0,
                   advanceCents=(common.get("advanceCents", 0) if not advance_assigned else 0),
                   financeDecision="approved" if approved else
                   "rejected" if rejected else "undecided")
        advance_assigned = True
        row.update(fields)
        return row

    if approved or rejected:
        snapshot = getattr(rv, "snapshot_financeiro", None)
        if not snapshot:
            return
        payload = snapshot.payload

        def snapshot_parts(entry, km=False):
            parts = []
            for part in entry.get("rateios") or []:
                name = part.get("cliente_nome") or (part.get("cliente") or {}).get("nome")
                # The homologation copy masks names; retain the recorded FK.
                name = (client_names or {}).get(part.get("cliente_id")) or name
                if not name:
                    return []
                original = cents(part.get("valor_reembolso_tecnico" if km else "valor_original"))
                final = (original if not entry.get("rejeitado") else 0) if km else cents(part.get("valor_final"))
                parts.append((name, original, final))
            return parts

        internal = payload.get("km_excedente") or {}
        expenses = {d.pk: d for d in rv.despesas.all()}
        legs = {leg.pk: leg for leg in rv.trechos.all()}
        for d in payload.get("despesas") or []:
            live = expenses.get(d["id"])
            category = live.get_tipo_display() if live else d.get("tipo_label") or "Despesa"
            parts = snapshot_parts(d)
            linked = d.get("clientes") or []
            if not parts and len(linked) == 1:
                name = (client_names or {}).get(linked[0].get("id"))
                if name:
                    parts = [(name, cents(d["valor_solicitado"]), cents(d["valor_final"]))]
            yield item(d["id"]*3, d.get("data"), category, d["valor_solicitado"], d["valor_final"],
                       parts, km=0, description=category,
                       payer=live.get_quem_pagou_display() if live else "Não informado")
        for leg in payload.get("trechos_km") or []:
            yield item(leg["id"]*3+1, leg.get("data"), "Quilometragem",
                       leg["valor_reembolso_tecnico_solicitado"], leg["valor_reembolso_tecnico"],
                       snapshot_parts(leg, km=True), km=float(leg.get("km") or 0),
                       payer="Técnico", description="Deslocamento",
                       clientChargeCents=cents(leg.get("valor_cobranca_cliente")))
        if Decimal(str(internal.get("km_total") or 0)):
            parts = snapshot_parts(internal, km=True)
            totals = payload.get("totais") or {}
            amount = Decimal(str(totals.get("total_km_reembolso_tecnico_solicitado") or 0)) - sum(
                Decimal(str(leg["valor_reembolso_tecnico_solicitado"])) for leg in payload.get("trechos_km") or [])
            yield item(rv.pk*3+2, None, "Quilometragem", amount, amount, parts,
                       km=float(internal["km_total"]), payer="Técnico", description="KM interno",
                       clientChargeCents=cents(internal.get("total")))
        return

    for d in rv.despesas.all():
        parts = [(a.cliente.nome, cents(a.valor_original), cents(a.valor_final)) for a in d.rateios.all()]
        links = list(d.clientes_vinculados.all())
        if len(links)==1:
            parts = [(links[0].cliente.nome, cents(d.valor), cents(d.valor_final))]
        yield item(d.pk*3, d.data, d.get_tipo_display(), d.valor, d.valor_final, parts,
                   km=0, description=d.descricao or d.get_tipo_display(), payer=d.get_quem_pagou_display(),
                   observation=d.observacoes, refusalReason=d.motivo_recusa, rejectionReason=d.motivo_rejeicao)
    for leg in rv.trechos.all():
        clients = [link.cliente for link in leg.clientes_vinculados.all()] or clientes_do_trecho(leg)
        reimbursement = leg.valor_reembolso_tecnico
        parts = [(p["cliente"].nome, cents(p["valor_reembolso_tecnico"]),
                  cents(p["valor_reembolso_tecnico"]) if reimbursement else 0)
                 for p in ratear_km_trecho(leg.km, clients)]
        yield item(leg.pk*3+1, leg.data, "Quilometragem", leg.valor_reembolso_tecnico_solicitado,
                   reimbursement, parts, km=float(leg.km), payer="Técnico",
                   description="Deslocamento", observation=leg.observacao)
    if rv.km_excedente_interno:
        parts = [(p["cliente"].nome, cents(p["valor_reembolso_tecnico"]), cents(p["valor_reembolso_tecnico"]))
                 for p in rv.rateio_km_excedente_clientes()]
        total = rv.total_km_excedente_reembolso_tecnico
        yield item(rv.pk*3+2, rv.data_inicio, "Quilometragem", total, total, parts,
                   km=float(rv.km_excedente_interno), payer="Técnico", description="KM interno")

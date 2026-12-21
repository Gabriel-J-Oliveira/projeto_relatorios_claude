"""Read model for the homologated financial consultation.

Call only after the integrated view has resolved the report through its visibility
scope and granted financial access. Nothing here writes or repairs a snapshot.
"""

from collections import defaultdict
from decimal import Decimal
from mimetypes import guess_type
from pathlib import PurePosixPath

from django.urls import reverse

from relatorios.models import StatusFinanceiroItem, StatusRelatorio
from relatorios.services.consulta_relatorio_service import montar_consulta_relatorio
from relatorios.validators import ANEXO_MIMES_PERMITIDOS, anexo_tem_tipo_permitido


def _first(row, *keys):
    return next((row[key] for key in keys if row.get(key) not in (None, "")), None)


def _money(amount):
    return int(Decimal(str(amount)) * 100) if amount not in (None, "") else None


def _removed(requested, approved):
    return max(0, requested - approved) if requested is not None and approved is not None else None


def _sum_complete(values):
    values = list(values)
    return sum(values) if values and None not in values else None


def _client_key(client_id, name):
    return str(client_id) if client_id is not None else name


def _proof(pk, name, *, legacy=False, mime="", size=None):
    endpoint = "despesa_comprovante" if legacy else "anexo"
    mime = mime or guess_type(name)[0] or ""
    return {
        "name": name, "size": size,
        "mime": mime if mime in ANEXO_MIMES_PERMITIDOS and anexo_tem_tipo_permitido(name, mime) else "",
        "preview": reverse(f"relatorios:{endpoint}_preview", args=[pk]),
        "download": reverse(f"relatorios:{endpoint}_baixar", args=[pk]),
    }


def _proofs(rv, expenses, routes, *, frozen):
    files, paths = defaultdict(list), defaultdict(set)
    expense_proofs = {row["id"]: (row.get("comprovante") or {}).get("path")
                      for row in expenses if row.get("id") is not None}
    route_ids = {row.get("id") for row in routes} - {None}
    for attachment in rv.anexos.all():
        if not attachment.arquivo:
            continue
        if attachment.despesa_id in expense_proofs and attachment.trecho_id is None:
            key = f"expense-{attachment.despesa_id}"
        elif attachment.trecho_id in route_ids and attachment.despesa_id is None:
            key = f"route-{attachment.trecho_id}"
        elif attachment.despesa_id is None and attachment.trecho_id is None:
            key = "report"
        else:
            continue
        files[key].append(_proof(
            attachment.pk, attachment.nome_original, mime=attachment.tipo_mime,
            size=attachment.tamanho_bytes,
        ))
        paths[key].add(attachment.arquivo.name)

    for expense in rv.despesas.all():
        if expense.pk not in expense_proofs or not expense.comprovante:
            continue
        key = f"expense-{expense.pk}"
        path = expense.comprovante.name
        if frozen and path != expense_proofs[expense.pk]:
            continue
        if path not in paths[key]:
            files[key].append(_proof(expense.pk, PurePosixPath(path).name, legacy=True))
            paths[key].add(path)
    missing = {f"expense-{pk}" for pk, path in expense_proofs.items()
               if path and path not in paths[f"expense-{pk}"]}
    return files, missing


def _decision(row, requested, approved):
    if row.get("rejeitado"):
        return "Rejeitado"
    if requested is not None and approved is not None and requested != approved:
        return "Ajustado"
    return row.get("status_financeiro_label") or ""


def _allocation(rateio, *, route=False):
    name = rateio.get("cliente_nome") or ""
    result = {
        "key": _client_key(rateio.get("cliente_id"), name), "client": name,
        "status": rateio.get("status_label") or "", "reason": rateio.get("motivo_ajuste") or "",
    }
    if route:
        result.update(
            km=_first(rateio, "km_cliente", "km_final", "km"),
            rate=_first(rateio, "valor_km_cliente_contratual", "valor_km"),
            requested=_money(_first(rateio, "valor_cobranca_calculado", "valor_calculado")),
            approved=_money(_first(rateio, "valor_cobranca_cliente", "valor_final")),
            reimbursement=_money(rateio.get("valor_reembolso_tecnico")),
        )
    else:
        result.update(
            percent=rateio.get("percentual"), requested=_money(rateio.get("valor_original")),
            approved=_money(rateio.get("valor_final")),
        )
    return result


def _names(rows):
    return [row["nome"] for row in rows if row.get("nome")]


def _expense(row, index, files, missing):
    key = f"expense-{row['id']}" if row.get("id") is not None else f"expense-row-{index}"
    requested, approved = _money(row.get("valor_solicitado")), _money(row.get("valor_final"))
    allocations = [_allocation(a) for a in row.get("rateios") or []]
    return {
        "id": key, "date": row.get("data"), "description": row.get("descricao"),
        "category": _first(row, "tipo_label", "tipo"), "payer": row.get("quem_pagou_label"),
        "requested": requested, "approved": approved, "removed": _removed(requested, approved),
        "status": _decision(row, requested, approved), "reason": _first(row, "motivo_rejeicao", "motivo_recusa"),
        "observation": row.get("observacoes"), "policy": _money(row.get("valor_politica")),
        "policyLabel": _first(row, "politica_descricao", "politica_localidade_label"),
        "policyExcess": _money(row.get("excesso_politica")) if row.get("acima_politica") else None,
        "documentType": row.get("tipo_documento_comprovante_label"),
        "documentNumber": row.get("numero_documento_comprovante"),
        "clients": list(dict.fromkeys([*_names(row.get("clientes") or []), *(a["client"] for a in allocations if a["client"])])),
        "allocations": allocations, "attachments": files[key],
        "proofUnavailable": key in missing,
    }


def _route(row, index, files):
    key = f"route-{row['id']}" if row.get("id") is not None else f"route-row-{index}"
    requested = _money(row.get("valor_reembolso_tecnico_solicitado"))
    approved = _money(row.get("valor_reembolso_tecnico"))
    return {
        "id": key, "ordem": index, "date": row.get("data"),
        "origin": _first(row, "origem_endereco_completo", "origem"),
        "destination": _first(row, "destino_endereco_completo", "destino"),
        "km": row.get("km"), "calculatedKm": row.get("km_calculado_api"),
        "rota_geojson": row.get("rota_geojson"), "reimbursement": requested, "approved": approved,
        "removed": _removed(requested, approved), "status": _decision(row, requested, approved),
        "reason": _first(row, "motivo_rejeicao", "motivo_recusa"), "observation": row.get("observacao"),
        "rate": _first(row, "valor_km_reembolso_tecnico", "valor_km_control_sul"),
        "charge": _money(_first(row, "valor_cobranca_cliente", "valor_final")),
        "allocations": [_allocation(a, route=True) for a in row.get("rateios") or []],
        "attachments": files[key],
    }


def _recorded_expense(expense):
    """Legacy reports have no frozen state. Keep only persisted item allocations."""
    return {
        "id": expense.pk, "data": expense.data, "descricao": expense.descricao,
        "tipo_label": expense.get_tipo_display(), "valor_solicitado": expense.valor,
        "valor_final": expense.valor_final, "status_financeiro_label": expense.get_status_financeiro_display(),
        "rejeitado": expense.rejeitado or expense.status_financeiro == StatusFinanceiroItem.REJEITADO,
        "quem_pagou_label": expense.get_quem_pagou_display(), "observacoes": expense.observacoes,
        "motivo_recusa": expense.motivo_recusa, "motivo_rejeicao": expense.motivo_rejeicao,
        "valor_politica": expense.valor_politica, "excesso_politica": expense.excesso_politica,
        "acima_politica": expense.acima_politica, "politica_descricao": expense.politica_localidade_label,
        "tipo_documento_comprovante_label": expense.get_tipo_documento_comprovante_display(),
        "numero_documento_comprovante": expense.numero_documento_comprovante,
        "clientes": [{"nome": link.cliente.nome} for link in expense.clientes_vinculados.all()],
        "rateios": [{
            "cliente_id": a.cliente_id, "cliente_nome": a.cliente.nome, "percentual": a.percentual,
            "valor_original": a.valor_original, "valor_final": a.valor_final,
            "status_label": a.get_status_display(), "motivo_ajuste": a.motivo_ajuste,
        } for a in expense.rateios.all()],
    }


def _recorded_route(leg):
    return {
        "id": leg.pk, "data": leg.data, "origem": leg.origem, "destino": leg.destino,
        "origem_endereco_completo": leg.origem_endereco_completo,
        "destino_endereco_completo": leg.destino_endereco_completo,
        "km": leg.km, "km_calculado_api": leg.km_calculado_api, "rota_geojson": leg.rota_geojson,
        "observacao": leg.observacao, "status_financeiro_label": leg.get_status_financeiro_display(),
        "rejeitado": leg.rejeitado or leg.status_financeiro == StatusFinanceiroItem.REJEITADO,
        "motivo_recusa": leg.motivo_recusa, "motivo_rejeicao": leg.motivo_rejeicao,
        "rateios": [{
            "cliente_id": a.cliente_id, "cliente_nome": a.cliente.nome,
            "km_cliente": a.km_cliente, "valor_km": a.valor_km,
            "valor_calculado": a.valor_calculado, "valor_final": a.valor_final,
            "status_label": a.get_status_display(), "motivo_ajuste": a.motivo_ajuste,
        } for a in leg.rateios.all()],
    }


def _legacy(rv):
    # The official service supplies legacy report totals and history. Its fallback
    # item allocations are not persisted; do not present them as recorded rateios.
    consultation = montar_consulta_relatorio(rv)
    purposes = {row.cliente_id: row.motivo_viagem for row in rv.clientes_vinculados.all()}
    return {
        "relatorio": {
            "identificador": rv.identificador, "status_label": rv.get_status_display(),
            "tipo_relatorio_label": rv.get_tipo_relatorio_display(),
            "tipo_reembolso_label": rv.get_tipo_reembolso_display(), "tipo_reembolso": rv.tipo_reembolso,
            "empresa_grupo_label": rv.get_empresa_grupo_display(), "data_inicio": rv.data_inicio,
            "data_fim": rv.data_fim, "observacoes": rv.observacoes, "motivo": rv.motivo,
            "tecnico_reembolso": {"nome": consultation["relatorio"].tecnico_reembolso_nome},
        },
        "clientes": [{"id": c.pk, "nome": c.nome, "motivo_viagem": purposes.get(c.pk)}
                     for c in rv.clientes_exibicao()],
        "tecnicos": [{"nome": t.nome, "papel": "Responsavel" if t.pk == rv.tecnico_responsavel_id else ""}
                     for t in rv.tecnicos_exibicao()],
        "cidades_atendimento": [{"nome": c.nome} for c in consultation["cidades"]],
        "totais": {
            **vars(consultation["totais"]),
            "total_aprovado_despesas": rv.total_aprovado_despesas,
            "total_aprovado_km": rv.total_aprovado_km,
        },
        "despesas": [_recorded_expense(row) for row in rv.despesas.all()],
        "trechos_km": [_recorded_route(row) for row in rv.trechos.all()],
        "km_excedente": {"km_total": consultation["km_excedente"].km_total,
                         "observacao": consultation["km_excedente"].observacao},
        "historico": [{"acao": row.acao, "descricao": row.descricao,
                       "data_hora": row.data_hora_display, "usuario": {"nome": row.usuario_nome}}
                      for row in consultation["historicos"]],
        "observacoes": [{"titulo": title, "texto": text} for title, text in consultation["observacoes"]],
        "assinatura_temporal": {"finalizado_em": consultation["finalizado_em"]},
    }


def _clients(payload, expenses, routes, internal):
    recorded = payload.get("distribuicao_clientes") or {}
    expenses_by_client, routes_by_client, internal_by_client = defaultdict(list), defaultdict(list), defaultdict(list)
    for item in expenses:
        for allocation in item["allocations"]:
            expenses_by_client[allocation["key"]].append({"id": item["id"], **allocation})
    for item in routes:
        for allocation in item["allocations"]:
            routes_by_client[allocation["key"]].append({"id": item["id"], **allocation})
    for rateio in internal.get("rateios") or []:
        allocation = _allocation(rateio, route=True)
        internal_by_client[allocation["key"]].append({"id": "internal", **allocation})

    summaries = {}
    for row in recorded.get("clientes") or []:
        client = row.get("cliente") or {}
        summaries[_client_key(client.get("id"), client.get("nome"))] = row
    for client in payload.get("clientes") or []:
        summaries.setdefault(_client_key(client.get("id"), client.get("nome")), {"cliente": client})

    result = []
    for key, row in summaries.items():
        client = row.get("cliente") or {}
        expense_parts = expenses_by_client[key]
        result.append({
            "key": key, "client": client.get("nome"),
            "purpose": row.get("motivo_viagem") or client.get("motivo_viagem"),
            "requested": _money(row.get("total_solicitado")), "approved": _money(row.get("total_aprovado")),
            "removed": _money(row.get("diferenca_removida")), "km": row.get("km_total"),
            "expenseRequested": _money(row.get("despesas_solicitadas")),
            "expenseApproved": _sum_complete(a["approved"] for a in expense_parts),
            "kmReimbursement": _money(row.get("valor_km_reembolso_tecnico")),
            "kmCharge": _money(row.get("valor_km_solicitado")),
            "expenses": expense_parts, "routes": routes_by_client[key] + internal_by_client[key],
        })
    return result


def build_consultation_payload(rv):
    """Serialize an authorized, finalized RV. Return None for other statuses."""
    if rv.status not in {StatusRelatorio.APROVADO, StatusRelatorio.REJEITADO}:
        return None
    snapshot = getattr(rv, "snapshot_financeiro", None)
    frozen = snapshot is not None
    # Reconciliation problems in old snapshots are not a reason to recalculate
    # history using current rates. Missing snapshot fields stay unavailable.
    payload = (snapshot.payload or {}) if frozen else _legacy(rv)
    report = payload.get("relatorio") or {}
    totals = payload.get("totais") or {}
    internal = payload.get("km_excedente") or {}
    signature = payload.get("assinatura_temporal") or {}
    people = payload.get("tecnicos") or []
    expenses = payload.get("despesas") or []
    routes = payload.get("trechos_km") or []
    clients = payload.get("clientes") or []
    cities = _names(payload.get("cidades_atendimento") or report.get("cidades_atendimento") or [])
    if not cities:
        cities = [" · ".join(filter(None, [report.get("cidade_atendimento"), report.get("uf_atendimento")]))]
    files, missing = _proofs(rv, expenses, routes, frozen=frozen)
    expenses = [_expense(row, i, files, missing) for i, row in enumerate(expenses, 1)]
    routes = [_route(row, i, files) for i, row in enumerate(routes, 1)]

    def total(key):
        amount = _first(totals, key)
        return _money(amount if amount is not None else getattr(snapshot, key, None))

    return {
        "record": {
            "id": rv.pk, "identifier": report.get("identificador") or rv.identificador,
            "status": report.get("status_label") or rv.get_status_display(),
            "refund": report.get("tipo_reembolso_label"), "refundCode": report.get("tipo_reembolso"),
            "company": report.get("empresa_grupo_label"), "type": report.get("tipo_relatorio_label"),
            "date": report.get("data_inicio"), "end": report.get("data_fim"), "km": totals.get("total_km_percorrido"),
            "tech": next((p.get("nome") for p in people if p.get("papel") == "Responsavel"), None),
            "team": _names(people), "cities": list(filter(None, cities)),
            # Participants are not proof of reimbursement beneficiary. Sparse
            # historical snapshots must keep this field unavailable rather than
            # infer a financial identity from the team list.
            "beneficiary": (report.get("tecnico_reembolso") or {}).get("nome"),
            "purpose": report.get("motivo"), "observation": report.get("observacoes"),
        },
        "data": {
            "source": "snapshot" if frozen else "legacy",
            "clients": _names(clients),
            "requested": total("total_solicitado"), "approved": total("total_aprovado"),
            "removed": total("diferenca_removida"), "advance": _money(totals.get("valor_adiantamento")),
            "balance": _money(_first(totals, "total_a_reembolsar", "saldo_aprovado")),
            "approvedExpenses": _money(totals.get("total_aprovado_despesas")),
            "reimbursableExpense": _money(totals.get("total_despesas_reembolsaveis")),
            "approvedKm": _money(_first(totals, "valor_km_ressarcir", "total_km_reembolso_tecnico", "total_aprovado_km")),
            "kmCharges": _money(_first(totals, "valor_km_cobrar_cliente", "total_km")),
            "internalKm": internal.get("km_total"), "internalObservation": internal.get("observacao"),
            "internalApproved": _sum_complete(_money(a.get("valor_reembolso_tecnico")) for a in internal.get("rateios") or []),
            "internalCharge": _money(internal.get("total")),
            "finalDate": signature.get("finalizado_em") or getattr(snapshot, "finalizado_em", None),
            "finalAuthor": (signature.get("finalizado_por") or {}).get("nome"),
            "expenses": expenses, "routes": routes, "attachments": files["report"],
            "clientSummaries": _clients(payload, expenses, routes, internal),
            "distributionWarnings": (payload.get("distribuicao_clientes") or {}).get("erros") or [],
            "notes": [{"title": row.get("titulo"), "text": row.get("texto")} for row in payload.get("observacoes") or []],
            "histories": [{
                "title": _first(row, "acao", "tipo_evento_label"), "date": row.get("data_hora"),
                "author": _first(row.get("usuario") or {}, "nome", "username"), "description": row.get("descricao"),
            } for row in payload.get("historico") or []],
        },
    }

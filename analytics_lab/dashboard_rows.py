"""Adapt authorized travel reports to the original Lab's item-level contract."""
from relatorios.models import StatusRelatorio
from relatorios.services.dashboard_service import filtros_dashboard, get_dashboard_queryset
from relatorios.services.km_financeiro_service import clientes_do_trecho, ratear_km_trecho


def cents(amount):
    return int((amount or 0) * 100)


def dashboard_rows(user):
    filters = filtros_dashboard(user, {})
    filters.update(data_inicio=None, data_fim=None)
    reports = get_dashboard_queryset(user, filters).select_related(
        "municipio_atendimento", "tecnico_reembolso", "tecnico_responsavel__setor",
    )
    for report in reports:
        yield from report_rows(report)


def report_rows(rv):
    tech = rv.tecnico_responsavel
    municipality = rv.municipio_atendimento
    approved = rv.status == StatusRelatorio.APROVADO
    rejected = rv.status == StatusRelatorio.REJEITADO
    team = [tech.nome] if tech else []
    team.extend(t.tecnico.nome for t in rv.equipe.all() if t.tecnico.nome not in team)
    common = dict(
        report=int(rv.numero) if rv.numero else -rv.pk, trip=rv.pk, visit=rv.pk,
        date=rv.data_inicio, tech=tech.nome if tech else "Não informado", team=team,
        city=str(municipality.codigo_ibge) if municipality else rv.cidade_atendimento or "Não informado",
        uf=municipality.uf if municipality else rv.uf_atendimento,
        company=rv.get_empresa_grupo_display() or "Não informada",
        area=tech.setor.nome if tech and tech.setor else "Não informada",
        center=rv.centro_custo or "Não informado", status=rv.get_status_display(),
        refund=rv.get_tipo_reembolso_display(), type=rv.get_tipo_relatorio_display(),
        beneficiary=rv.tecnico_reembolso.nome if rv.tecnico_reembolso else "Não informado",
        advanceCents=cents(rv.valor_adiantamento), reportPurpose=rv.motivo,
        reportObservation=rv.observacoes, attachments=[], hasReceipt=False,
        receiptStatus="Anexos não importados", documentType="", documentNumber="",
        observation="", refusalReason="", rejectionReason=rv.motivo_rejeicao,
    )

    def item(key, date, category, amount, final, parts, **fields):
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
                   removedCents=removed, financeDecision="approved" if approved else
                   "rejected" if rejected else "undecided")
        row.update(fields)
        return row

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

"""Corporate decisions are server-owned, versioned by the append-only audit log."""
import re
from decimal import Decimal

from django.core.exceptions import PermissionDenied

from relatorios.models import Municipio, StatusSolicitacaoCorporativa as S
from .permissoes_service import CodigoPermissao as P, usuario_tem_permissao as can
from .politica_valor_service import calcular_limite_politica_despesa, resolver_politica_despesa

RIGHTS = {
    "accept": P.FINANCEIRO_ALTERAR_VALORES, "partial": P.FINANCEIRO_ALTERAR_VALORES,
    "accept_remaining": P.FINANCEIRO_ALTERAR_VALORES,
    "remove": P.FINANCEIRO_ALTERAR_ITENS, "restore": P.FINANCEIRO_ALTERAR_ITENS,
    "adjust": P.RELATORIOS_DEVOLVER_AJUSTE, "approve": P.RELATORIOS_APROVAR,
    "reject": P.RELATORIOS_REJEITAR, "reopen": P.RELATORIOS_REABRIR,
}
TARGET = {"adjust": S.AJUSTE, "approve": S.APROVADO, "reject": S.REJEITADO, "reopen": S.CONFERENCIA}


def actions(user, doc):
    if doc.status in (S.RASCUNHO, S.AJUSTE) or not can(user, P.FINANCEIRO_ACESSAR):
        return []
    return [key for key, code in RIGHTS.items()
            if (key == "reopen") == (doc.status in (S.APROVADO, S.REJEITADO))
            and can(user, code, doc)]


def decisions(doc):
    event = doc.historico.filter(evento__in=["conferencia", "enviada_para_conferencia"]).order_by("-pk").first()
    return event.detalhes.get("decisions", {}) if event else {}


def policy(doc, line, location=""):
    if line.politica_snapshot:
        snapshot = dict(line.politica_snapshot)
        if snapshot.get("limite_valor") is not None:
            limit = Decimal(snapshot["limite_valor"])
            snapshot["limit"] = str(limit)
            snapshot["excess"] = str(max(Decimal("0.00"), line.valor_solicitado - limit))
        return snapshot
    if line.categoria not in ("alimentacao", "hotel"):
        return None
    city = None
    if location:
        city = Municipio.objects.filter(codigo_ibge=location, ativo=True).first()
        if not city:
            raise ValueError("Município inválido.")
    elif doc.cidade:
        matches = list(Municipio.objects.filter(nome__iexact=doc.cidade, ativo=True)[:2])
        if len(matches) == 1:
            city = matches[0]
    if not city:
        return {"missing": True}
    category = "hospedagem" if line.categoria == "hotel" else line.categoria
    rule = resolver_politica_despesa(tipo_despesa=category, data=line.data, municipio=city,
                                    empresa_grupo=doc.empresa_grupo)
    result = {"city": f"{city.nome} - {city.uf}", "code": city.codigo_ibge}
    if rule:
        nights = (line.saida_hospedagem-line.entrada_hospedagem).days if line.entrada_hospedagem and line.saida_hospedagem else 0
        limit = calcular_limite_politica_despesa(rule, tipo_despesa=category, diarias=nights)
        result.update(key=rule.chave, unit=str(rule.valor), limit=str(limit),
                      excess=str(max(Decimal(0), line.valor_solicitado-limit)))
    return result


def totals(doc, lines, saved):
    approved = company = pending = rejected = Decimal("0.00")
    for line in lines:
        entry = saved.get(str(line.pk))
        if doc.status == S.REJEITADO:
            rejected += line.valor_solicitado
        elif not entry or doc.status == S.AJUSTE:
            pending += line.valor_solicitado
        else:
            value = Decimal(entry["amount"])
            approved += value
            rejected += line.valor_solicitado - value
            if line.pagador == "empresa":
                company += value
    advance = doc.adiantamento_informado or Decimal("0.00")
    final = doc.status == S.APROVADO
    return dict(approved=str(approved), companyPaid=str(company), pending=str(pending),
                removed=str(rejected), advance=str(advance), employee=str(approved-company),
                balance=str(approved-company-advance) if final or approved else None,
                provisional=not final and bool(approved))


def decide(doc, user, body):
    op = body.get("action")
    if op not in actions(user, doc):
        raise PermissionDenied
    note = body.get("note", "")
    if not isinstance(note, str) or len(note) > 4000:
        raise ValueError("Observação inválida.")
    note = note.strip()
    if not note and op in ("partial", "remove", "adjust", "reject", "reopen"):
        raise ValueError("Informe a justificativa.")
    lines = list(doc.itens.all())
    saved = decisions(doc)
    key = str(body.get("item"))
    previous = doc.status
    if op == "accept_remaining":
        eligible = [line for line in lines if str(line.pk) not in saved]
        if not eligible:
            raise ValueError("Não há lançamentos pendentes para conferir.")
        for line in eligible:
            saved[str(line.pk)] = dict(action="accept", amount=str(line.valor_solicitado),
                                       note=note, policy=None)
        doc.save(update_fields=["atualizado_em"])
        doc.historico.create(ator=user, evento="conferencia", detalhes=dict(
            action=op, item=None, note=note, previous=previous, status=doc.status,
            decisions=saved, totals=totals(doc, lines, saved)))
        return
    if op in TARGET:
        if op == "approve" and (not lines or any(str(i.pk) not in saved for i in lines)):
            raise ValueError("Confira todos os lançamentos antes de aprovar.")
        doc.status = TARGET[op]
        key = None
    else:
        line = next((i for i in lines if str(i.pk) == key), None)
        if not line:
            raise ValueError("Lançamento não encontrado.")
        if op == "restore":
            if saved.get(key, {}).get("action") != "remove":
                raise ValueError("O lançamento não está rejeitado.")
            del saved[key]
        else:
            if saved.get(key, {}).get("action") == "remove":
                raise ValueError("Restaure o lançamento antes de conferir.")
            amount = line.valor_solicitado
            if op == "partial":
                raw = str(body.get("amount", "")).replace(",", ".")
                if not re.fullmatch(r"[0-9]{1,10}(?:\.[0-9]{1,2})?", raw) or not 0 < Decimal(raw) < amount:
                    raise ValueError("Informe um valor parcial positivo e inferior ao solicitado.")
                amount = Decimal(raw)
            if op == "remove":
                amount = Decimal("0.00")
            rule = policy(doc, line, body.get("city"))
            saved[key] = dict(action=op, amount=str(amount), note=note, policy=rule)
    doc.save(update_fields=["status", "atualizado_em"])
    doc.historico.create(ator=user, evento="conferencia", detalhes=dict(
        action=op, item=key, note=note, previous=previous, status=doc.status,
        decisions=saved, totals=totals(doc, lines, saved)))

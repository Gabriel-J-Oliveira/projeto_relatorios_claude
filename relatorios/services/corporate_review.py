"""Corporate decisions are server-owned, versioned by the append-only audit log."""
import hashlib
import hmac
import json
import re
from datetime import date, datetime
from decimal import Decimal
from django.db import transaction
from django.utils import timezone

from django.core.exceptions import PermissionDenied

from relatorios.models import (
    Municipio, SnapshotAnexoFinanceiroCorporativo, SnapshotFinanceiroCorporativo,
    StatusSolicitacaoCorporativa as S,
)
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


def _snapshot_value(value):
    if isinstance(value, (Decimal, date, datetime)):
        return value.isoformat() if not isinstance(value, Decimal) else format(value, "f")
    return value


def latest_final_snapshot(doc):
    cached = getattr(doc, "_final_snapshot_list", None)
    snapshot = cached[0] if cached else doc.snapshots_financeiros.order_by("-versao").first()
    if snapshot is None:
        return None
    if (snapshot.status_final != doc.status
            or snapshot.payload.get("status") != doc.status
            or snapshot.payload.get("version") != snapshot.versao):
        raise ValueError("O snapshot financeiro não corresponde à versão final da solicitação.")
    canonical = json.dumps(snapshot.payload, sort_keys=True, separators=(",", ":"), default=str)
    checksum = hashlib.sha256(canonical.encode("utf-8")).hexdigest()
    if not hmac.compare_digest(checksum, snapshot.checksum):
        raise ValueError("Integridade do snapshot financeiro corporativo inválida.")
    payload_attachment_ids = {
        entry.get("id") for entry in snapshot.payload.get("attachments", [])
        if isinstance(entry, dict) and isinstance(entry.get("id"), int)
    }
    stored_attachment_ids = set(snapshot.anexos.values_list("pk", flat=True))
    if payload_attachment_ids != stored_attachment_ids:
        raise ValueError("Os comprovantes vinculados ao snapshot financeiro estão inconsistentes.")
    return snapshot


def _create_final_snapshot(doc, user, lines, saved):
    version = (doc.snapshots_financeiros.order_by("-versao")
               .values_list("versao", flat=True).first() or 0) + 1
    payload = {
        "version": version,
        "identifier": doc.identificador,
        "origin": doc.origem,
        "originLabel": doc.get_origem_display(),
        "modality": doc.modalidade,
        "status": doc.status,
        "beneficiary": {
            "id": doc.beneficiario_id,
            "name": doc.beneficiario.nome if doc.beneficiario_id else "",
        },
        "company": doc.empresa_grupo,
        "companyLabel": doc.get_empresa_grupo_display(),
        "purpose": doc.finalidade,
        "city": doc.cidade,
        "formData": doc.dados_formulario,
        "participants": list(doc.participantes.order_by("pk").values_list("nome", flat=True)),
        "modalityLabel": doc.get_modalidade_display(),
        "statusLabel": doc.get_status_display(),
        "period": [_snapshot_value(doc.periodo_inicio), _snapshot_value(doc.periodo_fim)],
        "advance": _snapshot_value(doc.adiantamento_informado),
        "decisions": saved,
        "totals": totals(doc, lines, saved),
        "items": [{
            field: _snapshot_value(line.pk if field == "id" else getattr(line, field))
            for field in (
                "id", "chave_formulario", "ordem", "categoria", "data", "local",
                "origem", "destino", "descricao", "valor_solicitado",
                "hodometro_inicial", "hodometro_final", "km_percorrido",
                "tarifa_km_snapshot", "politica_snapshot", "entrada_hospedagem",
                "saida_hospedagem", "condutor", "pagador", "tipo_documento",
                "numero_documento", "observacoes",
            )
        } for line in lines],
        "attachments": list(doc.anexos.order_by("pk").values(
            "id", "item_id", "chave_formulario", "nome_original",
            "tipo_mime", "tamanho_bytes", "sha256",
        )),
        "finalizedBy": {"id": user.pk, "username": user.get_username()},
        "decidedAt": timezone.now().isoformat(),
        "history": [{
            "evento": event.evento,
            "ator_id": event.ator_id,
            "actor_username": event.ator.get_username() if event.ator_id else "Sistema",
            "detalhes": event.detalhes,
            "criado_em": event.criado_em.isoformat(),
        } for event in doc.historico.select_related("ator").order_by("pk")],
    }
    files_by_key = {}
    for attachment in payload["attachments"]:
        files_by_key.setdefault(attachment["chave_formulario"], []).append(attachment["nome_original"])
    for payload_item, line in zip(payload["items"], lines):
        payload_item["categoriaLabel"] = line.get_categoria_display()
        payload_item["pagadorLabel"] = line.get_pagador_display()
        payload_item["tipo_documento_label"] = line.get_tipo_documento_display() if line.tipo_documento else ""
        payload_item["files"] = files_by_key.get(line.chave_formulario, [])
    canonical = json.dumps(payload, sort_keys=True, separators=(",", ":"), default=str)
    snapshot = SnapshotFinanceiroCorporativo.objects.create(
        solicitacao=doc, versao=version, status_final=doc.status, payload=payload,
        checksum=hashlib.sha256(canonical.encode("utf-8")).hexdigest(),
        finalizado_por=user,
    )
    SnapshotAnexoFinanceiroCorporativo.objects.bulk_create([
        SnapshotAnexoFinanceiroCorporativo(snapshot=snapshot, anexo_id=attachment_id)
        for attachment_id in (attachment.get("id") for attachment in payload["attachments"])
        if isinstance(attachment_id, int)
    ])
    return snapshot


@transaction.atomic
def decide(doc, user, body):
    doc = type(doc).objects.select_for_update().get(pk=doc.pk)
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
        return doc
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
    if op in ("approve", "reject"):
        _create_final_snapshot(doc, user, lines, saved)
    return doc

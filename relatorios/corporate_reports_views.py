import json
from datetime import date, datetime
from io import BytesIO
from decimal import Decimal
from types import SimpleNamespace
from django.db import transaction
from django.db.models import Count, Prefetch, prefetch_related_objects
from django.core.paginator import Paginator
from django.views.decorators.cache import never_cache
from .services import corporate_review as review
from pathlib import Path

from django.conf import settings
from django.contrib.auth.decorators import login_required
from django.core.exceptions import PermissionDenied, ValidationError
from django.http import FileResponse, Http404, JsonResponse
from django.shortcuts import get_object_or_404
from django.template.loader import render_to_string
from django.urls import reverse
from django.utils.http import content_disposition_header
from django.views.decorators.http import require_GET, require_http_methods, require_POST

from relatorios.models import (
    AnexoSolicitacaoCorporativa,
    EstadoPermissaoUsuario,
    EmpresaGrupo,
    HistoricoSolicitacaoCorporativa,
    ModalidadeSolicitacaoCorporativa,
    OrigemSolicitacaoCorporativa,
    PermissaoUsuarioOverride,
    SnapshotFinanceiroCorporativo,
    SolicitacaoCorporativa,
    StatusSolicitacaoCorporativa,
    Tecnico,
)
from relatorios.services.autorizacao_service import exigir_acesso_erp, usuario_pode_enviar_relatorio
from relatorios.services.corporate_reports_service import (
    SolicitacaoCorporativaError,
    atualizar_rascunho,
    criar_solicitacao_corporativa,
    enviar_para_conferencia,
    sha256_arquivo,
)
from relatorios.services.permissoes_service import (
    CodigoPermissao, estado_efetivo_override, snapshot_overrides_para_consulta,
    usuario_tem_permissao,
)
from relatorios.services.km_financeiro_service import valor_km_reembolso_tecnico
from relatorios.validators import obter_tipo_mime_anexo, validar_anexo_upload


CAPACIDADE_POR_ORIGEM = {
    OrigemSolicitacaoCorporativa.DESPESAS_AVULSAS: CodigoPermissao.RELATORIOS_CRIAR_DESPESAS_AVULSAS,
    OrigemSolicitacaoCorporativa.CLIENTES_PARCEIROS: CodigoPermissao.RELATORIOS_CRIAR_CLIENTES_PARCEIROS,
}
MODALIDADES_AVULSAS = {
    ModalidadeSolicitacaoCorporativa.ALIMENTACAO,
    ModalidadeSolicitacaoCorporativa.HOTEL,
    ModalidadeSolicitacaoCorporativa.ESTACIONAMENTO,
    ModalidadeSolicitacaoCorporativa.UBER,
    ModalidadeSolicitacaoCorporativa.QUILOMETRAGEM,
}


def _response_error(message, status=400, *, field=""):
    payload = {"ok": False, "error": str(message)}
    if field:
        payload["field"] = field
    return JsonResponse(payload, status=status)


def _json_body(request):
    try:
        data = json.loads(request.body.decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError):
        raise SolicitacaoCorporativaError("Corpo JSON inválido.") from None
    if not isinstance(data, dict):
        raise SolicitacaoCorporativaError("Dados inválidos.")
    return data


def _origem(value):
    if value not in CAPACIDADE_POR_ORIGEM:
        raise SolicitacaoCorporativaError("Tipo de solicitação inválido.", field="origem")
    return value


def _exigir_capacidade(user, origem):
    codigo = CAPACIDADE_POR_ORIGEM[origem]
    if not usuario_tem_permissao(user, codigo):
        raise PermissionDenied("Você não tem permissão para criar este tipo de relatório.")


def _pode_acessar_solicitacao(user, item):
    if usuario_tem_permissao(user, CodigoPermissao.RELATORIOS_VISUALIZAR, item):
        return True
    if estado_efetivo_override(user, CodigoPermissao.RELATORIOS_VISUALIZAR) == EstadoPermissaoUsuario.NEGAR:
        return False
    return bool(
        item.criado_por_id == user.pk
        and item.status in EDITABLE
        and item.origem in CAPACIDADE_POR_ORIGEM
        and usuario_tem_permissao(user, CAPACIDADE_POR_ORIGEM[item.origem])
    )


def _owned_request(request, pk):
    item = get_object_or_404(SolicitacaoCorporativa, pk=pk)
    if not _pode_acessar_solicitacao(request.user, item):
        raise Http404
    return item


def _financial_summary(doc, lines, decisions):
    summary = review.totals(doc, lines, decisions)
    balance = Decimal(summary["balance"]) if summary["balance"] is not None else None
    summary["balanceLabel"] = (
        "Sem acerto definitivo" if balance is None else
        "A reembolsar ao colaborador" if balance > 0 else
        "A devolver à empresa" if balance < 0 else
        "Saldo final zerado"
    )
    return summary


def _snapshot_summary(snapshot):
    summary = dict(snapshot.payload["totals"])
    balance = Decimal(summary["balance"]) if summary.get("balance") is not None else None
    summary["balanceLabel"] = (
        "Sem acerto definitivo" if balance is None else
        "A reembolsar ao colaborador" if balance > 0 else
        "A devolver à empresa" if balance < 0 else
        "Saldo final zerado"
    )
    return summary


def _snapshot_date(value):
    if not value:
        return None
    return datetime.fromisoformat(value) if "T" in value else date.fromisoformat(value)


def _snapshot_pdf_context(doc, payload):
    beneficiary = payload.get("beneficiary", {}).get("name", "")
    doc_proxy = SimpleNamespace(
        identificador=payload.get("identifier", doc.identificador),
        get_modalidade_display=lambda: payload.get("modalityLabel", doc.get_modalidade_display()),
        get_status_display=lambda: payload.get("statusLabel", doc.get_status_display()),
        get_empresa_grupo_display=lambda: payload.get("companyLabel", payload.get("company", "")),
        beneficiario=beneficiary,
        dados_formulario=payload.get("formData", {}),
    )
    rows = []
    for item in payload.get("items", []):
        line = SimpleNamespace(
            get_categoria_display=lambda item=item: item.get("categoriaLabel", item.get("categoria", "")),
            get_pagador_display=lambda item=item: item.get("pagadorLabel", item.get("pagador", "")),
            data=_snapshot_date(item.get("data")), local=item.get("local", ""),
            descricao=item.get("descricao", ""), origem=item.get("origem", ""),
            destino=item.get("destino", ""),
            tipo_documento=item.get("tipo_documento_label", item.get("tipo_documento", "")),
            numero_documento=item.get("numero_documento", ""),
            entrada_hospedagem=_snapshot_date(item.get("entrada_hospedagem")),
            saida_hospedagem=_snapshot_date(item.get("saida_hospedagem")),
            hodometro_inicial=item.get("hodometro_inicial"), hodometro_final=item.get("hodometro_final"),
            km_percorrido=item.get("km_percorrido"), condutor=item.get("condutor", ""),
            observacoes=item.get("observacoes", ""), valor_solicitado=Decimal(item["valor_solicitado"]),
        )
        rows.append({
            "item": line,
            "decision": payload.get("decisions", {}).get(str(item["id"]), {}),
            "files": item.get("files", []),
        })
    history = [SimpleNamespace(
        get_evento_display=lambda entry=entry: entry["evento"],
        evento=entry["evento"], criado_em=_snapshot_date(entry["criado_em"]),
        ator=entry.get("actor_username") or (f"Usuário {entry.get('ator_id')}" if entry.get("ator_id") else "Sistema"),
        detalhes=entry.get("detalhes", {}),
    ) for entry in payload.get("history", [])]
    return doc_proxy, rows, history


EDITABLE = (StatusSolicitacaoCorporativa.RASCUNHO, StatusSolicitacaoCorporativa.AJUSTE)


@never_cache
@login_required
@exigir_acesso_erp
@require_http_methods(["GET", "POST"])
@transaction.atomic
def corporate_review(request, pk):
    read_only = request.path.endswith("/consulta/")
    doc = get_object_or_404(
        SolicitacaoCorporativa.objects.select_for_update().prefetch_related(
            "itens", "anexos", "participantes"), pk=pk,
    )
    user = request.user
    if not _pode_acessar_solicitacao(user, doc):
        raise Http404
    if read_only and doc.status not in (StatusSolicitacaoCorporativa.APROVADO, StatusSolicitacaoCorporativa.REJEITADO):
        raise Http404
    if read_only and request.method != "GET":
        return _response_error("Consulta final é somente leitura.", 405)
    if user.pk != doc.criado_por_id and not usuario_tem_permissao(user, CodigoPermissao.FINANCEIRO_ACESSAR):
        raise PermissionDenied
    if request.method == "POST":
        try:
            body = _json_body(request)
            if body.get("version") != doc.atualizado_em.isoformat():
                return _response_error("Solicitação alterada. Reabra antes de decidir.", 409)
            doc = review.decide(doc, user, body)
        except ValueError as exc:
            return _response_error(exc)
    if request.GET.get("search"):
        term = request.GET["search"].strip()
        cities = review.Municipio.objects.filter(ativo=True, nome__istartswith=term).order_by("nome", "uf")[:20]
        return JsonResponse({"cities": list(cities.values("nome", "uf", "codigo_ibge"))})
    snapshot = None
    if read_only:
        try:
            snapshot = review.latest_final_snapshot(doc)
        except ValueError:
            return _response_error("O snapshot financeiro não passou na verificação de integridade.", 500)
    saved = snapshot.payload["decisions"] if snapshot else review.decisions(doc)
    record = _serialize(doc, user)
    if snapshot:
        payload = snapshot.payload
        record.update(
            company=payload.get("companyLabel", payload.get("company", "")),
            beneficiary=payload.get("beneficiary", {}).get("name", ""),
            data=payload.get("formData", {}),
            summary=_snapshot_summary(snapshot),
            requestedTotal=str(sum((Decimal(row["valor_solicitado"]) for row in payload["items"]), Decimal("0.00"))),
            itemCount=len(payload["items"]),
            snapshotVersion=snapshot.versao,
            snapshotChecksum=snapshot.checksum,
            team=payload.get("participants", []),
            statusLabel=payload.get("statusLabel", doc.get_status_display()),
        )
    record["history"] = []
    for event in doc.historico.select_related("ator").order_by("-pk"):
        details = event.detalhes
        decision = details.get("decisions", {}).get(details.get("item"), {})
        record["history"].append(dict(event=details.get("action", event.evento), at=event.criado_em,
                                      actor=str(event.ator or "Sistema"), note=details.get("note"),
                                      item=details.get("item"), amount=decision.get("amount")))
    attachments_by_line = {}
    for attachment in doc.anexos.all():
        attachments_by_line.setdefault(attachment.chave_formulario, []).append(attachment)
    lines = []
    policy_cache = {}
    source_lines = ([(SimpleNamespace(**row), row) for row in snapshot.payload["items"]]
                    if snapshot else [(line, None) for line in doc.itens.order_by("ordem")])
    for line, frozen in source_lines:
        line.pk = frozen["id"] if frozen else line.pk
        line.get_categoria_display = (lambda row=frozen: row.get("categoriaLabel", row.get("categoria", ""))) if frozen else line.get_categoria_display
        line.get_pagador_display = (lambda row=frozen: row.get("pagadorLabel", row.get("pagador", ""))) if frozen else line.get_pagador_display
        line.valor_solicitado = Decimal(line.valor_solicitado)
        if frozen:
            for field in ("data", "entrada_hospedagem", "saida_hospedagem"):
                setattr(line, field, _snapshot_date(getattr(line, field)))
        entry = saved.get(str(line.pk))
        city = request.GET.get("city", "") if request.GET.get("item") == str(line.pk) else ""
        if doc.status in (StatusSolicitacaoCorporativa.APROVADO, StatusSolicitacaoCorporativa.REJEITADO):
            rule = (entry or {}).get("policy")
        elif line.data:
            try:
                if entry and not city:
                    rule = entry["policy"]
                else:
                    policy_key = (doc.empresa_grupo, doc.cidade, line.categoria, line.data, city,
                                  line.entrada_hospedagem, line.saida_hospedagem)
                    if policy_key not in policy_cache:
                        policy_cache[policy_key] = review.policy(doc, line, city)
                    rule = policy_cache[policy_key]
            except ValueError:
                return _response_error("Município inválido.")
        else:
            rule = None
        lines.append(dict(id=line.pk, category=line.get_categoria_display(), date=line.data,
                          place=line.local, origin=line.origem, destination=line.destino,
                          description=line.descricao, notes=line.observacoes, payer=line.get_pagador_display(),
                          document=f"{getattr(line, 'tipo_documento_label', line.tipo_documento)} {line.numero_documento}".strip(),
                          initial=line.hodometro_inicial, final=line.hodometro_final, km=line.km_percorrido,
                          rate=line.tarifa_km_snapshot, driver=line.condutor, amount=line.valor_solicitado,
                          start=line.entrada_hospedagem, end=line.saida_hospedagem,
                          policy=rule, corporatePolicy=line.politica_snapshot,
                          nights=(line.saida_hospedagem-line.entrada_hospedagem).days if line.entrada_hospedagem and line.saida_hospedagem else None,
                           decision=entry,
                           files=([dict(name=a["nome_original"], type=a["tipo_mime"],
                                        url=reverse("relatorios:corporate_attachment_preview", args=[pk, a["id"]]))
                                   for a in snapshot.payload.get("attachments", [])
                                   if a.get("chave_formulario") == line.chave_formulario]
                                  if snapshot else [
                                      dict(name=a.nome_original, type=a.tipo_mime,
                                           url=reverse("relatorios:corporate_attachment_preview", args=[pk, a.pk]))
                                      for a in attachments_by_line.get(line.chave_formulario, [])])))
    record.update(
        lines=lines,
        actions=[] if read_only else review.actions(user, doc),
        final=read_only,
        statusLabel=record.get("statusLabel", doc.get_status_display()),
        team=record.get("team", list(doc.participantes.values_list("nome", flat=True))),
    )
    return JsonResponse(record)


@login_required
@exigir_acesso_erp
@require_GET
def corporate_final_pdf(request, pk):
    doc = _owned_request(request, pk)
    if doc.status not in (StatusSolicitacaoCorporativa.APROVADO, StatusSolicitacaoCorporativa.REJEITADO):
        raise Http404
    if not usuario_tem_permissao(request.user, CodigoPermissao.FINANCEIRO_ACESSAR, doc):
        raise PermissionDenied
    try:
        snapshot = review.latest_final_snapshot(doc)
    except ValueError:
        return _response_error("O snapshot financeiro não passou na verificação de integridade.", 500)
    if snapshot is None:
        return _response_error("O resultado final ainda não possui snapshot financeiro.", 409)
    payload = snapshot.payload
    doc_context, lines, history = _snapshot_pdf_context(doc, payload)
    html = render_to_string("relatorios/corporate_final_interno.html", {
        "doc": doc_context, "lines": lines, "history": history,
        "summary": _snapshot_summary(snapshot),
        "requested": sum((Decimal(item["valor_solicitado"]) for item in payload["items"]), Decimal("0.00")),
        "decisions": payload["decisions"],
    })
    from weasyprint import HTML
    response = FileResponse(BytesIO(HTML(string=html, base_url=request.build_absolute_uri("/")).write_pdf()),
                            content_type="application/pdf")
    response["Content-Disposition"] = f'inline; filename="{doc.identificador}-interno.pdf"'
    response["Cache-Control"] = "private, no-store, max-age=0"
    response["X-Content-Type-Options"] = "nosniff"
    return response


def _serialize(item, user=None):
    attachments = list(item.anexos.all())
    data = dict(item.dados_formulario or {})
    by_key = {}
    for attachment in attachments:
        by_key.setdefault(attachment.chave_formulario, []).append({
            "id": attachment.pk,
            "name": attachment.nome_original,
            "type": attachment.tipo_mime,
            "size": attachment.tamanho_bytes,
            "url": reverse("relatorios:corporate_attachment_preview", args=[item.pk, attachment.pk]),
            "server": True,
        })
    rows = []
    if item.origem == OrigemSolicitacaoCorporativa.DESPESAS_AVULSAS:
        categories = data.get("categories")
        if isinstance(categories, dict):
            for category_rows in categories.values():
                if isinstance(category_rows, list):
                    rows.extend(category_rows)
        else:
            lines = data.get("lines")
            rows = lines if isinstance(lines, list) else []
    else:
        lines = data.get("lines")
        rows = lines if isinstance(lines, list) else []
    for index, row in enumerate(rows):
        if not isinstance(row, dict):
            continue
        key = str(row.get("id") or row.get("key") or f"item-{index + 1}")
        row["id"] = key
        row["files"] = by_key.get(key, [])
    lines = list(item.itens.all())
    finance = user and (item.criado_por_id == user.pk or usuario_tem_permissao(user, CodigoPermissao.FINANCEIRO_ACESSAR))
    history = getattr(item, "_history_for_list", None)
    if history is None:
        history = list(item.historico.select_related("ator").order_by("-pk")[:10])
    decisions_history = getattr(item, "_decisions_history", None)
    if decisions_history is None:
        prefetched_decisions = getattr(item, "_decisions_history_list", None)
        decisions_history = prefetched_decisions[0] if prefetched_decisions else None
    if decisions_history is None:
        decisions_history = next((event for event in history if event.evento in
                                  ("conferencia", "enviada_para_conferencia")), None)
        item._decisions_history = decisions_history
    decisions = decisions_history.detalhes.get("decisions", {}) if decisions_history else {}
    snapshot = None
    if item.status in (StatusSolicitacaoCorporativa.APROVADO, StatusSolicitacaoCorporativa.REJEITADO):
        try:
            snapshot = review.latest_final_snapshot(item)
        except ValueError:
            raise ValidationError("O snapshot financeiro não passou na verificação de integridade.") from None
    frozen = snapshot.payload if snapshot else None
    requested_total = (sum((Decimal(row["valor_solicitado"]) for row in frozen["items"]), Decimal("0.00"))
                       if frozen else sum(i.valor_solicitado for i in lines))
    return {
        "company": frozen.get("companyLabel", frozen.get("company", "")) if frozen else (item.get_empresa_grupo_display() or data.get("company")),
        "editable": bool(user and item.criado_por_id == user.pk and item.status in EDITABLE
                         and usuario_tem_permissao(user, CAPACIDADE_POR_ORIGEM[item.origem])),
        "summary": (_snapshot_summary(snapshot) if snapshot else _financial_summary(item, lines, decisions)) if finance else None,
        "id": item.pk,
        "reference": str(item),
        "identifier": item.identificador,
        "origin": item.origem,
        "modality": frozen.get("modality", item.modalidade) if frozen else item.modalidade,
        "modalityLabel": frozen.get("modalityLabel", item.get_modalidade_display()) if frozen else item.get_modalidade_display(),
        "status": item.status,
        "updatedAt": item.atualizado_em.isoformat(),
        "submittedAt": item.enviado_em.isoformat() if item.enviado_em else None,
        "createdAt": item.criado_em.isoformat(),
        "updatedAt": item.atualizado_em.isoformat(),
        "creator": item.criado_por.get_username(),
        "beneficiary": frozen.get("beneficiary", {}).get("name", "") if frozen else (item.beneficiario.nome if item.beneficiario_id else ""),
        "itemCount": len(frozen["items"]) if frozen else len(lines),
        "requestedTotal": str(requested_total),
        "history": [{
            "event": entry.evento,
            "at": entry.criado_em.isoformat(),
            "actor": entry.ator.get_username() if entry.ator_id else "Sistema",
            "details": {k: v for k, v in entry.detalhes.items() if k != "decisions"} if finance else {},
        } for entry in history[:10]],
        "data": frozen.get("formData", data) if frozen else data,
        "snapshotVersion": snapshot.versao if snapshot else None,
        "snapshotChecksum": snapshot.checksum if snapshot else None,
        "schemaVersion": 1,
    }


def _prefetch_corporate_list_rows(rows):
    prefetch_related_objects(
        rows, "itens", "anexos",
        Prefetch("snapshots_financeiros", queryset=SnapshotFinanceiroCorporativo.objects
                 .prefetch_related("anexos").order_by("-versao")[:1],
                 to_attr="_final_snapshot_list"),
        Prefetch("historico", queryset=HistoricoSolicitacaoCorporativa.objects
                 .select_related("ator").order_by("-pk")[:10], to_attr="_history_for_list"),
        Prefetch("historico", queryset=HistoricoSolicitacaoCorporativa.objects
                 .filter(evento__in=["conferencia", "enviada_para_conferencia"])
                 .order_by("-pk")[:1], to_attr="_decisions_history_list"),
    )


@login_required
@exigir_acesso_erp
@require_GET
def corporate_catalog(request):
    try:
        origem = _origem(request.GET.get("origem"))
        _exigir_capacidade(request.user, origem)
    except (SolicitacaoCorporativaError, PermissionDenied) as exc:
        if isinstance(exc, PermissionDenied):
            raise
        return _response_error(exc, 400)
    return JsonResponse({
        "ok": True,
        "origin": origem,
        "companies": [{"value": code, "label": label} for code, label in EmpresaGrupo.choices],
        "technicians": list(
            Tecnico.objects.filter(ativo=True).order_by("nome").values("id", "nome")
        ),
        "kmReimbursementRate": str(valor_km_reembolso_tecnico()),
        "attachmentLimits": {
            "perFileBytes": int(getattr(settings, "ANEXO_MAX_UPLOAD_MB", 10)) * 1024 * 1024,
            "totalBytes": int(getattr(settings, "RELATORIO_ANEXOS_MAX_TOTAL_MB", 1024)) * 1024 * 1024,
        },
    })


@login_required
@exigir_acesso_erp
@require_http_methods(["GET", "POST"])
def corporate_requests(request):
    if request.method == "GET":
        origem = request.GET.get("origem")
        if origem:
            try:
                origem = _origem(origem)
            except SolicitacaoCorporativaError as exc:
                return _response_error(exc, field=exc.field)
        qs = SolicitacaoCorporativa.objects.select_related("criado_por", "beneficiario").all()
        if not usuario_tem_permissao(request.user, CodigoPermissao.FINANCEIRO_ACESSAR):
            qs = qs.filter(criado_por=request.user)
        if origem:
            qs = qs.filter(origem=origem)
        modalidade = request.GET.get("modalidade", "").strip()
        if modalidade:
            if modalidade not in ModalidadeSolicitacaoCorporativa.values:
                return _response_error("Modalidade inválida.", field="modalidade")
            qs = qs.filter(modalidade=modalidade)
        status = request.GET.get("status", "").strip()
        if status:
            if status not in StatusSolicitacaoCorporativa.values:
                return _response_error("Status inválido.", field="status")
            qs = qs.filter(status=status)
        start = request.GET.get("inicio", "").strip()
        end = request.GET.get("fim", "").strip()
        try:
            from datetime import date
            start_date = date.fromisoformat(start) if start else None
            end_date = date.fromisoformat(end) if end else None
        except ValueError:
            return _response_error("Informe um intervalo de datas válido.", field="periodo")
        if start_date:
            from django.db.models import Q
            qs = qs.filter(Q(periodo_fim__gte=start_date) | Q(periodo_fim__isnull=True, criado_em__date__gte=start_date))
        if end_date:
            from django.db.models import Q
            qs = qs.filter(Q(periodo_inicio__lte=end_date) | Q(periodo_inicio__isnull=True, criado_em__date__lte=end_date))
        colaborador = request.GET.get("colaborador", "").strip()
        if colaborador:
            from django.db.models import Q
            qs = qs.filter(Q(beneficiario__nome__icontains=colaborador) | Q(criado_por__username__icontains=colaborador) | Q(criado_por__first_name__icontains=colaborador) | Q(criado_por__last_name__icontains=colaborador))
        termo = request.GET.get("q", "").strip()
        if termo:
            from django.db.models import Q
            qs = qs.filter(Q(identificador__icontains=termo) | Q(beneficiario__nome__icontains=termo) |
                           Q(criado_por__username__icontains=termo) | Q(criado_por__first_name__icontains=termo) |
                           Q(criado_por__last_name__icontains=termo))
        try:
            page_size = min(100, max(1, int(request.GET.get("page_size", "25"))))
            page_number = max(1, int(request.GET.get("page", "1")))
        except (TypeError, ValueError):
            return _response_error("Página inválida.", field="page")
        with snapshot_overrides_para_consulta(request.user):
            explicit_view_denial = PermissaoUsuarioOverride.objects.filter(
                usuario=request.user, codigo=CodigoPermissao.RELATORIOS_VISUALIZAR,
                estado=EstadoPermissaoUsuario.NEGAR).exists()
            can_list_all = (not explicit_view_denial and usuario_tem_permissao(
                request.user, CodigoPermissao.RELATORIOS_VISUALIZAR_ALHEIOS))
            ordered = qs.order_by("-atualizado_em", "-pk")
            if can_list_all:
                grouped = dict(qs.values("status").annotate(amount=Count("pk"))
                               .values_list("status", "amount"))
                total = sum(grouped.values())
                counts = {value: grouped.get(value, 0) for value, _ in StatusSolicitacaoCorporativa.choices}
                paginator = Paginator(ordered, page_size)
                page = paginator.get_page(page_number)
                page_rows = page.object_list.prefetch_related(
                    "itens", "anexos",
                    Prefetch("snapshots_financeiros", queryset=SnapshotFinanceiroCorporativo.objects.order_by("-versao")[:1],
                             to_attr="_final_snapshot_list"),
                    Prefetch("historico", queryset=HistoricoSolicitacaoCorporativa.objects
                             .select_related("ator").order_by("-pk")[:10], to_attr="_history_for_list"),
                    Prefetch("historico", queryset=HistoricoSolicitacaoCorporativa.objects
                             .filter(evento__in=["conferencia", "enviada_para_conferencia"])
                             .order_by("-pk")[:1], to_attr="_decisions_history_list"),
                )
                items = [_serialize(item, request.user) for item in page_rows]
            else:
                # Para vínculos individuais e regras legadas, conservar a decisão
                # exata do avaliador e paginar somente após o escopo ficar autorizado.
                visible = [item for item in ordered if _pode_acessar_solicitacao(request.user, item)]
                total = len(visible)
                counts = {value: 0 for value, _ in StatusSolicitacaoCorporativa.choices}
                for item in visible:
                    counts[item.status] = counts.get(item.status, 0) + 1
                paginator = Paginator(visible, page_size)
                page = paginator.get_page(page_number)
                _prefetch_corporate_list_rows(page.object_list)
                items = [_serialize(item, request.user) for item in page.object_list]
            return JsonResponse({"ok": True, "schemaVersion": 1, "items": items,
                                 "total": total, "statusCounts": counts,
                                 "page": page.number, "pageSize": page_size,
                                 "pages": paginator.num_pages,
                                 "hasPrevious": page.has_previous(), "hasNext": page.has_next()})

    try:
        data = _json_body(request)
        origem = _origem(data.get("origem"))
        _exigir_capacidade(request.user, origem)
        modalidade = data.get("modalidade")
        if origem == OrigemSolicitacaoCorporativa.CLIENTES_PARCEIROS:
            modalidade = ModalidadeSolicitacaoCorporativa.CLIENTES_PARCEIROS
        if modalidade not in ModalidadeSolicitacaoCorporativa.values:
            raise SolicitacaoCorporativaError("Selecione uma modalidade válida.", field="modalidade")
        if origem == OrigemSolicitacaoCorporativa.DESPESAS_AVULSAS and modalidade not in MODALIDADES_AVULSAS:
            raise SolicitacaoCorporativaError("Modalidade incompatível com despesas avulsas.", field="modalidade")
        payload = data.get("data", {})
        if not isinstance(payload, dict):
            raise SolicitacaoCorporativaError("Dados do formulário inválidos.")
        item = criar_solicitacao_corporativa(origem=origem, modalidade=modalidade,
                                             criado_por=request.user, dados_formulario=payload)
        return JsonResponse(_serialize(item), status=201)
    except SolicitacaoCorporativaError as exc:
        return _response_error(exc, field=exc.field)


@login_required
@exigir_acesso_erp
@require_http_methods(["GET", "PUT", "PATCH"])
def corporate_request_detail(request, pk):
    item = _owned_request(request, pk)
    if request.method == "GET":
        return JsonResponse({"ok": True, **_serialize(item, request.user)})
    if item.criado_por_id != request.user.pk:
        raise PermissionDenied("Somente o criador pode editar esta solicitação.")
    if item.status not in EDITABLE:
        return _response_error("A solicitação não está em estado editável.", 409)
    _exigir_capacidade(request.user, item.origem)
    try:
        data = _json_body(request)
        payload = data.get("data")
        if not isinstance(payload, dict):
            raise SolicitacaoCorporativaError("Dados do formulário inválidos.")
    except SolicitacaoCorporativaError as exc:
        return _response_error(exc, field=exc.field)
    try:
        item = atualizar_rascunho(item, payload, ator=request.user)
    except (SolicitacaoCorporativaError, ValidationError) as exc:
        return _response_error(" ".join(exc.messages) if isinstance(exc, ValidationError) else exc,
                               field=getattr(exc, "field", ""))
    return JsonResponse({"ok": True, **_serialize(item)})


@login_required
@exigir_acesso_erp
@require_POST
def corporate_request_submit(request, pk):
    item = get_object_or_404(SolicitacaoCorporativa, pk=pk, criado_por=request.user)
    _exigir_capacidade(request.user, item.origem)
    if not usuario_pode_enviar_relatorio(request.user, item):
        raise PermissionDenied("Você não tem permissão para enviar esta solicitação.")
    try:
        item = enviar_para_conferencia(item, ator=request.user)
    except SolicitacaoCorporativaError as exc:
        return _response_error(exc, field=exc.field)
    except ValidationError as exc:
        return _response_error(" ".join(exc.messages))
    return JsonResponse({"ok": True, **_serialize(item)})


@login_required
@exigir_acesso_erp
@require_POST
@transaction.atomic
def corporate_attachment_upload(request, pk):
    item = get_object_or_404(SolicitacaoCorporativa.objects.select_for_update(), pk=pk, criado_por=request.user)
    _exigir_capacidade(request.user, item.origem)
    if item.status not in EDITABLE:
        return _response_error("Não é possível alterar anexos após o envio.", 409)
    if item.modalidade == ModalidadeSolicitacaoCorporativa.QUILOMETRAGEM:
        return _response_error("Comprovantes não são permitidos em solicitações de quilometragem.", 400)
    uploaded = request.FILES.get("file")
    key = str(request.POST.get("key") or "").strip()[:80]
    if not uploaded or not key:
        return _response_error("Selecione o arquivo e informe o lançamento relacionado.")
    payload = item.dados_formulario or {}
    if item.origem == OrigemSolicitacaoCorporativa.DESPESAS_AVULSAS:
        categories = payload.get("categories")
        rows = [line for group in categories.values() for line in (group or [])] if isinstance(categories, dict) else payload.get("lines", [])
    else:
        rows = payload.get("lines") or []
    valid_keys = {
        str(line.get("id") or line.get("key") or f"item-{index + 1}")
        for index, line in enumerate(rows)
        if isinstance(line, dict)
    }
    if key not in valid_keys:
        return _response_error("O anexo não corresponde a um lançamento deste rascunho.")
    try:
        validar_anexo_upload(uploaded)
    except ValidationError as exc:
        return _response_error(" ".join(exc.messages))
    max_file = int(getattr(settings, "ANEXO_MAX_UPLOAD_MB", 10)) * 1024 * 1024
    if uploaded.size > max_file:
        return _response_error(f"O limite por arquivo é {max_file // (1024 * 1024)} MB.")
    total_limit = int(getattr(settings, "RELATORIO_ANEXOS_MAX_TOTAL_MB", 1024)) * 1024 * 1024
    current_size = sum(item.anexos.values_list("tamanho_bytes", flat=True))
    if current_size + uploaded.size > total_limit:
        return _response_error("O limite conjunto de anexos da solicitação foi excedido.")
    digest = sha256_arquivo(uploaded)
    existing = item.anexos.filter(chave_formulario=key, sha256=digest).first()
    if existing:
        return JsonResponse({"ok": True, "attachment": {
            "id": existing.pk, "name": existing.nome_original, "type": existing.tipo_mime,
            "size": existing.tamanho_bytes,
            "url": reverse("relatorios:corporate_attachment_preview", args=[pk, existing.pk]),
            "server": True,
        }})
    attachment = AnexoSolicitacaoCorporativa(
        solicitacao=item,
        chave_formulario=key,
        nome_original=Path(uploaded.name).name[:255],
        tipo_mime=obter_tipo_mime_anexo(uploaded),
        tamanho_bytes=uploaded.size,
        sha256=digest,
        enviado_por=request.user,
    )
    attachment.arquivo = uploaded
    try:
        attachment.full_clean()
    except ValidationError as exc:
        return _response_error(" ".join(exc.messages))
    attachment.save()
    HistoricoSolicitacaoCorporativa.objects.create(
        solicitacao=item, ator=request.user, evento="anexo_adicionado",
        detalhes={"nome": attachment.nome_original, "tamanho_bytes": attachment.tamanho_bytes},
    )
    return JsonResponse({"ok": True, "attachment": {
        "id": attachment.pk, "name": attachment.nome_original, "type": attachment.tipo_mime,
        "size": attachment.tamanho_bytes,
        "url": reverse("relatorios:corporate_attachment_preview", args=[pk, attachment.pk]),
        "server": True,
    }}, status=201)


@login_required
@exigir_acesso_erp
@require_http_methods(["DELETE"])
@transaction.atomic
def corporate_attachment_delete(request, pk, attachment_pk):
    item = get_object_or_404(SolicitacaoCorporativa.objects.select_for_update(), pk=pk, criado_por=request.user)
    _exigir_capacidade(request.user, item.origem)
    if item.status not in EDITABLE:
        return _response_error("Não é possível alterar anexos após o envio.", 409)
    attachment = get_object_or_404(AnexoSolicitacaoCorporativa, pk=attachment_pk, solicitacao=item)
    if attachment.snapshots_financeiros.exists():
        return _response_error(
            "Este comprovante pertence a uma decisão financeira final e foi preservado no histórico.", 409
        )
    if attachment.arquivo:
        attachment.arquivo.delete(save=False)
    HistoricoSolicitacaoCorporativa.objects.create(
        solicitacao=item, ator=request.user, evento="anexo_removido",
        detalhes={"nome": attachment.nome_original, "tamanho_bytes": attachment.tamanho_bytes},
    )
    attachment.delete()
    return JsonResponse({"ok": True})


@login_required
@exigir_acesso_erp
@require_GET
def corporate_attachment_preview(request, pk, attachment_pk):
    item = _owned_request(request, pk)
    attachment = get_object_or_404(AnexoSolicitacaoCorporativa, pk=attachment_pk, solicitacao=item)
    response = FileResponse(attachment.arquivo.open("rb"), content_type=attachment.tipo_mime or "application/octet-stream")
    response["Content-Disposition"] = content_disposition_header(
        False, attachment.nome_original
    )
    response["X-Content-Type-Options"] = "nosniff"
    return response

"""Operational read model and RV actions for the integrated workspace."""
import json
import re
import uuid
from dataclasses import asdict
from datetime import date

from django.contrib.auth import get_user_model
from django.contrib.auth.decorators import login_required
from django.core.exceptions import PermissionDenied
from django.core.paginator import Paginator
from django.db import transaction
from django.db.models import Q
from django.http import JsonResponse
from django.shortcuts import get_object_or_404
from django.urls import reverse
from django.views.decorators.cache import never_cache
from django.views.decorators.http import require_GET, require_POST, require_http_methods

from relatorios.models import AnexoRelatorio, CidadeInternacional, Cliente, Municipio, RelatorioAutoSave, RelatorioTecnico, StatusRelatorio, Tecnico
from relatorios.services.autorizacao_service import (
    exigir_acesso_erp,
    queryset_relatorios_visiveis,
    usuario_pode_duplicar_relatorio,
    usuario_pode_criar_relatorio,
    usuario_pode_editar_relatorio,
    usuario_pode_excluir_rascunho,
    usuario_pode_gerar_pdf_cliente,
    usuario_pode_gerar_pdf_interno,
    usuario_pode_reabrir_relatorio,
    usuario_pode_ver_dados_financeiros_relatorio,
)
from relatorios.services.permissoes_service import snapshot_overrides_para_consulta
from relatorios.services.consulta_relatorio_service import montar_consulta_relatorio
from relatorios.services.km_financeiro_service import valor_km_reembolso_tecnico

from .dashboard_rows import cents
from .consultation_payload import build_consultation_payload


def reports_for(user):
    return queryset_relatorios_visiveis(user, RelatorioTecnico.objects.select_related(
        "cliente", "tecnico_responsavel", "tecnico_reembolso", "snapshot_financeiro",
    ))


FILTERS = {
    "tech": ("tecnico_responsavel__nome", None),
    "client": ("cliente__nome", None),
    "status": ("status", StatusRelatorio.choices),
    "company": ("empresa_grupo", RelatorioTecnico._meta.get_field("empresa_grupo").choices),
    "type": ("tipo_relatorio", RelatorioTecnico._meta.get_field("tipo_relatorio").choices),
    "refund": ("tipo_reembolso", RelatorioTecnico._meta.get_field("tipo_reembolso").choices),
    "beneficiary": ("tecnico_reembolso__nome", None),
}


def filter_options(qs):
    result = {}
    for key, (field, choices) in FILTERS.items():
        if choices:
            result[key] = [label for _, label in choices]
        else:
            values = qs.order_by().values_list(field, flat=True)
            if key == "client":
                linked = qs.order_by().values_list("clientes_vinculados__cliente__nome", flat=True)
                values = values.union(linked)
            result[key] = sorted(set(filter(None, values)))
    return result


def serialize_report(rv, user):
    finance = usuario_pode_ver_dados_financeiros_relatorio(user, rv)
    snap = getattr(rv, "snapshot_financeiro", None) if rv.status in {
        StatusRelatorio.APROVADO, StatusRelatorio.REJEITADO,
    } else None
    record = {
        "id": rv.pk, "identifier": rv.identificador, "date": rv.data_inicio,
        "end": rv.data_fim, "client": rv.cliente.nome,
        "clients": [client.nome for client in rv.clientes_exibicao()],
        "cities": [str(city) for city in rv.cidades_exibicao()],
        "tech": rv.tecnico_responsavel.nome,
        "team": [tech.nome for tech in rv.tecnicos_exibicao()],
        "beneficiary": rv.tecnico_reembolso.nome if rv.tecnico_reembolso_id else "",
        "company": rv.get_empresa_grupo_display(), "type": rv.get_tipo_relatorio_display(),
        "refund": rv.get_tipo_reembolso_display(), "status": rv.get_status_display(),
        "km": float(rv.total_km_percorrido),
        "actions": {
            "edit": usuario_pode_editar_relatorio(user, rv) and edit_supported(rv),
            "duplicate": rv.status != StatusRelatorio.AJUSTE and usuario_pode_duplicar_relatorio(user, rv),
            "delete": usuario_pode_excluir_rascunho(user, rv),
        },
    }
    if finance:
        record["total"] = cents(snap.total_solicitado if snap else rv.total_solicitado)
    return record


@never_cache
@require_GET
@login_required
@exigir_acesso_erp
def travel_list(request):
    with snapshot_overrides_para_consulta(request.user):
        return _travel_list(request)


@never_cache
@require_GET
@login_required
@exigir_acesso_erp
def travel_detail(request, pk):
    with snapshot_overrides_para_consulta(request.user):
        return _travel_detail(request, pk)


@never_cache
@require_GET
@login_required
@exigir_acesso_erp
def travel_consultation(request, pk):
    with snapshot_overrides_para_consulta(request.user):
        rv = get_object_or_404(reports_for(request.user).prefetch_related(
            "anexos", "despesas__anexos", "despesas__rateios__cliente",
            "trechos__rateios__cliente", "historicos__usuario",
        ), pk=pk)
        if not usuario_pode_ver_dados_financeiros_relatorio(request.user, rv):
            raise PermissionDenied
        payload = build_consultation_payload(rv)
        if payload is None:
            return JsonResponse({"error": "O relatório ainda não foi finalizado."}, status=409)
        payload["data"]["documents"] = _document_links(request.user, rv)
        payload["data"]["reopen"] = usuario_pode_reabrir_relatorio(request.user, rv)
        return JsonResponse(payload)


def _document_links(user, rv):
    pk = rv.pk
    documents = []
    if usuario_pode_gerar_pdf_interno(user, rv):
        documents.append({"label": "PDF interno", "url": reverse("relatorios:relatorio_pdf_interno", args=[pk])})
    if rv.status == StatusRelatorio.APROVADO and usuario_pode_gerar_pdf_cliente(user, rv):
        documents.append({"label": "ZIP de clientes", "url": reverse("relatorios:relatorio_clientes_pdf", args=[pk])})
        documents.extend({
            "label": f"PDF · {client.nome}",
            "url": reverse("relatorios:relatorio_cliente_pdf", args=[pk, client.pk]),
        } for client in rv.clientes_exibicao())
    return documents


def _travel_detail(request, pk):
    rv = get_object_or_404(reports_for(request.user), pk=pk)
    record = serialize_report(rv, request.user)
    documents = _document_links(request.user, rv)
    if not usuario_pode_ver_dados_financeiros_relatorio(request.user, rv):
        return JsonResponse({"record": record, "documents": documents, "items": []})
    final = None
    if rv.status in {StatusRelatorio.APROVADO, StatusRelatorio.REJEITADO}:
        if request.GET.get("operational") == "1":
            return JsonResponse({"record": record, "documents": documents, "items": []})
        consultation = montar_consulta_relatorio(rv)
        final = {
            "source": "snapshot" if consultation["usa_snapshot"] else "legacy",
            "reopen": usuario_pode_reabrir_relatorio(request.user, rv),
            "finalizedAt": consultation["finalizado_em"],
            "approved": cents(consultation["totais"].total_aprovado),
            "removed": cents(consultation["totais"].diferenca_removida),
            "kmReimbursement": cents(consultation["totais"].valor_km_ressarcir),
            "kmClientCharge": cents(consultation["totais"].valor_km_cobrar_cliente),
            "beneficiaryBalance": cents(consultation["totais"].saldo_aprovado),
            "advance": cents(consultation["totais"].valor_adiantamento),
            "ledger": [asdict(item) for item in consultation["itens"]],
            "routes": consultation["mapa_trechos"],
            "history": [{"title": row.acao, "text": row.descricao, "date": row.data_hora_display,
                         "author": row.usuario_nome} for row in consultation["historicos"]],
            "notes": consultation["observacoes"],
            "expenses": [{
                "description": row.descricao, "category": row.tipo, "date": row.data,
                "requested": cents(row.valor_solicitado), "approved": cents(row.valor_aprovado),
                "status": row.status, "reason": row.motivo, "policy": row.politica_localidade,
            } for row in consultation["despesas_internas"]],
            "legs": [{
                "origin": row.origem, "destination": row.destino, "date": row.data, "km": row.km,
                "requested": cents(row.valor_solicitado), "approved": cents(row.valor_aprovado),
                "status": row.status, "reason": row.motivo,
            } for row in consultation["trechos_internos"]],
            "internalKm": consultation["km_excedente"].km_total,
        }
    items = []
    for expense in rv.despesas.prefetch_related("anexos"):
        files = []
        for attachment in expense.anexos.all():
            args = {"pk": attachment.pk}
            files.append({"name": attachment.nome_original,
                          "preview": reverse("relatorios:anexo_preview", kwargs=args),
                          "download": reverse("relatorios:anexo_baixar", kwargs=args)})
        if not files and expense.comprovante:
            args = {"pk": expense.pk}
            files.append({"name": "Comprovante",
                          "preview": reverse("relatorios:despesa_comprovante_preview", kwargs=args),
                          "download": reverse("relatorios:despesa_comprovante_baixar", kwargs=args)})
        items.append({"description": expense.descricao, "date": expense.data,
                      "total": cents(expense.valor), "files": files})
    return JsonResponse({"record": record, "documents": documents, "items": items, "final": final})


def _travel_list(request):
    qs = reports_for(request.user)
    params = request.GET
    options = filter_options(qs) if params.get("options") == "1" else None
    for key, (field, choices) in FILTERS.items():
        value = params.get(key, "").strip()
        if value:
            if choices:
                value = next((code for code, label in choices if label == value), value)
            criterion = Q(**{field: value})
            if key == "client":
                criterion |= Q(clientes_vinculados__cliente__nome=value)
            qs = qs.filter(criterion)
    try:
        for key, lookup in (("start", "data_inicio__gte"), ("end", "data_fim__lte")):
            if params.get(key):
                qs = qs.filter(**{lookup: date.fromisoformat(params[key])})
    except ValueError:
        return JsonResponse({"error": "Data inválida."}, status=400)
    query = params.get("query", "").strip()[:160]
    if query:
        number = re.sub(r"^RV[-\s]*0*", "", query, flags=re.IGNORECASE) or query
        qs = qs.filter(
            Q(numero__icontains=number) | Q(cliente__nome__icontains=query)
            | Q(clientes_vinculados__cliente__nome__icontains=query)
            | Q(tecnico_responsavel__nome__icontains=query)
            | Q(cidade_atendimento__icontains=query)
            | Q(cidades_atendimento__cidade__icontains=query)
            | Q(cidades_atendimento__cidade_internacional__nome__icontains=query)
        )
    order = {"number-asc": "numero", "number-desc": "-numero", "date": "-data_inicio"}
    qs = qs.distinct().order_by(order.get(params.get("sort"), "-criado_em"), "-pk")
    page = Paginator(qs.prefetch_related("clientes_vinculados__cliente",
        "cidades_atendimento__municipio", "cidades_atendimento__cidade_internacional__pais",
        "cidades_atendimento__cidade_internacional__divisao", "equipe__tecnico", "despesas", "trechos"), 15
    ).get_page(params.get("page"))
    payload = {"records": [serialize_report(rv, request.user) for rv in page],
               "count": page.paginator.count, "page": page.number}
    if options is not None:
        payload["options"] = options
    return JsonResponse(payload)


@never_cache
@require_POST
@login_required
@exigir_acesso_erp
def travel_action(request, pk, action):
    from relatorios.views import _duplicar_relatorio

    with transaction.atomic():
        report = get_object_or_404(
            queryset_relatorios_visiveis(request.user, RelatorioTecnico.objects.all())
            .filter(pk=pk).select_for_update(),
        )
        if action == "duplicate":
            if report.status == StatusRelatorio.AJUSTE or not usuario_pode_duplicar_relatorio(request.user, report):
                raise PermissionDenied
            duplicate = _duplicar_relatorio(report, request.user)
            return JsonResponse({"identifier": duplicate.identificador, "id": duplicate.pk}, status=201)
        if action == "delete":
            if report.status != StatusRelatorio.RASCUNHO or not usuario_pode_excluir_rascunho(request.user, report):
                raise PermissionDenied
            report.delete()
            return JsonResponse({"deleted": pk})
    return JsonResponse({"error": "Ação inexistente."}, status=404)


@never_cache
@require_GET
@login_required
@exigir_acesso_erp
def travel_catalog(request):
    pk = request.GET.get("report")
    if pk and not pk.isdecimal():
        return JsonResponse({"error": "Identificador inválido."}, status=400)
    permitted = (usuario_pode_editar_relatorio(request.user, get_object_or_404(reports_for(request.user), pk=pk))
                 if pk else usuario_pode_criar_relatorio(request.user))
    if not permitted:
        raise PermissionDenied
    client_ids = []
    technician_ids = []
    if pk:
        rv = get_object_or_404(reports_for(request.user), pk=pk)
        client_ids = [client.pk for client in rv.clientes_exibicao()]
        technician_ids = [tech.pk for tech in rv.tecnicos_exibicao()]
    return JsonResponse({
        "kmRate": str(valor_km_reembolso_tecnico()),
        "clients": list(
            Cliente.objects.filter(
                Q(ativo=True, unificado_com__isnull=True) | Q(pk__in=client_ids)
            ).order_by("nome").values("id", "nome")
        ),
        "technicians": list(Tecnico.objects.filter(Q(ativo=True) | Q(pk__in=technician_ids)).order_by("nome").values("id", "nome")),
        "municipalities": list(Municipio.objects.filter(ativo=True).values(
            "id", "nome", "uf", "tipo_localidade_padrao")),
    })


@never_cache
@require_POST
@login_required
@exigir_acesso_erp
def travel_create(request, pk=None):
    from relatorios.views import relatorio_form_view
    from relatorios.services.clientes_relatorio_service import resolver_cliente_empresa_grupo

    if pk is None and not usuario_pode_criar_relatorio(request.user):
        raise PermissionDenied
    try:
        key = "rv-v2-receipt-" + uuid.UUID(request.POST.get("request_id", "")).hex
    except ValueError:
        return JsonResponse({"error": "Identificador de gravação inválido."}, status=400)
    # Serialize retries for this creator. The receipt commits with the report.
    with transaction.atomic():
        get_user_model().objects.select_for_update().get(pk=request.user.pk)
        receipt = RelatorioAutoSave.objects.filter(usuario=request.user, chave=key).first()
        if receipt:
            return JsonResponse(receipt.payload)
        if pk is not None:
            current = get_object_or_404(queryset_relatorios_visiveis(
                request.user, RelatorioTecnico.objects.select_for_update()), pk=pk)
            if not usuario_pode_editar_relatorio(request.user, current):
                raise PermissionDenied
            if request.POST.get("revision") != current.atualizado_em.isoformat():
                return JsonResponse({"error": "Este relatório mudou. Reabra antes de salvar."}, status=409)
            if not edit_supported(current):
                return JsonResponse({"error": "Este relatório contém dados ainda não editáveis no RV-v2."}, status=409)
        if request.POST.get("tipo_reembolso") == "nao_reembolsavel":
            company = resolver_cliente_empresa_grupo(request.POST.get("empresa_grupo"))
            if company:
                request.POST = request.POST.copy()
                request.POST["clientes_relatorio"] = str(company.pk)
                request.POST[f"motivo_cliente_{company.pk}"] = request.POST.get("motivo", "")
        international = {
            field: int(value) for field, value in request.POST.items()
            if re.fullmatch(r"cidades-\d+-cidade_internacional", field) and value.isdecimal() and len(value) < 12
        }
        if international:
            request.POST = request.POST.copy()
            places = CidadeInternacional.objects.filter(ativo=True).in_bulk(international.values())
            for field, city_id in international.items():
                city = places.get(city_id)
                if city:
                    prefix = field.removesuffix("cidade_internacional")
                    request.POST[prefix+"pais_iso"] = city.pais_id
                    request.POST[prefix+"divisao_internacional"] = str(city.divisao_id or "")
        response = relatorio_form_view(request, pk=pk)
        if response.status_code == 302:
            match = re.search(r"/relatorios/(\d+)/$", response.url)
            if match:
                report = get_object_or_404(reports_for(request.user), pk=int(match[1]))
                payload = {"id": report.pk, "identifier": report.identificador, "status": report.get_status_display()}
                RelatorioAutoSave.objects.create(usuario=request.user, chave=key, relatorio=report, payload=payload)
                RelatorioAutoSave.objects.filter(usuario=request.user, chave=autosave_key(pk)).delete()
                return JsonResponse(payload, status=201)
        if response.headers.get("Content-Type", "").startswith("application/json"):
            return response
        return JsonResponse({"error": "O ERP não confirmou a gravação."}, status=422)


def edit_supported(rv):
    return not (
        not rv.cidades_atendimento.exists()
        and not (rv.municipio_atendimento_id or rv.cidade_internacional_atendimento_id)
        and bool(rv.cidade_atendimento)
    )


def _expensed_files(expense):
    files = [{
        "id": f"server-{file.pk}", "key": f"server-{file.pk}", "name": file.nome_original,
        "type": file.tipo_mime, "size": file.tamanho_bytes or 0,
        "preview": reverse("relatorios:anexo_preview", args=[file.pk]),
        "download": reverse("relatorios:anexo_baixar", args=[file.pk]),
        "remove": reverse("lab_travel_remove_file", args=[expense.relatorio_id, file.pk]),
    } for file in expense.anexos.all()]
    if expense.comprovante and not any(file.arquivo.name == expense.comprovante.name for file in expense.anexos.all()):
        key = f"legacy-{expense.pk}"
        files.append({
            "id": key, "key": key, "name": expense.comprovante.name.rsplit("/", 1)[-1], "size": 0,
            "preview": reverse("relatorios:despesa_comprovante_preview", args=[expense.pk]),
            "download": reverse("relatorios:despesa_comprovante_baixar", args=[expense.pk]),
            "remove": reverse("relatorios:despesa_comprovante_remover", args=[expense.pk]),
        })
    return files


@never_cache
@require_POST
@login_required
@exigir_acesso_erp
@transaction.atomic
def travel_remove_file(request, pk, file_pk):
    from relatorios.views import anexo_remover_view

    report = get_object_or_404(reports_for(request.user).select_for_update(of=("self",)), pk=pk)
    if not usuario_pode_editar_relatorio(request.user, report):
        raise PermissionDenied
    file = get_object_or_404(AnexoRelatorio, pk=file_pk, relatorio=report, despesa__isnull=False)
    if file.arquivo:
        report.despesas.filter(pk=file.despesa_id, comprovante=file.arquivo.name).update(comprovante=None)
    return anexo_remover_view(request, file.pk)


def autosave_key(pk):
    return f"rv-v2-draft-{pk or 'new'}"


@never_cache
@require_GET
@login_required
@exigir_acesso_erp
def travel_localities(request):
    from relatorios.models import normalizar_texto_busca

    query = normalizar_texto_busca(request.GET.get("q", "").strip()[:100])
    if len(query) < 3:
        return JsonResponse({"cities": []})
    cities = CidadeInternacional.objects.filter(
        ativo=True, pais__ativo=True, nome_normalizado__icontains=query,
    ).select_related("pais", "divisao").order_by("nome", "pk")[:30]
    return JsonResponse({"cities": [{"id": c.pk, "name": c.nome, "label": str(c)} for c in cities]})


@never_cache
@require_http_methods(["GET", "POST"])
@login_required
@exigir_acesso_erp
def travel_autosave(request, pk=None):
    key = autosave_key(pk)
    with transaction.atomic():
        get_user_model().objects.select_for_update().get(pk=request.user.pk)
        rv = get_object_or_404(reports_for(request.user), pk=pk) if pk else None
        if rv:
            if not usuario_pode_editar_relatorio(request.user, rv) or not edit_supported(rv):
                raise PermissionDenied
        elif not usuario_pode_criar_relatorio(request.user):
            raise PermissionDenied
        current = RelatorioAutoSave.objects.filter(usuario=request.user, chave=key).first()
        revision = current.atualizado_em.isoformat() if current else ""
        source_revision = rv.atualizado_em.isoformat() if rv else ""
        if request.method == "GET":
            payload = current.payload if current and current.payload.get("source") == source_revision else None
            return JsonResponse({"revision": revision, "draft": payload})
        if len(request.body) > 500_000:
            return JsonResponse({"error": "Rascunho acima do limite de autosave."}, status=413)
        try:
            payload = json.loads(request.body)
            if not isinstance(payload, dict) or not isinstance(payload.get("draft"), dict):
                raise ValueError
        except ValueError:
            return JsonResponse({"error": "Rascunho inválido."}, status=400)
        if payload.get("revision") != revision or payload.get("source") != source_revision:
            return JsonResponse({"error": "O rascunho mudou em outra sessão. Reabra antes de salvar."}, status=409)
        current, _ = RelatorioAutoSave.objects.update_or_create(usuario=request.user, chave=key, defaults={
            "relatorio": rv, "payload": {"draft": payload["draft"], "source": source_revision},
        })
        return JsonResponse({"revision": current.atualizado_em.isoformat()})


@never_cache
@require_GET
@login_required
@exigir_acesso_erp
def travel_edit_data(request, pk):
    from relatorios.services.clientes_relatorio_service import obter_motivos_clientes_relatorio

    rv = get_object_or_404(reports_for(request.user), pk=pk)
    if not usuario_pode_editar_relatorio(request.user, rv):
        raise PermissionDenied
    def item(obj, fields):
        return {key: getattr(obj, key) for key in fields.split()}

    expenses = list(rv.despesas.prefetch_related("anexos").order_by("pk"))
    legs = list(rv.trechos.order_by("pk"))
    cities = list(rv.cidades_atendimento.order_by("pk"))
    # Preserve evidence and unsupported fields rather than silently rewriting them.
    if not edit_supported(rv):
        return JsonResponse({"error": "Este RV tem uma localidade legada ainda não editável neste formulário."}, status=409)
    city_rows = [{**item(c, "cidade uf tipo_localidade endereco ordem observacao"),
                  "municipio": c.municipio_id, "cidade_internacional": c.cidade_internacional_id,
                  "id": c.pk, "label": str(c)} for c in cities]
    if not city_rows and (rv.municipio_atendimento_id or rv.cidade_internacional_atendimento_id):
        city_rows = [{"cidade": rv.cidade_atendimento, "uf": rv.uf_atendimento,
                      "municipio": rv.municipio_atendimento_id,
                      "cidade_internacional": rv.cidade_internacional_atendimento_id}]
    return JsonResponse({
        "revision": rv.atualizado_em.isoformat(), "data": {"schemaVersion": 2, "report": {
            **item(rv, "tipo_relatorio tipo_reembolso empresa_grupo data_inicio data_fim valor_adiantamento motivo observacoes km_excedente_interno observacao_km_excedente"),
            "tecnico_responsavel": rv.tecnico_responsavel_id, "tecnico_reembolso": rv.tecnico_reembolso_id,
            "tecnicos_equipe": list(rv.tecnicos_adicionais.values_list("pk", flat=True)),
            "clientes_relatorio": [c.pk for c in rv.clientes_exibicao()],
            "motivos_clientes": obter_motivos_clientes_relatorio(rv),
            "cidades": city_rows,
            "despesas": [{**item(d, "data tipo descricao valor quem_pagou data_inicio_hospedagem data_fim_hospedagem tipo_documento_comprovante numero_documento_comprovante observacoes"),
                          "id": d.pk, "files": _expensed_files(d), "cliente_ids": list(d.clientes_vinculados.values_list("cliente_id", flat=True)),
                          "tecnico_ids": list(d.tecnicos_vinculados.values_list("tecnico_id", flat=True))} for d in expenses],
            "trechos": [{**item(t, "data origem origem_endereco_completo origem_lat origem_lon destino destino_endereco_completo destino_lat destino_lon km km_calculado_api km_informado fonte_calculo_rota rota_geojson observacao"),
                         "id": t.pk, "cliente_ids": list(t.clientes_vinculados.values_list("cliente_id", flat=True))} for t in legs],
        }},
    })

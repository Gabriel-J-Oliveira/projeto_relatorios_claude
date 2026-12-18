"""Operational read model and RV actions for the integrated workspace."""
import re
import uuid
from datetime import date

from django.contrib.auth import get_user_model
from django.contrib.auth.decorators import login_required
from django.core.exceptions import PermissionDenied
from django.core.paginator import Paginator
from django.db import transaction
from django.db.models import Q
from django.http import JsonResponse
from django.shortcuts import get_object_or_404
from django.views.decorators.cache import never_cache
from django.views.decorators.http import require_GET, require_POST

from relatorios.models import Cliente, Municipio, RelatorioAutoSave, RelatorioTecnico, StatusRelatorio, Tecnico
from relatorios.services.autorizacao_service import (
    exigir_acesso_erp,
    queryset_relatorios_visiveis,
    usuario_pode_duplicar_relatorio,
    usuario_pode_criar_relatorio,
    usuario_pode_editar_relatorio,
    usuario_pode_excluir_rascunho,
    usuario_pode_ver_dados_financeiros_relatorio,
)
from relatorios.services.permissoes_service import snapshot_overrides_para_consulta
from relatorios.services.km_financeiro_service import valor_km_reembolso_tecnico

from .dashboard_rows import cents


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
            "edit": usuario_pode_editar_relatorio(user, rv),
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
    if not usuario_pode_criar_relatorio(request.user):
        raise PermissionDenied
    return JsonResponse({
        "kmRate": str(valor_km_reembolso_tecnico()),
        "clients": list(Cliente.objects.filter(ativo=True).order_by("nome").values("id", "nome")),
        "technicians": list(Tecnico.objects.filter(ativo=True).order_by("nome").values("id", "nome")),
        "municipalities": list(Municipio.objects.filter(ativo=True).values(
            "id", "nome", "uf", "tipo_localidade_padrao")),
    })


@never_cache
@require_POST
@login_required
@exigir_acesso_erp
def travel_create(request):
    from relatorios.views import relatorio_form_view

    if not usuario_pode_criar_relatorio(request.user):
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
        response = relatorio_form_view(request)
        if response.status_code == 302:
            match = re.search(r"/relatorios/(\d+)/$", response.url)
            if match:
                report = get_object_or_404(reports_for(request.user), pk=int(match[1]))
                payload = {"id": report.pk, "identifier": report.identificador, "status": report.get_status_display()}
                RelatorioAutoSave.objects.create(usuario=request.user, chave=key, relatorio=report, payload=payload)
                return JsonResponse(payload, status=201)
        if response.headers.get("Content-Type", "").startswith("application/json"):
            return response
        return JsonResponse({"error": "O ERP não confirmou a gravação."}, status=422)

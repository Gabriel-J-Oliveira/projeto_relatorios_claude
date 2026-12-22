"""Django contracts for the homologated directory components."""

from django.core.exceptions import PermissionDenied, ValidationError
from django.core.paginator import Paginator
from django.db.models import Q
from django.db import transaction
from django.db.models import ProtectedError, RestrictedError, Sum
from django.http import JsonResponse
from django.shortcuts import get_object_or_404
from django.urls import reverse
from django.views.decorators.cache import never_cache
from django.views.decorators.http import require_http_methods
from django.contrib.auth.decorators import login_required

from relatorios import views
from relatorios.forms import AdiantamentoForm, ClienteForm, TecnicoForm
from relatorios.services.autorizacao_service import exigir_acesso_erp, queryset_relatorios_visiveis
from relatorios.services.km_financeiro_service import cliente_e_empresa_interna_grupo, filtro_empresas_internas_grupo_q
from relatorios.services.permissoes_service import motor_central_ativo_para
from relatorios.services.cliente_unificacao_service import (
    sugerir_unificacoes,
    unificar_cliente,
    visualizar_unificacao,
)
from relatorios.services.clientes_valor_km_service import usuario_pode_configurar_valor_km
from django.core.exceptions import ValidationError as DjangoValidationError


@never_cache
@login_required
@exigir_acesso_erp
@require_http_methods(["GET", "POST"])
@transaction.atomic
def directory(request, kind, pk=None):
    if kind == "advances":
        return _advances(request, pk)
    if kind not in {"technicians", "customers"}:
        return JsonResponse({"error": "Cadastro não encontrado."}, status=404)
    tech = kind == "technicians"
    user = request.user
    can_manage = views.usuario_pode_gerenciar_tecnicos if tech else views.usuario_pode_gerenciar_clientes
    if not can_manage(user):
        raise PermissionDenied
    can_create = not tech or views.usuario_pode_cadastrar_tecnico(user)
    can_edit = not tech or views.usuario_pode_editar_tecnico_local(user)
    can_rate = not tech and views.usuario_pode_configurar_valor_km(user)
    form_class = TecnicoForm if tech else ClienteForm
    form_options = {} if tech else {"permitir_configurar_valor_km": not motor_central_ativo_para(user) or can_rate}
    model = form_class._meta.model
    listing = (views.TecnicoListView if tech else views.ClienteListView)()
    listing.setup(request)
    if request.method == "GET" and pk is None:
        queryset = listing.get_queryset()
        status = request.GET.get("status")
        if status in {"Ativos", "Inativos"}:
            queryset = queryset.filter(ativo=status == "Ativos")
        elif tech:
            ad = Q(origem_ad=True) | ~Q(ad_username="") | ~Q(ad_user_principal_name="") | ~Q(ad_distinguished_name="") | Q(ad_sincronizado_em__isnull=False)
            if status == "AD":
                queryset = queryset.filter(ad)
            elif status in {"Local", "Conta"}:
                queryset = queryset.exclude(ad).filter(possui_conta_acesso=status == "Conta")
        elif status == "Grupo":
            queryset = queryset.filter(filtro_empresas_internas_grupo_q())
        elif status == "Externo":
            queryset = queryset.exclude(filtro_empresas_internas_grupo_q())
        page = Paginator(queryset, 30).get_page(request.GET.get("page"))
        return JsonResponse({
            "items": [_record(obj, tech, can_edit) for obj in page],
            "count": page.paginator.count, "page": page.number, "pages": page.paginator.num_pages,
            "create": can_create, "rate": can_rate,
            "reconciliationUrl": reverse("lab_client_reconciliation") if not tech else None,
            "fields": list(form_class(**form_options).fields),
            "sectors": ([{"value": sector.pk, "label": str(sector)}
                         for sector in TecnicoForm().fields["setor"].queryset] if tech else []),
            "rateUrl": reverse("relatorios:clientes_valor_km_salvar") if can_rate else None,
        })

    queryset = model.objects.all()
    if tech:
        queryset = views._tecnicos_com_vinculo_a_conta(queryset.select_related("setor"))
    if request.method == "POST":
        queryset = queryset.select_for_update(of=("self",))
    obj = get_object_or_404(queryset, pk=pk) if pk is not None else None
    if request.method == "GET":
        return JsonResponse({"record": _record(obj, tech, can_edit)})

    if request.POST.get("action") == "delete":
        if tech or obj is None or obj.unificado_com_id or cliente_e_empresa_interna_grupo(obj):
            raise PermissionDenied
        try:
            with transaction.atomic():
                obj.delete()
        except (ProtectedError, RestrictedError, ValidationError):
            return JsonResponse({"error": "O cliente possui vínculos que impedem a exclusão."}, status=409)
        return JsonResponse({"ok": True})
    if (obj is None and not can_create) or (
        obj is not None
        and (not _editable(obj, tech, can_edit) or (not tech and obj.unificado_com_id))
    ):
        raise PermissionDenied
    form = form_class(request.POST, instance=obj, **form_options)
    if form.is_valid() and (not tech or views._salvar_tecnico_local(form, user)):
        saved = form.instance if tech else form.save()
        return JsonResponse({"ok": True, "id": saved.pk})
    return JsonResponse({"errors": form.errors.get_json_data()}, status=400)


def _editable(obj, tech, can_edit):
    return can_edit and (not tech or not (obj.possui_vinculo_ad or obj.possui_conta_acesso))


def _record(obj, tech, can_edit):
    form_class = TecnicoForm if tech else ClienteForm
    data = {name: getattr(obj, name) for name in form_class._meta.fields if name != "setor"}
    if tech:
        data.update(setor=obj.setor.nome if obj.setor_id else "", setor_id=obj.setor_id,
                    origem="AD" if obj.possui_vinculo_ad else "Conta" if obj.possui_conta_acesso else "Local")
    else:
        data.update(valor_km=str(obj.valor_km) if obj.valor_km is not None else "",
                    origem=("Unificado" if obj.unificado_com_id else
                            "Grupo" if cliente_e_empresa_interna_grupo(obj) else "API" if obj.origem_api else "Local"),
                    unificado_com_id=obj.unificado_com_id,
                    unificado_com_nome=obj.unificado_com.nome_exibicao if obj.unificado_com_id else "")
    return {**data, "id": obj.pk, "edit": _editable(obj, tech, can_edit) and not getattr(obj, "unificado_com_id", None),
            "delete": not tech and not cliente_e_empresa_interna_grupo(obj) and not getattr(obj, "unificado_com_id", None)}


@never_cache
@login_required
@exigir_acesso_erp
@require_http_methods(["GET", "POST"])
def client_reconciliation(request):
    if not views.usuario_pode_gerenciar_clientes(request.user):
        raise PermissionDenied
    if request.method == "GET" and not request.GET.get("origem"):
        items = sugerir_unificacoes()
        if not usuario_pode_configurar_valor_km(request.user):
            items = [_redact_reconciliation_tariffs(item) for item in items]
        return JsonResponse({"items": items, "count": len(items)})

    origem_id = request.GET.get("origem") if request.method == "GET" else request.POST.get("origem")
    canonico_id = request.GET.get("canonico") if request.method == "GET" else request.POST.get("canonico")
    if not str(origem_id or "").isdecimal() or not str(canonico_id or "").isdecimal():
        return JsonResponse({"error": "Informe os dois cadastros para comparar."}, status=400)
    try:
        if request.method == "GET":
            preview = visualizar_unificacao(int(origem_id), int(canonico_id))
            if not usuario_pode_configurar_valor_km(request.user):
                preview = _redact_reconciliation_tariffs(preview)
            return JsonResponse(preview)
        if not usuario_pode_configurar_valor_km(request.user):
            raise PermissionDenied
        if request.POST.get("confirmacao") != "UNIFICAR":
            return JsonResponse({"error": "Confirme explicitamente a unificação."}, status=400)
        audit = unificar_cliente(
            origem_id=int(origem_id),
            canonico_id=int(canonico_id),
            operador=request.user,
            justificativa=request.POST.get("justificativa", ""),
        )
        return JsonResponse({
            "ok": True,
            "audit_id": audit.pk,
            "canonical_id": audit.cliente_canonico_id,
            "alias_id": audit.cliente_origem_id,
            "references_transferred": audit.referencias_transferidas,
        })
    except DjangoValidationError as exc:
        detail = exc.messages if hasattr(exc, "messages") else str(exc)
        return JsonResponse({"error": detail}, status=409)


def _redact_reconciliation_tariffs(value):
    if isinstance(value, dict):
        return {
            key: (None if key in {"valor_km", "valor_km_observacao"} else _redact_reconciliation_tariffs(item))
            for key, item in value.items()
        }
    if isinstance(value, list):
        return [_redact_reconciliation_tariffs(item) for item in value]
    return value


def _advances(request, pk):
    if not views.usuario_pode_gerenciar_adiantamentos(request.user):
        raise PermissionDenied
    listing = views.AdiantamentoListView()
    listing.setup(request)

    def advance_form(*args, **kwargs):
        form = AdiantamentoForm(*args, **kwargs)
        reports = form.fields["relatorio"]
        reports.queryset = queryset_relatorios_visiveis(request.user, reports.queryset)
        return form

    if request.method == "GET" and pk is None:
        tech = request.GET.get("tecnico")
        if tech and not tech.isdecimal():
            return JsonResponse({"error": "Técnico inválido."}, status=400)
        queryset = listing.get_queryset().order_by("-data", "-pk")
        page = Paginator(queryset, listing.paginate_by).get_page(request.GET.get("page"))
        form = advance_form()
        choices = {
            name: [{"value": str(value), "label": str(label)} for value, label in form.fields[name].choices]
            for name in ("tecnico", "relatorio", "tipo")
        }
        return JsonResponse({
            "items": [{
                "id": obj.pk, "date": obj.data, "amount": str(obj.valor), "description": obj.descricao,
                "technician": obj.tecnico.nome, "type": obj.get_tipo_display(), "report": obj.relatorio_id,
                "data": {"tecnico": obj.tecnico_id, "relatorio": obj.relatorio_id, "tipo": obj.tipo,
                         "valor": str(obj.valor), "data": obj.data, "descricao": obj.descricao},
            } for obj in page],
            "total": str(queryset.aggregate(value=Sum("valor"))["value"] or 0),
            "page": page.number, "pages": page.paginator.num_pages, "choices": choices,
        })
    if request.method != "POST":
        return JsonResponse({"error": "Operação inválida."}, status=405)
    queryset = AdiantamentoForm._meta.model.objects.select_for_update()
    obj = get_object_or_404(queryset, pk=pk) if pk is not None else None
    if request.POST.get("action") == "delete":
        if obj is None:
            return JsonResponse({"error": "Adiantamento não encontrado."}, status=404)
        obj.delete()
        return JsonResponse({"ok": True})
    form = advance_form(request.POST, instance=obj)
    if not form.is_valid():
        return JsonResponse({"errors": form.errors.get_json_data()}, status=400)
    return JsonResponse({"ok": True, "id": form.save().pk})

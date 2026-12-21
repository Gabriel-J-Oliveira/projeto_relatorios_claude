import json
import re
from pathlib import Path

from django.conf import settings
from django.contrib.auth.decorators import login_required
from django.core.paginator import Paginator
from django.http import HttpResponse, JsonResponse
from django.shortcuts import get_object_or_404, redirect
from django.urls import reverse
from django.middleware.csrf import get_token
from django.views.decorators.cache import never_cache
from django.views.decorators.csrf import ensure_csrf_cookie
from django.views.decorators.http import require_GET

from relatorios.services.autorizacao_service import exigir_acesso_erp
from relatorios.services.permissoes_service import CodigoPermissao, usuario_tem_permissao
from relatorios.services.dashboard_service import get_dashboard_context
from .dashboard_rows import dashboard_rows
from django.utils import timezone
from relatorios.services.permissoes_service import snapshot_overrides_para_consulta


LAB_HTML = Path(settings.BASE_DIR) / "analytics_lab" / "index.html"

ROUTES = [
    ("dashboard", "Dashboard", "/analytics-lab/#overview", None),
    ("reports", "Relatórios", "/analytics-lab/#reports", None),
    ("travel_create", "Novo relatório de viagem", "/analytics-lab/#reports/create", CodigoPermissao.RELATORIOS_CRIAR),
    ("corporate_list", "Solicitações corporativas", "/analytics-lab/#reports/corporate", CodigoPermissao.RELATORIOS_VISUALIZAR),
    ("casual_create", "Despesas avulsas", "/analytics-lab/#reports/create/casual-food", CodigoPermissao.RELATORIOS_CRIAR_DESPESAS_AVULSAS),
    ("partners_create", "Clientes e Parceiros", "/analytics-lab/#reports/create/partners", CodigoPermissao.RELATORIOS_CRIAR_CLIENTES_PARCEIROS),
    ("legacy", "Histórico legado", "/analytics-lab/#legacy", CodigoPermissao.RELATORIOS_VISUALIZAR),
    ("advances", "Adiantamentos", "/analytics-lab/#advances", CodigoPermissao.CADASTROS_ADIANTAMENTOS_GERENCIAR),
    ("technicians", "Técnicos", "/analytics-lab/#technicians", CodigoPermissao.CADASTROS_TECNICOS_GERENCIAR),
    ("customers", "Clientes", "/analytics-lab/#customers", CodigoPermissao.CADASTROS_CLIENTES_GERENCIAR),
    ("help", "Ajuda", "/analytics-lab/#help", None),
    ("maintenance", "Manutenção", "/analytics-lab/#maintenance", CodigoPermissao.MANUTENCAO_ACESSAR),
    ("users", "Usuários", "/analytics-lab/#users", CodigoPermissao.USUARIOS_GERENCIAR),
    ("access", "Permissões", "/analytics-lab/#access", CodigoPermissao.PERMISSOES_GERENCIAR),
]


def routes_for(user):
    prefix = (settings.FORCE_SCRIPT_NAME or "").rstrip("/")
    return [
        {"key": key, "label": label, "href": f"{prefix}{href}"}
        for key, label, href, permission in ROUTES
        if permission is None or usuario_tem_permissao(user, permission) or (
            permission == CodigoPermissao.RELATORIOS_VISUALIZAR
            and usuario_tem_permissao(user, CodigoPermissao.RELATORIOS_VISUALIZAR_ALHEIOS)
        )
    ]


def rv_v2_page_aliases(get_response):
    pages = {
        "": "overview", "/": "overview", "/dashboard/": "overview",
        "/relatorios/": "reports", "/relatorios/novo/": "reports/create",
        "/relatorios/legados/": "legacy",
        "/clientes/": "customers", "/tecnicos/": "technicians", "/adiantamentos/": "advances",
    }

    def middleware(request):
        if request.method in {"GET", "HEAD"}:
            path = request.path_info
            target = pages.get(path)
            if target is None:
                legacy = re.fullmatch(r"/relatorios/legados/(\d+)/", path)
                if legacy:
                    target = f"legacy/{legacy[1]}"
            if target is not None and not (target in {"reports", "customers", "technicians", "advances"} and request.GET):
                query = request.GET.urlencode() if target == "legacy" else ""
                return redirect(reverse("analytics_lab_integrated") + "#" + target + ("?" + query if query else ""))
        return get_response(request)

    return middleware


@never_cache
@require_GET
@login_required
@exigir_acesso_erp
def integrated_legacy(request, pk=None):
    from relatorios.views import RelatorioLegadoListView, _relatorios_legados_visiveis
    from relatorios.services.autorizacao_service import usuario_pode_acessar_financeiro

    def record(rv):
        return {
            "id": rv.pk, "number": rv.numero_original_legado,
            "client": rv.cliente_nome, "technician": rv.tecnico_nome,
            "city": rv.cidade_exibicao, "start": rv.data_inicio, "end": rv.data_fim,
        }

    if pk is not None:
        rv = get_object_or_404(
            _relatorios_legados_visiveis(request.user).prefetch_related("despesas"), pk=pk
        )
        km = getattr(rv, "km_legado", None)
        financial = usuario_pode_acessar_financeiro(request.user)
        return JsonResponse({"record": {
            **record(rv), "purpose": rv.motivo, "observation": rv.observacao_legado,
            "km": str(km.km) if km and km.km is not None else None,
            **({"finance": {"expenses": rv.total_despesas, "km": rv.total_km_valor, "total": rv.total_geral,
                            "advance": rv.valor_adiantamento}} if financial else {}),
            "expenses": [{
                "date": item.data or item.data_original, "document": item.documento,
                "description": item.descricao, "type": item.tipo_descricao or item.tipo_codigo,
                **({"value": item.valor} if financial else {}),
            } for item in rv.despesas.all()],
        }})
    view = RelatorioLegadoListView()
    view.setup(request)
    page = Paginator(view.get_queryset(), view.paginate_by).get_page(request.GET.get("page"))
    return JsonResponse({
        "items": [record(rv) for rv in page], "page": page.number,
        "pages": page.paginator.num_pages, "count": page.paginator.count,
    })


@never_cache
@ensure_csrf_cookie
@login_required
@exigir_acesso_erp
def integrated_lab(request):
    html = LAB_HTML.read_text(encoding="utf-8")
    static_url = settings.STATIC_URL
    html = html.replace("lab-static/", f"{static_url}lab-static/")
    prefix = (settings.FORCE_SCRIPT_NAME or "").rstrip("/")
    html = html.replace(
        'href="https://relatorios.control.local/dashboard/">',
        f'href="{prefix}/analytics-lab/#overview">',
    )
    routes = routes_for(request.user)
    full_name = request.user.get_full_name().strip() or request.user.get_username()
    bootstrap = {
        "integrated": True,
        "today": timezone.localdate().isoformat(),
        "user": {"name": full_name, "username": request.user.get_username()},
        "csrfToken": get_token(request),
        "csrfCookieName": settings.CSRF_COOKIE_NAME,
        "urlPrefix": (settings.FORCE_SCRIPT_NAME or "").rstrip("/"),
        "apiBase": f"{(settings.FORCE_SCRIPT_NAME or '').rstrip('/')}/analytics-lab/api/dashboard/",
        "travelApi": f"{prefix}/analytics-lab/api/travel/",
        "legacyApi": f"{prefix}/analytics-lab/api/legacy/",
        "directoryApi": f"{prefix}/analytics-lab/api/directory/",
        "routes": routes,
    }
    payload = json.dumps(bootstrap, ensure_ascii=False).replace("<", "\\u003c")
    html = html.replace("<!--LAB_BOOTSTRAP-->", f"<script>window.LAB_BOOTSTRAP={payload}</script>")
    html = html.replace("<span></span> Dados simulados", "<span></span> Sessão ERP · autenticada")
    response = HttpResponse(html)
    response["Cache-Control"] = "private, no-store"
    response["Vary"] = "Cookie"
    return response


@never_cache
@require_GET
@login_required
@exigir_acesso_erp
def integrated_dashboard_data(request):
    with snapshot_overrides_para_consulta(request.user):
        detail = request.GET.get("detail")
        if detail in {"operational", "financial", "items"}:
            return JsonResponse({"rows": list(dashboard_rows(request.user, financial=detail != "operational"))})
        context = get_dashboard_context(request.user, request.GET)
    data = context["dashboard_data"]
    payload = {
        **data,
        "filter_options": {
            "clients": [
                {
                    "id": client.pk,
                    "name": client.nome_fantasia or client.razao_social or client.nome,
                }
                for client in context["clientes_filtro"]
            ],
            "technicians": [
                {"id": technician.pk, "name": technician.nome}
                for technician in context["tecnicos_filtro"]
            ],
            "statuses": [
                {"value": value, "label": label}
                for value, label in context["status_filtro"]
            ],
            "can_filter_technician": context["pode_filtrar_tecnico"],
            "financial_available": data["financeiro_disponivel"],
        },
    }
    response = JsonResponse(payload)
    response["Cache-Control"] = "private, no-store"
    response["Vary"] = "Cookie"
    return response

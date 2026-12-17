import json
from pathlib import Path

from django.conf import settings
from django.contrib.auth.decorators import login_required
from django.http import HttpResponse, JsonResponse
from django.middleware.csrf import get_token
from django.views.decorators.cache import never_cache
from django.views.decorators.csrf import ensure_csrf_cookie
from django.views.decorators.http import require_GET

from relatorios.services.autorizacao_service import exigir_acesso_erp
from relatorios.services.permissoes_service import CodigoPermissao, usuario_tem_permissao
from relatorios.services.dashboard_service import get_dashboard_context, usuario_pode_acessar_financeiro
from .dashboard_rows import dashboard_rows
from django.utils import timezone
from relatorios.services.permissoes_service import snapshot_overrides_para_consulta


LAB_HTML = Path(settings.BASE_DIR) / "analytics_lab" / "index.html"

ROUTES = [
    ("dashboard", "Dashboard", "/analytics-lab/#overview", None),
    ("reports", "Relatórios", "/relatorios/", CodigoPermissao.RELATORIOS_VISUALIZAR),
    ("travel_create", "Novo relatório de viagem", "/relatorios/novo/", CodigoPermissao.RELATORIOS_CRIAR),
    ("corporate_list", "Solicitações corporativas", "/analytics-lab/#reports/corporate", CodigoPermissao.RELATORIOS_VISUALIZAR),
    ("casual_create", "Despesas avulsas", "/analytics-lab/#reports/create/casual-food", CodigoPermissao.RELATORIOS_CRIAR_DESPESAS_AVULSAS),
    ("partners_create", "Clientes e Parceiros", "/analytics-lab/#reports/create/partners", CodigoPermissao.RELATORIOS_CRIAR_CLIENTES_PARCEIROS),
    ("legacy", "Histórico legado", "/relatorios/legados/", CodigoPermissao.RELATORIOS_VISUALIZAR),
    ("advances", "Adiantamentos", "/adiantamentos/", CodigoPermissao.CADASTROS_ADIANTAMENTOS_GERENCIAR),
    ("technicians", "Técnicos", "/tecnicos/", CodigoPermissao.CADASTROS_TECNICOS_GERENCIAR),
    ("customers", "Clientes", "/clientes/", CodigoPermissao.CADASTROS_CLIENTES_GERENCIAR),
    ("help", "Ajuda", "/ajuda/", None),
    ("maintenance", "Manutenção", "/manutencao/", CodigoPermissao.MANUTENCAO_ACESSAR),
    ("users", "Usuários", "/usuarios/", CodigoPermissao.USUARIOS_GERENCIAR),
    ("access", "Permissões", "/usuarios/", CodigoPermissao.PERMISSOES_GERENCIAR),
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
        if request.GET.get("detail") == "items":
            if not usuario_pode_acessar_financeiro(request.user):
                return JsonResponse({"error": "Acesso financeiro necessário."}, status=403)
            return JsonResponse({"rows": list(dashboard_rows(request.user))})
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

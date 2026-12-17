import json
from pathlib import Path

from django.conf import settings
from django.contrib.auth.decorators import login_required
from django.http import HttpResponse
from django.middleware.csrf import get_token
from django.views.decorators.cache import never_cache
from django.views.decorators.csrf import ensure_csrf_cookie

from relatorios.services.autorizacao_service import exigir_acesso_erp
from relatorios.services.permissoes_service import CodigoPermissao, usuario_tem_permissao


LAB_HTML = Path(settings.BASE_DIR) / "analytics_lab" / "index.html"

ROUTES = [
    ("dashboard", "Dashboard", "/dashboard/", CodigoPermissao.DASHBOARD_GLOBAL),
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
    return [
        {"key": key, "label": label, "href": href}
        for key, label, href, permission in ROUTES
        if permission is None or usuario_tem_permissao(user, permission)
    ]


@never_cache
@ensure_csrf_cookie
@login_required
@exigir_acesso_erp
def integrated_lab(request):
    html = LAB_HTML.read_text(encoding="utf-8")
    html = html.replace("lab-static/", "/static/lab-static/")
    routes = routes_for(request.user)
    full_name = request.user.get_full_name().strip() or request.user.get_username()
    bootstrap = {
        "integrated": True,
        "user": {"name": full_name, "username": request.user.get_username()},
        "csrfToken": get_token(request),
        "routes": routes,
    }
    payload = json.dumps(bootstrap, ensure_ascii=False).replace("<", "\\u003c")
    html = html.replace("<!--LAB_BOOTSTRAP-->", f"<script>window.LAB_BOOTSTRAP={payload}</script>")
    html = html.replace("<span></span> Dados simulados", "<span></span> Sessão ERP · autenticada")
    response = HttpResponse(html)
    response["Cache-Control"] = "private, no-store"
    response["Vary"] = "Cookie"
    return response

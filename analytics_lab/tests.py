import gzip
from types import SimpleNamespace
from unittest.mock import patch

from django.conf import settings
from django.contrib.staticfiles import finders
from django.contrib.auth import get_user_model
from django.contrib.auth.models import Group
from django.http import HttpResponse
from django.middleware.gzip import GZipMiddleware
from django.test import Client, RequestFactory, SimpleTestCase, TestCase, override_settings
from django.urls import resolve
from django.utils import timezone

from .integrated import routes_for, rv_v2_page_aliases
from relatorios.models import (
    Adiantamento, Cliente, HistoricoSolicitacaoCorporativa, ItemSolicitacaoCorporativa,
    PerfilUsuario, PermissaoUsuarioOverride, RelatorioTecnico, SolicitacaoCorporativa,
    StatusRelatorio, StatusSolicitacaoCorporativa, Tecnico,
)
from relatorios.services.permissoes_service import CodigoPermissao


class IntegratedLabTests(SimpleTestCase):
    def test_django_gzip_middleware_compresses_large_dashboard_responses(self):
        request = RequestFactory().get("/analytics-lab/api/dashboard/", HTTP_ACCEPT_ENCODING="gzip")
        payload = b'{"data":' + (b'"authorized-dashboard-row",' * 120) + b'"end"}'
        middleware = GZipMiddleware(lambda _request: HttpResponse(payload, content_type="application/json"))
        response = middleware(request)
        self.assertEqual(response["Content-Encoding"], "gzip")
        self.assertTrue(gzip.decompress(response.content).startswith(b'{"data":'))

    def test_rv_v2_aliases_only_redirect_page_reads(self):
        factory = RequestFactory()
        handler = rv_v2_page_aliases(lambda request: HttpResponse(status=204))
        script_prefix = getattr(settings, "FORCE_SCRIPT_NAME", "").rstrip("/")
        for path, target in (
            ("/dashboard/", "#overview"),
            ("/relatorios/", "#reports"),
            ("/relatorios/legados/?q=Curitiba", "#legacy?q=Curitiba"),
            ("/relatorios/legados/42/", "#legacy/42"),
        ):
            with self.subTest(path=path):
                response = handler(factory.get(path))
                self.assertEqual(response.status_code, 302)
                self.assertEqual(response.url, f"{script_prefix}/analytics-lab/" + target)
        for method, path in (
            ("post", "/relatorios/novo/"),
            ("post", "/relatorios/42/editar/"),
            ("get", "/relatorios/42/editar/"),
            ("get", "/relatorios/?status=aprovado"),
            ("get", "/relatorios/42/pdf-interno/"),
            ("get", "/relatorios/42/consulta/"),
            ("get", "/relatorios/42/pdf/clientes/"),
            ("get", "/anexos/42/preview/"),
            ("get", "/dashboard/dados/"),
        ):
            with self.subTest(method=method, path=path):
                self.assertEqual(handler(getattr(factory, method)(path)).status_code, 204)

    def test_legacy_api_requires_login(self):
        for url in ("/analytics-lab/api/legacy/", "/analytics-lab/api/legacy/1/"):
            with self.subTest(url=url):
                self.assertIn("/login/", Client().get(url).url)

    def test_entrypoint_requires_login(self):
        response = Client().get("/analytics-lab/")
        self.assertEqual(response.status_code, 302)
        self.assertIn("login/", response.url)
        self.assertIn("analytics-lab/", response.url)

    def test_entrypoint_is_registered_and_assets_are_discoverable(self):
        self.assertEqual(resolve("/analytics-lab/").url_name, "analytics_lab_integrated")
        self.assertTrue(finders.find("lab-static/lab.mjs"))

    @patch("analytics_lab.integrated.usuario_tem_permissao")
    def test_module_links_follow_effective_permission_result(self, has_permission):
        has_permission.side_effect = lambda user, code: code.endswith("visualizar")
        user = SimpleNamespace()
        keys = {route["key"] for route in routes_for(user)}
        self.assertIn("dashboard", keys)
        self.assertIn("reports", keys)
        self.assertIn("legacy", keys)
        self.assertNotIn("maintenance", keys)
        self.assertIn("help", keys)

    def test_external_routes_include_the_configured_application_prefix(self):
        with override_settings(FORCE_SCRIPT_NAME="/rv-v2"), patch(
            "analytics_lab.integrated.usuario_tem_permissao", return_value=True
        ):
            routes = {route["key"]: route["href"] for route in routes_for(SimpleNamespace())}
        self.assertEqual(routes["dashboard"], "/rv-v2/analytics-lab/#overview")
        self.assertEqual(routes["reports"], "/rv-v2/analytics-lab/#reports")


@override_settings(
    ERP_FULL_ACCESS_USERS=["lab.integrated.tester"],
    ALLOWED_HOSTS=["testserver", "relatorios.control.local"],
    EXTRA_ADMIN_USERS=[],
    PERMISSOES_CENTRAL_ENABLED=False,
    LDAP_BLOCK_USERS_WITHOUT_ERP_GROUP=False,
)
class IntegratedLabSessionTests(TestCase):
    def login_test_user(self):
        user = get_user_model().objects.create_user(
            username="lab.integrated.tester", first_name="Lab", last_name="Tester",
            email="lab.integrated.tester@example.invalid",
        )
        finance_group, _ = Group.objects.get_or_create(name="Financeiro")
        user.groups.add(finance_group)
        PerfilUsuario.objects.create(usuario=user, cadastro_confirmado_em=timezone.now())
        self.client.force_login(user)
        return user

    def test_authenticated_shell_uses_session_identity_and_lab_assets(self):
        self.login_test_user()
        response = self.client.get("/analytics-lab/")
        self.assertEqual(response.status_code, 200, response.get("Location"))
        self.assertContains(response, "Lab Tester")
        self.assertContains(response, "Sessão ERP")
        self.assertContains(response, f"{settings.STATIC_URL}lab-static/lab.mjs")
        self.assertNotContains(response, "Dados simulados")

    def test_administration_adapters_use_authenticated_services(self):
        user = self.login_test_user()
        listing = self.client.get("/analytics-lab/api/users/")
        self.assertEqual(listing.status_code, 200, listing.content)
        self.assertTrue(listing.json()["manage"])
        response = self.client.get(f"/analytics-lab/api/users/{user.pk}/")
        self.assertEqual(response.status_code, 200, response.content)
        self.assertTrue(response.json()["person"]["full"])
        self.assertTrue(response.json()["groups"])
        help_response = self.client.get("/analytics-lab/api/help/")
        self.assertEqual(help_response.status_code, 200, help_response.content)
        items = help_response.json()["items"]
        self.assertTrue(items)
        article = self.client.get(f"/analytics-lab/api/help/{items[0]['slug']}/")
        self.assertEqual(article.status_code, 200, article.content)
        self.assertTrue(article.json()["html"])
        with override_settings(PERMISSOES_CENTRAL_ENABLED=True):
            for path in ("logs/", "policies/", "policies/?form=1", "emails/"):
                response = self.client.get("/analytics-lab/api/maintenance/" + path)
                self.assertEqual(response.status_code, 200, (path, response.content))

    def test_review_uses_official_payload(self):
        user = self.login_test_user()
        customer = Cliente.objects.create(nome="Conferência teste")
        tech = Tecnico.objects.create(nome="Conferência teste", email="review@example.invalid")
        day = timezone.localdate()
        report = RelatorioTecnico.objects.bulk_create([RelatorioTecnico(
            criado_por=user, cliente=customer, tecnico_responsavel=tech,
            data_inicio=day, data_fim=day, status=StatusRelatorio.CONFERENCIA,
        )])[0]
        url = f"/analytics-lab/api/review/{report.pk}/"
        response = self.client.get(url)
        self.assertEqual(response.status_code, 200, response.content)
        self.assertIn("resumo_global", response.json()["finance"])
        self.assertEqual(response.json()["record"]["id"], report.pk)
        self.assertEqual(self.client.post(url, {"action": "invalid"}).status_code, 403)
        report.status = StatusRelatorio.REJEITADO
        report.save(update_fields=["status"])
        final = self.client.get(f"/analytics-lab/api/travel/{report.pk}/detail/")
        self.assertEqual(final.status_code, 200, final.content)
        self.assertIn("ledger", final.json()["final"])
        consultation = self.client.get(f"/analytics-lab/api/travel/{report.pk}/consultation/")
        self.assertEqual(consultation.status_code, 200, consultation.content)
        self.assertEqual(consultation.json()["data"]["source"], "legacy")
        self.assertEqual(consultation.json()["record"]["id"], report.pk)

    def test_dashboard_operational_accepts_homologation_alias(self):
        user = self.login_test_user()
        client = Cliente.objects.create(nome="Cliente de teste")
        technician = Tecnico.objects.create(nome="Técnico de teste", email="alias@example.invalid")
        report = RelatorioTecnico.objects.bulk_create([RelatorioTecnico(
            numero="TESTE-306-246-H", criado_por=user, cliente=client, tecnico_responsavel=technician,
            data_inicio=timezone.localdate(), data_fim=timezone.localdate(),
        )])[0]
        from .dashboard_rows import report_rows

        row = next(report_rows(report, financial=False))
        self.assertEqual(row["identifier"], report.numero)
        self.assertEqual(row["report"], -report.pk)

    def test_dashboard_corporate_rows_keep_costs_out_of_client_allocation_and_gate_finance(self):
        from .dashboard_rows import corporate_rows

        user = self.login_test_user()
        technician = Tecnico.objects.create(nome="Beneficiário corp.", email="corp@example.invalid")
        request = SolicitacaoCorporativa.objects.create(
            origem="despesas_avulsas", modalidade="alimentacao", identificador="DA-TST-991",
            status=StatusSolicitacaoCorporativa.CONFERENCIA, criado_por=user, beneficiario=technician,
            empresa_grupo="controlsul", adiantamento_informado="10.00",
        )
        item = ItemSolicitacaoCorporativa.objects.create(
            solicitacao=request, chave_formulario="food-1", categoria="alimentacao",
            valor_solicitado="100.00", pagador="colaborador", descricao="Refeição de teste",
            tipo_documento="nota_fiscal",
        )
        HistoricoSolicitacaoCorporativa.objects.create(
            solicitacao=request, ator=user, evento="conferencia",
            detalhes={"action": "approve", "decisions": {str(item.pk): {
                "action": "accept", "amount": "90.00", "note": "Ajuste homologado",
            }}},
        )
        with patch("relatorios.corporate_reports_views._pode_acessar_solicitacao", return_value=True), \
             patch("analytics_lab.dashboard_rows.usuario_tem_permissao", return_value=False):
            operational = list(corporate_rows(user, financial=False))
            restricted = list(corporate_rows(user, financial=True))
        self.assertEqual(len(operational), 1)
        self.assertNotIn("cents", operational[0])
        self.assertNotIn("advanceCents", operational[0])
        self.assertEqual(restricted, [])
        self.assertEqual(operational[0]["source"], "Solicitação corporativa")
        self.assertEqual(operational[0]["documentType"], "Nota Fiscal")
        self.assertEqual(operational[0]["clientAllocations"], [])
        self.assertEqual(operational[0]["client"], "")
        with patch("relatorios.corporate_reports_views._pode_acessar_solicitacao", return_value=True), \
             patch("analytics_lab.dashboard_rows.usuario_tem_permissao", return_value=True):
            financial = list(corporate_rows(user, financial=True))
        self.assertEqual(financial[0]["cents"], 10000)
        self.assertEqual(financial[0]["requestId"], request.pk)
        self.assertEqual(financial[0]["corporateCostCents"], 10000)
        self.assertEqual(financial[0]["removedCents"], 0)
        self.assertEqual(financial[0]["approvedCents"], 0)
        self.assertEqual(financial[0]["provisionalApprovedCents"], 9000)
        self.assertEqual(financial[0]["provisionalRemovedCents"], 1000)
        self.assertEqual(financial[0]["employeeReimbursementCents"], 0)
        self.assertEqual(financial[0]["provisionalEmployeeReimbursementCents"], 9000)
        self.assertEqual(financial[0]["advanceCents"], 1000)
        self.assertEqual(financial[0]["financeDecision"], "partial")
        self.assertTrue(financial[0]["financeProvisional"])

    @override_settings(PERMISSOES_CENTRAL_ENABLED=True)
    def test_help_editor_writes_and_unpublishes_using_official_form(self):
        from relatorios.models import ArtigoAjuda, CategoriaAjuda

        self.login_test_user()
        category = CategoriaAjuda.objects.create(slug="teste-rv-v2", titulo="Ajuda de teste", ativo=True)
        path = "/analytics-lab/api/help/create/teste-rv-v2/"
        form = self.client.get(path)
        self.assertEqual(form.status_code, 200, form.content)
        response = self.client.post(path, {"categoria": category.pk, "titulo": "Artigo RV-v2",
            "resumo": "Texto de teste", "conteudo": "<p>Conteúdo publicado</p>", "formato": "html",
            "ativo": "on"})
        self.assertEqual(response.status_code, 200, response.content)
        slug = response.json()["slug"]
        self.assertIn("publicado", self.client.get(f"/analytics-lab/api/help/{slug}/").json()["html"])
        deleted = self.client.post(f"/analytics-lab/api/help/edit/{slug}/", {"action": "delete"})
        self.assertEqual(deleted.status_code, 200, deleted.content)
        self.assertFalse(ArtigoAjuda.objects.get(slug=slug).ativo)

    def test_directory_persists_django_forms_and_filters(self):
        self.login_test_user()
        customers = "/analytics-lab/api/directory/customers/"
        technicians = "/analytics-lab/api/directory/technicians/"
        response = self.client.post(customers, {"nome": "Cliente de Teste", "ativo": "on"})
        self.assertEqual(response.status_code, 200, response.content)
        client = Cliente.objects.get(pk=response.json()["id"])
        self.assertTrue(client.ativo)
        url = f"{customers}{client.pk}/"
        response = self.client.post(url, {"nome": "Cliente de Teste Editado"})
        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual(self.client.get(customers, {"status": "Ativos", "busca": "Cliente de Teste Editado"}).json()["count"], 0)
        self.assertEqual(self.client.get(url).json()["record"]["nome"], "Cliente de Teste Editado")
        self.assertEqual(self.client.post(url, {"action": "delete"}).status_code, 200)
        self.assertFalse(Cliente.objects.filter(pk=client.pk).exists())
        canonical = Cliente.objects.create(nome="Cliente canônico", origem_api=True)
        alias = Cliente.objects.create(nome="Cliente legado", unificado_com=canonical, ativo=False)
        alias_url = f"{customers}{alias.pk}/"
        self.assertFalse(self.client.get(alias_url).json()["record"]["edit"])
        self.assertEqual(self.client.post(alias_url, {"nome": "Edição direta"}).status_code, 403)
        self.assertEqual(self.client.post(alias_url, {"action": "delete"}).status_code, 403)
        response = self.client.post(technicians, {"nome": "Técnico local de teste", "email": "local@example.invalid", "ativo": "on"})
        self.assertEqual(response.status_code, 200, response.content)
        technician = Tecnico.objects.get(pk=response.json()["id"])
        self.assertEqual(self.client.get(technicians, {"busca": "local@example.invalid"}).json()["count"], 1)
        self.assertEqual(self.client.post(f"{technicians}{technician.pk}/", {"action": "delete"}).status_code, 403)
        technician.origem_ad = True
        technician.save(update_fields=["origem_ad"])
        self.assertEqual(self.client.post(f"{technicians}{technician.pk}/", {"nome": "Bloqueado"}).status_code, 403)

    def test_customer_reconciliation_requires_km_configuration_permission(self):
        from unittest.mock import patch

        self.login_test_user()
        api = Cliente.objects.create(
            nome="Cliente API", razao_social="Cliente Exemplo LTDA", origem_api=True,
            valor_km="1.85",
        )
        local = Cliente.objects.create(nome="Cliente Exemplo LTDA", valor_km="1.85")
        endpoint = "/analytics-lab/api/directory/customers/reconciliation/"
        with patch("analytics_lab.directory_api.views.usuario_pode_gerenciar_clientes", return_value=True), \
             patch("analytics_lab.directory_api.usuario_pode_configurar_valor_km", return_value=False):
            listing = self.client.get(endpoint)
            preview = self.client.get(endpoint, {"origem": api.pk, "canonico": local.pk})
            confirm = self.client.post(endpoint, {
                "origem": api.pk, "canonico": local.pk, "confirmacao": "UNIFICAR",
                "justificativa": "Confirmada por operador autorizado.",
            })
        self.assertEqual(listing.status_code, 200, listing.content)
        self.assertGreaterEqual(listing.json()["count"], 1)
        self.assertEqual(preview.status_code, 200, preview.content)
        self.assertIsNone(preview.json()["origem"]["valor_km"])
        self.assertIsNone(preview.json()["canonico"]["valor_km"])
        listed = next(item for item in listing.json()["items"]
                      if item["api"]["id"] == api.pk and item["local"]["id"] == local.pk)
        self.assertIsNone(listed["local"]["valor_km"])
        self.assertEqual(confirm.status_code, 403)

    def test_advances_use_official_form_and_server_total(self):
        self.login_test_user()
        technician = Tecnico.objects.create(nome="Adiantamento teste", email="advance@example.invalid")
        path = "/analytics-lab/api/directory/advances/"
        kind = Adiantamento._meta.get_field("tipo").choices[0][0]
        payload = {"tecnico": technician.pk, "tipo": kind, "valor": "22.35", "data": "2026-12-17", "descricao": "Teste"}
        saved = self.client.post(path, payload)
        self.assertEqual(saved.status_code, 200, saved.content)
        detail = f"{path}{saved.json()['id']}/"
        updated = self.client.post(detail, {**payload, "valor": "31.25"})
        self.assertEqual(updated.status_code, 200, updated.content)
        self.assertEqual(self.client.get(path, {"tecnico": technician.pk}).json()["total"], "31.25")
        self.assertEqual(self.client.post(detail, {"action": "delete"}).status_code, 200)

    def test_integrated_shell_respects_url_prefix_for_assets_and_api(self):
        self.login_test_user()
        with override_settings(FORCE_SCRIPT_NAME="/rv-v2", STATIC_URL="/rv-v2/static/"):
            response = self.client.get("/analytics-lab/")
        self.assertEqual(response.status_code, 200)
        self.assertContains(response, "/rv-v2/static/lab-static/lab.mjs")
        self.assertContains(response, '"apiBase": "/rv-v2/analytics-lab/api/dashboard/"')

    @patch("analytics_lab.integrated.get_dashboard_context")
    def test_live_dashboard_uses_erp_service_and_private_response(self, get_context):
        self.login_test_user()
        get_context.return_value = {
            "dashboard_data": {
                "escopo": "individual", "filtros": {"data_inicio": "2026-01-01", "data_fim": "2026-12-17", "cliente": "", "tecnico": "", "status": ""},
                "kpis": {"total_relatorios": 3}, "charts": {}, "financeiro_disponivel": False,
            },
            "clientes_filtro": [], "tecnicos_filtro": [], "status_filtro": [("conferencia", "Em conferência")],
            "pode_filtrar_tecnico": False,
        }
        response = self.client.get("/analytics-lab/api/dashboard/?status=conferencia")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["escopo"], "individual")
        self.assertFalse(response.json()["financeiro_disponivel"])
        self.assertEqual(response.json()["filter_options"]["statuses"], [{"value": "conferencia", "label": "Em conferência"}])
        self.assertTrue(response["Cache-Control"].startswith("private, no-store"))
        get_context.assert_called_once()
        self.assertEqual(get_context.call_args.args[1]["status"], "conferencia")

    @patch("analytics_lab.integrated.dashboard_rows", return_value=[])
    def test_operational_data_uses_nonfinancial_contract(self, rows):
        self.login_test_user()
        response = self.client.get("/analytics-lab/api/dashboard/?detail=operational")
        self.assertEqual(response.status_code, 200)
        rows.assert_called_once_with(response.wsgi_request.user, financial=False)

    @patch("analytics_lab.integrated.dashboard_rows", return_value=[])
    def test_empty_dashboard_has_no_generated_fallback(self, rows):
        self.login_test_user()
        response = self.client.get("/analytics-lab/api/dashboard/?detail=financial")
        self.assertEqual(response.json(), {"rows": []})
        rows.assert_called_once_with(response.wsgi_request.user, financial=True)
        self.assertIn("no-store", response["Cache-Control"])

    def test_live_dashboard_api_requires_erp_session(self):
        response = self.client.get("/analytics-lab/api/dashboard/")
        self.assertEqual(response.status_code, 302)
        self.assertIn("/login/", response.url)


@override_settings(
    ERP_FULL_ACCESS_USERS=["dashboard-admin"],
    PERMISSOES_CENTRAL_ENABLED=True,
    ALLOWED_HOSTS=["testserver"],
)
class DashboardProfileTests(TestCase):
    endpoint = "/analytics-lab/api/dashboard/?detail="

    def test_profiles_and_negative_overrides_use_official_object_scope(self):
        def account(name, group):
            user = get_user_model().objects.create_user(username=name, first_name="Perfil", last_name="Teste",
                                                       email=name+"@example.invalid")
            user.groups.add(Group.objects.get_or_create(name=group)[0])
            PerfilUsuario.objects.get_or_create(usuario=user, defaults={"cadastro_confirmado_em": timezone.now()})
            PermissaoUsuarioOverride.objects.create(usuario=user, codigo=CodigoPermissao.ERP_ACESSAR, estado="permitir")
            return user

        admin = account("dashboard-admin", "Administrador ERP")
        finance = account("dashboard-finance", "Financeiro")
        for code in (CodigoPermissao.RELATORIOS_VISUALIZAR_ALHEIOS, CodigoPermissao.FINANCEIRO_ACESSAR):
            PermissaoUsuarioOverride.objects.create(usuario=finance, codigo=code, estado="permitir")
        operator = account("dashboard-operator", "Tecnico")
        reader = account("dashboard-reader", "Tecnico")
        PermissaoUsuarioOverride.objects.create(usuario=reader, codigo=CodigoPermissao.ERP_SOMENTE_LEITURA_GLOBAL, estado="permitir")
        PermissaoUsuarioOverride.objects.create(usuario=reader, codigo=CodigoPermissao.RELATORIOS_VISUALIZAR_ALHEIOS, estado="permitir")
        PermissaoUsuarioOverride.objects.create(usuario=reader, codigo=CodigoPermissao.FINANCEIRO_ACESSAR, estado="negar")
        day = timezone.localdate()
        client = Cliente.objects.create(nome="Cliente teste")
        tech = Tecnico.objects.create(nome="Técnico de campo", email="campo@example.invalid")
        first, second = RelatorioTecnico.objects.bulk_create([
            RelatorioTecnico(criado_por=owner, cliente=client, tecnico_responsavel=tech,
                             data_inicio=day, data_fim=day, km_excedente_interno=1)
            for owner in (operator, finance)
        ])
        for user, visible, paid in (
            (admin, {first.pk, second.pk}, {first.pk, second.pk}),
            (finance, {first.pk, second.pk}, {first.pk, second.pk}),
            (operator, {first.pk}, {first.pk}),
            (reader, {first.pk, second.pk}, set()),
        ):
            with self.subTest(user=user.username):
                self.client.force_login(user)
                self.assertEqual(self.client.get("/analytics-lab/").status_code, 200)
                operational = self.client.get(self.endpoint+"operational")
                self.assertEqual(operational.status_code, 200)
                self.assertEqual({r["trip"] for r in operational.json()["rows"]}, visible)
                for row in operational.json()["rows"]:
                    self.assertFalse({"cents", "advanceCents", "approvedCents", "clientAllocations"} & row.keys())
                listing = self.client.get("/analytics-lab/api/travel/?options=1")
                self.assertEqual(listing.status_code, 200)
                self.assertEqual({r["id"] for r in listing.json()["records"]}, visible)
                self.assertEqual({r["id"] for r in listing.json()["records"] if "total" in r}, paid)
                for rv in (first, second):
                    detail = self.client.get(f"/analytics-lab/api/travel/{rv.pk}/detail/")
                    self.assertEqual(detail.status_code, 200 if rv.pk in visible else 404)
                    if rv.pk in visible:
                        self.assertEqual("total" in detail.json()["record"], rv.pk in paid)
                        if rv.pk not in paid:
                            self.assertEqual(detail.json()["items"], [])
                            self.assertNotIn("final", detail.json())
                if user == reader:
                    self.assertEqual(self.client.post(f"/analytics-lab/api/travel/{first.pk}/delete/").status_code, 403)
                    self.assertEqual(self.client.post(f"/analytics-lab/api/travel/{first.pk}/duplicate/").status_code, 403)
                financial = self.client.get(self.endpoint+"financial")
                self.assertEqual(financial.status_code, 200)
                self.assertEqual({r["trip"] for r in financial.json()["rows"]}, paid)
        PermissaoUsuarioOverride.objects.create(usuario=operator, codigo=CodigoPermissao.RELATORIOS_VISUALIZAR, estado="negar")
        self.client.force_login(operator)
        self.assertEqual(self.client.get(self.endpoint+"operational").json()["rows"], [])
        self.assertEqual(self.client.get(self.endpoint+"financial").json()["rows"], [])

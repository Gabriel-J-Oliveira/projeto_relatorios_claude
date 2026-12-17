from types import SimpleNamespace
from unittest.mock import patch

from django.contrib.staticfiles import finders
from django.contrib.auth import get_user_model
from django.contrib.auth.models import Group
from django.test import Client, SimpleTestCase, TestCase, override_settings
from django.urls import resolve
from django.utils import timezone

from .integrated import routes_for
from relatorios.models import PerfilUsuario


class IntegratedLabTests(SimpleTestCase):
    def test_entrypoint_requires_login(self):
        response = Client().get("/analytics-lab/")
        self.assertEqual(response.status_code, 302)
        self.assertIn("/login/?next=/analytics-lab/", response.url)

    def test_entrypoint_is_registered_and_assets_are_discoverable(self):
        self.assertEqual(resolve("/analytics-lab/").url_name, "analytics_lab_integrated")
        self.assertTrue(finders.find("lab-static/lab.mjs"))

    @patch("analytics_lab.integrated.usuario_tem_permissao")
    def test_module_links_follow_effective_permission_result(self, has_permission):
        has_permission.side_effect = lambda user, code: code.endswith("visualizar")
        user = SimpleNamespace()
        keys = {route["key"] for route in routes_for(user)}
        self.assertIn("reports", keys)
        self.assertIn("legacy", keys)
        self.assertNotIn("dashboard", keys)
        self.assertNotIn("maintenance", keys)
        self.assertIn("help", keys)


@override_settings(
    ERP_FULL_ACCESS_USERS=["lab.integrated.tester"],
    EXTRA_ADMIN_USERS=[],
    PERMISSOES_CENTRAL_ENABLED=False,
    LDAP_BLOCK_USERS_WITHOUT_ERP_GROUP=False,
)
class IntegratedLabSessionTests(TestCase):
    def test_authenticated_shell_uses_session_identity_and_lab_assets(self):
        user = get_user_model().objects.create_user(
            username="lab.integrated.tester", first_name="Lab", last_name="Tester",
            email="lab.integrated.tester@example.invalid",
        )
        finance_group, _ = Group.objects.get_or_create(name="Financeiro")
        user.groups.add(finance_group)
        PerfilUsuario.objects.create(usuario=user, cadastro_confirmado_em=timezone.now())
        self.client.force_login(user)
        response = self.client.get("/analytics-lab/")
        self.assertEqual(response.status_code, 200, response.get("Location"))
        self.assertContains(response, "Lab Tester")
        self.assertContains(response, "Sessão ERP")
        self.assertContains(response, "/static/lab-static/lab.mjs")
        self.assertNotContains(response, "Dados simulados")

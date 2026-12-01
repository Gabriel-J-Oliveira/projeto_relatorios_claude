import os
import subprocess
from datetime import date
from pathlib import Path
from unittest import skipUnless

from django.contrib.auth import get_user_model
from django.contrib.auth.models import Group
from django.contrib.staticfiles.testing import StaticLiveServerTestCase
from django.test import override_settings
from django.urls import reverse

from .models import Cliente, PerfilUsuario, RelatorioTecnico, StatusRelatorio, Tecnico
from .tests import _marcar_cadastro_usuario_completo


ROOT = Path(__file__).resolve().parents[1]


@skipUnless(os.environ.get("RELATORIO_BROWSER"), "Requer Playwright e Chromium locais")
@override_settings(
    STATICFILES_DIRS=[ROOT / "static"], STATIC_ROOT=None,
    PERMISSOES_CENTRAL_ENABLED=False, PERMISSOES_CENTRAL_PILOT_USERS=[],
)
class MotionBrowserTests(StaticLiveServerTestCase):
    def test_tema_menus_e_movimento_reduzido(self):
        user = get_user_model().objects.create_user("ana-motion", email="ana@motion.example")
        user.groups.add(Group.objects.get_or_create(name="Financeiro")[0])
        _marcar_cadastro_usuario_completo(user, first_name="Ana", last_name="Exemplo")
        PerfilUsuario.objects.filter(usuario=user).update(
            tours_guiados_vistos={"relatoriosListTourVisto:v1": True},
        )
        tecnico = Tecnico.objects.create(nome="Ana Exemplo", email=user.email, ad_username=user.username)
        cliente = Cliente.objects.create(nome="Cliente Ficticio", cidade="Curitiba", uf="PR")
        RelatorioTecnico.objects.create(
            numero="MOTION-1", criado_por=user, cliente=cliente, tecnico_responsavel=tecnico,
            data_inicio=date(2026, 11, 25), data_fim=date(2026, 11, 25), status=StatusRelatorio.CONFERENCIA,
        )
        self.client.force_login(user)
        result = subprocess.run(
            ["node", "tests_js/motion_browser.cjs"],
            cwd=ROOT,
            env={
                **os.environ,
                "MOTION_URL": self.live_server_url + reverse("relatorios:relatorio_list"),
                "MOTION_SESSION": self.client.cookies["sessionid"].value,
            },
            capture_output=True, text=True, encoding="utf-8", timeout=150,
        )
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)

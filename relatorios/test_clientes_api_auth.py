import base64
import json
import os
import tempfile
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from decimal import Decimal
from pathlib import Path
from unittest.mock import Mock, patch

from django.test import SimpleTestCase, TestCase, override_settings

from relatorios.models import Cliente
from relatorios.services.clientes_api_service import (
    ClientesApiError,
    ClientesApiRateLimitError,
    buscar_clientes_api,
)
from relatorios.services.clientes_api_token_service import (
    ClientesApiAuthenticationError,
    obter_token_api,
)
from relatorios.services.clientes_sync_service import sincronizar_clientes


class ClientesApiTokenTests(SimpleTestCase):
    def setUp(self):
        self.tempdir = tempfile.TemporaryDirectory()
        self.addCleanup(self.tempdir.cleanup)
        self.cache_path = str(Path(self.tempdir.name) / "token.json")
        configured = override_settings(
            CLIENTES_API_ENABLED=True,
            CLIENTES_API_URL="https://api.controlsul.com/clients",
            CLIENTES_API_TIMEOUT=2,
            CLIENTES_API_AUTO_AUTH_ENABLED=True,
            CLIENTES_API_AUTH_URL="https://api.controlsul.com/login",
            CLIENTES_API_USERNAME="service.account",
            CLIENTES_API_PASSWORD="test-secret-password",
            CLIENTES_API_TOKEN_RENEWAL_DAYS=7,
            CLIENTES_API_TOKEN_CACHE_FILE=self.cache_path,
            CLIENTES_API_TOKEN="",
        )
        configured.enable()
        self.addCleanup(configured.disable)

    @staticmethod
    def response(status, payload=None):
        response = Mock(status_code=status)
        response.json.return_value = payload
        return response

    def save_cache(self, token, issued_at=None, expires_at=None):
        data = {"token": token, "issued_at": issued_at or time.time()}
        if expires_at:
            data["expires_at"] = expires_at
        Path(self.cache_path).write_text(json.dumps(data), encoding="utf-8")

    def test_autentica_e_usa_token_bearer_na_consulta(self):
        with (
            patch(
                "relatorios.services.clientes_api_token_service.requests.post",
                return_value=self.response(200, {"token": "new-access-token"}),
            ) as post,
            patch(
                "relatorios.services.clientes_api_service.requests.get",
                return_value=self.response(200, [{"cnpj_cpf": "1"}]),
            ) as get,
        ):
            self.assertEqual(buscar_clientes_api(), [{"cnpj_cpf": "1"}])

        post.assert_called_once_with(
            "https://api.controlsul.com/login",
            json={"email": "service.account", "password": "test-secret-password"},
            headers={"Accept": "application/json"},
            timeout=2,
        )
        self.assertEqual(get.call_args.kwargs["headers"]["Authorization"], "Bearer new-access-token")
        if os.name != "nt":
            self.assertEqual(Path(self.cache_path).stat().st_mode & 0o777, 0o600)

    def test_token_valido_em_cache_nao_faz_login(self):
        self.save_cache("cached-token")
        with patch("relatorios.services.clientes_api_token_service.requests.post") as post:
            self.assertEqual(obter_token_api(), "cached-token")
        post.assert_not_called()

    def test_renova_apos_sete_dias(self):
        self.save_cache("old-token", issued_at=time.time() - 7 * 86400 - 1)
        with patch(
            "relatorios.services.clientes_api_token_service.requests.post",
            return_value=self.response(200, {"token": "fresh-token"}),
        ) as post:
            self.assertEqual(obter_token_api(), "fresh-token")
        post.assert_called_once()

    def test_renova_antes_do_exp_do_jwt(self):
        claims = base64.urlsafe_b64encode(json.dumps({"exp": time.time() + 120}).encode()).decode().rstrip("=")
        self.save_cache(f"header.{claims}.signature")
        with patch(
            "relatorios.services.clientes_api_token_service.requests.post",
            return_value=self.response(200, {"token": "fresh-token"}),
        ) as post:
            self.assertEqual(obter_token_api(), "fresh-token")
        post.assert_called_once()

    def test_401_renova_token_e_repete_get_uma_vez(self):
        self.save_cache("rejected-token")
        with (
            patch(
                "relatorios.services.clientes_api_service.requests.get",
                side_effect=[self.response(401), self.response(200, [{"id": 1}])],
            ) as get,
            patch(
                "relatorios.services.clientes_api_token_service.requests.post",
                return_value=self.response(200, {"token": "replacement-token"}),
            ) as post,
        ):
            self.assertEqual(buscar_clientes_api(), [{"id": 1}])
        self.assertEqual(get.call_count, 2)
        self.assertEqual(post.call_count, 1)
        self.assertEqual(get.call_args.kwargs["headers"]["Authorization"], "Bearer replacement-token")

    def test_401_persistente_nao_faz_loop(self):
        self.save_cache("rejected-token")
        with (
            patch(
                "relatorios.services.clientes_api_service.requests.get",
                return_value=self.response(401),
            ) as get,
            patch(
                "relatorios.services.clientes_api_token_service.requests.post",
                return_value=self.response(200, {"token": "still-rejected"}),
            ) as post,
        ):
            with self.assertRaises(ClientesApiError):
                buscar_clientes_api()
        self.assertEqual(get.call_count, 2)
        self.assertEqual(post.call_count, 1)

    def test_403_na_consulta_nao_tenta_renovar_token(self):
        self.save_cache("valid-token")
        with (
            patch(
                "relatorios.services.clientes_api_service.requests.get",
                return_value=self.response(403),
            ),
            patch("relatorios.services.clientes_api_token_service.requests.post") as post,
        ):
            with self.assertRaises(ClientesApiError):
                buscar_clientes_api()
        post.assert_not_called()

    def test_429_na_consulta_e_diferenciado(self):
        self.save_cache("valid-token")
        with patch(
            "relatorios.services.clientes_api_service.requests.get",
            return_value=self.response(429),
        ):
            with self.assertRaises(ClientesApiRateLimitError):
                buscar_clientes_api()

    def test_credenciais_invalidas_sao_diferenciadas_sem_log_de_segredos(self):
        with (
            self.assertLogs("relatorios.services.clientes_api_token_service", level="ERROR") as captured,
            patch(
                "relatorios.services.clientes_api_token_service.requests.post",
                return_value=self.response(401, {"detail": "do not log"}),
            ),
        ):
            with self.assertRaises(ClientesApiAuthenticationError):
                obter_token_api()
        logs = "\n".join(captured.output)
        self.assertNotIn("test-secret-password", logs)
        self.assertNotIn("do not log", logs)

    def test_resposta_sem_token_falha_controladamente(self):
        with patch(
            "relatorios.services.clientes_api_token_service.requests.post",
            return_value=self.response(200, {"access": "not-the-contract"}),
        ):
            with self.assertRaises(ClientesApiAuthenticationError):
                obter_token_api()

    def test_credenciais_ausentes_falham_sem_tentar_login(self):
        with self.settings(CLIENTES_API_PASSWORD=""):
            with patch("relatorios.services.clientes_api_token_service.requests.post") as post:
                with self.assertRaises(ClientesApiAuthenticationError):
                    obter_token_api()
        post.assert_not_called()

    def test_timeout_no_login_e_controlado(self):
        import requests

        with patch(
            "relatorios.services.clientes_api_token_service.requests.post",
            side_effect=requests.Timeout,
        ):
            with self.assertRaises(ClientesApiError):
                buscar_clientes_api()

    def test_concorrencia_gera_um_unico_login(self):
        barrier = threading.Barrier(6)

        def authenticate(*args, **kwargs):
            time.sleep(0.05)
            return self.response(200, {"token": "one-shared-token"})

        with patch(
            "relatorios.services.clientes_api_token_service.requests.post",
            side_effect=authenticate,
        ) as post:
            def get_token(_):
                barrier.wait()
                return obter_token_api()

            with ThreadPoolExecutor(max_workers=6) as pool:
                tokens = list(pool.map(get_token, range(6)))
        self.assertEqual(tokens, ["one-shared-token"] * 6)
        self.assertEqual(post.call_count, 1)

    def test_token_estatico_permanece_disponivel_com_auto_auth_desligado(self):
        with self.settings(CLIENTES_API_AUTO_AUTH_ENABLED=False, CLIENTES_API_TOKEN="legacy-token"):
            with patch("relatorios.services.clientes_api_token_service.requests.post") as post:
                self.assertEqual(obter_token_api(), "legacy-token")
        post.assert_not_called()


class ClientesApiDryRunPreservationTests(TestCase):
    def test_dry_run_nao_altera_cadastro_local_ou_valor_km(self):
        cliente = Cliente.objects.create(
            nome="Cliente local",
            razao_social="Cliente local Ltda",
            cnpj_cpf="12345678000199",
            valor_km=Decimal("1.87"),
            origem_api=True,
            hash_dados_api="old-hash",
        )
        payload = {
            "cnpj_cpf": "12.345.678/0001-99",
            "company": "Nome alterado na API",
            "name": "Nome fantasia novo",
            "cep": "85812011",
            "uf": "PR",
            "city": "Cascavel",
            "is_active": True,
        }
        with patch(
            "relatorios.services.clientes_sync_service.buscar_clientes_api",
            return_value=[payload],
        ):
            result = sincronizar_clientes(dry_run=True)
        cliente.refresh_from_db()
        self.assertEqual(result.atualizados, 1)
        self.assertEqual(cliente.nome, "Cliente local")
        self.assertEqual(cliente.valor_km, Decimal("1.87"))
        self.assertEqual(cliente.hash_dados_api, "old-hash")

    def test_sync_cria_uma_vez_atualiza_por_cnpj_e_preserva_tarifa_contratual(self):
        payload = {
            "cnpj_cpf": "12.345.678/0001-99", "company": "Cliente API Ltda",
            "name": "Cliente API", "cep": "85812011", "uf": "PR",
            "city": "Cascavel", "is_active": True,
        }
        with patch(
            "relatorios.services.clientes_sync_service.buscar_clientes_api",
            return_value=[payload, payload],
        ):
            created = sincronizar_clientes()
        self.assertEqual((created.criados, created.sem_alteracao, created.erros), (1, 1, 0))
        cliente = Cliente.objects.get(cnpj_cpf="12345678000199")
        cliente.valor_km = Decimal("1.87")
        cliente.save(update_fields=["valor_km"])

        updated_payload = {**payload, "name": "Nome atualizado"}
        with patch(
            "relatorios.services.clientes_sync_service.buscar_clientes_api",
            return_value=[updated_payload],
        ):
            updated = sincronizar_clientes()
        cliente.refresh_from_db()
        self.assertEqual((updated.criados, updated.atualizados, updated.erros), (0, 1, 0))
        self.assertEqual((cliente.nome, cliente.valor_km), ("Nome atualizado", Decimal("1.87")))

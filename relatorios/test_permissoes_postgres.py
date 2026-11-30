import time
from concurrent.futures import ThreadPoolExecutor
from queue import Queue
from threading import Event, current_thread
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.db import IntegrityError, connection, connections, transaction
from django.test import TransactionTestCase, override_settings, skipUnlessDBFeature

from relatorios.models import EstadoPermissaoUsuario, HistoricoPermissaoUsuario
from relatorios.services import usuarios_permissoes_service as central
from relatorios.services.permissoes_service import CodigoPermissao, definir_override_permissao


@skipUnlessDBFeature("has_select_for_update")
@override_settings(
    PERMISSOES_CENTRAL_ENABLED=False,
    PERMISSOES_CENTRAL_PILOT_USERS=[],
    ERP_FULL_ACCESS_USERS=["full.07a.test"],
)
class PermissoesReplicacaoPostgreSQLTests(TransactionTestCase):
    def setUp(self):
        if connection.vendor != "postgresql":
            self.skipTest("O teste observa locks do PostgreSQL.")
        user = get_user_model()
        self.actor = user.objects.create_user(username="full.07a.test")
        self.fonte = user.objects.create_user(username="fonte.07a.test")
        self.destinos = [
            user.objects.create_user(username=f"destino.{i}.07a.test") for i in range(2)
        ]
        self.codigo = CodigoPermissao.AJUDA_EDITAR
        definir_override_permissao(self.fonte, self.codigo, EstadoPermissaoUsuario.PERMITIR)
        self.parametros = {
            "administrador": self.actor,
            "usuario_fonte": self.fonte,
            "destino_ids": [user.pk for user in self.destinos],
            "codigos": [self.codigo],
            "modo": "overrides",
        }
        self.token = central.preparar_preview_replicacao_permissoes(**self.parametros).token

    def _em_conexao_independente(self, funcao, pids):
        try:
            with connection.cursor() as cursor:
                cursor.execute("SET lock_timeout = '10s'")
                cursor.execute("SELECT pg_backend_pid()")
                pids.put(cursor.fetchone()[0])
            return funcao()
        finally:
            connections.close_all()

    def _confirmar_bloqueio(self, pid_bloqueado, pid_bloqueador):
        self.assertNotEqual(pid_bloqueado, pid_bloqueador)
        with connection.cursor() as cursor:
            cursor.execute("SELECT pg_backend_pid()")
            self.assertNotIn(cursor.fetchone()[0], (pid_bloqueado, pid_bloqueador))
        limite = time.monotonic() + 5
        while time.monotonic() < limite:
            with connection.cursor() as cursor:
                cursor.execute("SELECT pg_blocking_pids(%s)", [pid_bloqueado])
                if pid_bloqueador in cursor.fetchone()[0]:
                    return
            time.sleep(0.025)
        self.fail("O PostgreSQL nao registrou o bloqueio entre as conexoes.")

    def _aplicar(self):
        return central.aplicar_replicacao_permissoes(token=self.token, **self.parametros)

    def test_edicao_concorrente_invalida_preview_sem_gravar_outro_destino(self):
        destino, outro = self.destinos
        pids = Queue()
        bloqueado = Event()
        liberar = Event()

        def editar():
            with transaction.atomic():
                get_user_model().objects.select_for_update().get(pk=destino.pk)
                bloqueado.set()
                if not liberar.wait(8):
                    raise TimeoutError("Teste nao liberou a edicao.")
                definir_override_permissao(destino, self.codigo, EstadoPermissaoUsuario.NEGAR)

        with ThreadPoolExecutor(max_workers=2) as executor:
            edicao = executor.submit(self._em_conexao_independente, editar, pids)
            try:
                pid_edicao = pids.get(timeout=5)
                self.assertTrue(bloqueado.wait(5))
                aplicacao = executor.submit(self._em_conexao_independente, self._aplicar, pids)
                self._confirmar_bloqueio(pids.get(timeout=5), pid_edicao)
            finally:
                liberar.set()
            edicao.result(timeout=10)
            with self.assertRaisesMessage(central.PermissaoCentralError, "Gere um novo preview"):
                aplicacao.result(timeout=10)
        self.assertEqual(destino.permissoes_overrides.get(codigo=self.codigo).estado, EstadoPermissaoUsuario.NEGAR)
        self.assertFalse(outro.permissoes_overrides.exists())
        self.assertFalse(HistoricoPermissaoUsuario.objects.filter(usuario_afetado=outro).exists())

    def test_duas_aplicacoes_do_mesmo_preview_so_persistem_uma_vez(self):
        pids = Queue()
        bloqueado = Event()
        liberar = Event()
        gravar = central.definir_override_permissao

        def pausar_primeira_gravacao(*args, **kwargs):
            if current_thread().name == "primeira_07a_0" and not bloqueado.is_set():
                bloqueado.set()
                if not liberar.wait(8):
                    raise TimeoutError("Teste nao liberou a aplicacao.")
            return gravar(*args, **kwargs)

        with (
            patch.object(central, "definir_override_permissao", side_effect=pausar_primeira_gravacao),
            ThreadPoolExecutor(max_workers=1, thread_name_prefix="primeira_07a") as primeira,
            ThreadPoolExecutor(max_workers=1, thread_name_prefix="segunda_07a") as segunda,
        ):
            bem_sucedida = primeira.submit(self._em_conexao_independente, self._aplicar, pids)
            try:
                pid_primeira = pids.get(timeout=5)
                self.assertTrue(bloqueado.wait(5))
                obsoleta = segunda.submit(self._em_conexao_independente, self._aplicar, pids)
                self._confirmar_bloqueio(pids.get(timeout=5), pid_primeira)
            finally:
                liberar.set()
            self.assertEqual(bem_sucedida.result(timeout=10).total_alteracoes, 2)
            with self.assertRaisesMessage(central.PermissaoCentralError, "Gere um novo preview"):
                obsoleta.result(timeout=10)
        for destino in self.destinos:
            self.assertEqual(destino.permissoes_overrides.get(codigo=self.codigo).estado, EstadoPermissaoUsuario.PERMITIR)
            self.assertEqual(HistoricoPermissaoUsuario.objects.filter(usuario_afetado=destino).count(), 1)

    def test_erro_do_postgres_na_segunda_gravacao_reverte_lote_e_historico(self):
        gravar = central.definir_override_permissao
        pids = Queue()

        def falhar_apos_primeiro_destino(destino, *args, **kwargs):
            if destino.pk == self.destinos[1].pk:
                self.assertTrue(self.destinos[0].permissoes_overrides.filter(codigo=self.codigo).exists())
                self.assertTrue(HistoricoPermissaoUsuario.objects.filter(usuario_afetado=self.destinos[0]).exists())
                HistoricoPermissaoUsuario.objects.create(usuario_afetado=None, codigo=self.codigo)
            return gravar(destino, *args, **kwargs)

        with (
            patch.object(central, "definir_override_permissao", side_effect=falhar_apos_primeiro_destino),
            ThreadPoolExecutor(max_workers=1) as executor,
        ):
            aplicacao = executor.submit(self._em_conexao_independente, self._aplicar, pids)
            # A constraint real de nulidade aborta a transacao do segundo destino.
            with self.assertRaises(IntegrityError):
                aplicacao.result(timeout=10)
        for destino in self.destinos:
            self.assertFalse(destino.permissoes_overrides.exists())
            self.assertFalse(HistoricoPermissaoUsuario.objects.filter(usuario_afetado=destino).exists())

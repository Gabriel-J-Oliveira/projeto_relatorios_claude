import json
import importlib
import os
import re
import shutil
import tempfile
from decimal import Decimal
from datetime import date
from io import StringIO
import sys
from types import SimpleNamespace
from unittest.mock import patch

from django.apps import apps as django_apps
from django.contrib.auth import get_user_model
from django.contrib.auth.models import AnonymousUser, Group
from django.conf import settings
from django.core.exceptions import PermissionDenied, ValidationError
from django.core.files.uploadedfile import SimpleUploadedFile
from django.core.management import call_command
from django.http import HttpResponse
from django.test import Client as DjangoClient
from django.test import RequestFactory, SimpleTestCase, TestCase, override_settings
from django.urls import reverse
from django.utils import timezone

from .forms import RelatorioTecnicoForm
from .models import (
    Adiantamento,
    AnexoRelatorio,
    ArtigoAjuda,
    calcular_sha256_arquivo,
    Cliente,
    CategoriaAjuda,
    EmailLog,
    EmpresaGrupo,
    EmpresaGrupoCliente,
    EscopoPoliticaValor,
    DespesaCliente,
    DespesaRateio,
    EstadoHistoricoPermissao,
    EstadoPermissaoUsuario,
    HistoricoRelatorio,
    HistoricoPermissaoUsuario,
    ItemDespesa,
    DespesaTecnico,
    Municipio,
    QuemPagou,
    PermissaoUsuarioOverride,
    PerfilUsuario,
    PoliticaValor,
    PoliticaValorEmpresaGrupo,
    RelatorioAutoSave,
    RelatorioLegado,
    RelatorioCliente,
    RelatorioTecnico,
    RelatorioTecnicoEquipe,
    RelatorioSnapshotFinanceiroVersao,
    TarefaFinalizacaoRelatorio,
    Setor,
    StatusFinanceiroItem,
    StatusRelatorio,
    Tecnico,
    TipoAdiantamento,
    TipoDespesa,
    TipoEventoHistorico,
    TipoReembolso,
    TrechoKm,
    TrechoKMCliente,
    TrechoRateioKM,
)
from .services.identidade.grupo_mapping_service import (
    mapear_grupos_ad_para_django,
    validar_mapeamento_grupos_ad,
)
from .services.identidade.ldap_backend import ActiveDirectoryBackend
from .services.identidade.ldap_backend import LocalContingencyBackend
from .services.identidade.ldap_utils import (
    conta_ad_bloqueada,
    conta_ad_desativada,
    conta_ad_expirada,
    construir_snapshot_ldap,
    extrair_grupos_ad,
    normalizar_username_ad,
    usuario_ad_ativo,
)
from .services.autorizacao_service import (
    GRUPO_ADMIN_ERP,
    GRUPO_DOMAIN_ADMINS,
    GRUPO_FINANCEIRO,
    GRUPO_GESTOR,
    GRUPO_TECNICO,
    queryset_relatorios_visiveis,
    queryset_relatorios_legados_visiveis,
    status_permite_edicao_relatorio_alheio_autorizado,
    status_permite_edicao_relatorio_proprio,
    status_permite_envio_relatorio,
    usuario_eh_administrativo,
    usuario_eh_admin_extra,
    usuario_pode_acessar_financeiro,
    usuario_pode_alterar_itens_financeiros,
    usuario_pode_alterar_rateios_financeiros,
    usuario_pode_alterar_valores_financeiros,
    usuario_pode_aprovar_relatorio,
    usuario_pode_devolver_relatorio_ajuste,
    usuario_pode_editar_relatorio,
    usuario_pode_criar_relatorio,
    usuario_pode_duplicar_relatorio,
    usuario_pode_excluir_rascunho,
    usuario_pode_enviar_relatorio,
    usuario_pode_gerar_pdf_cliente,
    usuario_pode_gerar_pdf_interno,
    usuario_pode_mudar_status_financeiro,
    usuario_pode_acessar_manutencao,
    usuario_pode_gerenciar_politicas_manutencao,
    usuario_pode_gerenciar_emails_manutencao,
    usuario_pode_ver_dashboard_global,
    usuario_pode_atuar_como_financeiro,
    usuario_pode_gerenciar_clientes,
    usuario_pode_gerenciar_tecnicos,
    usuario_pode_gerenciar_adiantamentos,
    usuario_pode_gerenciar_cadastros,
    usuario_pode_reabrir_relatorio,
    usuario_pode_reabrir_relatorio_legado,
    usuario_pode_rejeitar_relatorio,
    usuario_pode_visualizar_relatorio,
    usuario_tem_acesso_total,
    usuario_pode_acessar_erp,
)
from .services.permissoes_service import (
    CodigoPermissao,
    NaturezaPermissao,
    PermissaoTecnica,
    avaliar_permissao_cutover,
    definir_override_permissao,
    estado_efetivo_override,
    listar_permissoes,
    obter_permissao,
    permissao_eh_mutacao,
    usuario_tem_permissao,
    usuario_tem_permissao_central,
    usuario_tem_perfil_somente_leitura_global,
    usuario_tem_full_access_erp,
    usuario_pode_acessar_central_permissoes,
    motor_central_ativo_para,
    usuario_esta_no_piloto,
)
from .context_processors import permissoes_erp
from .services.resumo_cliente_service import resumo_financeiro_por_cliente
from .services.clientes_valor_km_service import (
    clientes_relatorio_sem_valor_km,
    usuario_pode_configurar_valor_km,
)
from .services.help_center_service import usuario_pode_editar_ajuda
from .services.clientes_relatorio_service import resolver_cliente_empresa_grupo
from .services.financeiro_validator import validar_integridade_financeira_relatorio
from .services.km_financeiro_service import calcular_km_financeiro
from .services.periodo_despesa_service import calcular_diarias_periodo
from .services.politica_aprovacao_service import aplicar_politica_valor_aprovado_inicial
from .services.politica_valor_service import (
    resolver_politica_despesa,
    validar_configuracao_politica_empresas,
    valor_km_control_sul,
)
from .services.relatorio_performance_service import RelatorioPerformanceTracker
from .services.dashboard_service import get_dashboard_data
from .services.usuarios_permissoes_service import (
    CODIGOS_CENTRAL_USUARIOS_V1,
    PermissaoCentralError,
    permissoes_usuario_para_ui,
    preparar_preview_replicacao_permissoes,
    salvar_override_central,
)
from .services.notificacoes_service import obter_notificacoes_usuario
from .services.workflow_service import aprovar_relatorio
from .services.snapshot_service import criar_snapshot_financeiro
from .services.tecnicos_despesa_service import (
    remover_tecnicos_despesas_fora_relatorio,
    sync_tecnicos_despesa,
)
from .services.identidade.sincronizacao_service import (
    UsuarioExternoSnapshot,
    sincronizar_usuario_externo,
)
from . import views as relatorio_views


class _GrupoFake:
    def __init__(self, nomes=()):
        self.nomes = set(nomes)
        self._filtro = set()

    def filter(self, **kwargs):
        valores = kwargs.get("name__in")
        if valores is None and "name" in kwargs:
            valores = [kwargs["name"]]
        self._filtro = set(valores or [])
        return self

    def exists(self):
        return bool(self.nomes.intersection(self._filtro))


class _UsuarioFake:
    is_authenticated = True
    is_superuser = False
    pk = 1

    def __init__(self, username, grupos=()):
        self.username = username
        self.groups = _GrupoFake(grupos)

    def get_username(self):
        return self.username


class RelatorioPerformanceTrackerTests(SimpleTestCase):
    def setUp(self):
        self.factory = RequestFactory()

    def _request_post(self):
        return self.factory.post(
            "/relatorios/novo/",
            data={
                "despesas-TOTAL_FORMS": "2",
                "trechos-TOTAL_FORMS": "1",
                "tecnico_responsavel": "10",
                "tecnicos_equipe": ["11", "12"],
                "despesas-0-comprovante": SimpleUploadedFile(
                    "comprovante.pdf",
                    b"abc",
                    content_type="application/pdf",
                ),
            },
        )

    @override_settings(RELATORIO_PERF_ENABLED=False)
    def test_relatorio_perf_desligado_nao_emite_log(self):
        request = self._request_post()
        with patch("relatorios.services.relatorio_performance_service.logger.info") as info:
            tracker = RelatorioPerformanceTracker(request)
            with tracker.phase("validation"):
                pass
            tracker.finish(outcome="success", http_status=302)

        info.assert_not_called()

    @override_settings(RELATORIO_PERF_ENABLED=True, RELATORIO_PERF_SLOW_SECONDS=999)
    def test_relatorio_perf_ligado_registra_resumo_e_server_timing(self):
        request = self._request_post()
        with patch("relatorios.services.relatorio_performance_service.logger.info") as info:
            tracker = RelatorioPerformanceTracker(request)
            with tracker.phase("validation"):
                pass
            tracker.finish(outcome="validation_error", http_status=422)
            response = tracker.apply_server_timing(HttpResponse())

        mensagem = info.call_args.args[0]
        self.assertIn("[RELATORIO_PERF]", mensagem)
        self.assertIn("outcome=validation_error", mensagem)
        self.assertIn("http_status=422", mensagem)
        self.assertIn("files=1", mensagem)
        self.assertIn("upload_bytes=3", mensagem)
        self.assertIn("expenses=2", mensagem)
        self.assertIn("km=1", mensagem)
        self.assertIn("participants=3", mensagem)
        self.assertIn("validation;dur=", response["Server-Timing"])


class RelatorioFormMotivosClienteFrontendTests(SimpleTestCase):
    def _template_source(self):
        path = settings.BASE_DIR / "templates" / "relatorios" / "relatorio_form.html"
        return path.read_text(encoding="utf-8")

    def test_validacao_motivos_usa_flag_especifica(self):
        source = self._template_source()

        self.assertIn("let motivosInvalidos = false;", source)
        self.assertIn("if (motivosInvalidos) {", source)
        self.assertNotIn("if (invalido && erroMotivos && clientesRelatorio.length)", source)

    def test_motivo_vazio_bloqueia_envio_sem_depender_de_outros_erros(self):
        source = self._template_source()

        self.assertIn("motivosInvalidos = true;", source)
        self.assertIn("invalido = true;", source)
        self.assertIn(
            'adicionarErroSubmit("Informe o motivo da viagem para todos os clientes do relatório.");',
            source,
        )

    def test_rascunho_nao_valida_motivos_por_cliente(self):
        source = self._template_source()
        trecho = source[
            source.index('if (acaoSubmit !== "rascunho") {')
            : source.index('if (!tecnicosRelatorio.length)')
        ]

        self.assertIn("let motivosInvalidos = false;", trecho)
        self.assertIn(".motivo-cliente-textarea", trecho)


class RelatorioFormHospedagemFrontendTests(SimpleTestCase):
    def _custom_js_source(self):
        path = settings.BASE_DIR / "static" / "js" / "custom.js"
        return path.read_text(encoding="utf-8")

    def _template_source(self):
        path = settings.BASE_DIR / "templates" / "relatorios" / "relatorio_form.html"
        return path.read_text(encoding="utf-8")

    def test_datas_hospedagem_sao_identificadas_por_nome_ou_classe(self):
        source = self._custom_js_source()

        self.assertIn("function campoDataHospedagem(campo)", source)
        self.assertIn('campo?.classList?.contains("campo-hospedagem-entrada")', source)
        self.assertIn('campo?.classList?.contains("campo-hospedagem-saida")', source)
        self.assertIn('nome.endsWith("-data_inicio_hospedagem")', source)
        self.assertIn('nome.endsWith("-data_fim_hospedagem")', source)

    def test_datas_hospedagem_inativas_limpam_erro_sem_validar_periodo(self):
        source = self._custom_js_source()

        self.assertIn("function limparDatasHospedagemInativas(linha)", source)
        self.assertIn("if (!linha || linhaDespesaEhHospedagem(linha)) return;", source)
        self.assertIn('".campo-hospedagem-entrada, .campo-hospedagem-saida"', source)
        self.assertIn("UI.clearError(campo)", source)
        self.assertIn("if (!linhaDespesaEhHospedagem(linha))", source)
        self.assertIn("UI.clearError(campo);", source)
        self.assertIn("return;", source)

    def test_datas_hospedagem_ativas_continuam_validando_periodo(self):
        source = self._custom_js_source()

        trecho_regra_data = source[
            source.index("// Data fora do período (despesas e trechos)")
            : source.index("// Tipo obrigatório (select de despesas)")
        ]
        self.assertIn('test: c => c.type === "date" && (!!c.value || campoDataHospedagem(c))', trecho_regra_data)
        self.assertIn("const r = Validators.dataFora(campo);", trecho_regra_data)
        self.assertIn("r.ok ? UI.clearError(campo) : UI.setError(campo, r.msg);", trecho_regra_data)

    def test_mudanca_para_tipo_nao_hospedagem_limpa_erros_residuais(self):
        source = self._custom_js_source()

        trecho_tipo = source[
            source.index("// Tipo obrigatório (select de despesas)")
            : source.index("// Valor obrigatório (após touched)")
        ]
        self.assertIn('test: c => c.tagName === "SELECT" && c.name?.includes("-tipo")', trecho_tipo)
        self.assertIn('limparDatasHospedagemInativas(campo.closest(".linha-despesa"));', trecho_tipo)

    def test_demais_datas_e_alerta_de_erros_reais_permanecem(self):
        source = self._custom_js_source()

        self.assertIn("Validators.dataFora(campo)", source)
        self.assertIn('alert("Existem erros no formulário.");', source)
        self.assertIn('const temErro = linhasAtivas(".linha-despesa, .linha-trecho")', source)
        self.assertIn('.some(linha => linha.querySelector(".is-invalid"));', source)

    def test_validador_inline_identifica_datas_de_hospedagem(self):
        source = self._template_source()

        self.assertIn("function campoDataHospedagemFrontend(input)", source)
        self.assertIn('input?.classList?.contains("campo-hospedagem-entrada")', source)
        self.assertIn('input?.classList?.contains("campo-hospedagem-saida")', source)
        self.assertIn('nome.endsWith("-data_inicio_hospedagem")', source)
        self.assertIn('nome.endsWith("-data_fim_hospedagem")', source)

    def test_validador_inline_usa_tipo_da_despesa_para_hospedagem(self):
        source = self._template_source()

        self.assertIn("function linhaDespesaEhHospedagemFrontend(linha)", source)
        self.assertIn('select[name$="-tipo"], input[name$="-tipo"]', source)
        self.assertIn('return tipo === "hospedagem";', source)
        self.assertIn('input.closest(".linha-despesa")', source)

    def test_validador_inline_limpa_hospedagem_inativa_sem_bloquear_submit(self):
        source = self._template_source()
        trecho = source[
            source.index("function validarDatasFuturasFrontend(root = document)")
            : source.index("function validarDocumentosComprovanteFrontend(root = document)")
        ]

        self.assertIn("if (dataHospedagemInativa(input)) {", trecho)
        self.assertIn("limparValidacaoCampo(input);", trecho)
        self.assertIn("return;", trecho)
        self.assertLess(
            trecho.index("if (dataHospedagemInativa(input)) {"),
            trecho.index("if (input.value && input.value > HOJE_ISO)"),
        )

    def test_validador_inline_mantem_bloqueio_de_datas_futuras_reais(self):
        source = self._template_source()
        trecho = source[
            source.index("function validarDatasFuturasFrontend(root = document)")
            : source.index("function validarDocumentosComprovanteFrontend(root = document)")
        ]

        self.assertIn('root.querySelectorAll(\'input[type="date"]\').forEach(input => {', trecho)
        self.assertIn("if (input.value && input.value > HOJE_ISO) {", trecho)
        self.assertIn("invalido = true;", trecho)
        self.assertIn('marcarCampoInvalido(input, "Data não pode ser futura.");', trecho)


class RelatorioMapTilesFrontendTests(SimpleTestCase):
    templates_mapa = (
        "relatorio_form.html",
        "relatorio_detail.html",
        "relatorio_consulta.html",
    )

    def _template_source(self, nome_template):
        path = settings.BASE_DIR / "templates" / "relatorios" / nome_template
        return path.read_text(encoding="utf-8")

    def test_mapas_usam_tiles_sem_chave_de_api(self):
        for nome_template in self.templates_mapa:
            with self.subTest(template=nome_template):
                source = self._template_source(nome_template)

                self.assertNotIn("tile.openstreetmap.org", source)
                self.assertNotIn("basemaps.cartocdn.com", source)
                self.assertIn("server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map", source)

    def test_mapas_mantem_atribuicao_dos_tiles(self):
        for nome_template in self.templates_mapa:
            with self.subTest(template=nome_template):
                source = self._template_source(nome_template)

                self.assertIn("Tiles &copy; Esri", source)
                self.assertIn("OpenStreetMap contributors", source)


class ExtraAdminUsersTests(SimpleTestCase):
    @override_settings(EXTRA_ADMIN_USERS=["joao.martins"])
    def test_usuario_extra_admin_tem_acesso_administrativo(self):
        usuario = _UsuarioFake("JOAO.MARTINS")

        self.assertTrue(usuario_eh_admin_extra(usuario))
        self.assertTrue(usuario_tem_acesso_total(usuario))
        self.assertTrue(usuario_eh_administrativo(usuario))

    @override_settings(EXTRA_ADMIN_USERS=["joao.martins"])
    def test_usuario_fora_da_lista_nao_recebe_excecao(self):
        usuario = _UsuarioFake("usuario.comum")

        self.assertFalse(usuario_eh_admin_extra(usuario))
        self.assertFalse(usuario_tem_acesso_total(usuario))
        self.assertFalse(usuario_eh_administrativo(usuario))

    @override_settings(EXTRA_ADMIN_USERS=[])
    def test_admin_via_ad_continua_funcionando(self):
        usuario = _UsuarioFake("admin.ad", grupos=["Domain Admins"])

        self.assertFalse(usuario_eh_admin_extra(usuario))
        self.assertTrue(usuario_tem_acesso_total(usuario))
        self.assertTrue(usuario_eh_administrativo(usuario))

    def test_usuario_administrativo_pode_editar_e_enviar_rascunho(self):
        usuario = _UsuarioFake("jaciara.colvero", grupos=[GRUPO_ADMIN_ERP])
        relatorio = SimpleNamespace(
            pk=55,
            numero=None,
            status=StatusRelatorio.RASCUNHO,
            criado_por_id=999,
            criado_por=None,
            tecnico_responsavel=None,
            tecnico_reembolso=None,
        )

        self.assertFalse(usuario_tem_acesso_total(usuario))
        self.assertTrue(usuario_eh_administrativo(usuario))
        self.assertTrue(usuario_pode_editar_relatorio(usuario, relatorio))
        self.assertTrue(usuario_pode_enviar_relatorio(usuario, relatorio))

    def test_usuario_administrativo_nao_envia_status_nao_permitido(self):
        usuario = _UsuarioFake("jaciara.colvero", grupos=[GRUPO_ADMIN_ERP])
        relatorio = SimpleNamespace(
            pk=55,
            numero=None,
            status=StatusRelatorio.CONFERENCIA,
            criado_por_id=999,
            criado_por=None,
            tecnico_responsavel=None,
            tecnico_reembolso=None,
        )

        self.assertFalse(usuario_pode_enviar_relatorio(usuario, relatorio))

    def test_dono_nao_edita_relatorio_em_conferencia(self):
        usuario = _UsuarioFake("tecnico.dono")
        relatorio = SimpleNamespace(
            pk=56,
            numero=None,
            status=StatusRelatorio.CONFERENCIA,
            criado_por_id=usuario.pk,
            criado_por=None,
            tecnico_responsavel=None,
            tecnico_reembolso=None,
        )

        self.assertFalse(usuario_pode_editar_relatorio(usuario, relatorio))
        self.assertFalse(usuario_pode_enviar_relatorio(usuario, relatorio))

    def test_financeiro_nao_edita_relatorio_geral_em_conferencia(self):
        usuario = _UsuarioFake("financeiro", grupos=["Financeiro"])
        relatorio = SimpleNamespace(
            pk=57,
            numero=None,
            status=StatusRelatorio.CONFERENCIA,
            criado_por_id=999,
            criado_por=None,
            tecnico_responsavel=None,
            tecnico_reembolso=None,
        )

        self.assertFalse(usuario_pode_editar_relatorio(usuario, relatorio))
        self.assertFalse(usuario_pode_enviar_relatorio(usuario, relatorio))


class PermissoesServiceTests(SimpleTestCase):
    def _relatorio(self, status, criado_por_id=999, tecnico_email=""):
        return SimpleNamespace(
            pk=88,
            numero=None,
            status=status,
            criado_por_id=criado_por_id,
            criado_por=None,
            tecnico_responsavel=SimpleNamespace(
                pk=77,
                nome="Tecnico",
                email=tecnico_email,
            ) if tecnico_email else None,
            tecnico_reembolso=None,
        )

    def test_catalogo_nao_tem_codigos_duplicados(self):
        codigos = [permissao.codigo for permissao in listar_permissoes()]

        self.assertEqual(len(codigos), len(set(codigos)))
        self.assertIsNotNone(obter_permissao(CodigoPermissao.MANUTENCAO_ACESSAR))

    def test_codigo_inexistente_falha_fechado(self):
        usuario = _UsuarioFake("usuario.comum")

        self.assertFalse(usuario_tem_permissao(usuario, "codigo.inexistente"))

    def test_permissao_global_reproduz_regra_legada_permitida(self):
        usuario = _UsuarioFake("admin.erp", grupos=[GRUPO_ADMIN_ERP])

        self.assertEqual(
            usuario_pode_acessar_manutencao(usuario),
            usuario_tem_permissao(usuario, CodigoPermissao.MANUTENCAO_ACESSAR),
        )

    def test_permissao_global_reproduz_regra_legada_negada(self):
        usuario = _UsuarioFake("usuario.comum")

        self.assertEqual(
            usuario_pode_acessar_manutencao(usuario),
            usuario_tem_permissao(usuario, CodigoPermissao.MANUTENCAO_ACESSAR),
        )

    def test_superuser_preserva_acesso_herdado(self):
        usuario = _UsuarioFake("root")
        usuario.is_superuser = True

        self.assertTrue(usuario_tem_permissao(usuario, CodigoPermissao.ERP_ACESSAR))
        self.assertTrue(usuario_tem_permissao(usuario, CodigoPermissao.FINANCEIRO_ATUAR))
        self.assertTrue(usuario_tem_permissao(usuario, CodigoPermissao.MANUTENCAO_ACESSAR))

    def test_grupo_financeiro_preserva_regra_financeira(self):
        usuario = _UsuarioFake("financeiro", grupos=[GRUPO_FINANCEIRO])

        self.assertEqual(
            usuario_pode_atuar_como_financeiro(usuario),
            usuario_tem_permissao(usuario, CodigoPermissao.FINANCEIRO_ATUAR),
        )
        self.assertEqual(
            usuario_pode_atuar_como_financeiro(usuario),
            usuario_tem_permissao(usuario, CodigoPermissao.FINANCEIRO_ACESSAR),
        )

    def test_permissao_por_objeto_exige_objeto(self):
        usuario = _UsuarioFake("tecnico.dono")

        self.assertFalse(usuario_tem_permissao(usuario, CodigoPermissao.RELATORIOS_EDITAR))

    def test_permissao_por_objeto_reproduz_edicao_por_status(self):
        usuario = _UsuarioFake("tecnico.dono")
        relatorio = self._relatorio(StatusRelatorio.RASCUNHO, criado_por_id=usuario.pk)

        self.assertEqual(
            usuario_pode_editar_relatorio(usuario, relatorio),
            usuario_tem_permissao(usuario, CodigoPermissao.RELATORIOS_EDITAR, objeto=relatorio),
        )

    def test_permissao_por_status_bloqueia_status_finalizado(self):
        usuario = _UsuarioFake("admin.erp", grupos=[GRUPO_ADMIN_ERP])
        relatorio = self._relatorio(StatusRelatorio.APROVADO)

        self.assertEqual(
            usuario_pode_editar_relatorio(usuario, relatorio),
            usuario_tem_permissao(usuario, CodigoPermissao.RELATORIOS_EDITAR, objeto=relatorio),
        )

    def test_permissao_enviar_reproduz_regra_legada(self):
        usuario = _UsuarioFake("responsavel")
        usuario.email = "tecnico@empresa.test"
        relatorio = self._relatorio(
            StatusRelatorio.RASCUNHO,
            criado_por_id=999,
            tecnico_email="tecnico@empresa.test",
        )

        self.assertEqual(
            usuario_pode_enviar_relatorio(usuario, relatorio),
            usuario_tem_permissao(usuario, CodigoPermissao.RELATORIOS_ENVIAR, objeto=relatorio),
        )

    @override_settings(EXTRA_ADMIN_USERS=[])
    def test_reabrir_reproduz_regra_hardcoded_atual(self):
        usuario_autorizado = _UsuarioFake("control.local\\gabriel.oliveira")
        usuario_negado = _UsuarioFake("admin.erp", grupos=[GRUPO_ADMIN_ERP])

        self.assertEqual(usuario_pode_reabrir_relatorio(usuario_autorizado), usuario_pode_reabrir_relatorio_legado(usuario_autorizado))
        self.assertEqual(usuario_pode_reabrir_relatorio(usuario_negado), usuario_pode_reabrir_relatorio_legado(usuario_negado))


@override_settings(PERMISSOES_CENTRAL_ENABLED=False, ERP_FULL_ACCESS_USERS=[], EXTRA_ADMIN_USERS=[])
class PermissoesCutoverPrimeiroLoteFlagOffTests(TestCase):
    def setUp(self):
        self.User = get_user_model()
        self.admin = self.User.objects.create_user(username="admin.erp")
        self.comum = self.User.objects.create_user(username="usuario.comum")
        self.staff = self.User.objects.create_user(username="staff.user", is_staff=True)
        grupo_admin = Group.objects.create(name=GRUPO_ADMIN_ERP)
        self.admin.groups.add(grupo_admin)

    def test_flag_off_manutencao_preserva_regra_legada_e_ignora_override(self):
        definir_override_permissao(
            self.admin,
            CodigoPermissao.MANUTENCAO_ACESSAR,
            EstadoPermissaoUsuario.NEGAR,
            alterado_por=self.admin,
        )

        self.assertTrue(usuario_pode_acessar_manutencao(self.admin))
        self.assertFalse(usuario_pode_acessar_manutencao(self.comum))

    def test_flag_off_clientes_preserva_regra_legada_e_ignora_override(self):
        definir_override_permissao(
            self.admin,
            CodigoPermissao.CADASTROS_CLIENTES_GERENCIAR,
            EstadoPermissaoUsuario.NEGAR,
            alterado_por=self.admin,
        )

        self.assertTrue(usuario_pode_gerenciar_clientes(self.admin))
        self.assertFalse(usuario_pode_gerenciar_clientes(self.comum))

    def test_flag_off_valor_km_preserva_regra_legada_e_ignora_override(self):
        definir_override_permissao(
            self.admin,
            CodigoPermissao.CLIENTES_CONFIGURAR_VALOR_KM,
            EstadoPermissaoUsuario.NEGAR,
            alterado_por=self.admin,
        )

        self.assertTrue(usuario_pode_configurar_valor_km(self.admin))
        self.assertFalse(usuario_pode_configurar_valor_km(self.comum))

    def test_flag_off_ajuda_preserva_regra_legada_incluindo_staff(self):
        definir_override_permissao(
            self.staff,
            CodigoPermissao.AJUDA_EDITAR,
            EstadoPermissaoUsuario.NEGAR,
            alterado_por=self.admin,
        )

        self.assertTrue(usuario_pode_editar_ajuda(self.staff))
        self.assertFalse(usuario_pode_editar_ajuda(self.comum))

    def test_shadow_log_divergencia_sem_alterar_resultado_legado(self):
        with self.assertLogs("relatorios.services.permissoes_service", level="INFO") as logs:
            resultado = avaliar_permissao_cutover(
                self.admin,
                CodigoPermissao.MANUTENCAO_ACESSAR,
                True,
            )

        self.assertTrue(resultado)
        self.assertTrue(any("[PERMISSOES_SHADOW]" in mensagem for mensagem in logs.output))
        self.assertTrue(any("legacy=1 central=0" in mensagem for mensagem in logs.output))

    def test_shadow_log_central_permitido_nao_altera_negativa_legada(self):
        definir_override_permissao(
            self.comum,
            CodigoPermissao.CADASTROS_CLIENTES_GERENCIAR,
            EstadoPermissaoUsuario.PERMITIR,
            alterado_por=self.admin,
        )

        with self.assertLogs("relatorios.services.permissoes_service", level="INFO") as logs:
            resultado = avaliar_permissao_cutover(
                self.comum,
                CodigoPermissao.CADASTROS_CLIENTES_GERENCIAR,
                False,
            )

        self.assertFalse(resultado)
        self.assertTrue(any("legacy=0 central=1" in mensagem for mensagem in logs.output))

    def test_shadow_nao_loga_quando_resultados_iguais(self):
        with patch("relatorios.services.permissoes_service.logger.info") as info:
            resultado = avaliar_permissao_cutover(
                self.comum,
                CodigoPermissao.MANUTENCAO_ACESSAR,
                False,
            )

        self.assertFalse(resultado)
        info.assert_not_called()


@override_settings(PERMISSOES_CENTRAL_ENABLED=True, ERP_FULL_ACCESS_USERS=["CONTROL\\gabriel.oliveira"], EXTRA_ADMIN_USERS=[])
class PermissoesCutoverPrimeiroLoteFlagOnTests(TestCase):
    def setUp(self):
        self.User = get_user_model()
        self.operador = self.User.objects.create_user(username="operador")
        self.comum = self.User.objects.create_user(username="usuario.comum")
        self.superuser = self.User.objects.create_superuser(
            username="superuser.negocio",
            email="super@example.com",
            password="x",
        )
        self.staff = self.User.objects.create_user(username="staff.user", is_staff=True)
        self.full = self.User.objects.create_user(username="CONTROL\\gabriel.oliveira")
        self.domain = self.User.objects.create_user(username="domain.admin")
        self.admin_erp = self.User.objects.create_user(username="admin.erp")
        grupo_domain = Group.objects.create(name=GRUPO_DOMAIN_ADMINS)
        grupo_tecnico = Group.objects.create(name=GRUPO_TECNICO)
        grupo_admin = Group.objects.create(name=GRUPO_ADMIN_ERP)
        self.domain.groups.add(grupo_domain)
        self.operador.groups.add(grupo_tecnico)
        self.admin_erp.groups.add(grupo_admin)
        for usuario in [
            self.operador,
            self.comum,
            self.superuser,
            self.staff,
            self.full,
            self.domain,
            self.admin_erp,
        ]:
            _marcar_cadastro_usuario_completo(usuario)
            _permitir_entrada_erp_central(usuario, alterado_por=self.full)

    def _permitir(self, usuario, codigo):
        definir_override_permissao(
            usuario,
            codigo,
            EstadoPermissaoUsuario.PERMITIR,
            alterado_por=self.full,
        )

    def _negar(self, usuario, codigo):
        definir_override_permissao(
            usuario,
            codigo,
            EstadoPermissaoUsuario.NEGAR,
            alterado_por=self.full,
        )

    def test_flag_on_permitir_herdar_negar_e_full_protegido(self):
        self.assertFalse(usuario_pode_acessar_manutencao(self.comum))
        self._permitir(self.comum, CodigoPermissao.MANUTENCAO_ACESSAR)
        self.assertTrue(usuario_pode_acessar_manutencao(self.comum))
        self._negar(self.comum, CodigoPermissao.MANUTENCAO_ACESSAR)
        self.assertFalse(usuario_pode_acessar_manutencao(self.comum))
        self.assertTrue(usuario_pode_acessar_manutencao(self.full))

    def test_flag_on_superuser_staff_domain_admin_nao_concedem_negocio_central(self):
        self.assertFalse(usuario_pode_acessar_manutencao(self.superuser))
        self.assertFalse(usuario_pode_editar_ajuda(self.staff))
        self.assertFalse(usuario_pode_gerenciar_clientes(self.domain))

    def test_clientes_e_valor_km_sao_permissoes_separadas(self):
        self._permitir(self.comum, CodigoPermissao.CADASTROS_CLIENTES_GERENCIAR)
        self.assertTrue(usuario_pode_gerenciar_clientes(self.comum))
        self.assertFalse(usuario_pode_configurar_valor_km(self.comum))

        self._negar(self.comum, CodigoPermissao.CADASTROS_CLIENTES_GERENCIAR)
        self._permitir(self.comum, CodigoPermissao.CLIENTES_CONFIGURAR_VALOR_KM)
        self.assertFalse(usuario_pode_gerenciar_clientes(self.comum))
        self.assertTrue(usuario_pode_configurar_valor_km(self.comum))

    def test_backend_cliente_list_exige_permissao_central(self):
        cliente_url = reverse("relatorios:cliente_list")
        self.client.force_login(self.operador)
        resposta_negada = self.client.get(cliente_url)
        self.assertEqual(resposta_negada.status_code, 302)

        self._permitir(self.operador, CodigoPermissao.CADASTROS_CLIENTES_GERENCIAR)
        resposta_permitida = self.client.get(cliente_url)
        self.assertEqual(resposta_permitida.status_code, 200)

    def test_sidebar_flag_on_usa_permissoes_do_lote(self):
        request = RequestFactory().get("/")
        request.user = self.comum
        contexto = permissoes_erp(request)["permissoes_erp"]
        self.assertFalse(contexto["visualiza_clientes"])
        self.assertFalse(contexto["manutencao"])

        self._permitir(self.comum, CodigoPermissao.CADASTROS_CLIENTES_GERENCIAR)
        self._permitir(self.comum, CodigoPermissao.MANUTENCAO_ACESSAR)
        contexto = permissoes_erp(request)["permissoes_erp"]
        self.assertTrue(contexto["visualiza_clientes"])
        self.assertTrue(contexto["manutencao"])

        request.user = self.admin_erp
        contexto = permissoes_erp(request)["permissoes_erp"]
        self.assertFalse(contexto["visualiza_clientes"])
        self.assertFalse(contexto["visualiza_tecnicos"])
        self.assertFalse(contexto["visualiza_adiantamentos"])


@override_settings(
    PERMISSOES_CENTRAL_ENABLED=True,
    ERP_FULL_ACCESS_USERS=["full.cadastros"],
    EXTRA_ADMIN_USERS=[],
)
class PermissoesCutoverCadastrosFlagOnTests(TestCase):
    def setUp(self):
        self.User = get_user_model()
        self.operador = self.User.objects.create_user(username="cadastro.operador")
        self.full = self.User.objects.create_user(username="full.cadastros")
        for user in (self.operador, self.full):
            _marcar_cadastro_usuario_completo(user)
            _permitir_entrada_erp_central(user, alterado_por=self.full)
        self.cliente = Cliente.objects.create(
            nome="Cliente de teste",
            valor_km=Decimal("1.25"),
        )

    def _permitir(self, codigo, user=None):
        definir_override_permissao(
            user or self.operador,
            codigo,
            EstadoPermissaoUsuario.PERMITIR,
            alterado_por=self.full,
        )

    def test_permissoes_de_cada_cadastro_sao_independentes_nos_endpoints(self):
        self._permitir(CodigoPermissao.CADASTROS_CLIENTES_GERENCIAR)
        self.client.force_login(self.operador)

        self.assertEqual(self.client.get(reverse("relatorios:cliente_list")).status_code, 200)
        self.assertEqual(self.client.get(reverse("relatorios:tecnico_list")).status_code, 302)
        self.assertEqual(self.client.get(reverse("relatorios:adiantamento_list")).status_code, 302)

        self._permitir(CodigoPermissao.CADASTROS_TECNICOS_GERENCIAR)
        self.assertEqual(self.client.get(reverse("relatorios:tecnico_list")).status_code, 200)
        self.assertEqual(self.client.get(reverse("relatorios:adiantamento_list")).status_code, 302)

        self._permitir(CodigoPermissao.CADASTROS_ADIANTAMENTOS_GERENCIAR)
        self.assertEqual(self.client.get(reverse("relatorios:adiantamento_list")).status_code, 200)

    def test_capacidade_generica_nao_concede_cadastros_granulares(self):
        self.operador.groups.add(Group.objects.create(name=GRUPO_ADMIN_ERP))
        self._permitir(CodigoPermissao.CADASTROS_GERENCIAR)

        self.assertFalse(usuario_pode_gerenciar_cadastros(self.operador))
        self.assertFalse(
            usuario_tem_permissao_central(
                self.operador,
                CodigoPermissao.CADASTROS_GERENCIAR,
            )
        )
        self.assertFalse(usuario_pode_gerenciar_clientes(self.operador))
        self.assertFalse(usuario_pode_gerenciar_tecnicos(self.operador))
        self.assertFalse(usuario_pode_gerenciar_adiantamentos(self.operador))

    def test_negacao_explicitamente_configurada_bloqueia_o_endpoint(self):
        self._permitir(CodigoPermissao.CADASTROS_CLIENTES_GERENCIAR)
        definir_override_permissao(
            self.operador,
            CodigoPermissao.CADASTROS_CLIENTES_GERENCIAR,
            EstadoPermissaoUsuario.NEGAR,
            alterado_por=self.full,
        )
        self.client.force_login(self.operador)

        resposta = self.client.get(reverse("relatorios:cliente_list"))
        self.assertEqual(resposta.status_code, 302)

    def test_negacao_de_gerenciamento_nao_persiste_cliente(self):
        self.client.force_login(self.operador)
        quantidade = Cliente.objects.count()

        resposta = self.client.post(
            reverse("relatorios:cliente_create"),
            {"nome": "Tentativa sem permissao"},
        )

        self.assertEqual(resposta.status_code, 302)
        self.assertEqual(Cliente.objects.count(), quantidade)

    def test_negacao_de_adiantamentos_nao_persiste_post_direto(self):
        self.client.force_login(self.operador)
        quantidade = Adiantamento.objects.count()

        resposta = self.client.post(
            reverse("relatorios:adiantamento_create"),
            {"tecnico": "", "valor": "500.00", "tipo": TipoAdiantamento.ADIANTAMENTO},
        )

        self.assertEqual(resposta.status_code, 302)
        self.assertEqual(Adiantamento.objects.count(), quantidade)

    def test_gerenciar_cliente_nao_altera_km_nem_por_formulario_adulterado(self):
        self._permitir(CodigoPermissao.CADASTROS_CLIENTES_GERENCIAR)
        self.client.force_login(self.operador)
        url = reverse("relatorios:cliente_update", args=[self.cliente.pk])

        pagina = self.client.get(url)
        self.assertEqual(pagina.status_code, 200)
        self.assertNotIn("valor_km", pagina.context["form"].fields)

        resposta = self.client.post(
            url,
            {
                "nome": "Cliente atualizado",
                "ativo": "on",
                "valor_km": "99.99",
                "valor_km_observacao": "tentativa adulterada",
            },
        )
        self.assertEqual(resposta.status_code, 302)
        self.cliente.refresh_from_db()
        self.assertEqual(self.cliente.nome, "Cliente atualizado")
        self.assertEqual(self.cliente.valor_km, Decimal("1.25"))
        self.assertEqual(self.cliente.valor_km_observacao, "")

        resposta_km = self.client.post(
            reverse("relatorios:cliente_valor_km_salvar", args=[self.cliente.pk]),
            data=json.dumps({"valor_km": "88.00"}),
            content_type="application/json",
        )
        self.assertEqual(resposta_km.status_code, 403)
        self.cliente.refresh_from_db()
        self.assertEqual(self.cliente.valor_km, Decimal("1.25"))

    def test_permissao_de_km_nao_concede_gerenciamento_de_clientes(self):
        self._permitir(CodigoPermissao.CLIENTES_CONFIGURAR_VALOR_KM)
        self.client.force_login(self.operador)

        self.assertFalse(usuario_pode_gerenciar_clientes(self.operador))
        self.assertEqual(self.client.get(reverse("relatorios:cliente_list")).status_code, 302)
        resposta = self.client.post(
            reverse("relatorios:cliente_valor_km_salvar", args=[self.cliente.pk]),
            data=json.dumps({"valor_km": "2.50"}),
            content_type="application/json",
        )
        self.assertEqual(resposta.status_code, 200)
        self.cliente.refresh_from_db()
        self.assertEqual(self.cliente.valor_km, Decimal("2.50"))

    def test_ro_bloqueia_todas_as_capacidades_mutaveis_de_cadastro(self):
        codigos = (
            CodigoPermissao.CADASTROS_CLIENTES_GERENCIAR,
            CodigoPermissao.CADASTROS_TECNICOS_GERENCIAR,
            CodigoPermissao.CADASTROS_ADIANTAMENTOS_GERENCIAR,
            CodigoPermissao.CLIENTES_CONFIGURAR_VALOR_KM,
        )
        for codigo in codigos:
            self._permitir(codigo)
        definir_override_permissao(
            self.operador,
            CodigoPermissao.ERP_SOMENTE_LEITURA_GLOBAL,
            EstadoPermissaoUsuario.PERMITIR,
            alterado_por=self.full,
        )

        self.assertFalse(usuario_pode_gerenciar_clientes(self.operador))
        self.assertFalse(usuario_pode_gerenciar_tecnicos(self.operador))
        self.assertFalse(usuario_pode_gerenciar_adiantamentos(self.operador))
        self.assertFalse(usuario_pode_configurar_valor_km(self.operador))
        self.client.force_login(self.operador)
        self.assertEqual(self.client.get(reverse("relatorios:cliente_list")).status_code, 302)
        self.assertEqual(self.client.get(reverse("relatorios:tecnico_list")).status_code, 302)
        self.assertEqual(self.client.get(reverse("relatorios:adiantamento_list")).status_code, 302)

    def test_full_protegido_mantem_as_capacidades_granulares_sem_override(self):
        self.assertTrue(usuario_pode_gerenciar_clientes(self.full))
        self.assertTrue(usuario_pode_gerenciar_tecnicos(self.full))
        self.assertTrue(usuario_pode_gerenciar_adiantamentos(self.full))
        self.assertTrue(usuario_pode_configurar_valor_km(self.full))
        self.client.force_login(self.full)
        for name in (
            "relatorios:cliente_list",
            "relatorios:tecnico_list",
            "relatorios:adiantamento_list",
        ):
            with self.subTest(url=name):
                self.assertEqual(self.client.get(reverse(name)).status_code, 200)

    def test_full_nao_precisa_da_capacidade_generica(self):
        self.assertFalse(usuario_pode_gerenciar_cadastros(self.full))


@override_settings(
    PERMISSOES_CENTRAL_ENABLED=False,
    PERMISSOES_CENTRAL_PILOT_USERS=["cadastro.piloto"],
    ERP_FULL_ACCESS_USERS=[],
    EXTRA_ADMIN_USERS=[],
)
class PermissoesCutoverCadastrosPilotoTests(TestCase):
    def setUp(self):
        self.User = get_user_model()
        self.piloto = self.User.objects.create_user(username="cadastro.piloto")
        self.nao_piloto = self.User.objects.create_user(username="cadastro.legado")
        for user in (self.piloto, self.nao_piloto):
            _marcar_cadastro_usuario_completo(user)
        grupo_admin = Group.objects.create(name=GRUPO_ADMIN_ERP)
        self.piloto.groups.add(grupo_admin)
        self.nao_piloto.groups.add(grupo_admin)
        definir_override_permissao(
            self.piloto,
            CodigoPermissao.ERP_ACESSAR,
            EstadoPermissaoUsuario.PERMITIR,
            alterado_por=self.nao_piloto,
        )

    def test_piloto_e_nao_piloto_usam_motores_diferentes_na_mesma_rota(self):
        self.client.force_login(self.piloto)
        self.assertEqual(self.client.get(reverse("relatorios:cliente_list")).status_code, 302)

        definir_override_permissao(
            self.piloto,
            CodigoPermissao.CADASTROS_CLIENTES_GERENCIAR,
            EstadoPermissaoUsuario.PERMITIR,
            alterado_por=self.nao_piloto,
        )
        self.assertEqual(self.client.get(reverse("relatorios:cliente_list")).status_code, 200)

        self.client.force_login(self.nao_piloto)
        definir_override_permissao(
            self.nao_piloto,
            CodigoPermissao.CADASTROS_CLIENTES_GERENCIAR,
            EstadoPermissaoUsuario.NEGAR,
            alterado_por=self.nao_piloto,
        )
        self.assertEqual(self.client.get(reverse("relatorios:cliente_list")).status_code, 200)

    def test_remover_o_login_da_lista_retorna_usuario_ao_legado(self):
        self.client.force_login(self.piloto)
        self.assertEqual(self.client.get(reverse("relatorios:cliente_list")).status_code, 302)

        with self.settings(PERMISSOES_CENTRAL_PILOT_USERS=[]):
            self.assertEqual(self.client.get(reverse("relatorios:cliente_list")).status_code, 200)


@override_settings(
    PERMISSOES_CENTRAL_ENABLED=False,
    PERMISSOES_CENTRAL_PILOT_USERS=[],
    ERP_FULL_ACCESS_USERS=[],
    EXTRA_ADMIN_USERS=[],
)
class PermissoesCutoverCadastrosFlagOffTests(TestCase):
    def setUp(self):
        self.admin = get_user_model().objects.create_user(username="cadastro.admin.legado")
        _marcar_cadastro_usuario_completo(self.admin)
        self.admin.groups.add(Group.objects.create(name=GRUPO_ADMIN_ERP))

    def test_areas_de_cadastro_preservam_acesso_administrativo_legado(self):
        for codigo, helper in (
            (CodigoPermissao.CADASTROS_TECNICOS_GERENCIAR, usuario_pode_gerenciar_tecnicos),
            (CodigoPermissao.CADASTROS_ADIANTAMENTOS_GERENCIAR, usuario_pode_gerenciar_adiantamentos),
        ):
            definir_override_permissao(
                self.admin,
                codigo,
                EstadoPermissaoUsuario.NEGAR,
                alterado_por=self.admin,
            )
            self.assertTrue(helper(self.admin))

        self.client.force_login(self.admin)
        for name in (
            "relatorios:cliente_list",
            "relatorios:tecnico_list",
            "relatorios:adiantamento_list",
        ):
            with self.subTest(url=name):
                self.assertEqual(self.client.get(reverse(name)).status_code, 200)


class _RelatorioVisibilidadeMixin:
    def criar_relatorio_visibilidade(
        self,
        numero,
        criado_por,
        tecnico=None,
        status=StatusRelatorio.RASCUNHO,
    ):
        tecnico = tecnico or self.tecnico
        return RelatorioTecnico.objects.create(
            numero=str(numero),
            cliente=self.cliente,
            tecnico_responsavel=tecnico,
            cidade_atendimento="Curitiba",
            uf_atendimento="PR",
            tipo_localidade="interior",
            data_inicio=date(2026, 5, 1),
            data_fim=date(2026, 5, 2),
            motivo="Atendimento tecnico",
            criado_por=criado_por,
            status=status,
        )


def _marcar_cadastro_usuario_completo(usuario, first_name="Usuario", last_name=None):
    usuario.first_name = first_name
    usuario.last_name = last_name or usuario.username.replace(".", " ").title()
    username_email = usuario.username.replace("\\", ".")
    usuario.email = usuario.email or f"{username_email}@example.com"
    usuario.save(update_fields=["first_name", "last_name", "email"])
    PerfilUsuario.objects.update_or_create(
        usuario=usuario,
        defaults={"cadastro_confirmado_em": timezone.now()},
    )


def _permitir_entrada_erp_central(usuario, alterado_por=None):
    if usuario_tem_full_access_erp(usuario):
        return
    definir_override_permissao(
        usuario,
        CodigoPermissao.ERP_ACESSAR,
        EstadoPermissaoUsuario.PERMITIR,
        alterado_por=alterado_por,
    )


@override_settings(
    PERMISSOES_CENTRAL_ENABLED=False,
    PERMISSOES_CENTRAL_PILOT_USERS=[],
    ERP_FULL_ACCESS_USERS=["full.tecnicos"],
)
class CadastroManualTecnicoTests(TestCase):
    codigo = CodigoPermissao.CADASTROS_TECNICOS_CRIAR
    codigo_editar = CodigoPermissao.CADASTROS_TECNICOS_EDITAR_LOCAL

    def setUp(self):
        User = get_user_model()
        self.full = User.objects.create_user(username="full.tecnicos", is_superuser=True, is_staff=True)
        self.admin = User.objects.create_user(username="admin.tecnicos", is_superuser=True, is_staff=True)
        for usuario in (self.full, self.admin):
            _marcar_cadastro_usuario_completo(usuario)
            _permitir_entrada_erp_central(usuario)
        definir_override_permissao(self.admin, CodigoPermissao.CADASTROS_TECNICOS_GERENCIAR, "permitir")
        self.lista = reverse("relatorios:tecnico_list")
        self.novo = reverse("relatorios:tecnico_create")
        self.django_admin = reverse("admin:relatorios_tecnico_add")
        self.dados = {"nome": "Profissional local", "email": "Pessoa@Example.com", "ativo": "on"}

    def test_full_cadastra_tecnico_local_sem_conta_de_acesso(self):
        self.client.force_login(self.full)
        self.assertContains(self.client.get(self.lista), self.novo)
        form = self.client.get(self.novo)
        self.assertContains(form, "csrfmiddlewaretoken")
        for campo in ("nome", "email", "telefone", "setor", "funcao_setor", "ativo"):
            self.assertContains(form, f'name="{campo}"')
        setor = Setor.objects.create(nome="Operacional", slug="operacional")
        usuarios_antes = get_user_model().objects.count()
        dados_setor = {"setor": setor.pk, "telefone": "45999990000", "funcao_setor": "Técnico de campo"}
        with self.settings(PERMISSOES_CENTRAL_ENABLED=True):
            resposta = self.client.post(
                self.novo, {**self.dados, **dados_setor, "ad_username": "forjado", "origem_ad": "on"}
            )
        self.assertRedirects(resposta, self.lista)
        tecnico = Tecnico.objects.get(email="pessoa@example.com")
        self.assertEqual(tecnico.setor, setor)
        self.assertEqual(tecnico.funcao_setor, "Técnico de campo")
        self.assertEqual(tecnico.telefone, "45999990000")
        self.assertEqual(tecnico.setor_atualizado_por, self.full)
        self.assertTrue(tecnico.ativo)
        self.assertFalse(tecnico.origem_ad)
        self.assertIsNone(tecnico.ad_username)
        self.assertEqual(get_user_model().objects.count(), usuarios_antes)
        self.assertContains(self.client.get(reverse("relatorios:tecnico_detail", args=[tecnico.pk])), "Local")
        self.assertEqual(self.client.get(self.django_admin).status_code, 200)
        form_relatorio = RelatorioTecnicoForm(usuario=self.admin)
        for campo in ("tecnico_responsavel", "tecnicos_equipe", "tecnico_reembolso"):
            self.assertTrue(form_relatorio.fields[campo].queryset.filter(pk=tecnico.pk).exists())

    def test_post_sem_csrf_nao_cadastra_nem_para_full(self):
        client = DjangoClient(enforce_csrf_checks=True)
        client.force_login(self.full)
        self.assertEqual(client.post(self.novo, self.dados).status_code, 403)
        self.assertFalse(Tecnico.objects.filter(email__iexact=self.dados["email"]).exists())

    def test_rejeita_email_duplicado_sem_sobrescrever_cadastro_ad(self):
        original = Tecnico.objects.create(nome="Existente", email="PESSOA@example.com", origem_ad=True)
        self.client.force_login(self.full)
        resposta = self.client.post(self.novo, self.dados)
        self.assertContains(resposta, "Já existe um técnico cadastrado com este e-mail.")
        self.assertEqual(Tecnico.objects.filter(email__iexact=original.email).count(), 1)
        original.refresh_from_db()
        self.assertEqual(original.nome, "Existente")
        self.assertTrue(original.origem_ad)

    def test_superuser_sem_full_nao_cadastra_em_nenhum_motor(self):
        PermissaoUsuarioOverride.objects.create(usuario=self.admin, codigo=self.codigo, estado="permitir")
        self.client.force_login(self.admin)
        for central in (False, True):
            with self.subTest(central=central), self.settings(PERMISSOES_CENTRAL_ENABLED=central):
                self.assertNotContains(self.client.get(self.lista), self.novo)
                self.assertEqual(self.client.get(self.novo).status_code, 403)
                self.assertEqual(self.client.post(self.novo, self.dados).status_code, 403)
                self.assertEqual(self.client.get(self.django_admin).status_code, 403)
                self.assertEqual(self.client.post(self.django_admin, self.dados).status_code, 403)
        self.assertFalse(Tecnico.objects.filter(email__iexact=self.dados["email"]).exists())

    def test_capacidade_aparece_na_central_mas_nao_pode_ser_delegada(self):
        for usuario, esperado in ((self.full, "Permitido"), (self.admin, "Negado")):
            linhas = {item.permissao.codigo: item for item in permissoes_usuario_para_ui(usuario, self.full)}
            for codigo in (self.codigo, self.codigo_editar):
                self.assertTrue(linhas[codigo].readonly)
                self.assertEqual(linhas[codigo].estado_central, esperado)
        for codigo in (self.codigo, self.codigo_editar):
            with self.assertRaises(PermissaoCentralError):
                salvar_override_central(
                    administrador=self.full, usuario_alvo=self.admin, codigo=codigo, estado="permitir"
                )
            with self.assertRaises(PermissaoCentralError):
                preparar_preview_replicacao_permissoes(
                    administrador=self.full, usuario_fonte=self.admin,
                    destino_ids=[self.full.pk], codigos=[codigo], modo="exato",
                )
            self.assertFalse(PermissaoUsuarioOverride.objects.filter(codigo=codigo).exists())

    def test_full_edita_cadastro_local_existente_sem_criar_outro(self):
        tecnico = Tecnico.objects.create(nome="Antes", email="local@example.com")
        setor = Setor.objects.create(nome="Suporte", slug="suporte")
        editar = reverse("relatorios:tecnico_update", args=[tecnico.pk])
        detalhe = reverse("relatorios:tecnico_detail", args=[tecnico.pk])
        self.client.force_login(self.full)
        self.assertContains(self.client.get(self.lista), editar)
        self.assertContains(self.client.get(detalhe), editar)
        self.assertContains(self.client.get(editar), 'value="Antes"')
        dados = {
            "nome": "Depois", "email": "LOCAL@example.com", "telefone": "45999990000",
            "setor": setor.pk, "funcao_setor": "Suporte técnico", "ad_username": "forjado", "origem_ad": "on",
        }
        with self.settings(PERMISSOES_CENTRAL_ENABLED=True):
            self.assertRedirects(self.client.post(editar, dados), detalhe)
        tecnico.refresh_from_db()
        self.assertEqual(tecnico.nome, "Depois")
        self.assertEqual(tecnico.email, "local@example.com")
        self.assertEqual(tecnico.telefone, dados["telefone"])
        self.assertEqual(tecnico.funcao_setor, dados["funcao_setor"])
        self.assertEqual(tecnico.setor, setor)
        self.assertTrue(tecnico.setor_confirmado)
        self.assertEqual(tecnico.setor_atualizado_por, self.full)
        self.assertFalse(tecnico.ativo)
        self.assertFalse(tecnico.possui_vinculo_ad)
        self.assertFalse(RelatorioTecnicoForm().fields["tecnicos_equipe"].queryset.filter(pk=tecnico.pk).exists())

    def test_lista_e_endpoint_bloqueiam_vinculos_ad_ou_conta_de_acesso(self):
        contas_protegidas = (
            Tecnico.objects.create(nome="Importado", email="ad@example.com", origem_ad=True),
            Tecnico.objects.create(nome="Login AD", email="login@example.com", ad_username="login.ad"),
            Tecnico.objects.create(nome="Conta vinculada", email=self.admin.email.upper()),
        )
        self.client.force_login(self.full)
        lista = self.client.get(self.lista)
        for tecnico in contas_protegidas:
            with self.subTest(tecnico=tecnico.pk):
                editar = reverse("relatorios:tecnico_update", args=[tecnico.pk])
                self.assertNotContains(lista, editar)
                self.assertEqual(self.client.get(editar).status_code, 403)
                self.assertEqual(self.client.post(editar, self.dados).status_code, 403)
                tecnico.refresh_from_db()
                self.assertNotEqual(tecnico.nome, self.dados["nome"])

    def test_post_revalida_vinculo_ad_depois_de_abrir_formulario(self):
        tecnico = Tecnico.objects.create(nome="Antes", email="local@example.com")
        editar = reverse("relatorios:tecnico_update", args=[tecnico.pk])
        self.client.force_login(self.full)
        self.assertEqual(self.client.get(editar).status_code, 200)
        Tecnico.objects.filter(pk=tecnico.pk).update(ad_sincronizado_em=timezone.now())
        self.assertEqual(self.client.post(editar, self.dados).status_code, 403)
        tecnico.refresh_from_db()
        self.assertEqual(tecnico.nome, "Antes")

    def test_nao_permite_editar_tecnico_para_email_de_outro_cadastro_ou_usuario(self):
        tecnico = Tecnico.objects.create(nome="Antes", email="local@example.com")
        outro = Tecnico.objects.create(nome="Outro", email="outro@example.com")
        editar = reverse("relatorios:tecnico_update", args=[tecnico.pk])
        self.client.force_login(self.full)
        for email, erro in (
            (outro.email.upper(), "Já existe um técnico cadastrado com este e-mail."),
            (self.admin.email.upper(), "Este e-mail já está vinculado a uma conta de acesso."),
        ):
            with self.subTest(email=email):
                self.assertContains(self.client.post(editar, {**self.dados, "email": email}), erro)
                tecnico.refresh_from_db()
                self.assertEqual(tecnico.email, "local@example.com")
                self.assertEqual(tecnico.nome, "Antes")

    def test_superuser_sem_full_nao_edita_por_url_nem_com_override(self):
        tecnico = Tecnico.objects.create(nome="Antes", email="local@example.com")
        editar = reverse("relatorios:tecnico_update", args=[tecnico.pk])
        PermissaoUsuarioOverride.objects.create(usuario=self.admin, codigo=self.codigo_editar, estado="permitir")
        self.client.force_login(self.admin)
        for central in (False, True):
            with self.subTest(central=central), self.settings(PERMISSOES_CENTRAL_ENABLED=central):
                self.assertNotContains(self.client.get(self.lista), editar)
                self.assertEqual(self.client.get(editar).status_code, 403)
                self.assertEqual(self.client.post(editar, self.dados).status_code, 403)
        tecnico.refresh_from_db()
        self.assertEqual(tecnico.nome, "Antes")


class RelatorioStatusAutorizacaoTests(SimpleTestCase):
    def test_status_de_edicao_do_proprio_relatorio(self):
        self.assertTrue(status_permite_edicao_relatorio_proprio(StatusRelatorio.RASCUNHO))
        self.assertTrue(status_permite_edicao_relatorio_proprio(StatusRelatorio.AJUSTE))
        self.assertFalse(status_permite_edicao_relatorio_proprio(StatusRelatorio.CONFERENCIA))
        self.assertFalse(status_permite_edicao_relatorio_proprio(StatusRelatorio.APROVADO))
        self.assertFalse(status_permite_edicao_relatorio_proprio(StatusRelatorio.REJEITADO))

    def test_status_de_edicao_alheia_autorizada_bloqueia_conferencia(self):
        self.assertTrue(status_permite_edicao_relatorio_alheio_autorizado(StatusRelatorio.RASCUNHO))
        self.assertTrue(status_permite_edicao_relatorio_alheio_autorizado(StatusRelatorio.AJUSTE))
        self.assertFalse(status_permite_edicao_relatorio_alheio_autorizado(StatusRelatorio.CONFERENCIA))
        self.assertFalse(status_permite_edicao_relatorio_alheio_autorizado(StatusRelatorio.APROVADO))
        self.assertFalse(status_permite_edicao_relatorio_alheio_autorizado(StatusRelatorio.REJEITADO))

    def test_status_de_envio_e_reenvio(self):
        self.assertTrue(status_permite_envio_relatorio(StatusRelatorio.RASCUNHO))
        self.assertTrue(status_permite_envio_relatorio(StatusRelatorio.AJUSTE))
        self.assertFalse(status_permite_envio_relatorio(StatusRelatorio.CONFERENCIA))
        self.assertFalse(status_permite_envio_relatorio(StatusRelatorio.APROVADO))
        self.assertFalse(status_permite_envio_relatorio(StatusRelatorio.REJEITADO))


@override_settings(PERMISSOES_CENTRAL_ENABLED=False, ERP_FULL_ACCESS_USERS=[], EXTRA_ADMIN_USERS=[])
class PermissoesCutoverRelatoriosVisibilidadeFlagOffTests(_RelatorioVisibilidadeMixin, TestCase):
    def setUp(self):
        self.User = get_user_model()
        self.dono = self.User.objects.create_user(username="dono")
        self.outro = self.User.objects.create_user(username="outro")
        self.admin = self.User.objects.create_user(username="admin.erp")
        self.responsavel = self.User.objects.create_user(
            username="responsavel",
            email="responsavel@example.com",
        )
        grupo_admin = Group.objects.create(name=GRUPO_ADMIN_ERP)
        grupo_tecnico = Group.objects.create(name=GRUPO_TECNICO)
        self.admin.groups.add(grupo_admin)
        self.dono.groups.add(grupo_tecnico)
        self.outro.groups.add(grupo_tecnico)
        self.responsavel.groups.add(grupo_tecnico)
        for usuario in [self.dono, self.outro, self.admin, self.responsavel]:
            _marcar_cadastro_usuario_completo(usuario)
        self.cliente = Cliente.objects.create(nome="Cliente Visibilidade", cidade="Curitiba", uf="PR")
        self.tecnico = Tecnico.objects.create(nome="Tecnico Padrao", email="tecnico@example.com")
        self.tecnico_responsavel = Tecnico.objects.create(
            nome="Tecnico Responsavel",
            email="responsavel@example.com",
        )
        self.relatorio_dono = self.criar_relatorio_visibilidade(99001, self.dono)
        self.relatorio_outro = self.criar_relatorio_visibilidade(99002, self.outro)
        self.relatorio_responsavel = self.criar_relatorio_visibilidade(
            99003,
            self.outro,
            tecnico=self.tecnico_responsavel,
        )

    def test_flag_off_preserva_dono_admin_e_comportamento_legado_do_responsavel(self):
        self.assertTrue(usuario_pode_visualizar_relatorio(self.dono, self.relatorio_dono))
        self.assertTrue(usuario_pode_visualizar_relatorio(self.admin, self.relatorio_outro))
        self.assertEqual(
            usuario_pode_visualizar_relatorio(self.responsavel, self.relatorio_responsavel),
            False,
        )

    def test_flag_off_queryset_preserva_legado_e_override_nao_muda_produtivo(self):
        definir_override_permissao(
            self.dono,
            CodigoPermissao.RELATORIOS_VISUALIZAR_ALHEIOS,
            EstadoPermissaoUsuario.PERMITIR,
            alterado_por=self.admin,
        )

        ids = set(
            queryset_relatorios_visiveis(
                self.dono,
                RelatorioTecnico.objects.all(),
            ).values_list("pk", flat=True)
        )

        self.assertIn(self.relatorio_dono.pk, ids)
        self.assertNotIn(self.relatorio_outro.pk, ids)

    def test_flag_off_url_direta_mantem_comportamento_legado(self):
        self.client.force_login(self.dono)
        resposta = self.client.get(reverse("relatorios:relatorio_detail", args=[self.relatorio_outro.pk]))

        self.assertEqual(resposta.status_code, 404)

    def test_flag_off_shadow_loga_divergencia_de_visibilidade_sem_mudar_resultado(self):
        definir_override_permissao(
            self.dono,
            CodigoPermissao.RELATORIOS_VISUALIZAR_ALHEIOS,
            EstadoPermissaoUsuario.PERMITIR,
            alterado_por=self.admin,
        )

        with self.assertLogs("relatorios.services.permissoes_service", level="INFO") as logs:
            resultado = usuario_pode_visualizar_relatorio(self.dono, self.relatorio_outro)

        self.assertFalse(resultado)
        self.assertTrue(any("[PERMISSOES_SHADOW]" in mensagem for mensagem in logs.output))
        self.assertTrue(any("object=RelatorioTecnico" in mensagem for mensagem in logs.output))


@override_settings(PERMISSOES_CENTRAL_ENABLED=True, ERP_FULL_ACCESS_USERS=["CONTROL\\gabriel.oliveira"], EXTRA_ADMIN_USERS=[])
class PermissoesCutoverRelatoriosVisibilidadeFlagOnTests(_RelatorioVisibilidadeMixin, TestCase):
    def setUp(self):
        self.User = get_user_model()
        self.dono = self.User.objects.create_user(username="dono")
        self.outro = self.User.objects.create_user(username="outro")
        self.universal = self.User.objects.create_user(username="universal")
        self.superuser = self.User.objects.create_superuser(
            username="superuser.sem.full",
            email="superuser@example.com",
            password="x",
        )
        self.domain = self.User.objects.create_user(username="domain.admin")
        self.full = self.User.objects.create_user(username="CONTROL\\gabriel.oliveira")
        self.responsavel = self.User.objects.create_user(
            username="responsavel",
            email="responsavel@example.com",
        )
        grupo_domain = Group.objects.create(name=GRUPO_DOMAIN_ADMINS)
        grupo_tecnico = Group.objects.create(name=GRUPO_TECNICO)
        self.domain.groups.add(grupo_domain)
        self.dono.groups.add(grupo_tecnico)
        self.outro.groups.add(grupo_tecnico)
        self.universal.groups.add(grupo_tecnico)
        self.responsavel.groups.add(grupo_tecnico)
        for usuario in [
            self.dono,
            self.outro,
            self.universal,
            self.superuser,
            self.domain,
            self.full,
            self.responsavel,
        ]:
            _marcar_cadastro_usuario_completo(usuario)
            _permitir_entrada_erp_central(usuario, alterado_por=self.full)
        self.cliente = Cliente.objects.create(nome="Cliente Visibilidade Central", cidade="Curitiba", uf="PR")
        self.tecnico = Tecnico.objects.create(nome="Tecnico Padrao Central", email="tecnico.central@example.com")
        self.tecnico_responsavel = Tecnico.objects.create(
            nome="Tecnico Responsavel Central",
            email="responsavel@example.com",
        )
        self.relatorio_dono = self.criar_relatorio_visibilidade(99101, self.dono)
        self.relatorio_outro = self.criar_relatorio_visibilidade(99102, self.outro)
        self.relatorio_responsavel = self.criar_relatorio_visibilidade(
            99103,
            self.outro,
            tecnico=self.tecnico_responsavel,
        )

    def _permitir(self, usuario, codigo):
        definir_override_permissao(
            usuario,
            codigo,
            EstadoPermissaoUsuario.PERMITIR,
            alterado_por=self.full,
        )

    def _negar(self, usuario, codigo):
        definir_override_permissao(
            usuario,
            codigo,
            EstadoPermissaoUsuario.NEGAR,
            alterado_por=self.full,
        )

    def test_flag_on_dono_visualiza_proprio_e_sem_universal_nao_visualiza_alheio(self):
        self.assertTrue(usuario_pode_visualizar_relatorio(self.dono, self.relatorio_dono))
        self.assertFalse(usuario_pode_visualizar_relatorio(self.dono, self.relatorio_outro))

    def test_flag_on_permitir_visualizar_alheios_concede_e_negar_bloqueia(self):
        self._permitir(self.universal, CodigoPermissao.RELATORIOS_VISUALIZAR_ALHEIOS)
        self.assertTrue(usuario_pode_visualizar_relatorio(self.universal, self.relatorio_outro))

        self._negar(self.universal, CodigoPermissao.RELATORIOS_VISUALIZAR_ALHEIOS)
        self.assertFalse(usuario_pode_visualizar_relatorio(self.universal, self.relatorio_outro))

    def test_flag_on_tecnico_responsavel_sozinho_nao_visualiza_alheio(self):
        self.assertFalse(usuario_pode_visualizar_relatorio(self.responsavel, self.relatorio_responsavel))

    def test_flag_on_full_protegido_visualiza_alheio(self):
        self.assertTrue(usuario_pode_visualizar_relatorio(self.full, self.relatorio_outro))

    def test_flag_on_superuser_e_domain_admin_sozinhos_nao_visualizam_alheio(self):
        self.assertFalse(usuario_pode_visualizar_relatorio(self.superuser, self.relatorio_outro))
        self.assertFalse(usuario_pode_visualizar_relatorio(self.domain, self.relatorio_outro))

    def test_flag_on_queryset_sem_universal_contem_somente_criado_por(self):
        ids = set(
            queryset_relatorios_visiveis(
                self.dono,
                RelatorioTecnico.objects.all(),
            ).values_list("pk", flat=True)
        )

        self.assertIn(self.relatorio_dono.pk, ids)
        self.assertNotIn(self.relatorio_outro.pk, ids)
        self.assertNotIn(self.relatorio_responsavel.pk, ids)

    def test_flag_on_queryset_com_universal_inclui_alheios(self):
        self._permitir(self.universal, CodigoPermissao.RELATORIOS_VISUALIZAR_ALHEIOS)
        ids = set(
            queryset_relatorios_visiveis(
                self.universal,
                RelatorioTecnico.objects.all(),
            ).values_list("pk", flat=True)
        )

        self.assertIn(self.relatorio_dono.pk, ids)
        self.assertIn(self.relatorio_outro.pk, ids)

    def test_flag_on_listagem_e_url_direta_sao_consistentes(self):
        self.client.force_login(self.dono)
        resposta_negada = self.client.get(reverse("relatorios:relatorio_detail", args=[self.relatorio_outro.pk]))
        self.assertEqual(resposta_negada.status_code, 404)

        self._permitir(self.dono, CodigoPermissao.RELATORIOS_VISUALIZAR_ALHEIOS)
        resposta_permitida = self.client.get(reverse("relatorios:relatorio_detail", args=[self.relatorio_outro.pk]))
        self.assertEqual(resposta_permitida.status_code, 200)


@override_settings(PERMISSOES_CENTRAL_ENABLED=False, ERP_FULL_ACCESS_USERS=[], EXTRA_ADMIN_USERS=[])
class PermissoesCutoverRelatoriosEdicaoEnvioFlagOffTests(_RelatorioVisibilidadeMixin, TestCase):
    def setUp(self):
        self.User = get_user_model()
        self.dono = self.User.objects.create_user(username="dono")
        self.outro = self.User.objects.create_user(username="outro")
        self.admin = self.User.objects.create_user(username="admin.erp")
        self.responsavel = self.User.objects.create_user(
            username="responsavel",
            email="responsavel@example.com",
        )
        for usuario in [self.dono, self.outro, self.admin, self.responsavel]:
            _marcar_cadastro_usuario_completo(usuario)
        grupo_admin = Group.objects.create(name=GRUPO_ADMIN_ERP)
        grupo_tecnico = Group.objects.create(name=GRUPO_TECNICO)
        self.admin.groups.add(grupo_admin)
        self.dono.groups.add(grupo_tecnico)
        self.outro.groups.add(grupo_tecnico)
        self.responsavel.groups.add(grupo_tecnico)
        self.cliente = Cliente.objects.create(nome="Cliente Edicao Legado", cidade="Curitiba", uf="PR")
        self.tecnico = Tecnico.objects.create(nome="Tecnico Padrao Edicao", email="tecnico@example.com")
        self.tecnico_responsavel = Tecnico.objects.create(
            nome="Tecnico Responsavel Edicao",
            email="responsavel@example.com",
        )
        self.relatorio_dono = self.criar_relatorio_visibilidade(99201, self.dono)
        self.relatorio_dono_aprovado = self.criar_relatorio_visibilidade(
            99202,
            self.dono,
            status=StatusRelatorio.APROVADO,
        )
        self.relatorio_dono_conferencia = self.criar_relatorio_visibilidade(
            99203,
            self.dono,
            status=StatusRelatorio.CONFERENCIA,
        )
        self.relatorio_responsavel = self.criar_relatorio_visibilidade(
            99204,
            self.outro,
            tecnico=self.tecnico_responsavel,
        )

    def test_flag_off_dono_preserva_edicao_e_envio_por_status_legado(self):
        self.assertTrue(usuario_pode_editar_relatorio(self.dono, self.relatorio_dono))
        self.assertFalse(usuario_pode_editar_relatorio(self.dono, self.relatorio_dono_aprovado))
        self.assertTrue(usuario_pode_enviar_relatorio(self.dono, self.relatorio_dono))
        self.assertFalse(usuario_pode_enviar_relatorio(self.dono, self.relatorio_dono_conferencia))

    def test_flag_off_tecnico_responsavel_alheio_mantem_comportamento_legado(self):
        self.assertTrue(usuario_pode_editar_relatorio(self.responsavel, self.relatorio_responsavel))
        self.assertTrue(usuario_pode_enviar_relatorio(self.responsavel, self.relatorio_responsavel))

    def test_flag_off_administrativo_mantem_comportamento_legado(self):
        self.assertTrue(usuario_pode_editar_relatorio(self.admin, self.relatorio_responsavel))
        self.assertTrue(usuario_pode_enviar_relatorio(self.admin, self.relatorio_responsavel))

    def test_flag_off_override_central_divergente_nao_muda_resultado_e_loga_shadow(self):
        definir_override_permissao(
            self.responsavel,
            CodigoPermissao.RELATORIOS_VISUALIZAR_ALHEIOS,
            EstadoPermissaoUsuario.NEGAR,
            alterado_por=self.admin,
        )
        definir_override_permissao(
            self.responsavel,
            CodigoPermissao.RELATORIOS_EDITAR_ALHEIOS,
            EstadoPermissaoUsuario.NEGAR,
            alterado_por=self.admin,
        )

        with self.assertLogs("relatorios.services.permissoes_service", level="INFO") as logs:
            pode_editar = usuario_pode_editar_relatorio(self.responsavel, self.relatorio_responsavel)
            pode_enviar = usuario_pode_enviar_relatorio(self.responsavel, self.relatorio_responsavel)

        self.assertTrue(pode_editar)
        self.assertTrue(pode_enviar)
        mensagens = "\n".join(logs.output)
        self.assertIn("[PERMISSOES_SHADOW]", mensagens)
        self.assertIn(CodigoPermissao.RELATORIOS_EDITAR, mensagens)
        self.assertIn(CodigoPermissao.RELATORIOS_ENVIAR, mensagens)

    def test_flag_off_url_direta_de_edicao_preserva_legado(self):
        self.client.force_login(self.admin)
        resposta = self.client.get(reverse("relatorios:relatorio_update", args=[self.relatorio_responsavel.pk]))

        self.assertEqual(resposta.status_code, 200)

    def test_flag_off_botao_editar_na_listagem_preserva_legado(self):
        self.client.force_login(self.admin)
        resposta = self.client.get(reverse("relatorios:relatorio_list"))

        self.assertEqual(resposta.status_code, 200)
        self.assertContains(
            resposta,
            reverse("relatorios:relatorio_update", args=[self.relatorio_responsavel.pk]),
        )


@override_settings(
    PERMISSOES_CENTRAL_ENABLED=True,
    ERP_FULL_ACCESS_USERS=["CONTROL\\gabriel.oliveira"],
    EXTRA_ADMIN_USERS=[],
)
class PermissoesCutoverRelatoriosEdicaoEnvioFlagOnTests(_RelatorioVisibilidadeMixin, TestCase):
    def setUp(self):
        self.User = get_user_model()
        self.dono = self.User.objects.create_user(username="dono")
        self.outro = self.User.objects.create_user(username="outro")
        self.universal = self.User.objects.create_user(username="universal")
        self.editor = self.User.objects.create_user(username="editor")
        self.superuser = self.User.objects.create_superuser(
            username="superuser.sem.full",
            email="superuser@example.com",
            password="x",
        )
        self.domain = self.User.objects.create_user(username="domain.admin")
        self.full = self.User.objects.create_user(username="CONTROL\\gabriel.oliveira")
        self.responsavel = self.User.objects.create_user(
            username="responsavel",
            email="responsavel@example.com",
        )
        for usuario in [
            self.dono,
            self.outro,
            self.universal,
            self.editor,
            self.superuser,
            self.domain,
            self.full,
            self.responsavel,
        ]:
            _marcar_cadastro_usuario_completo(usuario)
            _permitir_entrada_erp_central(usuario, alterado_por=self.full)
        grupo_domain = Group.objects.create(name=GRUPO_DOMAIN_ADMINS)
        grupo_tecnico = Group.objects.create(name=GRUPO_TECNICO)
        self.domain.groups.add(grupo_domain)
        for usuario in [self.dono, self.outro, self.universal, self.editor, self.responsavel]:
            usuario.groups.add(grupo_tecnico)
        self.cliente = Cliente.objects.create(nome="Cliente Edicao Central", cidade="Curitiba", uf="PR")
        self.tecnico = Tecnico.objects.create(nome="Tecnico Padrao Central", email="tecnico.central@example.com")
        self.tecnico_responsavel = Tecnico.objects.create(
            nome="Tecnico Responsavel Central",
            email="responsavel@example.com",
        )
        self.relatorio_dono = self.criar_relatorio_visibilidade(99301, self.dono)
        self.relatorio_dono_aprovado = self.criar_relatorio_visibilidade(
            99302,
            self.dono,
            status=StatusRelatorio.APROVADO,
        )
        self.relatorio_dono_conferencia = self.criar_relatorio_visibilidade(
            99303,
            self.dono,
            status=StatusRelatorio.CONFERENCIA,
        )
        self.relatorio_outro = self.criar_relatorio_visibilidade(99304, self.outro)
        self.relatorio_outro_aprovado = self.criar_relatorio_visibilidade(
            99305,
            self.outro,
            status=StatusRelatorio.APROVADO,
        )
        self.relatorio_responsavel = self.criar_relatorio_visibilidade(
            99306,
            self.outro,
            tecnico=self.tecnico_responsavel,
        )

    def _permitir(self, usuario, codigo):
        definir_override_permissao(
            usuario,
            codigo,
            EstadoPermissaoUsuario.PERMITIR,
            alterado_por=self.full,
        )

    def _permitir_edicao_alheia(self, usuario):
        self._permitir(usuario, CodigoPermissao.RELATORIOS_VISUALIZAR_ALHEIOS)
        self._permitir(usuario, CodigoPermissao.RELATORIOS_EDITAR_ALHEIOS)

    def test_flag_on_edicao_propria_respeita_workflow_sem_toggle(self):
        self.assertTrue(usuario_pode_editar_relatorio(self.dono, self.relatorio_dono))
        self.assertFalse(usuario_pode_editar_relatorio(self.dono, self.relatorio_dono_aprovado))

    def test_flag_on_edicao_alheia_exige_visualizar_e_editar_alheios(self):
        self.assertFalse(usuario_pode_editar_relatorio(self.editor, self.relatorio_outro))

        self._permitir(self.universal, CodigoPermissao.RELATORIOS_VISUALIZAR_ALHEIOS)
        self.assertFalse(usuario_pode_editar_relatorio(self.universal, self.relatorio_outro))

        self._permitir_edicao_alheia(self.editor)
        self.assertTrue(usuario_pode_editar_relatorio(self.editor, self.relatorio_outro))
        self.assertFalse(usuario_pode_editar_relatorio(self.editor, self.relatorio_outro_aprovado))

    def test_flag_on_tecnico_responsavel_superuser_e_domain_nao_bypassam_edicao(self):
        self.assertFalse(usuario_pode_editar_relatorio(self.responsavel, self.relatorio_responsavel))
        self.assertFalse(usuario_pode_editar_relatorio(self.superuser, self.relatorio_outro))
        self.assertFalse(usuario_pode_editar_relatorio(self.domain, self.relatorio_outro))

    def test_flag_on_full_protegido_edita_respeitando_workflow(self):
        self.assertTrue(usuario_pode_editar_relatorio(self.full, self.relatorio_outro))
        self.assertFalse(usuario_pode_editar_relatorio(self.full, self.relatorio_outro_aprovado))

    def test_flag_on_envio_proprio_respeita_workflow_sem_toggle(self):
        self.assertTrue(usuario_pode_enviar_relatorio(self.dono, self.relatorio_dono))
        self.assertFalse(usuario_pode_enviar_relatorio(self.dono, self.relatorio_dono_conferencia))

    def test_flag_on_envio_alheio_e_derivado_de_visualizar_e_editar_alheios(self):
        self.assertFalse(usuario_pode_enviar_relatorio(self.editor, self.relatorio_outro))

        self._permitir(self.universal, CodigoPermissao.RELATORIOS_VISUALIZAR_ALHEIOS)
        self.assertFalse(usuario_pode_enviar_relatorio(self.universal, self.relatorio_outro))

        self._permitir_edicao_alheia(self.editor)
        self.assertTrue(usuario_pode_enviar_relatorio(self.editor, self.relatorio_outro))

    def test_flag_on_tecnico_responsavel_sozinho_nao_envia_alheio(self):
        self.assertFalse(usuario_pode_enviar_relatorio(self.responsavel, self.relatorio_responsavel))

    def test_flag_on_full_protegido_envia_respeitando_workflow(self):
        self.assertTrue(usuario_pode_enviar_relatorio(self.full, self.relatorio_outro))
        self.assertFalse(usuario_pode_enviar_relatorio(self.full, self.relatorio_dono_conferencia))

    def test_flag_on_relatorios_enviar_nao_exige_override_proprio(self):
        self._permitir_edicao_alheia(self.editor)

        self.assertFalse(
            PermissaoUsuarioOverride.objects.filter(
                usuario=self.editor,
                codigo=CodigoPermissao.RELATORIOS_ENVIAR,
            ).exists()
        )
        self.assertTrue(usuario_pode_enviar_relatorio(self.editor, self.relatorio_outro))

    def test_flag_on_post_direto_envio_alheio_sem_editar_alheios_e_bloqueado(self):
        self._permitir(self.universal, CodigoPermissao.RELATORIOS_VISUALIZAR_ALHEIOS)
        self.client.force_login(self.universal)

        resposta = self.client.post(
            reverse(
                "relatorios:relatorio_status",
                args=[self.relatorio_outro.pk, StatusRelatorio.CONFERENCIA],
            )
        )

        self.assertEqual(resposta.status_code, 302)
        self.relatorio_outro.refresh_from_db()
        self.assertEqual(self.relatorio_outro.status, StatusRelatorio.RASCUNHO)

    def test_flag_on_botao_editar_na_listagem_acompanha_backend(self):
        url_edicao = reverse("relatorios:relatorio_update", args=[self.relatorio_outro.pk])

        self._permitir(self.universal, CodigoPermissao.RELATORIOS_VISUALIZAR_ALHEIOS)
        self.client.force_login(self.universal)
        resposta_universal = self.client.get(reverse("relatorios:relatorio_list"))

        self.assertEqual(resposta_universal.status_code, 200)
        self.assertNotContains(resposta_universal, url_edicao)

        self._permitir_edicao_alheia(self.editor)
        self.client.force_login(self.editor)
        resposta_editor = self.client.get(reverse("relatorios:relatorio_list"))

        self.assertEqual(resposta_editor.status_code, 200)
        self.assertContains(resposta_editor, url_edicao)


@override_settings(PERMISSOES_CENTRAL_ENABLED=False, ERP_FULL_ACCESS_USERS=[], EXTRA_ADMIN_USERS=[])
class PermissoesCutoverFinanceiroAcessoFlagOffTests(TestCase):
    def setUp(self):
        self.User = get_user_model()
        self.financeiro = self.User.objects.create_user(username="financeiro.legado")
        self.operador = self.User.objects.create_user(username="operador")
        _marcar_cadastro_usuario_completo(self.financeiro)
        _marcar_cadastro_usuario_completo(self.operador)
        grupo_financeiro = Group.objects.create(name=GRUPO_FINANCEIRO)
        self.financeiro.groups.add(grupo_financeiro)

    def test_flag_off_preserva_acesso_operacional_legado(self):
        self.assertTrue(usuario_pode_atuar_como_financeiro(self.financeiro))
        self.assertTrue(usuario_pode_acessar_financeiro(self.financeiro))
        self.assertFalse(usuario_pode_acessar_financeiro(self.operador))

    def test_flag_off_override_divergente_nao_muda_decisao_e_loga_shadow(self):
        definir_override_permissao(
            self.financeiro,
            CodigoPermissao.FINANCEIRO_ACESSAR,
            EstadoPermissaoUsuario.NEGAR,
            alterado_por=self.operador,
        )

        with self.assertLogs("relatorios.services.permissoes_service", level="INFO") as logs:
            resultado = usuario_pode_acessar_financeiro(self.financeiro)

        self.assertTrue(resultado)
        mensagens = "\n".join(logs.output)
        self.assertIn("[PERMISSOES_SHADOW]", mensagens)
        self.assertIn(CodigoPermissao.FINANCEIRO_ACESSAR, mensagens)


@override_settings(
    PERMISSOES_CENTRAL_ENABLED=True,
    ERP_FULL_ACCESS_USERS=["CONTROL\\gabriel.oliveira"],
    EXTRA_ADMIN_USERS=[],
)
class PermissoesCutoverFinanceiroAcessoFlagOnTests(_RelatorioVisibilidadeMixin, TestCase):
    def setUp(self):
        self.User = get_user_model()
        self.operador = self.User.objects.create_user(username="operador")
        self.financeiro_grupo = self.User.objects.create_user(username="financeiro.grupo")
        self.gestor = self.User.objects.create_user(username="gestor")
        self.admin_erp = self.User.objects.create_user(username="admin.erp")
        self.domain = self.User.objects.create_user(username="domain.admin")
        self.superuser = self.User.objects.create_superuser(
            username="superuser.sem.full",
            email="superuser@example.com",
            password="x",
        )
        self.staff = self.User.objects.create_user(username="staff")
        self.staff.is_staff = True
        self.staff.save(update_fields=["is_staff"])
        self.full = self.User.objects.create_user(username="CONTROL\\gabriel.oliveira")
        self.dono = self.User.objects.create_user(username="dono")
        self.outro = self.User.objects.create_user(username="outro")
        for usuario in [
            self.operador,
            self.financeiro_grupo,
            self.gestor,
            self.admin_erp,
            self.domain,
            self.superuser,
            self.staff,
            self.full,
            self.dono,
            self.outro,
        ]:
            _marcar_cadastro_usuario_completo(usuario)
            _permitir_entrada_erp_central(usuario, alterado_por=self.full)

        grupo_tecnico = Group.objects.create(name=GRUPO_TECNICO)
        grupo_financeiro = Group.objects.create(name=GRUPO_FINANCEIRO)
        grupo_gestor = Group.objects.create(name=GRUPO_GESTOR)
        grupo_admin = Group.objects.create(name=GRUPO_ADMIN_ERP)
        grupo_domain = Group.objects.create(name=GRUPO_DOMAIN_ADMINS)

        self.financeiro_grupo.groups.add(grupo_financeiro)
        self.gestor.groups.add(grupo_gestor)
        self.admin_erp.groups.add(grupo_admin)
        self.domain.groups.add(grupo_domain)
        for usuario in [self.operador, self.dono, self.outro]:
            usuario.groups.add(grupo_tecnico)

        self.cliente = Cliente.objects.create(
            nome="Cliente Financeiro 4A",
            cidade="Curitiba",
            uf="PR",
        )
        self.tecnico = Tecnico.objects.create(
            nome="Tecnico Financeiro 4A",
            email="tecnico.financeiro.4a@example.com",
        )
        self.relatorio_conferencia = self.criar_relatorio_visibilidade(
            99401,
            self.outro,
            status=StatusRelatorio.CONFERENCIA,
        )
        ItemDespesa.objects.create(
            relatorio=self.relatorio_conferencia,
            data=date(2026, 5, 1),
            tipo=TipoDespesa.ALIMENTACAO,
            descricao="Almoco",
            valor=Decimal("45.00"),
        )

    def _permitir(self, usuario, codigo):
        definir_override_permissao(
            usuario,
            codigo,
            EstadoPermissaoUsuario.PERMITIR,
            alterado_por=self.full,
        )

    def _negar(self, usuario, codigo):
        definir_override_permissao(
            usuario,
            codigo,
            EstadoPermissaoUsuario.NEGAR,
            alterado_por=self.full,
        )

    def test_flag_on_financeiro_acessar_permitir_negar_default_e_full(self):
        self.assertFalse(usuario_pode_acessar_financeiro(self.operador))

        self._permitir(self.operador, CodigoPermissao.FINANCEIRO_ACESSAR)
        self.assertTrue(usuario_pode_acessar_financeiro(self.operador))

        self._negar(self.operador, CodigoPermissao.FINANCEIRO_ACESSAR)
        self.assertFalse(usuario_pode_acessar_financeiro(self.operador))

        self.assertTrue(usuario_pode_acessar_financeiro(self.full))

    def test_flag_on_grupos_e_flags_legados_nao_concedem_acesso_financeiro_central(self):
        self.assertFalse(usuario_pode_acessar_financeiro(self.financeiro_grupo))
        self.assertFalse(usuario_pode_acessar_financeiro(self.gestor))
        self.assertFalse(usuario_pode_acessar_financeiro(self.admin_erp))
        self.assertFalse(usuario_pode_acessar_financeiro(self.domain))
        self.assertFalse(usuario_pode_acessar_financeiro(self.superuser))
        self.assertFalse(usuario_pode_acessar_financeiro(self.staff))

    def test_flag_on_dono_ou_tecnico_nao_ganha_acesso_financeiro(self):
        self.assertFalse(usuario_pode_acessar_financeiro(self.dono))
        self.assertFalse(usuario_pode_acessar_financeiro(self.outro))

    def test_financeiro_acessar_nao_concede_visibilidade_de_relatorio_alheio(self):
        self._permitir(self.operador, CodigoPermissao.FINANCEIRO_ACESSAR)

        self.client.force_login(self.operador)
        resposta = self.client.get(
            reverse("relatorios:relatorio_detail", args=[self.relatorio_conferencia.pk])
        )

        self.assertEqual(resposta.status_code, 404)

    def test_avisos_financeiros_usam_acesso_operacional_sem_liberar_escrita(self):
        self._permitir(self.operador, CodigoPermissao.RELATORIOS_VISUALIZAR_ALHEIOS)
        self._permitir(self.operador, CodigoPermissao.FINANCEIRO_ACESSAR)

        self.client.force_login(self.operador)
        resposta = self.client.get(
            reverse("relatorios:relatorio_detail", args=[self.relatorio_conferencia.pk])
        )

        self.assertEqual(resposta.status_code, 200)
        self.assertContains(resposta, "card-atencao-financeiro")
        self.assertContains(resposta, "Resumo Financeiro")
        self.assertNotContains(resposta, 'data-tour="detail-aprovar-relatorio"')
        self.assertNotContains(resposta, "Corrigir valor de KM")

    def test_notificacao_conferencia_usa_financeiro_acessar_e_nao_grupo_legado(self):
        self._permitir(self.operador, CodigoPermissao.FINANCEIRO_ACESSAR)

        notificacoes_operador = obter_notificacoes_usuario(self.operador)
        notificacoes_grupo = obter_notificacoes_usuario(self.financeiro_grupo)

        self.assertTrue(
            any(item["tipo"] == "relatorios_conferencia" for item in notificacoes_operador)
        )
        self.assertFalse(
            any(item["tipo"] == "relatorios_conferencia" for item in notificacoes_grupo)
        )

    def test_aprovacao_e_pdf_interno_respeitam_workflow_e_dependencias_centrais(self):
        self._permitir(self.operador, CodigoPermissao.RELATORIOS_VISUALIZAR_ALHEIOS)
        self._permitir(self.operador, CodigoPermissao.FINANCEIRO_ACESSAR)
        self._permitir(self.operador, CodigoPermissao.RELATORIOS_APROVAR)
        self._permitir(self.operador, CodigoPermissao.RELATORIOS_PDF_INTERNO)
        self.client.force_login(self.operador)

        resposta_status = self.client.post(
            reverse(
                "relatorios:relatorio_status",
                args=[self.relatorio_conferencia.pk, StatusRelatorio.APROVADO],
            )
        )
        self.relatorio_conferencia.refresh_from_db()

        self.assertEqual(resposta_status.status_code, 302)
        self.assertEqual(self.relatorio_conferencia.status, StatusRelatorio.CONFERENCIA)

        self.relatorio_conferencia.status = StatusRelatorio.APROVADO
        self.relatorio_conferencia.save(update_fields=["status"])
        resposta_pdf = self.client.get(
            reverse("relatorios:relatorio_pdf_interno", args=[self.relatorio_conferencia.pk])
        )

        self.assertEqual(resposta_pdf.status_code, 302)


class _PermissoesWorkflowFinanceiroMixin(_RelatorioVisibilidadeMixin):
    def criar_usuario_completo(self, username, grupos=None, **kwargs):
        usuario = self.User.objects.create_user(username=username, **kwargs)
        _marcar_cadastro_usuario_completo(usuario)
        if motor_central_ativo_para(usuario) and not usuario_tem_full_access_erp(usuario):
            _permitir_entrada_erp_central(usuario)
        for grupo in grupos or []:
            usuario.groups.add(grupo)
        return usuario

    def criar_relatorio_workflow(self, criado_por, status=StatusRelatorio.CONFERENCIA):
        relatorio = self.criar_relatorio_visibilidade(
            99501 + RelatorioTecnico.objects.count(),
            criado_por,
            status=status,
        )
        relatorio.tecnico_reembolso = self.tecnico
        relatorio.save(update_fields=["tecnico_reembolso"])
        RelatorioCliente.objects.get_or_create(
            relatorio=relatorio,
            cliente=self.cliente,
            defaults={"motivo_viagem": "Atendimento tecnico"},
        )
        despesa = ItemDespesa.objects.create(
            relatorio=relatorio,
            data=date(2026, 5, 1),
            tipo=TipoDespesa.ALIMENTACAO,
            descricao="Almoco workflow",
            valor=Decimal("50.00"),
            valor_aprovado=Decimal("50.00"),
            quem_pagou=QuemPagou.EMPRESA,
        )
        DespesaCliente.objects.create(despesa=despesa, cliente=self.cliente)
        DespesaRateio.objects.create(
            despesa=despesa,
            cliente=self.cliente,
            valor_original=Decimal("50.00"),
            valor_final=Decimal("50.00"),
            percentual=Decimal("100.0000"),
        )
        return relatorio, despesa

    def permitir(self, usuario, codigo):
        definir_override_permissao(
            usuario,
            codigo,
            EstadoPermissaoUsuario.PERMITIR,
            alterado_por=self.full,
        )

    def negar(self, usuario, codigo):
        definir_override_permissao(
            usuario,
            codigo,
            EstadoPermissaoUsuario.NEGAR,
            alterado_por=self.full,
        )

    def preparar_usuario_acao_alheia(self, usuario, *codigos):
        self.permitir(usuario, CodigoPermissao.RELATORIOS_VISUALIZAR_ALHEIOS)
        self.permitir(usuario, CodigoPermissao.FINANCEIRO_ACESSAR)
        for codigo in codigos:
            self.permitir(usuario, codigo)


@override_settings(
    PERMISSOES_CENTRAL_ENABLED=True,
    ERP_FULL_ACCESS_USERS=["CONTROL\\gabriel.oliveira"],
    EXTRA_ADMIN_USERS=[],
)
class PermissoesCutoverEdicaoConferenciaTests(_PermissoesWorkflowFinanceiroMixin, TestCase):
    def setUp(self):
        self.User = get_user_model()
        self.grupo_tecnico = Group.objects.create(name=GRUPO_TECNICO)
        self.grupo_financeiro = Group.objects.create(name=GRUPO_FINANCEIRO)
        self.grupo_gestor = Group.objects.create(name=GRUPO_GESTOR)
        self.grupo_admin = Group.objects.create(name=GRUPO_ADMIN_ERP)
        self.grupo_domain = Group.objects.create(name=GRUPO_DOMAIN_ADMINS)
        self.full = self.criar_usuario_completo("CONTROL\\gabriel.oliveira", [self.grupo_tecnico])
        self.dono = self.criar_usuario_completo("dono", [self.grupo_tecnico])
        self.editor = self.criar_usuario_completo("editor", [self.grupo_tecnico])
        self.financeiro = self.criar_usuario_completo("financeiro", [self.grupo_financeiro])
        self.gestor = self.criar_usuario_completo("gestor", [self.grupo_gestor])
        self.domain = self.criar_usuario_completo("domain", [self.grupo_domain])
        self.superuser = self.User.objects.create_superuser(
            username="superuser.sem.full",
            email="superuser@example.com",
            password="x",
        )
        _marcar_cadastro_usuario_completo(self.superuser)
        self.cliente = Cliente.objects.create(nome="Cliente Workflow", cidade="Curitiba", uf="PR")
        self.tecnico = Tecnico.objects.create(nome="Tecnico Workflow", email="tecnico.workflow@example.com")
        self.relatorio, self.despesa = self.criar_relatorio_workflow(self.dono)

    def test_conferencia_pendente_bloqueia_edicao_geral_para_todos(self):
        self.preparar_usuario_acao_alheia(
            self.editor,
            CodigoPermissao.RELATORIOS_EDITAR_ALHEIOS,
        )
        usuarios = [
            self.dono,
            self.financeiro,
            self.gestor,
            self.domain,
            self.superuser,
            self.full,
            self.editor,
        ]

        for usuario in usuarios:
            with self.subTest(usuario=usuario.username):
                self.assertFalse(usuario_pode_editar_relatorio(usuario, self.relatorio))

    def test_botao_editar_nao_aparece_e_endpoint_edicao_bloqueia_conferencia(self):
        self.client.force_login(self.full)

        detalhe = self.client.get(reverse("relatorios:relatorio_detail", args=[self.relatorio.pk]))
        edicao = self.client.get(reverse("relatorios:relatorio_update", args=[self.relatorio.pk]))

        self.assertEqual(detalhe.status_code, 200)
        self.assertNotContains(detalhe, reverse("relatorios:relatorio_update", args=[self.relatorio.pk]))
        self.assertEqual(edicao.status_code, 302)
        self.assertIn(reverse("relatorios:relatorio_detail", args=[self.relatorio.pk]), edicao["Location"])

    def test_rascunho_e_ajuste_preservam_edicao_do_dono(self):
        relatorio_rascunho, _ = self.criar_relatorio_workflow(
            self.dono,
            status=StatusRelatorio.RASCUNHO,
        )
        relatorio_ajuste, _ = self.criar_relatorio_workflow(
            self.dono,
            status=StatusRelatorio.AJUSTE,
        )

        self.assertTrue(usuario_pode_editar_relatorio(self.dono, relatorio_rascunho))
        self.assertTrue(usuario_pode_editar_relatorio(self.dono, relatorio_ajuste))


@override_settings(PERMISSOES_CENTRAL_ENABLED=False, ERP_FULL_ACCESS_USERS=[], EXTRA_ADMIN_USERS=[])
class PermissoesCutoverFinanceiroWorkflowFlagOffTests(_PermissoesWorkflowFinanceiroMixin, TestCase):
    def setUp(self):
        self.User = get_user_model()
        self.grupo_financeiro = Group.objects.create(name=GRUPO_FINANCEIRO)
        self.full = self.criar_usuario_completo("full.local")
        self.financeiro = self.criar_usuario_completo("financeiro.legado", [self.grupo_financeiro])
        self.operador = self.criar_usuario_completo("operador")
        self.cliente = Cliente.objects.create(nome="Cliente Workflow Flag Off", cidade="Curitiba", uf="PR")
        self.tecnico = Tecnico.objects.create(nome="Tecnico Workflow Flag Off", email="tecnico.workflow.off@example.com")
        self.relatorio, self.despesa = self.criar_relatorio_workflow(self.operador)

    def test_flag_off_preserva_decisao_legada_das_tres_acoes(self):
        self.assertTrue(usuario_pode_aprovar_relatorio(self.financeiro, self.relatorio))
        self.assertTrue(usuario_pode_rejeitar_relatorio(self.financeiro, self.relatorio))
        self.assertTrue(usuario_pode_devolver_relatorio_ajuste(self.financeiro, self.relatorio))
        self.assertFalse(usuario_pode_aprovar_relatorio(self.operador, self.relatorio))

    def test_flag_off_divergencia_central_gera_shadow_sem_mudar_decisao(self):
        self.negar(self.financeiro, CodigoPermissao.RELATORIOS_APROVAR)

        with self.assertLogs("relatorios.services.permissoes_service", level="INFO") as logs:
            resultado = usuario_pode_aprovar_relatorio(self.financeiro, self.relatorio)

        self.assertTrue(resultado)
        mensagens = "\n".join(logs.output)
        self.assertIn("[PERMISSOES_SHADOW]", mensagens)
        self.assertIn(CodigoPermissao.RELATORIOS_APROVAR, mensagens)

    def test_flag_off_financeiro_legado_mantem_post_de_valores(self):
        self.client.force_login(self.financeiro)

        resposta = self.client.post(
            reverse("relatorios:relatorio_valores_financeiros", args=[self.relatorio.pk]),
            {f"despesa_{self.despesa.pk}_valor_aprovado": "40.00"},
            HTTP_ACCEPT="application/json",
        )
        self.despesa.refresh_from_db()

        self.assertEqual(resposta.status_code, 200)
        self.assertEqual(self.despesa.valor_aprovado, Decimal("40.00"))

    def test_bloqueio_legado_acontece_antes_de_consultar_relatorio(self):
        self.operador.groups.add(Group.objects.create(name=GRUPO_TECNICO))
        self.client.force_login(self.operador)
        pk = 999999
        urls = [
            reverse("relatorios:relatorio_valores_financeiros", args=[pk]),
            reverse("relatorios:relatorio_rateio_financeiro", args=[pk, "invalido", 1]),
            reverse("relatorios:relatorio_item_financeiro", args=[pk, "invalido", 1, "rejeitar"]),
        ]
        for url in urls:
            with self.subTest(url=url):
                resposta = self.client.post(url, HTTP_ACCEPT="application/json")
                self.assertRedirects(
                    resposta, reverse("relatorios:relatorio_detail", args=[pk]), fetch_redirect_response=False,
                )

    def test_pdf_interno_para_nao_financeiro_mantem_403_legado(self):
        self.operador.groups.add(Group.objects.create(name=GRUPO_TECNICO))
        self.client.force_login(self.operador)
        resposta = self.client.get(reverse("relatorios:relatorio_pdf_interno", args=[self.relatorio.pk]))
        self.assertEqual(resposta.status_code, 403)


@override_settings(
    PERMISSOES_CENTRAL_ENABLED=True,
    ERP_FULL_ACCESS_USERS=["CONTROL\\gabriel.oliveira"],
    EXTRA_ADMIN_USERS=[],
)
class PermissoesCutoverFinanceiroWorkflowFlagOnTests(_PermissoesWorkflowFinanceiroMixin, TestCase):
    def setUp(self):
        self.User = get_user_model()
        self.grupo_tecnico = Group.objects.create(name=GRUPO_TECNICO)
        self.grupo_financeiro = Group.objects.create(name=GRUPO_FINANCEIRO)
        self.grupo_gestor = Group.objects.create(name=GRUPO_GESTOR)
        self.grupo_admin = Group.objects.create(name=GRUPO_ADMIN_ERP)
        self.grupo_domain = Group.objects.create(name=GRUPO_DOMAIN_ADMINS)
        self.full = self.criar_usuario_completo("CONTROL\\gabriel.oliveira")
        self.dono = self.criar_usuario_completo("dono.workflow", [self.grupo_tecnico])
        self.operador = self.criar_usuario_completo("operador.workflow", [self.grupo_tecnico])
        self.financeiro = self.criar_usuario_completo("financeiro.grupo", [self.grupo_financeiro])
        self.gestor = self.criar_usuario_completo("gestor.grupo", [self.grupo_gestor])
        self.admin_erp = self.criar_usuario_completo("admin.erp", [self.grupo_admin])
        self.domain = self.criar_usuario_completo("domain.admin", [self.grupo_domain])
        self.staff = self.criar_usuario_completo("staff")
        self.staff.is_staff = True
        self.staff.save(update_fields=["is_staff"])
        self.superuser = self.User.objects.create_superuser(
            username="superuser.sem.full",
            email="superuser@example.com",
            password="x",
        )
        _marcar_cadastro_usuario_completo(self.superuser)
        self.cliente = Cliente.objects.create(nome="Cliente Workflow Flag On", cidade="Curitiba", uf="PR")
        self.tecnico = Tecnico.objects.create(nome="Tecnico Workflow Flag On", email="tecnico.workflow.on@example.com")
        self.relatorio, self.despesa = self.criar_relatorio_workflow(self.dono)

    def test_grupos_e_flags_legados_nao_concedem_acoes_centrais(self):
        for usuario in [
            self.financeiro,
            self.gestor,
            self.admin_erp,
            self.domain,
            self.staff,
            self.superuser,
        ]:
            with self.subTest(usuario=usuario.username):
                self.assertFalse(usuario_pode_aprovar_relatorio(usuario, self.relatorio))
                self.assertFalse(usuario_pode_rejeitar_relatorio(usuario, self.relatorio))
                self.assertFalse(usuario_pode_devolver_relatorio_ajuste(usuario, self.relatorio))

    def test_full_tem_capacidade_mas_respeita_workflow(self):
        self.assertTrue(usuario_pode_aprovar_relatorio(self.full, self.relatorio))
        relatorio_aprovado, _ = self.criar_relatorio_workflow(
            self.dono,
            status=StatusRelatorio.APROVADO,
        )
        self.assertTrue(usuario_pode_reabrir_relatorio(self.full, relatorio_aprovado))
        self.assertFalse(usuario_pode_reabrir_relatorio(self.full, self.relatorio))
        relatorio_rascunho, _ = self.criar_relatorio_workflow(
            self.dono,
            status=StatusRelatorio.RASCUNHO,
        )

        self.assertFalse(usuario_pode_aprovar_relatorio(self.full, relatorio_rascunho))

    def test_capacidade_agrupada_e_status_administrativo_nao_concedem_poder(self):
        self.permitir(self.operador, CodigoPermissao.FINANCEIRO_ATUAR)
        self.permitir(self.operador, CodigoPermissao.RELATORIOS_ALTERAR_STATUS_ADMIN)

        self.assertFalse(usuario_pode_acessar_financeiro(self.operador))
        self.assertFalse(
            usuario_pode_alterar_valores_financeiros(self.operador, self.relatorio)
        )
        self.assertFalse(usuario_pode_aprovar_relatorio(self.operador, self.relatorio))
        self.assertFalse(usuario_pode_mudar_status_financeiro(self.operador, self.relatorio))

    def test_permissoes_de_workflow_sao_independentes(self):
        self.preparar_usuario_acao_alheia(self.operador, CodigoPermissao.RELATORIOS_APROVAR)
        self.assertTrue(usuario_pode_aprovar_relatorio(self.operador, self.relatorio))
        self.assertFalse(usuario_pode_rejeitar_relatorio(self.operador, self.relatorio))
        self.assertFalse(usuario_pode_devolver_relatorio_ajuste(self.operador, self.relatorio))

        self.negar(self.operador, CodigoPermissao.RELATORIOS_APROVAR)
        self.assertFalse(usuario_pode_aprovar_relatorio(self.operador, self.relatorio))

        self.permitir(self.operador, CodigoPermissao.RELATORIOS_REJEITAR)
        self.assertTrue(usuario_pode_rejeitar_relatorio(self.operador, self.relatorio))

        self.permitir(self.operador, CodigoPermissao.RELATORIOS_DEVOLVER_AJUSTE)
        self.assertTrue(usuario_pode_devolver_relatorio_ajuste(self.operador, self.relatorio))

    def test_acao_alheia_exige_visualizacao_universal(self):
        self.permitir(self.operador, CodigoPermissao.FINANCEIRO_ACESSAR)
        self.permitir(self.operador, CodigoPermissao.RELATORIOS_APROVAR)

        self.assertFalse(usuario_pode_aprovar_relatorio(self.operador, self.relatorio))

        self.permitir(self.operador, CodigoPermissao.RELATORIOS_VISUALIZAR_ALHEIOS)
        self.assertTrue(usuario_pode_aprovar_relatorio(self.operador, self.relatorio))

    def test_botoes_do_detail_acompanham_permissoes_independentes(self):
        self.permitir(self.operador, CodigoPermissao.RELATORIOS_VISUALIZAR_ALHEIOS)
        self.permitir(self.operador, CodigoPermissao.FINANCEIRO_ACESSAR)
        self.permitir(self.operador, CodigoPermissao.RELATORIOS_DEVOLVER_AJUSTE)
        self.client.force_login(self.operador)

        resposta = self.client.get(reverse("relatorios:relatorio_detail", args=[self.relatorio.pk]))

        self.assertEqual(resposta.status_code, 200)
        self.assertNotContains(resposta, 'data-tour="detail-aprovar-relatorio"')
        self.assertContains(resposta, 'data-tour="detail-solicitar-ajuste"')
        self.assertNotContains(resposta, 'data-tour="detail-rejeitar-relatorio"')

    def test_post_manual_sem_permissao_especifica_e_bloqueado(self):
        self.permitir(self.operador, CodigoPermissao.RELATORIOS_VISUALIZAR_ALHEIOS)
        self.permitir(self.operador, CodigoPermissao.FINANCEIRO_ACESSAR)
        self.client.force_login(self.operador)

        resposta = self.client.post(
            reverse(
                "relatorios:relatorio_status",
                args=[self.relatorio.pk, StatusRelatorio.APROVADO],
            )
        )
        self.relatorio.refresh_from_db()

        self.assertEqual(resposta.status_code, 302)
        self.assertEqual(self.relatorio.status, StatusRelatorio.CONFERENCIA)

    def test_aprovar_isolado_nao_altera_valores_por_post_adulterado(self):
        self.preparar_usuario_acao_alheia(self.operador, CodigoPermissao.RELATORIOS_APROVAR)
        self.client.force_login(self.operador)

        with patch("relatorios.services.workflow_service._aplicar_politicas_iniciais_relatorio"):
            resposta = self.client.post(
                reverse(
                    "relatorios:relatorio_status",
                    args=[self.relatorio.pk, StatusRelatorio.APROVADO],
                ),
                {f"despesa_{self.despesa.pk}_valor_aprovado": "10.00"},
            )
        self.relatorio.refresh_from_db()
        self.despesa.refresh_from_db()

        self.assertEqual(resposta.status_code, 302)
        self.assertEqual(self.relatorio.status, StatusRelatorio.APROVADO)
        self.assertEqual(self.despesa.valor_aprovado, Decimal("50.00"))

    def test_acessar_financeiro_sem_capacidade_nao_muta_valores_itens_ou_rateios(self):
        self.permitir(self.operador, CodigoPermissao.FINANCEIRO_ACESSAR)
        self.permitir(self.operador, CodigoPermissao.RELATORIOS_VISUALIZAR_ALHEIOS)
        self.client.force_login(self.operador)

        respostas = [
            self.client.post(
                reverse("relatorios:relatorio_valores_financeiros", args=[self.relatorio.pk]),
                {f"despesa_{self.despesa.pk}_valor_aprovado": "10.00"},
                HTTP_ACCEPT="application/json",
            ),
            self.client.post(
                reverse(
                    "relatorios:relatorio_item_financeiro",
                    args=[self.relatorio.pk, "despesa", self.despesa.pk, "rejeitar"],
                ),
                {"motivo_rejeicao": "Teste de bloqueio"},
                HTTP_ACCEPT="application/json",
            ),
            self.client.post(
                reverse(
                    "relatorios:relatorio_rateio_financeiro",
                    args=[self.relatorio.pk, "despesa", self.despesa.pk],
                ),
                data=json.dumps({"rateios": [{"cliente_id": self.cliente.pk, "valor_final": "50.00"}]}),
                content_type="application/json",
            ),
        ]

        self.relatorio.refresh_from_db()
        self.despesa.refresh_from_db()
        rateio = self.despesa.rateios.get(cliente=self.cliente)
        self.assertEqual([resposta.status_code for resposta in respostas], [403, 403, 403])
        self.assertEqual(self.relatorio.status, StatusRelatorio.CONFERENCIA)
        self.assertEqual(self.despesa.valor_aprovado, Decimal("50.00"))
        self.assertFalse(self.despesa.rejeitado)
        self.assertEqual(rateio.valor_final, Decimal("50.00"))

    def test_alterar_valores_nao_concede_itens_rateios_ou_aprovacao(self):
        self.preparar_usuario_acao_alheia(
            self.operador, CodigoPermissao.FINANCEIRO_ALTERAR_VALORES
        )
        self.assertTrue(
            usuario_pode_alterar_valores_financeiros(self.operador, self.relatorio)
        )
        self.assertFalse(
            usuario_pode_alterar_itens_financeiros(self.operador, self.relatorio)
        )
        self.assertFalse(
            usuario_pode_alterar_rateios_financeiros(self.operador, self.relatorio)
        )
        self.assertFalse(usuario_pode_aprovar_relatorio(self.operador, self.relatorio))

    def test_itens_e_rateios_requerem_capacidades_independentes(self):
        self.preparar_usuario_acao_alheia(
            self.operador, CodigoPermissao.FINANCEIRO_ALTERAR_ITENS
        )
        self.assertTrue(
            usuario_pode_alterar_itens_financeiros(self.operador, self.relatorio)
        )
        self.assertFalse(
            usuario_pode_alterar_valores_financeiros(self.operador, self.relatorio)
        )
        self.assertFalse(
            usuario_pode_alterar_rateios_financeiros(self.operador, self.relatorio)
        )

        self.permitir(self.operador, CodigoPermissao.FINANCEIRO_ALTERAR_RATEIOS)
        self.assertTrue(
            usuario_pode_alterar_rateios_financeiros(self.operador, self.relatorio)
        )
        self.assertFalse(usuario_pode_aprovar_relatorio(self.operador, self.relatorio))

    def test_financeiro_somente_leitura_nao_ve_controles_de_escrita(self):
        self.permitir(self.operador, CodigoPermissao.RELATORIOS_VISUALIZAR_ALHEIOS)
        self.permitir(self.operador, CodigoPermissao.FINANCEIRO_ACESSAR)
        self.client.force_login(self.operador)

        resposta = self.client.get(
            reverse("relatorios:relatorio_detail", args=[self.relatorio.pk])
        )

        self.assertEqual(resposta.status_code, 200)
        self.assertContains(resposta, 'name="despesa_' + str(self.despesa.pk) + '_valor_aprovado"')
        self.assertContains(resposta, "disabled")
        self.assertNotContains(resposta, 'class="btn btn-primary btn-sm rateio-salvar"')
        self.assertNotContains(resposta, 'data-tour="detail-aprovar-relatorio"')

    def test_reabrir_exige_capacidade_e_status_do_workflow(self):
        self.relatorio.status = StatusRelatorio.APROVADO
        self.relatorio.save(update_fields=["status"])
        self.permitir(self.operador, CodigoPermissao.FINANCEIRO_ACESSAR)
        self.permitir(self.operador, CodigoPermissao.RELATORIOS_REABRIR)
        self.client.force_login(self.operador)

        negada = self.client.post(
            reverse("relatorios:relatorio_reabrir", args=[self.relatorio.pk])
        )
        self.relatorio.refresh_from_db()
        self.assertEqual(negada.status_code, 403)
        self.assertEqual(self.relatorio.status, StatusRelatorio.APROVADO)

        self.permitir(self.operador, CodigoPermissao.RELATORIOS_VISUALIZAR_ALHEIOS)
        with patch("relatorios.views.reabrir_relatorio_aprovado", return_value=self.relatorio) as reabrir:
            permitida = self.client.post(
                reverse("relatorios:relatorio_reabrir", args=[self.relatorio.pk])
            )
        self.assertEqual(permitida.status_code, 302)
        reabrir.assert_called_once_with(self.relatorio.pk, self.operador)

        self.relatorio.status = StatusRelatorio.CONFERENCIA
        self.relatorio.save(update_fields=["status"])
        self.assertFalse(usuario_pode_reabrir_relatorio(self.operador, self.relatorio))

    def test_pdf_interno_exige_capacidade_independente_e_status_final(self):
        self.relatorio.status = StatusRelatorio.APROVADO
        self.relatorio.save(update_fields=["status"])
        self.preparar_usuario_acao_alheia(
            self.operador, CodigoPermissao.FINANCEIRO_ALTERAR_VALORES
        )
        self.client.force_login(self.operador)

        negada = self.client.get(
            reverse("relatorios:relatorio_pdf_interno", args=[self.relatorio.pk])
        )
        self.assertEqual(negada.status_code, 403)
        self.assertFalse(usuario_pode_gerar_pdf_interno(self.operador, self.relatorio))

        self.preparar_usuario_acao_alheia(
            self.operador, CodigoPermissao.RELATORIOS_PDF_INTERNO
        )
        self.assertTrue(usuario_pode_gerar_pdf_interno(self.operador, self.relatorio))
        fake_weasyprint = SimpleNamespace(
            HTML=lambda **kwargs: SimpleNamespace(write_pdf=lambda **options: b"%PDF-test"),
            CSS=lambda **kwargs: object(),
        )
        with patch.dict(sys.modules, {"weasyprint": fake_weasyprint}), patch(
            "relatorios.services.pdf_table_layout._pango_modules",
            return_value=None,
        ), patch(
            "relatorios.views.render_to_string", return_value="<html></html>"
        ):
            permitida = self.client.get(
                reverse("relatorios:relatorio_pdf_interno", args=[self.relatorio.pk])
            )
        self.assertEqual(permitida.status_code, 200)
        self.assertEqual(permitida["Content-Type"], "application/pdf")

        self.relatorio.status = StatusRelatorio.CONFERENCIA
        self.relatorio.save(update_fields=["status"])
        negada_por_status = self.client.get(
            reverse("relatorios:relatorio_pdf_interno", args=[self.relatorio.pk])
        )
        self.assertEqual(negada_por_status.status_code, 403)
        self.assertFalse(usuario_pode_gerar_pdf_interno(self.operador, self.relatorio))


@override_settings(
    PERMISSOES_CENTRAL_ENABLED=True,
    ERP_FULL_ACCESS_USERS=["CONTROL\\gabriel.oliveira"],
    EXTRA_ADMIN_USERS=[],
)
class PermissoesCentralMotorTests(TestCase):
    def setUp(self):
        self.User = get_user_model()
        self.dono = self.User.objects.create_user(username="dono")
        self.outro = self.User.objects.create_user(username="outro")

    def _relatorio(self, status, criado_por):
        return SimpleNamespace(
            pk=99,
            status=status,
            criado_por_id=criado_por.pk,
        )

    def _permitir(self, usuario, codigo):
        definir_override_permissao(
            usuario,
            codigo,
            EstadoPermissaoUsuario.PERMITIR,
            alterado_por=self.dono,
        )

    def _negar(self, usuario, codigo):
        definir_override_permissao(
            usuario,
            codigo,
            EstadoPermissaoUsuario.NEGAR,
            alterado_por=self.dono,
        )

    def test_full_access_exclusivo_por_configuracao(self):
        usuario = self.User.objects.create_user(username="CONTROL\\gabriel.oliveira")
        relatorio = self._relatorio(StatusRelatorio.CONFERENCIA, self.outro)

        self.assertTrue(usuario_tem_full_access_erp(usuario))
        self.assertTrue(
            usuario_tem_permissao_central(
                usuario, CodigoPermissao.RELATORIOS_APROVAR, objeto=relatorio
            )
        )
        self.assertTrue(usuario_tem_permissao_central(usuario, CodigoPermissao.MANUTENCAO_ACESSAR))

    def test_domain_admin_nao_recebe_full_access_no_motor_central(self):
        grupo = Group.objects.create(name=GRUPO_DOMAIN_ADMINS)
        usuario = self.User.objects.create_user(username="domain.admin")
        usuario.groups.add(grupo)

        self.assertFalse(usuario_tem_full_access_erp(usuario))
        self.assertFalse(usuario_tem_permissao_central(usuario, CodigoPermissao.MANUTENCAO_ACESSAR))

    def test_superuser_nao_recebe_full_access_de_negocio(self):
        usuario = self.User.objects.create_superuser(
            username="superuser.erp",
            email="superuser@example.com",
            password="x",
        )

        self.assertFalse(usuario_tem_full_access_erp(usuario))
        self.assertFalse(usuario_tem_permissao_central(usuario, CodigoPermissao.FINANCEIRO_ACESSAR))

    @override_settings(EXTRA_ADMIN_USERS=["extra.admin"])
    def test_extra_admin_users_nao_recebe_full_access_central(self):
        usuario = self.User.objects.create_user(username="extra.admin")

        self.assertFalse(usuario_tem_full_access_erp(usuario))
        self.assertFalse(usuario_tem_permissao_central(usuario, CodigoPermissao.MANUTENCAO_ACESSAR))

    def test_usuario_normal_visualiza_relatorio_proprio(self):
        relatorio = self._relatorio(StatusRelatorio.APROVADO, self.dono)

        self.assertTrue(
            usuario_tem_permissao_central(
                self.dono, CodigoPermissao.RELATORIOS_VISUALIZAR, objeto=relatorio
            )
        )

    def test_usuario_normal_nao_visualiza_relatorio_alheio_aprovado(self):
        relatorio = self._relatorio(StatusRelatorio.APROVADO, self.outro)

        self.assertFalse(
            usuario_tem_permissao_central(
                self.dono, CodigoPermissao.RELATORIOS_VISUALIZAR, objeto=relatorio
            )
        )

    def test_visualizacao_universal_permite_ver_relatorio_alheio(self):
        relatorio = self._relatorio(StatusRelatorio.APROVADO, self.outro)
        self._permitir(self.dono, CodigoPermissao.RELATORIOS_VISUALIZAR_ALHEIOS)

        self.assertTrue(
            usuario_tem_permissao_central(
                self.dono, CodigoPermissao.RELATORIOS_VISUALIZAR, objeto=relatorio
            )
        )

    def test_visualizacao_universal_sozinha_nao_edita_alheio(self):
        relatorio = self._relatorio(StatusRelatorio.RASCUNHO, self.outro)
        self._permitir(self.dono, CodigoPermissao.RELATORIOS_VISUALIZAR_ALHEIOS)

        self.assertFalse(
            usuario_tem_permissao_central(
                self.dono, CodigoPermissao.RELATORIOS_EDITAR, objeto=relatorio
            )
        )

    def test_editar_alheios_exige_visualizacao_universal(self):
        relatorio = self._relatorio(StatusRelatorio.RASCUNHO, self.outro)
        self._permitir(self.dono, CodigoPermissao.RELATORIOS_EDITAR_ALHEIOS)

        self.assertFalse(
            usuario_tem_permissao_central(
                self.dono, CodigoPermissao.RELATORIOS_EDITAR, objeto=relatorio
            )
        )

    def test_editar_alheios_respeita_workflow(self):
        relatorio_rascunho = self._relatorio(StatusRelatorio.RASCUNHO, self.outro)
        relatorio_aprovado = self._relatorio(StatusRelatorio.APROVADO, self.outro)
        relatorio_conferencia = self._relatorio(StatusRelatorio.CONFERENCIA, self.outro)
        self._permitir(self.dono, CodigoPermissao.RELATORIOS_VISUALIZAR_ALHEIOS)
        self._permitir(self.dono, CodigoPermissao.RELATORIOS_EDITAR_ALHEIOS)

        self.assertTrue(
            usuario_tem_permissao_central(
                self.dono, CodigoPermissao.RELATORIOS_EDITAR, objeto=relatorio_rascunho
            )
        )
        self.assertFalse(
            usuario_tem_permissao_central(
                self.dono, CodigoPermissao.RELATORIOS_EDITAR, objeto=relatorio_aprovado
            )
        )
        self.assertFalse(
            usuario_tem_permissao_central(
                self.dono, CodigoPermissao.RELATORIOS_EDITAR, objeto=relatorio_conferencia
            )
        )

    def test_aprovar_respeita_status_conferencia(self):
        relatorio_rascunho = self._relatorio(StatusRelatorio.RASCUNHO, self.outro)
        relatorio_conferencia = self._relatorio(StatusRelatorio.CONFERENCIA, self.outro)
        self._permitir(self.dono, CodigoPermissao.RELATORIOS_VISUALIZAR_ALHEIOS)
        self._permitir(self.dono, CodigoPermissao.FINANCEIRO_ACESSAR)
        self._permitir(self.dono, CodigoPermissao.RELATORIOS_APROVAR)

        self.assertFalse(
            usuario_tem_permissao_central(
                self.dono, CodigoPermissao.RELATORIOS_APROVAR, objeto=relatorio_rascunho
            )
        )
        self.assertTrue(
            usuario_tem_permissao_central(
                self.dono, CodigoPermissao.RELATORIOS_APROVAR, objeto=relatorio_conferencia
            )
        )

    def test_aprovar_relatorio_alheio_exige_visualizacao_universal(self):
        relatorio = self._relatorio(StatusRelatorio.CONFERENCIA, self.outro)
        self._permitir(self.dono, CodigoPermissao.FINANCEIRO_ACESSAR)
        self._permitir(self.dono, CodigoPermissao.RELATORIOS_APROVAR)

        self.assertFalse(
            usuario_tem_permissao_central(
                self.dono, CodigoPermissao.RELATORIOS_APROVAR, objeto=relatorio
            )
        )

    def test_override_negar_vence_default_comum(self):
        grupo = Group.objects.create(name=GRUPO_TECNICO)
        self.dono.groups.add(grupo)
        self.assertFalse(usuario_tem_permissao_central(self.dono, CodigoPermissao.ERP_ACESSAR))

        self._permitir(self.dono, CodigoPermissao.ERP_ACESSAR)
        self.assertTrue(usuario_tem_permissao_central(self.dono, CodigoPermissao.ERP_ACESSAR))

        self._negar(self.dono, CodigoPermissao.ERP_ACESSAR)

        self.assertFalse(usuario_tem_permissao_central(self.dono, CodigoPermissao.ERP_ACESSAR))

    def test_override_permitir_nao_ignora_workflow(self):
        relatorio = self._relatorio(StatusRelatorio.RASCUNHO, self.outro)
        self._permitir(self.dono, CodigoPermissao.RELATORIOS_VISUALIZAR_ALHEIOS)
        self._permitir(self.dono, CodigoPermissao.FINANCEIRO_ACESSAR)
        self._permitir(self.dono, CodigoPermissao.RELATORIOS_APROVAR)

        self.assertFalse(
            usuario_tem_permissao_central(
                self.dono, CodigoPermissao.RELATORIOS_APROVAR, objeto=relatorio
            )
        )

    def test_codigo_desconhecido_falha_fechado(self):
        self.assertFalse(usuario_tem_permissao_central(self.dono, "codigo.desconhecido"))

    def test_objeto_obrigatorio_ausente_falha_fechado(self):
        self.assertFalse(
            usuario_tem_permissao_central(self.dono, CodigoPermissao.RELATORIOS_EDITAR)
        )

    def test_grupo_socios_nao_recebe_full_access_por_grupo(self):
        grupo = Group.objects.create(name="Socios")
        usuario = self.User.objects.create_user(username="socio.erp")
        usuario.groups.add(grupo)

        self.assertFalse(usuario_tem_full_access_erp(usuario))
        self.assertFalse(usuario_tem_permissao_central(usuario, CodigoPermissao.MANUTENCAO_ACESSAR))


@override_settings(
    PERMISSOES_CENTRAL_ENABLED=False,
    PERMISSOES_CENTRAL_PILOT_USERS=[],
    ERP_FULL_ACCESS_USERS=[],
    EXTRA_ADMIN_USERS=[],
)
class PermissoesMotorPorUsuarioTests(TestCase):
    def setUp(self):
        self.User = get_user_model()

    def _override(self, usuario, codigo, estado):
        definir_override_permissao(usuario, codigo, estado)

    def test_flag_off_lista_vazia_preserva_legado_e_registra_shadow(self):
        usuario = self.User.objects.create_user(username="financeiro.legado")
        usuario.groups.add(Group.objects.create(name=GRUPO_FINANCEIRO))

        with self.assertLogs("relatorios.services.permissoes_service", level="INFO") as logs:
            self.assertTrue(usuario_pode_acessar_financeiro(usuario))

        self.assertTrue(any("engine=legado pilot=0" in item for item in logs.output))
        self.assertTrue(any("legacy=1 central=0" in item for item in logs.output))

    def test_piloto_e_nao_piloto_usam_motores_diferentes_na_mesma_operacao(self):
        piloto = self.User.objects.create_user(username="financeiro.piloto")
        nao_piloto = self.User.objects.create_user(username="financeiro.outro")
        grupo = Group.objects.create(name=GRUPO_FINANCEIRO)
        piloto.groups.add(grupo)
        nao_piloto.groups.add(grupo)
        for usuario in (piloto, nao_piloto):
            self._override(
                usuario,
                CodigoPermissao.FINANCEIRO_ACESSAR,
                EstadoPermissaoUsuario.NEGAR,
            )

        with override_settings(PERMISSOES_CENTRAL_PILOT_USERS=[" FINANCEIRO.PILOTO "]):
            self.assertTrue(motor_central_ativo_para(piloto))
            self.assertFalse(motor_central_ativo_para(nao_piloto))
            self.assertFalse(usuario_pode_acessar_financeiro(piloto))
            self.assertTrue(usuario_pode_acessar_financeiro(nao_piloto))

    @override_settings(PERMISSOES_CENTRAL_ENABLED=True)
    def test_flag_global_on_exige_capacidade_central_de_entrada_no_erp(self):
        usuario = self.User.objects.create_user(username="tecnico.global")
        usuario.groups.add(Group.objects.create(name=GRUPO_TECNICO))

        self.assertTrue(motor_central_ativo_para(usuario))
        self.assertFalse(usuario_pode_acessar_erp(usuario))
        self._override(
            usuario,
            CodigoPermissao.ERP_ACESSAR,
            EstadoPermissaoUsuario.NEGAR,
        )
        self.assertFalse(usuario_pode_acessar_erp(usuario))
        self._override(
            usuario,
            CodigoPermissao.ERP_ACESSAR,
            EstadoPermissaoUsuario.PERMITIR,
        )
        self.assertTrue(usuario_pode_acessar_erp(usuario))
        sem_grupo = self.User.objects.create_user(username="central.sem.grupo")
        self._override(
            sem_grupo,
            CodigoPermissao.ERP_ACESSAR,
            EstadoPermissaoUsuario.PERMITIR,
        )
        self.assertTrue(usuario_pode_acessar_erp(sem_grupo))

    def test_remover_usuario_da_lista_retorna_imediatamente_ao_legado(self):
        usuario = self.User.objects.create_user(username="piloto.reversivel")
        self._override(usuario, CodigoPermissao.ERP_ACESSAR, EstadoPermissaoUsuario.PERMITIR)

        with override_settings(PERMISSOES_CENTRAL_PILOT_USERS=["piloto.reversivel"]):
            self.assertTrue(usuario_pode_acessar_erp(usuario))
        with override_settings(PERMISSOES_CENTRAL_PILOT_USERS=[]):
            self.assertFalse(motor_central_ativo_para(usuario))
            self.assertFalse(usuario_pode_acessar_erp(usuario))

    def test_identidade_piloto_e_username_exato_case_insensitive_sem_prefixo(self):
        exato = self.User.objects.create_user(username="Ana.Silva")
        parecido = self.User.objects.create_user(username="ana.silva.2")
        dominiado = self.User.objects.create_user(username="CORP\\ana.silva")

        with override_settings(PERMISSOES_CENTRAL_PILOT_USERS=[" ANA.SILVA "]):
            self.assertTrue(usuario_esta_no_piloto(exato))
            self.assertFalse(usuario_esta_no_piloto(parecido))
            self.assertFalse(usuario_esta_no_piloto(dominiado))

    def test_identidade_piloto_ambigua_por_case_falha_fechado(self):
        inferior = self.User.objects.create_user(username="ambigua.login")
        superior = self.User.objects.create_user(username="AMBIGUA.LOGIN")

        with override_settings(PERMISSOES_CENTRAL_PILOT_USERS=["ambigua.login"]):
            self.assertFalse(usuario_esta_no_piloto(inferior))
            self.assertFalse(usuario_esta_no_piloto(superior))

    def test_anonymous_e_usuario_inativo_nao_sao_pilotos(self):
        inativo = self.User.objects.create_user(username="piloto.inativo", is_active=False)

        with override_settings(PERMISSOES_CENTRAL_PILOT_USERS=["piloto.inativo"]):
            self.assertFalse(usuario_esta_no_piloto(AnonymousUser()))
            self.assertFalse(motor_central_ativo_para(AnonymousUser()))
            self.assertFalse(usuario_esta_no_piloto(inativo))
            self.assertFalse(motor_central_ativo_para(inativo))
            self.assertFalse(usuario_pode_acessar_erp(inativo))

    def test_full_access_protegido_nao_e_limitado_por_ro_ou_admin_legado(self):
        full = self.User.objects.create_user(username="CONTROL\\full.pilot")
        self._override(full, CodigoPermissao.ERP_SOMENTE_LEITURA_GLOBAL, EstadoPermissaoUsuario.PERMITIR)
        conferencia = SimpleNamespace(status=StatusRelatorio.CONFERENCIA, criado_por_id=999)

        with override_settings(ERP_FULL_ACCESS_USERS=["CONTROL\\full.pilot"]):
            self.assertTrue(usuario_tem_full_access_erp(full))
            self.assertFalse(usuario_tem_perfil_somente_leitura_global(full))
            self.assertTrue(usuario_tem_permissao_central(full, CodigoPermissao.ERP_ACESSAR))
            with override_settings(PERMISSOES_CENTRAL_ENABLED=True):
                self.assertTrue(usuario_pode_acessar_erp(full))
            self.assertTrue(
                usuario_tem_permissao_central(
                    full,
                    CodigoPermissao.RELATORIOS_APROVAR,
                    objeto=conferencia,
                )
            )
            usuario_so_com_email = self.User.objects.create_user(
                username="usuario.email.normal",
                email="full.pilot@example.com",
            )
            self.assertFalse(usuario_tem_full_access_erp(usuario_so_com_email))

        superuser = self.User.objects.create_superuser(
            username="superuser.sem.full",
            email="superuser.sem.full@example.com",
            password="x",
        )
        domain_admin = self.User.objects.create_user(username="domain.sem.full")
        domain_admin.groups.add(Group.objects.create(name=GRUPO_DOMAIN_ADMINS))
        with override_settings(PERMISSOES_CENTRAL_ENABLED=True, ERP_FULL_ACCESS_USERS=[]):
            self.assertFalse(usuario_tem_permissao_central(superuser, CodigoPermissao.MANUTENCAO_ACESSAR))
            self.assertFalse(usuario_tem_permissao_central(domain_admin, CodigoPermissao.MANUTENCAO_ACESSAR))

    def test_piloto_read_only_bloqueia_post_url_e_libera_acao_pessoal(self):
        usuario = self.User.objects.create_user(username="leitor.piloto")
        _marcar_cadastro_usuario_completo(usuario)
        self._override(
            usuario,
            CodigoPermissao.ERP_SOMENTE_LEITURA_GLOBAL,
            EstadoPermissaoUsuario.PERMITIR,
        )
        client = DjangoClient()
        client.force_login(usuario)

        with override_settings(
            PERMISSOES_CENTRAL_PILOT_USERS=["leitor.piloto"],
            LDAP_AUTH_ENABLED=False,
        ):
            url_mutavel = reverse("relatorios:relatorio_autosave")
            respostas_mutaveis = [
                client.post(url_mutavel, {}),
                client.put(url_mutavel, {}),
                client.patch(url_mutavel, {}),
                client.delete(url_mutavel),
            ]
            pessoal = client.post(
                reverse("relatorios:marcar_tour_guiado_visto"),
                data=json.dumps({"tour": "dashboardTourVisto:v1"}),
                content_type="application/json",
            )

        self.assertEqual([response.status_code for response in respostas_mutaveis], [403] * 4)
        self.assertEqual(pessoal.status_code, 200)

    def test_override_ro_sem_piloto_nao_bloqueia_post_legado(self):
        usuario = self.User.objects.create_user(username="joao.martins")
        _marcar_cadastro_usuario_completo(usuario)
        usuario.groups.add(Group.objects.create(name=GRUPO_TECNICO))
        self._override(
            usuario,
            CodigoPermissao.ERP_SOMENTE_LEITURA_GLOBAL,
            EstadoPermissaoUsuario.PERMITIR,
        )
        client = DjangoClient()
        client.force_login(usuario)

        with override_settings(LDAP_AUTH_ENABLED=False):
            self.assertFalse(motor_central_ativo_para(usuario))
            self.assertTrue(usuario_tem_perfil_somente_leitura_global(usuario))
            response = client.post(reverse("relatorios:relatorio_autosave"), {})

        self.assertNotEqual(response.status_code, 403)

    def test_erro_central_propaga_para_piloto_e_nao_faz_fallback(self):
        usuario = self.User.objects.create_user(username="financeiro.erro.piloto")
        usuario.groups.add(Group.objects.create(name=GRUPO_FINANCEIRO))
        self._override(
            usuario,
            CodigoPermissao.FINANCEIRO_ACESSAR,
            EstadoPermissaoUsuario.NEGAR,
        )

        with override_settings(PERMISSOES_CENTRAL_PILOT_USERS=[usuario.username]):
            with patch(
                "relatorios.services.permissoes_service.usuario_tem_permissao_central",
                side_effect=RuntimeError("central indisponivel"),
            ):
                with self.assertLogs(
                    "relatorios.services.permissoes_service",
                    level="WARNING",
                ) as logs:
                    with self.assertRaises(RuntimeError):
                        usuario_pode_acessar_financeiro(usuario)

        self.assertTrue(any("engine=central pilot=1" in item for item in logs.output))
        self.assertTrue(any("legacy=1" in item for item in logs.output))
        self.assertTrue(any("central_error=RuntimeError" in item for item in logs.output))

    def test_erro_central_shadow_nao_quebra_nao_piloto(self):
        usuario = self.User.objects.create_user(username="financeiro.erro.legado")
        usuario.groups.add(Group.objects.create(name=GRUPO_FINANCEIRO))

        with patch(
            "relatorios.services.permissoes_service.usuario_tem_permissao_central",
            side_effect=RuntimeError("central indisponivel"),
        ):
            with self.assertLogs(
                "relatorios.services.permissoes_service",
                level="WARNING",
            ) as logs:
                self.assertTrue(usuario_pode_acessar_financeiro(usuario))

        self.assertTrue(any("engine=legado pilot=0" in item for item in logs.output))

    def test_ldap_sem_grupo_so_e_aceito_com_entitlement_central_e_conta_ad_ativa(self):
        usuario = self.User.objects.create_user(username="ldap.piloto", is_active=False)
        self._override(usuario, CodigoPermissao.ERP_ACESSAR, EstadoPermissaoUsuario.PERMITIR)

        with override_settings(PERMISSOES_CENTRAL_PILOT_USERS=["ldap.piloto"]):
            self.assertTrue(ActiveDirectoryBackend._usuario_tem_acesso_central_sem_grupo(usuario))

        sem_entitlement = self.User.objects.create_user(username="ldap.sem.acesso", is_active=False)
        with override_settings(PERMISSOES_CENTRAL_PILOT_USERS=["ldap.sem.acesso"]):
            self.assertFalse(ActiveDirectoryBackend._usuario_tem_acesso_central_sem_grupo(sem_entitlement))

    @override_settings(LDAP_BLOCK_USERS_WITHOUT_ERP_GROUP=True)
    def test_revalidacao_ldap_nao_usa_grupo_legado_antigo_para_manter_conta(self):
        from relatorios.middleware import IdentidadeCorporativaMiddleware
        from relatorios.services.identidade.ldap_directory_service import ResultadoConsultaDiretorio

        usuario = self.User.objects.create_user(username="ldap.grupo.removido")
        usuario.groups.add(Group.objects.create(name=GRUPO_TECNICO))
        request = RequestFactory().get("/")
        request.session = {}
        middleware = IdentidadeCorporativaMiddleware(lambda request: None)
        snapshot = UsuarioExternoSnapshot(username=usuario.username, is_active=True)
        with (
            patch("relatorios.middleware.buscar_snapshot_usuario_ad", return_value=ResultadoConsultaDiretorio("ok", snapshot)),
            patch.object(middleware, "_encerrar_sessao", side_effect=PermissionDenied) as encerrar,
        ):
            with self.assertRaises(PermissionDenied):
                middleware._revalidar_usuario_ldap(request, usuario)
        usuario.refresh_from_db()
        self.assertFalse(usuario.is_active)
        encerrar.assert_called_once_with(request, "usuario_bloqueado_ad")


@override_settings(
    PERMISSOES_CENTRAL_ENABLED=True,
    ERP_FULL_ACCESS_USERS=["CONTROL\\gabriel.oliveira"],
    EXTRA_ADMIN_USERS=["ro.extra"],
)
class PermissoesSomenteLeituraGlobalTests(_RelatorioVisibilidadeMixin, TestCase):
    def setUp(self):
        self.User = get_user_model()
        self.operador = self.User.objects.create_user(username="operador.ro")
        self.dono = self.User.objects.create_user(username="dono.ro")
        self.outro = self.User.objects.create_user(username="outro.ro")
        self.full = self.User.objects.create_user(username="CONTROL\\gabriel.oliveira")
        self.extra_admin = self.User.objects.create_user(username="ro.extra")
        self.financeiro = self.User.objects.create_user(username="financeiro.ro")
        self.admin_erp = self.User.objects.create_user(username="admin.erp.ro")
        self.domain = self.User.objects.create_user(username="domain.ro")
        self.superuser = self.User.objects.create_superuser(
            username="superuser.ro",
            email="superuser.ro@example.com",
            password="x",
        )
        self.staff = self.User.objects.create_user(username="staff.ro")
        self.staff.is_staff = True
        self.staff.save(update_fields=["is_staff"])

        grupo_tecnico = Group.objects.create(name=GRUPO_TECNICO)
        grupo_financeiro = Group.objects.create(name=GRUPO_FINANCEIRO)
        grupo_admin = Group.objects.create(name=GRUPO_ADMIN_ERP)
        grupo_domain = Group.objects.create(name=GRUPO_DOMAIN_ADMINS)

        for usuario in [
            self.operador,
            self.dono,
            self.outro,
            self.full,
            self.extra_admin,
            self.financeiro,
            self.admin_erp,
            self.domain,
            self.superuser,
            self.staff,
        ]:
            _marcar_cadastro_usuario_completo(usuario)
            _permitir_entrada_erp_central(usuario, alterado_por=self.full)
            usuario.groups.add(grupo_tecnico)
        self.financeiro.groups.add(grupo_financeiro)
        self.admin_erp.groups.add(grupo_admin)
        self.domain.groups.add(grupo_domain)

        self.cliente = Cliente.objects.create(nome="Cliente RO", cidade="Curitiba", uf="PR")
        self.tecnico = Tecnico.objects.create(nome="Tecnico RO", email="tecnico.ro@example.com")
        self.relatorio_proprio = self.criar_relatorio_visibilidade(
            99601,
            self.operador,
            status=StatusRelatorio.RASCUNHO,
        )
        self.relatorio_alheio = self.criar_relatorio_visibilidade(
            99602,
            self.outro,
            status=StatusRelatorio.RASCUNHO,
        )
        self.relatorio_conferencia = self.criar_relatorio_visibilidade(
            99603,
            self.outro,
            status=StatusRelatorio.CONFERENCIA,
        )
        self.relatorio_aprovado = self.criar_relatorio_visibilidade(
            99604,
            self.outro,
            status=StatusRelatorio.APROVADO,
        )
        self.despesa = ItemDespesa.objects.create(
            relatorio=self.relatorio_conferencia,
            data=date(2026, 5, 1),
            tipo=TipoDespesa.ALIMENTACAO,
            descricao="Despesa RO",
            valor=Decimal("50.00"),
            valor_aprovado=Decimal("50.00"),
            quem_pagou=QuemPagou.EMPRESA,
        )
        self.anexo = AnexoRelatorio.objects.create(
            relatorio=self.relatorio_proprio,
            arquivo=SimpleUploadedFile("ro.txt", b"ro"),
            nome_original="ro.txt",
            tipo_mime="text/plain",
            tamanho_bytes=2,
            enviado_por=self.operador,
        )
        self.adiantamento = Adiantamento.objects.create(
            tecnico=self.tecnico,
            tipo=TipoAdiantamento.ADIANTAMENTO,
            valor=Decimal("10.00"),
            data=date(2026, 5, 1),
            descricao="Adiantamento RO",
        )

        self._permitir(self.operador, CodigoPermissao.ERP_SOMENTE_LEITURA_GLOBAL)

    def _permitir(self, usuario, codigo):
        definir_override_permissao(
            usuario,
            codigo,
            EstadoPermissaoUsuario.PERMITIR,
            alterado_por=self.full,
        )

    def test_ro_central_concede_capacidades_de_leitura_com_regras_de_objeto_e_status(self):
        self.assertTrue(usuario_tem_perfil_somente_leitura_global(self.operador))
        self.assertTrue(usuario_tem_permissao_central(self.operador, CodigoPermissao.ERP_ACESSAR))
        self.assertTrue(usuario_tem_permissao_central(self.operador, CodigoPermissao.DASHBOARD_GLOBAL))
        self.assertTrue(
            usuario_tem_permissao_central(
                self.operador,
                CodigoPermissao.RELATORIOS_VISUALIZAR,
                objeto=self.relatorio_proprio,
            )
        )
        self.assertTrue(
            usuario_tem_permissao_central(
                self.operador,
                CodigoPermissao.RELATORIOS_VISUALIZAR,
                objeto=self.relatorio_alheio,
            )
        )
        self.assertTrue(
            usuario_tem_permissao_central(self.operador, CodigoPermissao.FINANCEIRO_ACESSAR)
        )
        self.assertTrue(
            usuario_tem_permissao_central(
                self.operador,
                CodigoPermissao.RELATORIOS_PDF_CLIENTE,
                objeto=self.relatorio_aprovado,
            )
        )
        self.assertTrue(
            usuario_tem_permissao_central(
                self.operador,
                CodigoPermissao.RELATORIOS_PDF_INTERNO,
                objeto=self.relatorio_aprovado,
            )
        )
        self.assertFalse(
            usuario_tem_permissao_central(
                self.operador,
                CodigoPermissao.RELATORIOS_PDF_CLIENTE,
                objeto=self.relatorio_proprio,
            )
        )

    def test_ro_central_bloqueia_capacidades_mutaveis_mesmo_com_permitir_explicito(self):
        codigos_mutaveis = [
            CodigoPermissao.RELATORIOS_CRIAR,
            CodigoPermissao.RELATORIOS_EDITAR,
            CodigoPermissao.RELATORIOS_EDITAR_ALHEIOS,
            CodigoPermissao.RELATORIOS_ENVIAR,
            CodigoPermissao.RELATORIOS_DUPLICAR,
            CodigoPermissao.RELATORIOS_EXCLUIR_RASCUNHO,
            CodigoPermissao.RELATORIOS_APROVAR,
            CodigoPermissao.RELATORIOS_REJEITAR,
            CodigoPermissao.RELATORIOS_DEVOLVER_AJUSTE,
            CodigoPermissao.RELATORIOS_MUDAR_STATUS_FINANCEIRO,
            CodigoPermissao.RELATORIOS_ALTERAR_STATUS_ADMIN,
            CodigoPermissao.RELATORIOS_REABRIR,
            CodigoPermissao.FINANCEIRO_ALTERAR_VALORES,
            CodigoPermissao.FINANCEIRO_ALTERAR_ITENS,
            CodigoPermissao.FINANCEIRO_ALTERAR_RATEIOS,
            CodigoPermissao.CADASTROS_CLIENTES_GERENCIAR,
            CodigoPermissao.CADASTROS_TECNICOS_GERENCIAR,
            CodigoPermissao.CADASTROS_ADIANTAMENTOS_GERENCIAR,
            CodigoPermissao.CADASTROS_GERENCIAR,
            CodigoPermissao.CLIENTES_CONFIGURAR_VALOR_KM,
            CodigoPermissao.MANUTENCAO_POLITICAS,
            CodigoPermissao.MANUTENCAO_EMAILS,
            CodigoPermissao.USUARIOS_GERENCIAR,
            CodigoPermissao.PERMISSOES_GERENCIAR,
            CodigoPermissao.AJUDA_EDITAR,
        ]
        for codigo in codigos_mutaveis:
            self._permitir(self.operador, codigo)

        objeto_por_codigo = {
            CodigoPermissao.RELATORIOS_EDITAR: self.relatorio_proprio,
            CodigoPermissao.RELATORIOS_ENVIAR: self.relatorio_proprio,
            CodigoPermissao.RELATORIOS_DUPLICAR: self.relatorio_proprio,
            CodigoPermissao.RELATORIOS_EXCLUIR_RASCUNHO: self.relatorio_proprio,
            CodigoPermissao.RELATORIOS_APROVAR: self.relatorio_conferencia,
            CodigoPermissao.RELATORIOS_REJEITAR: self.relatorio_conferencia,
            CodigoPermissao.RELATORIOS_DEVOLVER_AJUSTE: self.relatorio_conferencia,
            CodigoPermissao.RELATORIOS_MUDAR_STATUS_FINANCEIRO: self.relatorio_conferencia,
            CodigoPermissao.RELATORIOS_ALTERAR_STATUS_ADMIN: self.relatorio_conferencia,
            CodigoPermissao.RELATORIOS_REABRIR: self.relatorio_aprovado,
            CodigoPermissao.FINANCEIRO_ALTERAR_VALORES: self.relatorio_conferencia,
            CodigoPermissao.FINANCEIRO_ALTERAR_ITENS: self.relatorio_conferencia,
            CodigoPermissao.FINANCEIRO_ALTERAR_RATEIOS: self.relatorio_conferencia,
        }
        for codigo in codigos_mutaveis:
            with self.subTest(codigo=codigo):
                self.assertFalse(
                    usuario_tem_permissao_central(
                        self.operador,
                        codigo,
                        objeto=objeto_por_codigo.get(codigo),
                    )
                )

    def test_ro_nao_e_furado_por_grupos_flags_ou_relacao_com_o_relatorio(self):
        for usuario in [
            self.extra_admin,
            self.financeiro,
            self.admin_erp,
            self.domain,
            self.superuser,
            self.staff,
            self.dono,
        ]:
            self._permitir(usuario, CodigoPermissao.ERP_SOMENTE_LEITURA_GLOBAL)

        self.assertFalse(usuario_tem_permissao_central(self.extra_admin, CodigoPermissao.RELATORIOS_CRIAR))
        self.assertFalse(
            usuario_tem_permissao_central(
                self.financeiro,
                CodigoPermissao.RELATORIOS_APROVAR,
                objeto=self.relatorio_conferencia,
            )
        )
        self.assertFalse(usuario_tem_permissao_central(self.admin_erp, CodigoPermissao.CADASTROS_CLIENTES_GERENCIAR))
        self.assertTrue(usuario_tem_permissao_central(self.domain, CodigoPermissao.MANUTENCAO_ACESSAR))
        self.assertFalse(usuario_tem_permissao_central(self.superuser, CodigoPermissao.PERMISSOES_GERENCIAR))
        self.assertFalse(usuario_tem_permissao_central(self.staff, CodigoPermissao.AJUDA_EDITAR))
        self.assertFalse(
            usuario_tem_permissao_central(
                self.dono,
                CodigoPermissao.RELATORIOS_EDITAR,
                objeto=self.relatorio_proprio,
            )
        )

    def test_full_protegido_prevalece_mesmo_com_override_ro(self):
        self._permitir(self.full, CodigoPermissao.ERP_SOMENTE_LEITURA_GLOBAL)

        self.assertTrue(usuario_tem_full_access_erp(self.full))
        self.assertFalse(usuario_tem_perfil_somente_leitura_global(self.full))
        self.assertTrue(
            usuario_tem_permissao_central(
                self.full,
                CodigoPermissao.RELATORIOS_APROVAR,
                objeto=self.relatorio_conferencia,
            )
        )

    def test_permissao_tecnica_sem_natureza_explicita_e_mutacao_por_default(self):
        permissao = PermissaoTecnica(
            "teste.capacidade_nova",
            "Capacidade nova",
            "Sem natureza explicita.",
            "teste",
            "global",
            lambda usuario, objeto=None: True,
        )

        self.assertEqual(permissao.natureza, NaturezaPermissao.MUTACAO)
        self.assertTrue(permissao_eh_mutacao("teste.codigo_inexistente"))

    def test_backstop_bloqueia_metodos_inseguros_e_endpoints_legados_com_flag_on(self):
        self.client.force_login(self.operador)
        rotas_post = [
            reverse("relatorios:relatorio_create"),
            reverse("relatorios:relatorio_update", args=[self.relatorio_proprio.pk]),
            reverse("relatorios:relatorio_status", args=[self.relatorio_conferencia.pk, StatusRelatorio.APROVADO]),
            reverse("relatorios:relatorio_duplicate", args=[self.relatorio_proprio.pk]),
            reverse("relatorios:relatorio_excluir_rascunho", args=[self.relatorio_proprio.pk]),
            reverse("relatorios:anexo_remover", args=[self.anexo.pk]),
            reverse("relatorios:despesa_comprovante_remover", args=[self.despesa.pk]),
            reverse("relatorios:relatorio_valores_financeiros", args=[self.relatorio_conferencia.pk]),
            reverse("relatorios:relatorio_item_financeiro", args=[self.relatorio_conferencia.pk, "despesa", self.despesa.pk, "rejeitar"]),
            reverse("relatorios:relatorio_rateio_financeiro", args=[self.relatorio_conferencia.pk, "despesa", self.despesa.pk]),
            reverse("relatorios:relatorio_reabrir", args=[self.relatorio_aprovado.pk]),
            reverse("relatorios:cliente_create"),
            reverse("relatorios:cliente_valor_km_salvar", args=[self.cliente.pk]),
            reverse("relatorios:tecnico_create"),
            reverse("relatorios:adiantamento_update", args=[self.adiantamento.pk]),
            reverse("relatorios:ajuda_artigo_criar", args=["base"]),
            reverse("relatorios:manutencao_email_teste"),
            reverse("relatorios:usuario_permissao_override", args=[self.outro.pk]),
        ]

        for url in rotas_post:
            with self.subTest(url=url):
                self.assertEqual(self.client.post(url, {}).status_code, 403)

        dashboard_url = reverse("relatorios:dashboard")
        self.assertEqual(self.client.put(dashboard_url, {}).status_code, 403)
        self.assertEqual(self.client.patch(dashboard_url, {}).status_code, 403)
        self.assertEqual(self.client.delete(dashboard_url, {}).status_code, 403)

    def test_backstop_preserva_allowlist_pessoal(self):
        self.client.force_login(self.operador)

        completar = self.client.post(
            reverse("relatorios:completar_cadastro"),
            {
                "first_name": "Operador",
                "last_name": "RO",
                "email": "operador.ro@example.com",
            },
        )
        self.assertNotEqual(completar.status_code, 403)

        tour = self.client.post(
            reverse("relatorios:marcar_tour_guiado_visto"),
            data=json.dumps({"tour": "dashboardTourVisto:v1"}),
            content_type="application/json",
        )
        self.assertEqual(tour.status_code, 200)

        suporte_payload = {
            "tipo": "problema",
            "assunto": "Ajuda",
            "descricao": "Descricao suficiente para reportar suporte.",
            "pagina_atual": "/relatorios/",
        }
        with patch("relatorios.views.enviar_report_suporte"):
            suporte = self.client.post(
                reverse("relatorios:suporte_reportar"),
                data=json.dumps(suporte_payload),
                content_type="application/json",
            )
        self.assertEqual(suporte.status_code, 200)

    @override_settings(PERMISSOES_CENTRAL_ENABLED=False)
    def test_flag_off_nao_bloqueia_ro_e_shadow_calcula_resultado_central(self):
        with self.assertLogs("relatorios.services.permissoes_service", level="INFO") as logs:
            resultado = avaliar_permissao_cutover(
                self.operador,
                CodigoPermissao.RELATORIOS_CRIAR,
                lambda: True,
            )

        self.assertTrue(resultado)
        self.assertIn("[PERMISSOES_SHADOW]", "\n".join(logs.output))
        self.assertFalse(
            usuario_tem_permissao_central(self.operador, CodigoPermissao.RELATORIOS_CRIAR)
        )

        self.client.force_login(self.operador)
        resposta = self.client.post(reverse("relatorios:relatorio_autosave"), {})
        self.assertNotEqual(resposta.status_code, 403)


class PermissoesOverrideHistoricoTests(TestCase):
    def setUp(self):
        self.User = get_user_model()
        self.usuario = self.User.objects.create_user(username="usuario.permissao")
        self.responsavel = self.User.objects.create_user(username="responsavel.permissao")

    def test_historico_registra_permitir_negar_e_herdar(self):
        definir_override_permissao(
            self.usuario,
            CodigoPermissao.RELATORIOS_APROVAR,
            EstadoPermissaoUsuario.PERMITIR,
            alterado_por=self.responsavel,
        )
        definir_override_permissao(
            self.usuario,
            CodigoPermissao.RELATORIOS_APROVAR,
            EstadoPermissaoUsuario.NEGAR,
            alterado_por=self.responsavel,
        )
        definir_override_permissao(
            self.usuario,
            CodigoPermissao.RELATORIOS_APROVAR,
            EstadoHistoricoPermissao.HERDAR,
            alterado_por=self.responsavel,
        )

        self.assertEqual(
            estado_efetivo_override(self.usuario, CodigoPermissao.RELATORIOS_APROVAR),
            EstadoHistoricoPermissao.HERDAR,
        )
        self.assertFalse(
            PermissaoUsuarioOverride.objects.filter(
                usuario=self.usuario,
                codigo=CodigoPermissao.RELATORIOS_APROVAR,
            ).exists()
        )
        historico = list(
            HistoricoPermissaoUsuario.objects.filter(
                usuario_afetado=self.usuario,
                codigo=CodigoPermissao.RELATORIOS_APROVAR,
            ).order_by("id")
        )
        self.assertEqual(len(historico), 3)
        self.assertEqual(historico[0].estado_anterior, EstadoHistoricoPermissao.HERDAR)
        self.assertEqual(historico[0].estado_novo, EstadoPermissaoUsuario.PERMITIR)
        self.assertEqual(historico[1].estado_anterior, EstadoPermissaoUsuario.PERMITIR)
        self.assertEqual(historico[1].estado_novo, EstadoPermissaoUsuario.NEGAR)
        self.assertEqual(historico[2].estado_anterior, EstadoPermissaoUsuario.NEGAR)
        self.assertEqual(historico[2].estado_novo, EstadoHistoricoPermissao.HERDAR)
        self.assertTrue(all(item.alterado_por_id == self.responsavel.pk for item in historico))

    def test_override_e_historico_sao_atomicos(self):
        with patch(
            "relatorios.models.HistoricoPermissaoUsuario.objects.create",
            side_effect=RuntimeError("falha auditoria"),
        ):
            with self.assertRaises(RuntimeError):
                definir_override_permissao(
                    self.usuario,
                    CodigoPermissao.RELATORIOS_APROVAR,
                    EstadoPermissaoUsuario.PERMITIR,
                    alterado_por=self.responsavel,
                )

        self.assertFalse(
            PermissaoUsuarioOverride.objects.filter(
                usuario=self.usuario,
                codigo=CodigoPermissao.RELATORIOS_APROVAR,
            ).exists()
        )


@override_settings(
    PERMISSOES_CENTRAL_ENABLED=False,
    ERP_FULL_ACCESS_USERS=["CONTROL\\gabriel.oliveira"],
    EXTRA_ADMIN_USERS=[],
)
class CentralUsuariosPermissoesViewsTests(TestCase):
    def setUp(self):
        self.User = get_user_model()
        self.full = self.User.objects.create_user(username="CONTROL\\gabriel.oliveira")
        _marcar_cadastro_usuario_completo(self.full)
        self.alvo = self.User.objects.create_user(
            username="maria.silva",
            first_name="Maria",
            last_name="Silva",
            email="maria@example.com",
        )
        self.comum = self.User.objects.create_user(username="usuario.comum")
        self.comum.groups.add(Group.objects.create(name=GRUPO_TECNICO))
        _marcar_cadastro_usuario_completo(self.alvo)
        _marcar_cadastro_usuario_completo(self.comum)

    def test_full_access_abre_central(self):
        self.client.force_login(self.full)

        response = self.client.get(reverse("relatorios:usuarios_central_list"))

        self.assertEqual(response.status_code, 200)
        self.assertContains(response, "Central de Permissoes")
        self.assertContains(response, "maria.silva")

    def test_usuario_comum_nao_abre_central(self):
        self.client.force_login(self.comum)

        response = self.client.get(reverse("relatorios:usuarios_central_list"))

        self.assertEqual(response.status_code, 403)

    def test_domain_admin_nao_abre_apenas_por_grupo(self):
        grupo = Group.objects.create(name=GRUPO_DOMAIN_ADMINS)
        self.comum.groups.add(grupo)
        self.client.force_login(self.comum)

        response = self.client.get(reverse("relatorios:usuarios_central_list"))

        self.assertEqual(response.status_code, 403)

    def test_superuser_nao_abre_apenas_por_superuser(self):
        superuser = self.User.objects.create_superuser(
            username="superuser.local",
            email="super@example.com",
            password="x",
        )
        _marcar_cadastro_usuario_completo(superuser)
        self.client.force_login(superuser)

        response = self.client.get(reverse("relatorios:usuarios_central_list"))

        self.assertEqual(response.status_code, 403)

    def test_listagem_nao_expoe_senha(self):
        self.client.force_login(self.full)

        response = self.client.get(reverse("relatorios:usuarios_central_list"))

        self.assertEqual(response.status_code, 200)
        self.assertNotContains(response, self.alvo.password)
        self.assertNotContains(response, "password")

    def test_cria_permitir_negar_e_herdar_com_historico(self):
        self.client.force_login(self.full)
        url = reverse("relatorios:usuario_permissao_override", args=[self.alvo.pk])

        response = self.client.post(
            url,
            {
                "codigo": CodigoPermissao.RELATORIOS_VISUALIZAR_ALHEIOS,
                "estado": EstadoPermissaoUsuario.PERMITIR,
            },
        )
        self.assertEqual(response.status_code, 302)
        self.assertTrue(
            PermissaoUsuarioOverride.objects.filter(
                usuario=self.alvo,
                codigo=CodigoPermissao.RELATORIOS_VISUALIZAR_ALHEIOS,
                estado=EstadoPermissaoUsuario.PERMITIR,
            ).exists()
        )

        self.client.post(
            url,
            {
                "codigo": CodigoPermissao.RELATORIOS_VISUALIZAR_ALHEIOS,
                "estado": EstadoPermissaoUsuario.NEGAR,
            },
        )
        self.assertEqual(
            PermissaoUsuarioOverride.objects.get(
                usuario=self.alvo,
                codigo=CodigoPermissao.RELATORIOS_VISUALIZAR_ALHEIOS,
            ).estado,
            EstadoPermissaoUsuario.NEGAR,
        )

        self.client.post(
            url,
            {
                "codigo": CodigoPermissao.RELATORIOS_VISUALIZAR_ALHEIOS,
                "estado": EstadoHistoricoPermissao.HERDAR,
            },
        )
        self.assertFalse(
            PermissaoUsuarioOverride.objects.filter(
                usuario=self.alvo,
                codigo=CodigoPermissao.RELATORIOS_VISUALIZAR_ALHEIOS,
            ).exists()
        )
        self.assertEqual(
            HistoricoPermissaoUsuario.objects.filter(
                usuario_afetado=self.alvo,
                codigo=CodigoPermissao.RELATORIOS_VISUALIZAR_ALHEIOS,
            ).count(),
            3,
        )

    def test_codigo_invalido_falha_sem_override(self):
        self.client.force_login(self.full)

        response = self.client.post(
            reverse("relatorios:usuario_permissao_override", args=[self.alvo.pk]),
            {"codigo": "codigo.invalido", "estado": EstadoPermissaoUsuario.PERMITIR},
        )

        self.assertEqual(response.status_code, 302)
        self.assertFalse(PermissaoUsuarioOverride.objects.filter(usuario=self.alvo).exists())

    def test_usuario_alvo_full_nao_recebe_override(self):
        self.client.force_login(self.full)

        response = self.client.post(
            reverse("relatorios:usuario_permissao_override", args=[self.full.pk]),
            {
                "codigo": CodigoPermissao.RELATORIOS_VISUALIZAR_ALHEIOS,
                "estado": EstadoPermissaoUsuario.NEGAR,
            },
        )

        self.assertEqual(response.status_code, 302)
        self.assertFalse(PermissaoUsuarioOverride.objects.filter(usuario=self.full).exists())

    def test_editar_alheios_sem_visualizacao_universal_e_rejeitado(self):
        self.client.force_login(self.full)

        response = self.client.post(
            reverse("relatorios:usuario_permissao_override", args=[self.alvo.pk]),
            {
                "codigo": CodigoPermissao.RELATORIOS_EDITAR_ALHEIOS,
                "estado": EstadoPermissaoUsuario.PERMITIR,
            },
        )

        self.assertEqual(response.status_code, 302)
        self.assertFalse(PermissaoUsuarioOverride.objects.filter(usuario=self.alvo).exists())

    def test_csrf_nao_enfraquecido_no_post(self):
        client = DjangoClient(enforce_csrf_checks=True)
        client.force_login(self.full)

        response = client.post(
            reverse("relatorios:usuario_permissao_override", args=[self.alvo.pk]),
            {
                "codigo": CodigoPermissao.RELATORIOS_VISUALIZAR_ALHEIOS,
                "estado": EstadoPermissaoUsuario.PERMITIR,
            },
        )

        self.assertEqual(response.status_code, 403)
        self.assertFalse(PermissaoUsuarioOverride.objects.filter(usuario=self.alvo).exists())

    def test_sidebar_contexto_legado_flag_off_expoe_usuarios_somente_para_full(self):
        request_full = RequestFactory().get("/")
        request_full.user = self.full
        request_comum = RequestFactory().get("/")
        request_comum.user = self.comum

        self.assertTrue(permissoes_erp(request_full)["permissoes_erp"]["usuarios_gerenciar"])
        self.assertFalse(permissoes_erp(request_comum)["permissoes_erp"]["usuarios_gerenciar"])
        self.assertFalse(getattr(settings, "PERMISSOES_CENTRAL_ENABLED", True))

    @override_settings(PERMISSOES_CENTRAL_ENABLED=True)
    def test_flag_on_permite_central_por_permissoes_gerenciar(self):
        definir_override_permissao(
            self.alvo,
            CodigoPermissao.PERMISSOES_GERENCIAR,
            EstadoPermissaoUsuario.PERMITIR,
            alterado_por=self.full,
        )

        self.assertTrue(usuario_pode_acessar_central_permissoes(self.alvo))

    def _revisar_lote(self, destinos, codigos, modo="overrides", fonte=None):
        url = reverse("relatorios:usuario_permissoes_replicar", args=[(fonte or self.alvo).pk])
        dados = {
            "replicacao_acao": "preview", "modo": modo,
            "destinos": [destino.pk for destino in destinos], "codigos": codigos,
        }
        resposta = self.client.post(url, dados)
        self.assertEqual(resposta.status_code, 200)
        preview = resposta.context["replicacao_preview"]
        return url, dict(dados, replicacao_acao="aplicar", preview_token=preview.token), preview

    def test_replicacao_preview_nao_grava(self):
        destino = self.User.objects.create_user(username="destino.preview")
        definir_override_permissao(
            self.alvo,
            CodigoPermissao.RELATORIOS_VISUALIZAR_ALHEIOS,
            EstadoPermissaoUsuario.PERMITIR,
            alterado_por=self.full,
        )
        self.client.force_login(self.full)

        response = self.client.post(
            reverse("relatorios:usuario_permissoes_replicar", args=[self.alvo.pk]),
            {
                "replicacao_acao": "preview",
                "modo": "overrides",
                "destinos": [str(destino.pk)],
                "codigos": [CodigoPermissao.RELATORIOS_VISUALIZAR_ALHEIOS],
            },
        )

        self.assertEqual(response.status_code, 200)
        self.assertFalse(PermissaoUsuarioOverride.objects.filter(usuario=destino).exists())
        self.assertEqual(HistoricoPermissaoUsuario.objects.filter(usuario_afetado=destino).count(), 0)
        self.assertContains(response, "Preview da replicacao")

    def test_preview_conta_substituicoes_em_multiplos_destinos_e_serializavel(self):
        destinos = [
            self.User.objects.create_user(username="destino.status.admin.1"),
            self.User.objects.create_user(username="destino.status.admin.2"),
        ]
        codigo = CodigoPermissao.RELATORIOS_ALTERAR_STATUS_ADMIN
        definir_override_permissao(
            self.alvo,
            codigo,
            EstadoPermissaoUsuario.NEGAR,
            alterado_por=self.full,
        )
        for destino in destinos:
            definir_override_permissao(
                destino,
                codigo,
                EstadoPermissaoUsuario.PERMITIR,
                alterado_por=self.full,
            )

        preview = preparar_preview_replicacao_permissoes(
            administrador=self.full,
            usuario_fonte=self.alvo,
            destino_ids=[destino.pk for destino in destinos],
            codigos=[codigo],
            modo="exato",
        )

        self.assertEqual(preview.alterados, 2)
        self.assertEqual(preview.criados, 0)
        self.assertEqual(preview.removidos, 0)
        self.assertEqual(preview.total_alteracoes, 2)
        self.assertEqual(
            preview.total_alteracoes,
            preview.criados + preview.alterados + preview.removidos,
        )
        self.assertEqual(sum(len(destino.alteracoes) for destino in preview.destinos), 2)
        self.assertTrue(all(not destino.erros for destino in preview.destinos))
        self.assertEqual(
            json.dumps({"alterados": preview.alterados}),
            '{"alterados": 2}',
        )
        self.assertTrue(
            all(
                destino.alteracoes[0].estado_novo == "NEGAR"
                for destino in preview.destinos
            )
        )

    def test_permissao_administrativa_descontinuada_nao_pode_ser_concedida(self):
        with self.assertRaises(PermissaoCentralError):
            salvar_override_central(
                administrador=self.full,
                usuario_alvo=self.comum,
                codigo=CodigoPermissao.RELATORIOS_ALTERAR_STATUS_ADMIN,
                estado=EstadoPermissaoUsuario.PERMITIR,
            )

        self.assertFalse(
            PermissaoUsuarioOverride.objects.filter(
                usuario=self.comum,
                codigo=CodigoPermissao.RELATORIOS_ALTERAR_STATUS_ADMIN,
            ).exists()
        )
        PermissaoUsuarioOverride.objects.create(
            usuario=self.comum,
            codigo=CodigoPermissao.RELATORIOS_ALTERAR_STATUS_ADMIN,
            estado=EstadoPermissaoUsuario.PERMITIR,
        )
        self.assertFalse(
            usuario_tem_permissao_central(
                self.comum,
                CodigoPermissao.RELATORIOS_ALTERAR_STATUS_ADMIN,
            )
        )

    def test_usuario_comum_nao_replica_permissoes(self):
        destino = self.User.objects.create_user(username="destino.negado")
        self.client.force_login(self.comum)

        response = self.client.post(
            reverse("relatorios:usuario_permissoes_replicar", args=[self.alvo.pk]),
            {
                "replicacao_acao": "aplicar",
                "modo": "overrides",
                "destinos": [str(destino.pk)],
                "codigos": [CodigoPermissao.RELATORIOS_VISUALIZAR_ALHEIOS],
            },
        )

        self.assertEqual(response.status_code, 403)
        self.assertFalse(PermissaoUsuarioOverride.objects.filter(usuario=destino).exists())

    def test_replicacao_csrf_nao_enfraquecido(self):
        destino = self.User.objects.create_user(username="destino.csrf")
        client = DjangoClient(enforce_csrf_checks=True)
        client.force_login(self.full)

        response = client.post(
            reverse("relatorios:usuario_permissoes_replicar", args=[self.alvo.pk]),
            {
                "replicacao_acao": "aplicar",
                "modo": "overrides",
                "destinos": [str(destino.pk)],
                "codigos": [CodigoPermissao.RELATORIOS_VISUALIZAR_ALHEIOS],
            },
        )

        self.assertEqual(response.status_code, 403)
        self.assertFalse(PermissaoUsuarioOverride.objects.filter(usuario=destino).exists())

    def test_replicacao_somente_overrides_nao_altera_herdar_da_fonte(self):
        destino = self.User.objects.create_user(username="destino.overrides")
        definir_override_permissao(
            destino,
            CodigoPermissao.FINANCEIRO_ACESSAR,
            EstadoPermissaoUsuario.NEGAR,
            alterado_por=self.full,
        )
        definir_override_permissao(
            self.alvo,
            CodigoPermissao.RELATORIOS_VISUALIZAR_ALHEIOS,
            EstadoPermissaoUsuario.PERMITIR,
            alterado_por=self.full,
        )
        self.client.force_login(self.full)

        url, dados, preview = self._revisar_lote(
            [destino],
            [CodigoPermissao.RELATORIOS_VISUALIZAR_ALHEIOS, CodigoPermissao.FINANCEIRO_ACESSAR],
        )
        self.assertEqual(preview.total_iguais, 1)
        response = self.client.post(url, dados)

        self.assertEqual(response.status_code, 302)
        self.assertEqual(
            PermissaoUsuarioOverride.objects.get(
                usuario=destino,
                codigo=CodigoPermissao.RELATORIOS_VISUALIZAR_ALHEIOS,
            ).estado,
            EstadoPermissaoUsuario.PERMITIR,
        )
        self.assertEqual(
            PermissaoUsuarioOverride.objects.get(
                usuario=destino,
                codigo=CodigoPermissao.FINANCEIRO_ACESSAR,
            ).estado,
            EstadoPermissaoUsuario.NEGAR,
        )

    def test_replicacao_exata_remove_override_quando_fonte_herda(self):
        destino = self.User.objects.create_user(username="destino.exato")
        definir_override_permissao(
            destino,
            CodigoPermissao.RELATORIOS_VISUALIZAR_ALHEIOS,
            EstadoPermissaoUsuario.PERMITIR,
            alterado_por=self.full,
        )
        self.client.force_login(self.full)

        url, dados, _preview = self._revisar_lote(
            [destino], [CodigoPermissao.RELATORIOS_VISUALIZAR_ALHEIOS], modo="exato",
        )
        response = self.client.post(url, dados)

        self.assertEqual(response.status_code, 302)
        self.assertFalse(
            PermissaoUsuarioOverride.objects.filter(
                usuario=destino,
                codigo=CodigoPermissao.RELATORIOS_VISUALIZAR_ALHEIOS,
            ).exists()
        )
        self.assertEqual(
            HistoricoPermissaoUsuario.objects.filter(
                usuario_afetado=destino,
                codigo=CodigoPermissao.RELATORIOS_VISUALIZAR_ALHEIOS,
                estado_novo=EstadoHistoricoPermissao.HERDAR,
            ).count(),
            1,
        )

    def test_replicacao_nao_aceita_full_como_fonte_ou_destino(self):
        destino = self.User.objects.create_user(username="destino.full")
        self.client.force_login(self.full)

        response_fonte = self.client.post(
            reverse("relatorios:usuario_permissoes_replicar", args=[self.full.pk]),
            {
                "replicacao_acao": "preview",
                "modo": "overrides",
                "destinos": [str(destino.pk)],
                "codigos": [CodigoPermissao.RELATORIOS_VISUALIZAR_ALHEIOS],
            },
        )
        response_destino = self.client.post(
            reverse("relatorios:usuario_permissoes_replicar", args=[self.alvo.pk]),
            {
                "replicacao_acao": "preview",
                "modo": "overrides",
                "destinos": [str(self.full.pk)],
                "codigos": [CodigoPermissao.RELATORIOS_VISUALIZAR_ALHEIOS],
            },
        )

        self.assertEqual(response_fonte.status_code, 200)
        self.assertEqual(response_destino.status_code, 200)
        self.assertContains(response_fonte, "nao pode ser fonte de replicacao")
        self.assertContains(response_destino, "Full Access protegido nao pode receber overrides")
        self.assertFalse(PermissaoUsuarioOverride.objects.filter(usuario=destino).exists())
        self.assertFalse(PermissaoUsuarioOverride.objects.filter(usuario=self.full).exists())

    def test_replicacao_nao_aceita_fonte_como_destino(self):
        self.client.force_login(self.full)

        response = self.client.post(
            reverse("relatorios:usuario_permissoes_replicar", args=[self.alvo.pk]),
            {
                "replicacao_acao": "preview",
                "modo": "overrides",
                "destinos": [str(self.alvo.pk)],
                "codigos": [CodigoPermissao.RELATORIOS_VISUALIZAR_ALHEIOS],
            },
        )

        self.assertEqual(response.status_code, 200)
        self.assertContains(response, "O usuario fonte nao pode ser destino")
        self.assertFalse(PermissaoUsuarioOverride.objects.filter(usuario=self.alvo).exists())

    def test_replicacao_com_dependencia_invalida_e_rejeitada(self):
        destino = self.User.objects.create_user(username="destino.dep")
        PermissaoUsuarioOverride.objects.create(
            usuario=self.alvo,
            codigo=CodigoPermissao.RELATORIOS_APROVAR,
            estado=EstadoPermissaoUsuario.PERMITIR,
            atualizado_por=self.full,
        )
        self.client.force_login(self.full)

        url = reverse("relatorios:usuario_permissoes_replicar", args=[self.alvo.pk])
        payload = {
            "replicacao_acao": "preview",
            "modo": "overrides",
            "destinos": [str(destino.pk)],
            "codigos": [CodigoPermissao.RELATORIOS_APROVAR],
        }
        preview = self.client.post(url, payload)
        self.assertEqual(preview.status_code, 200)
        self.assertContains(preview, "requer")

        payload["replicacao_acao"] = "aplicar"
        payload["preview_token"] = preview.context["replicacao_preview"].token
        response = self.client.post(url, payload)
        self.assertEqual(response.status_code, 200)
        self.assertContains(response, "Corrija os conflitos do preview")
        self.assertFalse(PermissaoUsuarioOverride.objects.filter(usuario=destino).exists())

    def test_replicacao_atomica_nao_aplica_destino_valido_se_lote_tem_erro(self):
        destino_valido = self.User.objects.create_user(username="destino.valido")
        definir_override_permissao(
            self.alvo,
            CodigoPermissao.RELATORIOS_VISUALIZAR_ALHEIOS,
            EstadoPermissaoUsuario.PERMITIR,
            alterado_por=self.full,
        )
        self.client.force_login(self.full)

        url, dados, preview = self._revisar_lote(
            [destino_valido, self.full], [CodigoPermissao.RELATORIOS_VISUALIZAR_ALHEIOS],
        )
        self.assertTrue(preview.erros)
        response = self.client.post(url, dados)

        self.assertEqual(response.status_code, 200)
        self.assertContains(response, "Corrija os conflitos do preview")
        self.assertFalse(PermissaoUsuarioOverride.objects.filter(usuario=destino_valido).exists())

    def test_replicacao_itens_iguais_nao_geram_historico(self):
        destino = self.User.objects.create_user(username="destino.igual")
        definir_override_permissao(
            self.alvo,
            CodigoPermissao.RELATORIOS_VISUALIZAR_ALHEIOS,
            EstadoPermissaoUsuario.PERMITIR,
            alterado_por=self.full,
        )
        definir_override_permissao(
            destino,
            CodigoPermissao.RELATORIOS_VISUALIZAR_ALHEIOS,
            EstadoPermissaoUsuario.PERMITIR,
            alterado_por=self.full,
        )
        historico_antes = HistoricoPermissaoUsuario.objects.filter(usuario_afetado=destino).count()
        self.client.force_login(self.full)

        url, dados, _preview = self._revisar_lote([destino], [CodigoPermissao.RELATORIOS_VISUALIZAR_ALHEIOS])
        response = self.client.post(url, dados)

        self.assertEqual(response.status_code, 302)
        self.assertEqual(HistoricoPermissaoUsuario.objects.filter(usuario_afetado=destino).count(), historico_antes)

    def test_replicacao_critica_aparece_no_preview(self):
        destino = self.User.objects.create_user(username="destino.critica")
        definir_override_permissao(
            self.alvo,
            CodigoPermissao.RELATORIOS_REABRIR,
            EstadoPermissaoUsuario.PERMITIR,
            alterado_por=self.full,
        )

        preview = preparar_preview_replicacao_permissoes(
            administrador=self.full,
            usuario_fonte=self.alvo,
            destino_ids=[destino.pk],
            codigos=[CodigoPermissao.RELATORIOS_REABRIR],
            modo="overrides",
        )

        self.assertEqual(preview.criticas, 1)
        self.assertEqual(preview.total_alteracoes, 1)

    @override_settings(PERMISSOES_CENTRAL_PILOT_USERS=["maria.silva"])
    def test_diretorio_nao_autoriza_edicao_de_permissoes_nem_identidade(self):
        for codigo in (CodigoPermissao.ERP_ACESSAR, CodigoPermissao.USUARIOS_GERENCIAR):
            definir_override_permissao(self.alvo, codigo, EstadoPermissaoUsuario.PERMITIR)
        self.client.force_login(self.alvo)
        listagem = self.client.get(reverse("relatorios:usuarios_central_list"), {"overrides": "1"})
        self.assertContains(listagem, "Diretorio de usuarios")
        self.assertContains(listagem, self.comum.username)
        self.assertNotContains(listagem, 'name="overrides"')
        self.assertEqual(self.client.get(reverse("relatorios:usuario_permissoes_detail", args=[self.comum.pk])).status_code, 403)
        self.assertEqual(self.client.post(
            reverse("relatorios:usuario_permissao_override", args=[self.comum.pk]),
            {"codigo": CodigoPermissao.ERP_ACESSAR, "estado": EstadoPermissaoUsuario.PERMITIR, "is_staff": "true"},
        ).status_code, 403)
        self.assertFalse(self.comum.permissoes_overrides.exists())
        self.comum.refresh_from_db()
        self.assertFalse(self.comum.is_staff)
        with self.settings(PERMISSOES_CENTRAL_PILOT_USERS=[]):
            self.alvo.groups.add(Group.objects.get(name=GRUPO_TECNICO))
            self.assertEqual(self.client.get(reverse("relatorios:usuarios_central_list")).status_code, 403)

    def test_full_concede_e_revoga_entrada_sem_mudar_identidade_ou_legado(self):
        self.client.force_login(self.full)
        url = reverse("relatorios:usuario_permissao_override", args=[self.comum.pk])
        detalhe = reverse("relatorios:usuario_permissoes_detail", args=[self.comum.pk])
        codigo = CodigoPermissao.ERP_ACESSAR
        for estado, central_esperado in (
            (EstadoPermissaoUsuario.PERMITIR, True),
            (EstadoPermissaoUsuario.NEGAR, False),
            (EstadoHistoricoPermissao.HERDAR, False),
        ):
            self.assertEqual(self.client.post(url, {"codigo": codigo, "estado": estado, "is_active": ""}).status_code, 302)
            self.comum.refresh_from_db()
            self.assertTrue(self.comum.is_active)
            self.assertTrue(usuario_pode_acessar_erp(self.comum))
            with self.settings(PERMISSOES_CENTRAL_PILOT_USERS=[self.comum.username]):
                self.assertEqual(usuario_pode_acessar_erp(self.comum), central_esperado)
        pagina = self.client.get(detalhe)
        self.assertEqual(pagina.context["motor_alvo"], "Legado")
        self.assertContains(pagina, "As configuracoes da Central nao se aplicam")
        self.assertContains(pagina, "Permitido (Legado)")
        historico = HistoricoPermissaoUsuario.objects.filter(usuario_afetado=self.comum, codigo=codigo)
        self.assertEqual(historico.filter(alterado_por=self.full, criado_em__isnull=False).count(), 3)

    @override_settings(PERMISSOES_CENTRAL_PILOT_USERS=["maria.silva"])
    def test_administrador_delegado_nao_eleva_a_si_mesmo_nem_outro_administrador(self):
        for codigo in (CodigoPermissao.ERP_ACESSAR, CodigoPermissao.PERMISSOES_GERENCIAR, CodigoPermissao.AJUDA_EDITAR):
            definir_override_permissao(self.alvo, codigo, EstadoPermissaoUsuario.PERMITIR)
        self.client.force_login(self.alvo)
        url_destino = reverse("relatorios:usuario_permissao_override", args=[self.comum.pk])
        for alvo, codigo in (
            (self.alvo, CodigoPermissao.AJUDA_EDITAR),
            (self.comum, CodigoPermissao.PERMISSOES_GERENCIAR),
            (self.comum, CodigoPermissao.ERP_SOMENTE_LEITURA_GLOBAL),
            (self.comum, CodigoPermissao.DASHBOARD_GLOBAL),
        ):
            self.client.post(
                reverse("relatorios:usuario_permissao_override", args=[alvo.pk]),
                {"codigo": codigo, "estado": EstadoPermissaoUsuario.NEGAR},
            )
        self.assertFalse(self.comum.permissoes_overrides.exists())
        self.assertTrue(usuario_tem_permissao_central(self.alvo, CodigoPermissao.AJUDA_EDITAR))
        self.client.post(url_destino, {"codigo": CodigoPermissao.AJUDA_EDITAR, "estado": EstadoPermissaoUsuario.PERMITIR})
        self.assertTrue(usuario_tem_permissao_central(self.comum, CodigoPermissao.AJUDA_EDITAR))
        definir_override_permissao(self.comum, CodigoPermissao.PERMISSOES_GERENCIAR, EstadoPermissaoUsuario.PERMITIR)
        self.client.post(url_destino, {"codigo": CodigoPermissao.AJUDA_EDITAR, "estado": EstadoPermissaoUsuario.NEGAR})
        self.assertTrue(usuario_tem_permissao_central(self.comum, CodigoPermissao.AJUDA_EDITAR))
        definir_override_permissao(self.alvo, CodigoPermissao.ERP_SOMENTE_LEITURA_GLOBAL, EstadoPermissaoUsuario.PERMITIR)
        self.assertEqual(self.client.post(url_destino, {"codigo": CodigoPermissao.AJUDA_EDITAR}).status_code, 403)

    def test_lote_exige_preview_e_rejeita_mudancas_de_destino_e_selecao(self):
        self.client.force_login(self.full)
        codigo = CodigoPermissao.AJUDA_EDITAR
        definir_override_permissao(self.alvo, codigo, EstadoPermissaoUsuario.PERMITIR)
        url, dados, _preview = self._revisar_lote([self.comum], [codigo])
        self.assertContains(self.client.post(url, dict(dados, preview_token="")), "preview valido")
        self.assertContains(self.client.post(url, dict(dados, modo="exato")), "Gere um novo preview")
        self.assertContains(self.client.post(url, dict(dados, codigos=[])), "Selecione ao menos uma permissao")
        definir_override_permissao(self.comum, codigo, EstadoPermissaoUsuario.NEGAR)
        self.assertContains(self.client.post(url, dados), "Gere um novo preview")
        self.assertFalse(usuario_tem_permissao_central(self.comum, codigo))

    @override_settings(PERMISSOES_CENTRAL_PILOT_USERS=["maria.silva"])
    def test_lote_revalida_autoridade_delegada_apos_preview(self):
        codigo = CodigoPermissao.AJUDA_EDITAR
        for grant in (CodigoPermissao.ERP_ACESSAR, CodigoPermissao.PERMISSOES_GERENCIAR, codigo):
            definir_override_permissao(self.alvo, grant, EstadoPermissaoUsuario.PERMITIR)
        fonte = self.User.objects.create_user(username="fonte.delegada")
        definir_override_permissao(fonte, codigo, EstadoPermissaoUsuario.PERMITIR)
        self.client.force_login(self.alvo)
        url, dados, preview = self._revisar_lote([self.comum], [codigo], fonte=fonte)
        self.assertFalse(preview.erros)
        definir_override_permissao(self.alvo, codigo, EstadoPermissaoUsuario.NEGAR)
        self.assertContains(self.client.post(url, dados), "Gere um novo preview")
        definir_override_permissao(self.alvo, CodigoPermissao.PERMISSOES_GERENCIAR, EstadoPermissaoUsuario.NEGAR)
        self.assertEqual(self.client.post(url, dados).status_code, 403)
        self.assertFalse(self.comum.permissoes_overrides.exists())

    def test_lote_aplica_dependencias_juntas_em_multiplos_destinos_e_audita(self):
        self.client.force_login(self.full)
        outro = self.User.objects.create_user(username="outro.lote")
        codigos = [CodigoPermissao.RELATORIOS_APROVAR, CodigoPermissao.FINANCEIRO_ACESSAR]
        for codigo in codigos + [CodigoPermissao.AJUDA_EDITAR]:
            definir_override_permissao(self.alvo, codigo, EstadoPermissaoUsuario.PERMITIR)
        url, dados, preview = self._revisar_lote([self.comum, outro], codigos)
        self.assertFalse(preview.erros)
        self.assertEqual(preview.criados, 4)
        self.assertEqual(self.client.post(url, dados).status_code, 302)
        for destino in (self.comum, outro):
            self.assertEqual(set(destino.permissoes_overrides.values_list("codigo", flat=True)), set(codigos))
            self.assertEqual(HistoricoPermissaoUsuario.objects.filter(
                usuario_afetado=destino, alterado_por=self.full, estado_anterior=EstadoHistoricoPermissao.HERDAR,
                estado_novo=EstadoHistoricoPermissao.PERMITIR,
            ).count(), 2)
        self.assertContains(self.client.post(url, dados), "Gere um novo preview")
        self.client.post(reverse("relatorios:usuario_permissao_override", args=[outro.pk]),
                         {"codigo": CodigoPermissao.FINANCEIRO_ACESSAR, "estado": EstadoPermissaoUsuario.NEGAR})
        self.assertTrue(usuario_tem_permissao_central(outro, CodigoPermissao.FINANCEIRO_ACESSAR))

    def test_lote_reverte_overrides_e_historico_se_segunda_gravacao_falhar(self):
        self.client.force_login(self.full)
        outro = self.User.objects.create_user(username="outro.rollback")
        codigo = CodigoPermissao.AJUDA_EDITAR
        definir_override_permissao(self.alvo, codigo, EstadoPermissaoUsuario.PERMITIR)
        url, dados, _preview = self._revisar_lote([self.comum, outro], [codigo])

        criar_historico = HistoricoPermissaoUsuario.objects.create

        def criar_ou_falhar(**kwargs):
            if kwargs["usuario_afetado"] == outro:
                raise RuntimeError("Falha simulada na segunda gravacao")
            return criar_historico(**kwargs)

        with patch.object(HistoricoPermissaoUsuario.objects, "create", side_effect=criar_ou_falhar):
            with self.assertRaisesMessage(RuntimeError, "Falha simulada"):
                self.client.post(url, dados)
        self.assertFalse(PermissaoUsuarioOverride.objects.filter(usuario__in=[self.comum, outro]).exists())
        self.assertFalse(HistoricoPermissaoUsuario.objects.filter(usuario_afetado__in=[self.comum, outro]).exists())

    def test_preview_cutover_identifica_motor_e_nao_inventa_decisao_por_objeto(self):
        definir_override_permissao(self.alvo, CodigoPermissao.DASHBOARD_GLOBAL, EstadoPermissaoUsuario.PERMITIR)
        definir_override_permissao(self.alvo, CodigoPermissao.FINANCEIRO_ALTERAR_VALORES, EstadoPermissaoUsuario.PERMITIR)
        saida = StringIO()
        call_command("permissoes_preview_cutover", stdout=saida)
        linhas = saida.getvalue().splitlines()
        usuario = next(linha for linha in linhas if linha.startswith("usuario=maria.silva "))
        self.assertIn("motor_aplicado=legado", usuario)
        self.assertIn("dashboard.global", usuario)
        self.assertNotIn("financeiro.alterar_valores", usuario)
        nao_avaliadas = next(linha for linha in linhas if linha.startswith("Nao avaliadas"))
        self.assertIn("financeiro.alterar_valores", nao_avaliadas)


class HospedagemPeriodoTests(TestCase):
    def test_calcula_diarias_por_periodo(self):
        self.assertEqual(
            calcular_diarias_periodo(date(2026, 8, 1), date(2026, 8, 8)),
            7,
        )
        self.assertEqual(
            calcular_diarias_periodo(date(2026, 8, 1), date(2026, 8, 2)),
            1,
        )

    def test_limite_politica_hospedagem_multiplica_diarias(self):
        usuario = get_user_model().objects.create_user("hospedagem")
        tecnico = Tecnico.objects.create(
            nome="Tecnico Hospedagem",
            email="tecnico-hospedagem@example.com",
        )
        cliente = Cliente.objects.create(nome="Cliente Hospedagem", cidade="Curitiba", uf="PR")
        relatorio = RelatorioTecnico.objects.create(
            numero=900101,
            cliente=cliente,
            tecnico_responsavel=tecnico,
            cidade_atendimento="Curitiba",
            uf_atendimento="PR",
            tipo_localidade="capital",
            data_inicio=date(2026, 8, 1),
            data_fim=date(2026, 8, 8),
            motivo="Hospedagem",
        )
        PoliticaValor.objects.create(
            chave="HOSPEDAGEM_CURITIBA",
            tipo_politica="hospedagem",
            tipo_despesa=TipoDespesa.HOSPEDAGEM,
            cidade="Curitiba",
            descricao="Hospedagem Curitiba",
            limite_valor=Decimal("250.00"),
            vigencia_inicio=date(2026, 1, 1),
            ativo=True,
        )
        despesa = ItemDespesa(
            relatorio=relatorio,
            data=date(2026, 8, 1),
            tipo=TipoDespesa.HOSPEDAGEM,
            descricao="Hotel Curitiba",
            valor=Decimal("1620.00"),
            data_inicio_hospedagem=date(2026, 8, 1),
            data_fim_hospedagem=date(2026, 8, 8),
        )

        self.assertEqual(despesa.quantidade_diarias_hospedagem, 7)
        self.assertEqual(despesa.valor_politica_diaria, Decimal("250.00"))
        self.assertEqual(despesa.valor_politica, Decimal("1750.00"))
        self.assertFalse(despesa.acima_politica)

    def test_politica_hospedagem_porto_alegre_aplica_limite_por_diaria(self):
        tecnico = Tecnico.objects.create(
            nome="Tecnico Porto Alegre",
            email="hospedagem-porto-alegre@example.com",
        )
        cliente = Cliente.objects.create(nome="Cliente Porto Alegre")
        relatorio = RelatorioTecnico.objects.create(
            numero=900102,
            cliente=cliente,
            tecnico_responsavel=tecnico,
            cidade_atendimento="Porto Alegre",
            uf_atendimento="RS",
            data_inicio=date(2026, 8, 18),
            data_fim=date(2026, 8, 21),
            motivo="Hospedagem",
        )
        PoliticaValor.objects.create(
            chave="HOSPEDAGEM_PORTO_ALEGRE",
            tipo_politica=PoliticaValor.TipoPolitica.HOSPEDAGEM,
            tipo_despesa=TipoDespesa.HOSPEDAGEM,
            cidade="Porto Alegre",
            descricao="Hospedagem Porto Alegre",
            limite_valor=Decimal("400.00"),
            vigencia_inicio=date(2026, 1, 1),
            ativo=True,
        )
        despesa = ItemDespesa.objects.create(
            relatorio=relatorio,
            data=date(2026, 8, 18),
            tipo=TipoDespesa.HOSPEDAGEM,
            descricao="Hotel Porto Alegre",
            valor=Decimal("2351.16"),
            data_inicio_hospedagem=date(2026, 8, 18),
            data_fim_hospedagem=date(2026, 8, 21),
        )

        self.assertEqual(despesa.quantidade_diarias_hospedagem, 3)
        self.assertEqual(despesa.valor_politica_diaria, Decimal("400.00"))
        self.assertEqual(despesa.valor_politica, Decimal("1200.00"))
        self.assertEqual(despesa.excesso_politica, Decimal("1151.16"))

    def test_politica_hospedagem_usa_faixa_generica_por_localidade(self):
        tecnico = Tecnico.objects.create(nome="Tecnico Interior")
        cliente = Cliente.objects.create(nome="Cliente Interior")
        relatorio = RelatorioTecnico.objects.create(
            numero=900103,
            cliente=cliente,
            tecnico_responsavel=tecnico,
            cidade_atendimento="Cidade Exemplo",
            uf_atendimento="PR",
            tipo_localidade="interior",
            data_inicio=date(2026, 8, 1),
            data_fim=date(2026, 8, 2),
            motivo="Hospedagem",
        )
        PoliticaValor.objects.create(
            chave="HOSPEDAGEM_INTERIOR",
            tipo_politica=PoliticaValor.TipoPolitica.HOSPEDAGEM,
            tipo_despesa=TipoDespesa.HOSPEDAGEM,
            tipo_localidade="interior",
            descricao="Hospedagem interior",
            limite_valor=Decimal("350.00"),
            vigencia_inicio=date(2026, 1, 1),
            ativo=True,
        )
        despesa = ItemDespesa(
            relatorio=relatorio,
            data=date(2026, 8, 1),
            tipo=TipoDespesa.HOSPEDAGEM,
            descricao="Hotel Cidade Exemplo",
            valor=Decimal("400.00"),
            data_inicio_hospedagem=date(2026, 8, 1),
            data_fim_hospedagem=date(2026, 8, 2),
        )
        self.assertEqual(despesa.valor_politica_diaria, Decimal("350.00"))
        self.assertEqual(despesa.valor_politica, Decimal("350.00"))


class PoliticaValorEscopoEmpresaTests(TestCase):
    def setUp(self):
        self.usuario = get_user_model().objects.create_user("politica-empresa")
        self.tecnico = Tecnico.objects.create(
            nome="Tecnico Politica", ad_username=self.usuario.get_username()
        )
        self.cliente = Cliente.objects.create(nome="Cliente Politica")
        self.relatorio = RelatorioTecnico.objects.create(
            numero=900150,
            cliente=self.cliente,
            tecnico_responsavel=self.tecnico,
            cidade_atendimento="Curitiba",
            uf_atendimento="PR",
            tipo_localidade="capital",
            data_inicio=date(2026, 8, 1),
            data_fim=date(2026, 8, 2),
            motivo="Atendimento",
        )

    def criar_politica(
        self,
        valor,
        *,
        chave="REFEICAO_CAPITAL",
        escopo=EscopoPoliticaValor.GLOBAL,
        empresas=(),
        inicio=date(2026, 1, 1),
        fim=None,
        ativo=True,
    ):
        politica = PoliticaValor.objects.create(
            chave=chave,
            escopo=escopo,
            tipo_politica=PoliticaValor.TipoPolitica.REFEICAO
            if chave.startswith("REFEICAO")
            else PoliticaValor.TipoPolitica.VALOR_KM,
            tipo_despesa=TipoDespesa.ALIMENTACAO if chave.startswith("REFEICAO") else "",
            tipo_localidade="capital" if chave.startswith("REFEICAO") else "",
            descricao=chave,
            limite_valor=Decimal(valor) if chave.startswith("REFEICAO") else None,
            valor_km=Decimal(valor) if chave == "VALOR_KM_CONTROLSUL" else None,
            vigencia_inicio=inicio,
            vigencia_fim=fim,
            ativo=ativo,
        )
        for empresa in empresas:
            PoliticaValorEmpresaGrupo.objects.create(
                politica=politica,
                empresa_grupo=empresa,
            )
        return politica

    def resolver_refeicao(self, empresa_grupo=None, data_ref=date(2026, 8, 1)):
        return resolver_politica_despesa(
            tipo_despesa=TipoDespesa.ALIMENTACAO,
            data=data_ref,
            tipo_localidade="capital",
            valor_informado=Decimal("100.00"),
            empresa_grupo=empresa_grupo,
        )

    def test_politica_global_continua_resolvendo_com_e_sem_empresa(self):
        self.criar_politica("80.00")

        self.assertEqual(self.resolver_refeicao().valor, Decimal("80.00"))
        self.assertEqual(
            self.resolver_refeicao(EmpresaGrupo.CONTROLSUL).valor,
            Decimal("80.00"),
        )
        self.assertEqual(
            self.resolver_refeicao(EmpresaGrupo.FISCALMAX).valor,
            Decimal("80.00"),
        )

    def test_politica_especifica_tem_precedencia_e_global_faz_fallback(self):
        self.criar_politica("80.00")
        self.criar_politica(
            "90.00",
            escopo=EscopoPoliticaValor.EMPRESAS,
            empresas=[EmpresaGrupo.CONTROLSUL],
        )

        self.assertEqual(
            self.resolver_refeicao(EmpresaGrupo.CONTROLSUL).valor,
            Decimal("90.00"),
        )
        self.assertEqual(
            self.resolver_refeicao(EmpresaGrupo.FISCALMAX).valor,
            Decimal("80.00"),
        )
        self.assertEqual(self.resolver_refeicao().valor, Decimal("80.00"))

    def test_politica_especifica_pode_valer_para_varias_empresas(self):
        self.criar_politica("80.00")
        self.criar_politica(
            "95.00",
            escopo=EscopoPoliticaValor.EMPRESAS,
            empresas=[EmpresaGrupo.CONTROLSUL, EmpresaGrupo.FISCALMAX],
        )

        self.assertEqual(
            self.resolver_refeicao(EmpresaGrupo.CONTROLSUL).valor,
            Decimal("95.00"),
        )
        self.assertEqual(
            self.resolver_refeicao(EmpresaGrupo.FISCALMAX).valor,
            Decimal("95.00"),
        )
        self.assertEqual(
            self.resolver_refeicao(EmpresaGrupo.BLAZIUS_E_LORENZETTI).valor,
            Decimal("80.00"),
        )

    def test_politica_especifica_sem_global_nao_vira_zero_para_outras_empresas(self):
        self.criar_politica(
            "90.00",
            escopo=EscopoPoliticaValor.EMPRESAS,
            empresas=[EmpresaGrupo.CONTROLSUL],
        )

        self.assertEqual(
            self.resolver_refeicao(EmpresaGrupo.CONTROLSUL).valor,
            Decimal("90.00"),
        )
        self.assertIsNone(self.resolver_refeicao(EmpresaGrupo.FISCALMAX))
        self.assertIsNone(self.resolver_refeicao())

        despesa = ItemDespesa.objects.create(
            relatorio=self.relatorio,
            data=date(2026, 8, 1),
            tipo=TipoDespesa.ALIMENTACAO,
            descricao="Almoco",
            valor=Decimal("100.00"),
        )
        aplicar_politica_valor_aprovado_inicial(despesa)
        despesa.refresh_from_db()

        self.assertIsNone(despesa.valor_politica)
        self.assertIsNone(despesa.valor_aprovado)
        self.assertEqual(despesa.valor_final, Decimal("100.00"))

    def test_casa_chico_nao_usa_fallback_global_de_politicas(self):
        self.criar_politica("80.00")

        self.assertIsNone(self.resolver_refeicao(EmpresaGrupo.CASA_CHICO_DE_PNEUS))

    def test_casa_chico_pode_usar_politica_especifica_sem_global(self):
        self.criar_politica("80.00")
        self.criar_politica(
            "70.00",
            escopo=EscopoPoliticaValor.EMPRESAS,
            empresas=[EmpresaGrupo.CASA_CHICO_DE_PNEUS],
        )

        self.assertEqual(
            self.resolver_refeicao(EmpresaGrupo.CASA_CHICO_DE_PNEUS).valor,
            Decimal("70.00"),
        )

    def test_fallback_respeita_vigencia_da_politica_especifica(self):
        self.criar_politica("80.00")
        self.criar_politica(
            "90.00",
            escopo=EscopoPoliticaValor.EMPRESAS,
            empresas=[EmpresaGrupo.CONTROLSUL],
            inicio=date(2026, 9, 1),
        )
        self.criar_politica(
            "85.00",
            escopo=EscopoPoliticaValor.EMPRESAS,
            empresas=[EmpresaGrupo.FISCALMAX],
            inicio=date(2026, 1, 1),
            fim=date(2026, 7, 31),
        )

        self.assertEqual(
            self.resolver_refeicao(EmpresaGrupo.CONTROLSUL).valor,
            Decimal("80.00"),
        )
        self.assertEqual(
            self.resolver_refeicao(EmpresaGrupo.FISCALMAX).valor,
            Decimal("80.00"),
        )
        self.assertEqual(
            self.resolver_refeicao(EmpresaGrupo.CONTROLSUL, date(2026, 9, 15)).valor,
            Decimal("90.00"),
        )

    def test_global_futura_ou_encerrada_nao_resolve_sem_empresa(self):
        self.criar_politica("80.00", inicio=date(2026, 9, 1))
        self.criar_politica(
            "75.00",
            inicio=date(2026, 1, 1),
            fim=date(2026, 7, 31),
        )

        self.assertIsNone(self.resolver_refeicao())

    def test_validacao_rejeita_especifica_sobreposta_para_mesma_empresa(self):
        self.criar_politica(
            "90.00",
            escopo=EscopoPoliticaValor.EMPRESAS,
            empresas=[EmpresaGrupo.CONTROLSUL],
        )
        nova = PoliticaValor(
            chave="REFEICAO_CAPITAL",
            escopo=EscopoPoliticaValor.EMPRESAS,
            tipo_politica=PoliticaValor.TipoPolitica.REFEICAO,
            tipo_despesa=TipoDespesa.ALIMENTACAO,
            tipo_localidade="capital",
            descricao="Refeicao Capital nova",
            limite_valor=Decimal("95.00"),
            vigencia_inicio=date(2026, 6, 1),
            ativo=True,
        )

        with self.assertRaises(ValidationError):
            validar_configuracao_politica_empresas(
                nova,
                [EmpresaGrupo.CONTROLSUL],
            )

    def test_validacao_permite_global_com_especifica_e_empresas_distintas(self):
        self.criar_politica("80.00")
        self.criar_politica(
            "90.00",
            escopo=EscopoPoliticaValor.EMPRESAS,
            empresas=[EmpresaGrupo.CONTROLSUL],
        )
        fiscalmax = PoliticaValor(
            chave="REFEICAO_CAPITAL",
            escopo=EscopoPoliticaValor.EMPRESAS,
            tipo_politica=PoliticaValor.TipoPolitica.REFEICAO,
            tipo_despesa=TipoDespesa.ALIMENTACAO,
            tipo_localidade="capital",
            descricao="Refeicao FiscalMax",
            limite_valor=Decimal("92.00"),
            vigencia_inicio=date(2026, 1, 1),
            ativo=True,
        )

        validar_configuracao_politica_empresas(
            fiscalmax,
            [EmpresaGrupo.FISCALMAX],
        )

    def test_item_despesa_usa_empresa_grupo_do_relatorio(self):
        self.criar_politica("80.00")
        self.criar_politica(
            "90.00",
            escopo=EscopoPoliticaValor.EMPRESAS,
            empresas=[EmpresaGrupo.CONTROLSUL],
        )
        self.relatorio.empresa_grupo = EmpresaGrupo.CONTROLSUL
        self.relatorio.save(update_fields=["empresa_grupo"])
        despesa = ItemDespesa.objects.create(
            relatorio=self.relatorio,
            data=date(2026, 8, 1),
            tipo=TipoDespesa.ALIMENTACAO,
            descricao="Almoco",
            valor=Decimal("100.00"),
        )

        aplicar_politica_valor_aprovado_inicial(despesa)
        despesa.refresh_from_db()

        self.assertEqual(despesa.valor_politica, Decimal("90.00"))
        self.assertEqual(despesa.valor_aprovado, Decimal("90.00"))

    def test_empresa_nao_altera_multiplicador_por_tecnicos(self):
        self.criar_politica(
            "90.00",
            escopo=EscopoPoliticaValor.EMPRESAS,
            empresas=[EmpresaGrupo.CONTROLSUL],
        )
        self.relatorio.empresa_grupo = EmpresaGrupo.CONTROLSUL
        self.relatorio.save(update_fields=["empresa_grupo"])
        tecnico_extra = Tecnico.objects.create(
            nome="Tecnico Extra Politica", email="extra-politica@example.test"
        )
        RelatorioTecnicoEquipe.objects.create(
            relatorio=self.relatorio,
            tecnico=tecnico_extra,
        )
        despesa = ItemDespesa.objects.create(
            relatorio=self.relatorio,
            data=date(2026, 8, 1),
            tipo=TipoDespesa.ALIMENTACAO,
            descricao="Almoco equipe",
            valor=Decimal("200.00"),
        )
        sync_tecnicos_despesa(
            despesa,
            [self.tecnico.pk, tecnico_extra.pk],
            self.usuario,
        )

        aplicar_politica_valor_aprovado_inicial(despesa)
        despesa.refresh_from_db()

        self.assertEqual(despesa.valor_politica, Decimal("180.00"))
        self.assertEqual(despesa.valor_aprovado, Decimal("180.00"))

    def test_valor_km_control_sul_continua_global_para_chamada_antiga(self):
        self.criar_politica(
            "1.3500",
            chave="VALOR_KM_CONTROLSUL",
            escopo=EscopoPoliticaValor.GLOBAL,
        )
        self.criar_politica(
            "2.0000",
            chave="VALOR_KM_CONTROLSUL",
            escopo=EscopoPoliticaValor.EMPRESAS,
            empresas=[EmpresaGrupo.CONTROLSUL],
        )

        self.assertEqual(valor_km_control_sul(date(2026, 8, 1)), Decimal("1.35"))

    def test_casa_chico_nao_altera_valor_km_reembolso_tecnico(self):
        self.criar_politica(
            "1.3500",
            chave="VALOR_KM_CONTROLSUL",
            escopo=EscopoPoliticaValor.GLOBAL,
        )
        empresa = Cliente.objects.create(
            nome="CASA CHICO DE PNEUS LTDA",
            valor_km=Decimal("9.9900"),
        )

        calculo = calcular_km_financeiro(Decimal("10.00"), empresa)

        self.assertEqual(calculo["valor_km_reembolso_tecnico"], Decimal("1.3500"))
        self.assertEqual(calculo["valor_km_cliente"], Decimal("1.3500"))
        self.assertEqual(calculo["valor_reembolso_tecnico"], Decimal("13.50"))


class ManutencaoPoliticasViewsTests(TestCase):
    def setUp(self):
        self.admin = get_user_model().objects.create_superuser(
            username="admin.politicas",
            email="admin@example.com",
            password="senha",
        )
        self.comum = get_user_model().objects.create_user(
            username="usuario.comum",
            password="senha",
        )
        for usuario in (self.admin, self.comum):
            _marcar_cadastro_usuario_completo(usuario)
        grupo_tecnico, _ = Group.objects.get_or_create(name=GRUPO_TECNICO)
        self.comum.groups.add(grupo_tecnico)

    def criar_politica(
        self,
        chave="TESTE_REFEICAO_CAPITAL",
        *,
        escopo=EscopoPoliticaValor.GLOBAL,
        empresas=(),
        limite=Decimal("80.00"),
        inicio=date(2026, 1, 1),
        fim=None,
        ativo=True,
    ):
        politica = PoliticaValor.objects.create(
            chave=chave,
            escopo=escopo,
            tipo_politica=PoliticaValor.TipoPolitica.REFEICAO,
            tipo_despesa=TipoDespesa.ALIMENTACAO,
            tipo_localidade="capital",
            descricao=chave,
            limite_valor=limite,
            vigencia_inicio=inicio,
            vigencia_fim=fim,
            ativo=ativo,
        )
        for empresa in empresas:
            PoliticaValorEmpresaGrupo.objects.create(
                politica=politica,
                empresa_grupo=empresa,
            )
        return politica

    def dados_post(self, **overrides):
        dados = {
            "chave": "TESTE_NOVA_POLITICA",
            "descricao": "Teste nova politica",
            "tipo_politica": PoliticaValor.TipoPolitica.REFEICAO,
            "tipo_despesa": TipoDespesa.ALIMENTACAO,
            "tipo_localidade": "capital",
            "cidade": "",
            "origem": "",
            "destino": "",
            "limite_valor": "80.00",
            "valor_km": "",
            "vigencia_inicio": "2026-01-01",
            "vigencia_fim": "",
            "ativo": "on",
            "escopo": EscopoPoliticaValor.GLOBAL,
            "empresas": [],
        }
        dados.update(overrides)
        return dados

    def test_acesso_nao_autorizado_recebe_403(self):
        self.client.login(username="usuario.comum", password="senha")

        response = self.client.get(reverse("relatorios:manutencao_politicas"))

        self.assertEqual(response.status_code, 403)

    def test_listagem_exibe_politica_global_e_nao_exibe_exclusao(self):
        self.client.login(username="admin.politicas", password="senha")
        self.criar_politica()

        response = self.client.get(reverse("relatorios:manutencao_politicas"))

        self.assertEqual(response.status_code, 200)
        self.assertContains(response, "TESTE_REFEICAO_CAPITAL")
        self.assertContains(response, "GLOBAL")
        self.assertNotContains(response, "Excluir")

    def test_listagem_exibe_politica_empresarial_com_empresas(self):
        self.client.login(username="admin.politicas", password="senha")
        self.criar_politica(
            chave="TESTE_EMPRESARIAL",
            escopo=EscopoPoliticaValor.EMPRESAS,
            empresas=[EmpresaGrupo.CONTROLSUL, EmpresaGrupo.FISCALMAX],
        )

        response = self.client.get(reverse("relatorios:manutencao_politicas"))

        self.assertContains(response, "EMPRESAS")
        self.assertContains(response, "CONTROLSUL")
        self.assertContains(response, "FISCALMAX")

    def test_filtros_funcionam_server_side(self):
        self.client.login(username="admin.politicas", password="senha")
        self.criar_politica(chave="TESTE_GLOBAL")
        self.criar_politica(
            chave="TESTE_CONTROLSUL",
            escopo=EscopoPoliticaValor.EMPRESAS,
            empresas=[EmpresaGrupo.CONTROLSUL],
        )

        response = self.client.get(
            reverse("relatorios:manutencao_politicas"),
            {"escopo": EscopoPoliticaValor.EMPRESAS, "empresa": EmpresaGrupo.CONTROLSUL},
        )

        self.assertContains(response, "TESTE_CONTROLSUL")
        self.assertNotContains(response, "TESTE_GLOBAL")

    def test_criacao_global_nao_cria_vinculos_empresariais(self):
        self.client.login(username="admin.politicas", password="senha")

        response = self.client.post(
            reverse("relatorios:manutencao_politica_criar"),
            self.dados_post(chave="TESTE_GLOBAL_CRIADA"),
        )

        self.assertRedirects(response, reverse("relatorios:manutencao_politicas"))
        politica = PoliticaValor.objects.get(chave="TESTE_GLOBAL_CRIADA")
        self.assertEqual(politica.escopo, EscopoPoliticaValor.GLOBAL)
        self.assertFalse(politica.empresas_grupo.exists())

    def test_criacao_empresas_exige_empresa(self):
        self.client.login(username="admin.politicas", password="senha")

        response = self.client.post(
            reverse("relatorios:manutencao_politica_criar"),
            self.dados_post(escopo=EscopoPoliticaValor.EMPRESAS, empresas=[]),
        )

        self.assertEqual(response.status_code, 200)
        self.assertContains(response, "Informe ao menos uma empresa")
        self.assertFalse(PoliticaValor.objects.filter(chave="TESTE_NOVA_POLITICA").exists())

    def test_criacao_empresas_com_multiplas_empresas(self):
        self.client.login(username="admin.politicas", password="senha")

        response = self.client.post(
            reverse("relatorios:manutencao_politica_criar"),
            self.dados_post(
                chave="TESTE_MULTI_EMPRESA",
                escopo=EscopoPoliticaValor.EMPRESAS,
                empresas=[EmpresaGrupo.CONTROLSUL, EmpresaGrupo.FISCALMAX],
            ),
        )

        self.assertRedirects(response, reverse("relatorios:manutencao_politicas"))
        politica = PoliticaValor.objects.get(chave="TESTE_MULTI_EMPRESA")
        self.assertEqual(
            set(politica.empresas_grupo.values_list("empresa_grupo", flat=True)),
            {EmpresaGrupo.CONTROLSUL, EmpresaGrupo.FISCALMAX},
        )

    def test_conflito_empresarial_invalida_criacao_mas_global_coexiste(self):
        self.client.login(username="admin.politicas", password="senha")
        self.criar_politica(
            chave="TESTE_CONFLITO",
            escopo=EscopoPoliticaValor.EMPRESAS,
            empresas=[EmpresaGrupo.CONTROLSUL],
        )

        response = self.client.post(
            reverse("relatorios:manutencao_politica_criar"),
            self.dados_post(
                chave="TESTE_CONFLITO",
                escopo=EscopoPoliticaValor.EMPRESAS,
                empresas=[EmpresaGrupo.CONTROLSUL],
            ),
        )
        self.assertEqual(response.status_code, 200)
        self.assertContains(response, "sobreposta")

        response_global = self.client.post(
            reverse("relatorios:manutencao_politica_criar"),
            self.dados_post(chave="TESTE_CONFLITO"),
        )
        self.assertRedirects(response_global, reverse("relatorios:manutencao_politicas"))

    def test_edicao_preserva_id_e_altera_global_para_empresas(self):
        self.client.login(username="admin.politicas", password="senha")
        politica = self.criar_politica(chave="TESTE_EDITA")
        politica_id = politica.pk

        response = self.client.post(
            reverse("relatorios:manutencao_politica_editar", args=[politica.pk]),
            self.dados_post(
                chave="TESTE_EDITA",
                descricao="Teste editado",
                escopo=EscopoPoliticaValor.EMPRESAS,
                empresas=[EmpresaGrupo.CONTROLSUL],
            ),
        )

        self.assertRedirects(response, reverse("relatorios:manutencao_politicas"))
        politica.refresh_from_db()
        self.assertEqual(politica.pk, politica_id)
        self.assertEqual(politica.descricao, "Teste editado")
        self.assertEqual(politica.escopo, EscopoPoliticaValor.EMPRESAS)
        self.assertEqual(politica.empresas_grupo.count(), 1)

    def test_edicao_empresas_para_global_remove_vinculos(self):
        self.client.login(username="admin.politicas", password="senha")
        politica = self.criar_politica(
            chave="TESTE_REMOVE_EMPRESA",
            escopo=EscopoPoliticaValor.EMPRESAS,
            empresas=[EmpresaGrupo.CONTROLSUL],
        )

        response = self.client.post(
            reverse("relatorios:manutencao_politica_editar", args=[politica.pk]),
            self.dados_post(chave="TESTE_REMOVE_EMPRESA", escopo=EscopoPoliticaValor.GLOBAL),
        )

        self.assertRedirects(response, reverse("relatorios:manutencao_politicas"))
        politica.refresh_from_db()
        self.assertEqual(politica.escopo, EscopoPoliticaValor.GLOBAL)
        self.assertFalse(politica.empresas_grupo.exists())

    def test_duplicacao_abre_formulario_e_salvamento_cria_novo_id(self):
        self.client.login(username="admin.politicas", password="senha")
        politica = self.criar_politica(chave="TESTE_DUPLICAR")

        response = self.client.get(
            reverse("relatorios:manutencao_politica_duplicar", args=[politica.pk])
        )
        self.assertEqual(response.status_code, 200)
        self.assertContains(response, "TESTE_DUPLICAR")

        response = self.client.post(
            reverse("relatorios:manutencao_politica_criar"),
            self.dados_post(chave="TESTE_DUPLICADA"),
        )
        self.assertRedirects(response, reverse("relatorios:manutencao_politicas"))
        self.assertNotEqual(
            PoliticaValor.objects.get(chave="TESTE_DUPLICADA").pk,
            politica.pk,
        )

    def test_encerramento_preenche_vigencia_fim(self):
        self.client.login(username="admin.politicas", password="senha")
        politica = self.criar_politica(chave="TESTE_ENCERRAR", fim=None)

        response = self.client.post(
            reverse("relatorios:manutencao_politica_encerrar", args=[politica.pk])
        )

        self.assertRedirects(response, reverse("relatorios:manutencao_politicas"))
        politica.refresh_from_db()
        self.assertEqual(politica.vigencia_fim, timezone.localdate())

    def test_posts_protegidos_por_autorizacao(self):
        self.client.login(username="usuario.comum", password="senha")

        response = self.client.post(
            reverse("relatorios:manutencao_politica_criar"),
            self.dados_post(chave="TESTE_NEGADO"),
        )

        self.assertEqual(response.status_code, 403)
        self.assertFalse(PoliticaValor.objects.filter(chave="TESTE_NEGADO").exists())


class DespesaTecnicoParticipanteTests(TestCase):
    def setUp(self):
        self.usuario = get_user_model().objects.create_user("tecnico-despesa")
        self.tecnico_a = Tecnico.objects.create(nome="Tecnico A", usuario=self.usuario)
        self.tecnico_b = Tecnico.objects.create(nome="Tecnico B")
        self.tecnico_c = Tecnico.objects.create(nome="Tecnico C")
        self.cliente = Cliente.objects.create(nome="Cliente Tecnicos")
        self.relatorio = RelatorioTecnico.objects.create(
            numero=900102,
            cliente=self.cliente,
            tecnico_responsavel=self.tecnico_a,
            cidade_atendimento="Curitiba",
            uf_atendimento="PR",
            tipo_localidade="capital",
            data_inicio=date(2026, 8, 1),
            data_fim=date(2026, 8, 2),
            motivo="Atendimento",
        )
        RelatorioTecnicoEquipe.objects.create(
            relatorio=self.relatorio,
            tecnico=self.tecnico_b,
        )
        self.despesa = ItemDespesa.objects.create(
            relatorio=self.relatorio,
            data=date(2026, 8, 1),
            tipo=TipoDespesa.ALIMENTACAO,
            descricao="Almoço equipe",
            valor=Decimal("420.00"),
        )

    def criar_politica_refeicao_capital(self, valor="80.00"):
        return PoliticaValor.objects.create(
            chave="REFEICAO_CAPITAL",
            tipo_politica=PoliticaValor.TipoPolitica.REFEICAO,
            tipo_despesa=TipoDespesa.ALIMENTACAO,
            tipo_localidade="capital",
            descricao="Refeicao Capital",
            limite_valor=Decimal(valor),
            vigencia_inicio=date(2026, 1, 1),
            ativo=True,
        )

    def criar_politica_hospedagem_sao_paulo(self, valor="900.00"):
        return PoliticaValor.objects.create(
            chave="HOSPEDAGEM_SAO_PAULO",
            tipo_politica=PoliticaValor.TipoPolitica.HOSPEDAGEM,
            tipo_despesa=TipoDespesa.HOSPEDAGEM,
            cidade="Sao Paulo",
            descricao="Hospedagem Sao Paulo",
            limite_valor=Decimal(valor),
            vigencia_inicio=date(2026, 1, 1),
            ativo=True,
        )

    def usuario_financeiro(self):
        usuario = get_user_model().objects.create_user("financeiro-politica")
        grupo, _criado = Group.objects.get_or_create(name="Financeiro")
        usuario.groups.add(grupo)
        return usuario

    def preparar_relatorio_para_aprovacao(self):
        self.relatorio.status = StatusRelatorio.CONFERENCIA
        self.relatorio.tecnico_reembolso = self.tecnico_a
        self.relatorio.save(update_fields=["status", "tecnico_reembolso"])

    def test_sync_permite_multiplos_tecnicos_do_relatorio(self):
        erros = sync_tecnicos_despesa(
            self.despesa,
            [self.tecnico_a.pk, self.tecnico_b.pk],
            self.usuario,
        )

        self.assertEqual(erros, [])
        self.assertEqual(
            set(self.despesa.tecnicos_vinculados.values_list("tecnico_id", flat=True)),
            {self.tecnico_a.pk, self.tecnico_b.pk},
        )

    def test_politica_alimentacao_considera_tecnicos_participantes(self):
        PoliticaValor.objects.create(
            chave="REFEICAO_CAPITAL",
            tipo_politica=PoliticaValor.TipoPolitica.REFEICAO,
            tipo_despesa=TipoDespesa.ALIMENTACAO,
            tipo_localidade="capital",
            descricao="Refeição Capital",
            limite_valor=Decimal("80.00"),
            vigencia_inicio=date(2026, 1, 1),
            ativo=True,
        )
        self.despesa.valor = Decimal("146.00")
        self.despesa.save(update_fields=["valor"])

        sync_tecnicos_despesa(
            self.despesa,
            [self.tecnico_a.pk, self.tecnico_b.pk],
            self.usuario,
        )

        self.assertEqual(self.despesa.quantidade_tecnicos_participantes, 2)
        self.assertEqual(self.despesa.valor_politica, Decimal("160.00"))
        self.assertEqual(self.despesa.excesso_politica, Decimal("0.00"))
        self.assertFalse(self.despesa.acima_politica)

    def test_aprovado_inicial_abaixo_da_politica_permanece_integral(self):
        self.criar_politica_refeicao_capital()
        self.despesa.valor = Decimal("100.00")
        self.despesa.save(update_fields=["valor"])
        sync_tecnicos_despesa(
            self.despesa,
            [self.tecnico_a.pk, self.tecnico_b.pk],
            self.usuario,
        )

        alterou = aplicar_politica_valor_aprovado_inicial(self.despesa)
        self.despesa.refresh_from_db()

        self.assertFalse(alterou)
        self.assertEqual(self.despesa.valor_politica, Decimal("160.00"))
        self.assertIsNone(self.despesa.valor_aprovado)
        self.assertEqual(self.despesa.valor_final, Decimal("100.00"))

    def test_aprovado_inicial_no_limite_permanece_integral(self):
        self.criar_politica_refeicao_capital()
        self.despesa.valor = Decimal("160.00")
        self.despesa.save(update_fields=["valor"])
        sync_tecnicos_despesa(
            self.despesa,
            [self.tecnico_a.pk, self.tecnico_b.pk],
            self.usuario,
        )

        alterou = aplicar_politica_valor_aprovado_inicial(
            self.despesa,
            preservar_manual=True,
        )
        self.despesa.refresh_from_db()

        self.assertFalse(alterou)
        self.assertEqual(self.despesa.valor_politica, Decimal("160.00"))
        self.assertIsNone(self.despesa.valor_aprovado)
        self.assertEqual(self.despesa.valor_final, Decimal("160.00"))

    def test_aprovado_inicial_acima_da_politica_persiste_limite(self):
        self.criar_politica_refeicao_capital()
        self.despesa.valor = Decimal("200.00")
        self.despesa.save(update_fields=["valor"])
        sync_tecnicos_despesa(
            self.despesa,
            [self.tecnico_a.pk, self.tecnico_b.pk],
            self.usuario,
        )

        alterou = aplicar_politica_valor_aprovado_inicial(self.despesa)
        self.despesa.refresh_from_db()

        self.assertTrue(alterou)
        self.assertEqual(self.despesa.valor_politica, Decimal("160.00"))
        self.assertEqual(self.despesa.valor_aprovado, Decimal("160.00"))
        self.assertEqual(self.despesa.valor_final, Decimal("160.00"))

    def test_aprovado_inicial_considera_muitos_tecnicos_participantes(self):
        self.criar_politica_refeicao_capital()
        tecnicos = [self.tecnico_a, self.tecnico_b]
        for indice in range(6):
            tecnico = Tecnico.objects.create(nome=f"Tecnico Extra {indice}")
            RelatorioTecnicoEquipe.objects.create(
                relatorio=self.relatorio,
                tecnico=tecnico,
            )
            tecnicos.append(tecnico)
        self.despesa.valor = Decimal("800.00")
        self.despesa.save(update_fields=["valor"])
        sync_tecnicos_despesa(
            self.despesa,
            [tecnico.pk for tecnico in tecnicos],
            self.usuario,
        )

        aplicar_politica_valor_aprovado_inicial(self.despesa)
        self.despesa.refresh_from_db()

        self.assertEqual(self.despesa.quantidade_tecnicos_participantes, 8)
        self.assertEqual(self.despesa.valor_politica, Decimal("640.00"))
        self.assertEqual(self.despesa.valor_aprovado, Decimal("640.00"))

    def test_aprovado_inicial_usa_tecnicos_da_propria_despesa(self):
        self.criar_politica_refeicao_capital()
        self.despesa.valor = Decimal("100.00")
        self.despesa.save(update_fields=["valor"])
        outra_despesa = ItemDespesa.objects.create(
            relatorio=self.relatorio,
            data=date(2026, 8, 1),
            tipo=TipoDespesa.ALIMENTACAO,
            descricao="Jantar individual",
            valor=Decimal("100.00"),
        )
        sync_tecnicos_despesa(
            self.despesa,
            [self.tecnico_a.pk, self.tecnico_b.pk],
            self.usuario,
        )
        sync_tecnicos_despesa(outra_despesa, [self.tecnico_a.pk], self.usuario)

        aplicar_politica_valor_aprovado_inicial(self.despesa)
        aplicar_politica_valor_aprovado_inicial(outra_despesa)
        self.despesa.refresh_from_db()
        outra_despesa.refresh_from_db()

        self.assertIsNone(self.despesa.valor_aprovado)
        self.assertEqual(self.despesa.valor_politica, Decimal("160.00"))
        self.assertEqual(outra_despesa.valor_aprovado, Decimal("80.00"))
        self.assertEqual(outra_despesa.valor_politica, Decimal("80.00"))

    def test_aprovado_inicial_sem_politica_mantem_integral(self):
        self.despesa.tipo = TipoDespesa.PEDAGIO
        self.despesa.valor = Decimal("200.00")
        self.despesa.save(update_fields=["tipo", "valor"])
        sync_tecnicos_despesa(
            self.despesa,
            [self.tecnico_a.pk, self.tecnico_b.pk],
            self.usuario,
        )

        alterou = aplicar_politica_valor_aprovado_inicial(self.despesa)
        self.despesa.refresh_from_db()

        self.assertFalse(alterou)
        self.assertIsNone(self.despesa.valor_politica)
        self.assertIsNone(self.despesa.valor_aprovado)
        self.assertEqual(self.despesa.valor_final, Decimal("200.00"))

    def test_aprovado_inicial_nao_converte_politica_ausente_em_zero(self):
        PoliticaValor.objects.create(
            chave="REFEICAO_CAPITAL",
            tipo_politica=PoliticaValor.TipoPolitica.REFEICAO,
            tipo_despesa=TipoDespesa.ALIMENTACAO,
            tipo_localidade="capital",
            descricao="Refeicao Capital sem limite",
            limite_valor=None,
            valor_km=None,
            vigencia_inicio=date(2026, 1, 1),
            ativo=True,
        )
        self.despesa.valor = Decimal("90.00")
        self.despesa.save(update_fields=["valor"])
        sync_tecnicos_despesa(self.despesa, [self.tecnico_a.pk], self.usuario)

        alterou = aplicar_politica_valor_aprovado_inicial(self.despesa)
        self.despesa.refresh_from_db()

        self.assertIsNone(self.despesa.valor_politica)
        self.assertFalse(alterou)
        self.assertIsNone(self.despesa.valor_aprovado)
        self.assertEqual(self.despesa.valor_final, Decimal("90.00"))

    def test_aprovacao_aplica_politica_encontrada_mesmo_sem_input_no_post(self):
        self.criar_politica_refeicao_capital("80.00")
        self.despesa.valor = Decimal("90.20")
        self.despesa.valor_aprovado = None
        self.despesa.save(update_fields=["valor", "valor_aprovado"])
        sync_tecnicos_despesa(self.despesa, [self.tecnico_a.pk], self.usuario)
        self.preparar_relatorio_para_aprovacao()

        aprovar_relatorio(self.relatorio.pk, self.usuario_financeiro(), post_data={})
        self.despesa.refresh_from_db()
        rateio = self.despesa.rateios.get(cliente=self.cliente)

        self.assertEqual(self.despesa.valor_politica, Decimal("80.00"))
        self.assertEqual(self.despesa.valor_aprovado, Decimal("80.00"))
        self.assertEqual(self.despesa.valor_final, Decimal("80.00"))
        self.assertEqual(rateio.valor_original, Decimal("90.20"))
        self.assertEqual(rateio.valor_final, Decimal("80.00"))

    def test_aprovacao_preserva_limite_automatico_quando_post_nao_traz_campo(self):
        self.criar_politica_refeicao_capital("80.00")
        self.despesa.valor = Decimal("90.20")
        self.despesa.valor_aprovado = Decimal("80.00")
        self.despesa.save(update_fields=["valor", "valor_aprovado"])
        sync_tecnicos_despesa(self.despesa, [self.tecnico_a.pk], self.usuario)
        self.preparar_relatorio_para_aprovacao()

        aprovar_relatorio(self.relatorio.pk, self.usuario_financeiro(), post_data={})
        self.despesa.refresh_from_db()

        self.assertEqual(self.despesa.valor_aprovado, Decimal("80.00"))
        self.assertEqual(self.despesa.valor_final, Decimal("80.00"))

    def test_aprovacao_nao_grava_valor_solicitado_quando_aprovacao_integral(self):
        self.criar_politica_refeicao_capital("80.00")
        self.despesa.valor = Decimal("70.00")
        self.despesa.valor_aprovado = None
        self.despesa.save(update_fields=["valor", "valor_aprovado"])
        sync_tecnicos_despesa(self.despesa, [self.tecnico_a.pk], self.usuario)
        self.preparar_relatorio_para_aprovacao()

        aprovar_relatorio(self.relatorio.pk, self.usuario_financeiro(), post_data={})
        self.despesa.refresh_from_db()

        self.assertIsNone(self.despesa.valor_aprovado)
        self.assertEqual(self.despesa.valor_final, Decimal("70.00"))

    def test_aprovacao_hospedagem_aplica_tecnicos_e_diarias(self):
        self.criar_politica_hospedagem_sao_paulo("900.00")
        self.relatorio.cidade_atendimento = "Sao Paulo"
        self.relatorio.tipo_localidade = "capital"
        self.relatorio.save(update_fields=["cidade_atendimento", "tipo_localidade"])
        self.despesa.tipo = TipoDespesa.HOSPEDAGEM
        self.despesa.descricao = "Hotel Sao Paulo"
        self.despesa.valor = Decimal("2013.91")
        self.despesa.valor_aprovado = None
        self.despesa.data_inicio_hospedagem = date(2026, 8, 1)
        self.despesa.data_fim_hospedagem = date(2026, 8, 2)
        self.despesa.save(
            update_fields=[
                "tipo",
                "descricao",
                "valor",
                "valor_aprovado",
                "data_inicio_hospedagem",
                "data_fim_hospedagem",
            ]
        )
        sync_tecnicos_despesa(self.despesa, [self.tecnico_a.pk], self.usuario)
        self.preparar_relatorio_para_aprovacao()

        aprovar_relatorio(self.relatorio.pk, self.usuario_financeiro(), post_data={})
        self.despesa.refresh_from_db()

        self.assertEqual(self.despesa.quantidade_diarias_hospedagem, 1)
        self.assertEqual(self.despesa.valor_politica, Decimal("900.00"))
        self.assertEqual(self.despesa.valor_aprovado, Decimal("900.00"))
        self.assertEqual(self.despesa.valor_final, Decimal("900.00"))

    def test_hospedagem_sem_periodo_valido_nao_multiplica_por_zero(self):
        self.criar_politica_hospedagem_sao_paulo("900.00")
        self.relatorio.cidade_atendimento = "Sao Paulo"
        self.relatorio.save(update_fields=["cidade_atendimento"])
        self.despesa.tipo = TipoDespesa.HOSPEDAGEM
        self.despesa.descricao = "Hotel Sao Paulo"
        self.despesa.valor = Decimal("1010.90")
        self.despesa.data_inicio_hospedagem = None
        self.despesa.data_fim_hospedagem = None
        self.despesa.save(
            update_fields=[
                "tipo",
                "descricao",
                "valor",
                "data_inicio_hospedagem",
                "data_fim_hospedagem",
            ]
        )
        sync_tecnicos_despesa(self.despesa, [self.tecnico_a.pk], self.usuario)

        aplicar_politica_valor_aprovado_inicial(self.despesa)
        self.despesa.refresh_from_db()

        self.assertEqual(self.despesa.quantidade_diarias_hospedagem, 0)
        self.assertEqual(self.despesa.valor_politica, Decimal("900.00"))
        self.assertEqual(self.despesa.valor_aprovado, Decimal("900.00"))
        self.assertEqual(self.despesa.valor_final, Decimal("900.00"))

    def test_aprovado_inicial_preserva_edicao_manual_do_financeiro(self):
        self.criar_politica_refeicao_capital()
        self.despesa.valor = Decimal("200.00")
        self.despesa.valor_aprovado = Decimal("170.00")
        self.despesa.save(update_fields=["valor", "valor_aprovado"])
        sync_tecnicos_despesa(
            self.despesa,
            [self.tecnico_a.pk, self.tecnico_b.pk],
            self.usuario,
        )

        alterou = aplicar_politica_valor_aprovado_inicial(self.despesa)
        self.despesa.refresh_from_db()

        self.assertFalse(alterou)
        self.assertEqual(self.despesa.valor_politica, Decimal("160.00"))
        self.assertEqual(self.despesa.valor_aprovado, Decimal("170.00"))

    def test_sync_bloqueia_tecnico_fora_do_relatorio(self):
        erros = sync_tecnicos_despesa(
            self.despesa,
            [self.tecnico_c.pk],
            self.usuario,
        )

        self.assertEqual(
            erros,
            ["Selecione apenas técnicos vinculados ao relatório para esta despesa."],
        )
        self.assertFalse(DespesaTecnico.objects.filter(despesa=self.despesa).exists())

    def test_remove_participacao_quando_tecnico_sai_do_relatorio(self):
        sync_tecnicos_despesa(
            self.despesa,
            [self.tecnico_a.pk, self.tecnico_b.pk],
            self.usuario,
        )
        self.relatorio.equipe.filter(tecnico=self.tecnico_b).delete()

        remover_tecnicos_despesas_fora_relatorio(self.relatorio, self.usuario)

        self.assertEqual(
            set(self.despesa.tecnicos_vinculados.values_list("tecnico_id", flat=True)),
            {self.tecnico_a.pk},
        )


class ClienteListViewTests(TestCase):
    def setUp(self):
        self.usuario = get_user_model().objects.create_superuser(
            username="admin-clientes",
            password="senha-teste",
            email="admin@example.com",
        )
        self.client.force_login(self.usuario)

    def test_busca_parcial_retorna_todos_os_clientes_sem_duplicar(self):
        cliente_gestao = Cliente.objects.create(
            nome="ControlSul Gestao Empresarial",
            razao_social="ControlSul Gestao Empresarial Ltda",
            nome_fantasia="ControlSul Gestao",
            cnpj_cpf="11111111000111",
        )
        cliente_transportes = Cliente.objects.create(
            nome="ControlSul Transportes",
            razao_social="ControlSul Transportes Ltda",
            nome_fantasia="ControlSul Transportes",
            cnpj_cpf="22222222000122",
        )
        Cliente.objects.create(
            nome="Outro Cliente",
            cnpj_cpf="33333333000133",
        )

        response = self.client.get(
            reverse("relatorios:cliente_list"),
            {"busca": "con"},
        )

        self.assertEqual(response.status_code, 200)
        ids = [cliente.pk for cliente in response.context["clientes"]]
        self.assertCountEqual(ids, [cliente_gestao.pk, cliente_transportes.pk])
        self.assertEqual(len(ids), len(set(ids)))

    def test_listagem_filtrada_exibe_atalho_para_visualizar_todos(self):
        Cliente.objects.create(nome="Cliente Pendente", valor_km=None)

        response = self.client.get(
            reverse("relatorios:cliente_list"),
            {"valor_km": "pendente"},
        )

        self.assertContains(response, "Visualizar todos")
        self.assertContains(response, reverse("relatorios:cliente_list"))


class ClienteEmpresaGrupoTests(TestCase):
    def _rodar_data_migration_0062(self):
        migration = importlib.import_module(
            "relatorios.migrations.0062_empresa_grupo_cliente"
        )
        migration.criar_associacoes_seguras(django_apps, None)

    def test_migration_associa_blazius_existente_ativa_por_cnpj(self):
        blazius = Cliente.objects.create(
            nome="BLAZIUS & LORENZETTI ADVOGADOS ASSOCIADOS",
            razao_social="BLAZIUS & LORENZETTI ADVOGADOS ASSOCIADOS",
            cnpj_cpf="24649215000104",
            ativo=True,
        )

        self._rodar_data_migration_0062()

        associacao = EmpresaGrupoCliente.objects.get(
            empresa_grupo=EmpresaGrupo.BLAZIUS_E_LORENZETTI
        )
        self.assertEqual(associacao.cliente, blazius)
        self.assertEqual(
            resolver_cliente_empresa_grupo(EmpresaGrupo.BLAZIUS_E_LORENZETTI),
            blazius,
        )

    def test_migration_cria_blazius_local_quando_cnpj_nao_existe(self):
        self._rodar_data_migration_0062()

        blazius = Cliente.objects.get(cnpj_cpf="24649215000104")
        self.assertEqual(blazius.nome, "BLAZIUS & LORENZETTI ADVOGADOS ASSOCIADOS")
        self.assertEqual(
            blazius.razao_social, "BLAZIUS & LORENZETTI ADVOGADOS ASSOCIADOS"
        )
        self.assertTrue(blazius.ativo)
        self.assertFalse(blazius.origem_api)
        self.assertEqual(
            EmpresaGrupoCliente.objects.get(
                empresa_grupo=EmpresaGrupo.BLAZIUS_E_LORENZETTI
            ).cliente,
            blazius,
        )

    def test_migration_nao_escolhe_blazius_inativa_nem_cria_duplicada(self):
        Cliente.objects.create(
            nome="BLAZIUS & LORENZETTI ADVOGADOS ASSOCIADOS",
            cnpj_cpf="24649215000104",
            ativo=False,
        )

        self._rodar_data_migration_0062()

        self.assertFalse(
            EmpresaGrupoCliente.objects.filter(
                empresa_grupo=EmpresaGrupo.BLAZIUS_E_LORENZETTI
            ).exists()
        )
        self.assertEqual(Cliente.objects.filter(cnpj_cpf="24649215000104").count(), 1)

    def test_associacao_explicita_tem_prioridade_sobre_texto_ambiguo(self):
        canonico = Cliente.objects.create(
            nome="Casa Chico de Pneus Ltda",
            razao_social="CASA CHICO DE PNEUS LTDA",
            cnpj_cpf="77816478000119",
            origem_api=True,
            ativo=True,
        )
        Cliente.objects.create(nome="CASA CHICO DE PNEUS LTDA", ativo=True)
        EmpresaGrupoCliente.objects.create(
            empresa_grupo=EmpresaGrupo.CASA_CHICO_DE_PNEUS,
            cliente=canonico,
        )

        encontrado = resolver_cliente_empresa_grupo(EmpresaGrupo.CASA_CHICO_DE_PNEUS)

        self.assertEqual(encontrado, canonico)

    def test_associacao_explicita_inativa_falha_sem_fallback(self):
        canonico = Cliente.objects.create(nome="CONTROLSUL", ativo=False)
        Cliente.objects.create(nome="CONTROLSUL", ativo=True)
        EmpresaGrupoCliente.objects.create(
            empresa_grupo=EmpresaGrupo.CONTROLSUL,
            cliente=canonico,
        )

        encontrado = resolver_cliente_empresa_grupo(EmpresaGrupo.CONTROLSUL)

        self.assertIsNone(encontrado)

    def test_empresa_sem_associacao_e_sem_fallback_nao_resolve(self):
        Cliente.objects.create(nome="LEONARDO LORA BLAZIUS", ativo=True)

        encontrado = resolver_cliente_empresa_grupo(EmpresaGrupo.BLAZIUS_E_LORENZETTI)

        self.assertIsNone(encontrado)

    def test_resolve_blazius_por_alias_com_e_comercial(self):
        empresa = Cliente.objects.create(
            nome="BLAZIUS & LORENZETTI",
            razao_social="BLAZIUS & LORENZETTI LTDA",
            ativo=True,
        )

        encontrado = resolver_cliente_empresa_grupo(EmpresaGrupo.BLAZIUS_E_LORENZETTI)

        self.assertEqual(encontrado, empresa)

    def test_resolve_empresa_por_correspondencia_exata_sem_confundir_com_outro_cliente(self):
        empresa = Cliente.objects.create(
            nome="CONTROLSUL",
            razao_social="CONTROLSUL GESTAO EMPRESARIAL LTDA",
            ativo=True,
        )
        Cliente.objects.create(
            nome="CONTROLSUL TRANSPORTES",
            razao_social="CONTROLSUL TRANSPORTES LTDA",
            ativo=True,
        )

        encontrado = resolver_cliente_empresa_grupo(EmpresaGrupo.CONTROLSUL)

        self.assertEqual(encontrado, empresa)

    def test_nao_resolve_empresa_quando_correspondencia_e_ambigua(self):
        Cliente.objects.create(nome="CONTROLSUL GESTAO", ativo=True)
        Cliente.objects.create(nome="CONTROLSUL TRANSPORTES", ativo=True)

        encontrado = resolver_cliente_empresa_grupo(EmpresaGrupo.CONTROLSUL)

        self.assertIsNone(encontrado)

    def test_mapa_clientes_empresa_grupo_lista_somente_associacoes_ativas(self):
        ativo = Cliente.objects.create(nome="CONTROLSUL", ativo=True)
        inativo = Cliente.objects.create(nome="FISCALMAX", ativo=False)
        EmpresaGrupoCliente.objects.create(
            empresa_grupo=EmpresaGrupo.CONTROLSUL,
            cliente=ativo,
        )
        EmpresaGrupoCliente.objects.create(
            empresa_grupo=EmpresaGrupo.FISCALMAX,
            cliente=inativo,
        )

        from .services.clientes_relatorio_service import mapa_clientes_empresa_grupo

        mapa = mapa_clientes_empresa_grupo()

        self.assertEqual(mapa[EmpresaGrupo.CONTROLSUL]["id"], ativo.pk)
        self.assertNotIn(EmpresaGrupo.FISCALMAX, mapa)


class RelatorioTecnicoFlowTests(TestCase):
    def setUp(self):
        self.anexos_tempdir = tempfile.mkdtemp(prefix="relatorios-anexos-test-")
        self._storages_originais = []
        for modelo, campo_nome in (
            (AnexoRelatorio, "arquivo"),
            (ItemDespesa, "comprovante"),
            (TrechoKm, "comprovante"),
            (TarefaFinalizacaoRelatorio, "pdf_interno"),
            (TarefaFinalizacaoRelatorio, "zip_clientes"),
        ):
            storage = modelo._meta.get_field(campo_nome).storage
            self._storages_originais.append(
                (
                    storage,
                    getattr(storage, "_location", None),
                    storage.__dict__.get("location"),
                    storage.__dict__.get("base_location"),
                )
            )
            storage._location = self.anexos_tempdir
            storage.__dict__.pop("location", None)
            storage.__dict__.pop("base_location", None)
        self.cliente = Cliente.objects.create(
            nome="Cliente Teste",
            cidade="Curitiba",
            uf="PR",
            valor_km=Decimal("2.50"),
        )
        self.tecnico = Tecnico.objects.create(
            nome="Tecnico Teste",
            email="tecnico@example.com",
        )
        self.municipio = Municipio.objects.create(
            codigo_ibge="4106902",
            nome="Curitiba",
            nome_normalizado="curitiba",
            uf="PR",
            uf_nome="Parana",
            eh_capital=True,
        )
        self.usuario_financeiro = get_user_model().objects.create_user(
            username="financeiro",
            password="senha-teste",
        )
        self.grupo_financeiro, _ = Group.objects.get_or_create(name="Financeiro")
        self.grupo_tecnico, _ = Group.objects.get_or_create(name="Tecnico")
        self.usuario_financeiro.groups.add(self.grupo_financeiro)
        _marcar_cadastro_usuario_completo(
            self.usuario_financeiro,
            first_name="Usuario",
            last_name="Financeiro",
        )
        self.client.force_login(self.usuario_financeiro)

    def tearDown(self):
        for storage, location, cached_location, cached_base_location in getattr(self, "_storages_originais", []):
            storage._location = location
            storage.__dict__.pop("location", None)
            storage.__dict__.pop("base_location", None)
            if cached_location is not None:
                storage.__dict__["location"] = cached_location
            if cached_base_location is not None:
                storage.__dict__["base_location"] = cached_base_location
        shutil.rmtree(getattr(self, "anexos_tempdir", ""), ignore_errors=True)
        super().tearDown()

    def dados_relatorio(self, **extra):
        dados = {
            "numero": "RT-2026-001",
            "cliente": str(self.cliente.pk),
            "tecnico_responsavel": str(self.tecnico.pk),
            "tipo_relatorio": "operacional",
            "tipo_reembolso": "reembolsavel",
            "clientes_relatorio": str(self.cliente.pk),
            "tecnico_reembolso": str(self.tecnico.pk),
            "tecnicos_equipe": [],
            "municipio_atendimento": str(self.municipio.pk),
            "cidade_atendimento": "Curitiba",
            "uf_atendimento": "PR",
            "tipo_localidade": "interior",
            "data_inicio": "2026-05-01",
            "data_fim": "2026-05-03",
            "motivo": "Atendimento tecnico",
            "centro_custo": "Manutencao",
            "valor_adiantamento": "100.00",
            "observacoes": "",
        }
        dados.update(self.dados_formsets_vazios())
        dados[f"motivo_cliente_{self.cliente.pk}"] = "Motivo de viagem para teste"
        dados.update(extra)
        return dados

    def dados_formsets_vazios(self):
        return {
            "cidades-TOTAL_FORMS": "0",
            "cidades-INITIAL_FORMS": "0",
            "cidades-MIN_NUM_FORMS": "0",
            "cidades-MAX_NUM_FORMS": "1000",
            "despesas-TOTAL_FORMS": "0",
            "despesas-INITIAL_FORMS": "0",
            "despesas-MIN_NUM_FORMS": "0",
            "despesas-MAX_NUM_FORMS": "1000",
            "trechos-TOTAL_FORMS": "0",
            "trechos-INITIAL_FORMS": "0",
            "trechos-MIN_NUM_FORMS": "0",
            "trechos-MAX_NUM_FORMS": "1000",
        }

    def dados_cidade_oficial(self):
        return {
            "cidades-TOTAL_FORMS": "1",
            "cidades-INITIAL_FORMS": "0",
            "cidades-MIN_NUM_FORMS": "0",
            "cidades-MAX_NUM_FORMS": "1000",
            "cidades-0-id": "",
            "cidades-0-municipio": str(self.municipio.pk),
            "cidades-0-cidade": "Curitiba",
            "cidades-0-uf": "PR",
            "cidades-0-tipo_localidade": "capital",
            "cidades-0-endereco": "",
            "cidades-0-ordem": "0",
            "cidades-0-observacao": "",
        }

    def dados_relatorio_com_despesa(self, **extra):
        dados = self.dados_relatorio(
            acao="rascunho",
            tipo_relatorio="operacional",
            tipo_reembolso="reembolsavel",
            clientes_relatorio=str(self.cliente.pk),
            tecnico_reembolso=str(self.tecnico.pk),
            tecnicos_equipe=[],
        )
        dados.update(self.dados_formsets_vazios())
        dados.update(
            {
                "despesas-TOTAL_FORMS": "1",
                "despesas-0-id": "",
                "despesas-0-ordem": "0",
                "despesas-0-data": "2026-05-02",
                "despesas-0-tipo": "alimentacao",
                "despesas-0-descricao": "Almoco",
                "despesas-0-valor": "50.00",
                "despesas-0-quem_pagou": "tecnico",
                "despesas-0-tipo_documento_comprovante": "recibo",
                "despesas-0-numero_documento_comprovante": "R-001",
                "despesas-0-observacoes": "",
                "despesas-0-clientes": str(self.cliente.pk),
            }
        )
        dados.update(extra)
        return dados

    def criar_relatorio(self, numero):
        return RelatorioTecnico.objects.create(
            numero=numero,
            cliente=self.cliente,
            tecnico_responsavel=self.tecnico,
            cidade_atendimento="Curitiba",
            uf_atendimento="PR",
            tipo_localidade="interior",
            data_inicio=date(2026, 5, 1),
            data_fim=date(2026, 5, 3),
            motivo="Atendimento tecnico",
            centro_custo="Manutencao",
            valor_adiantamento=Decimal("100.00"),
        )

    def criar_despesa(self, relatorio=None, **extra):
        dados = {
            "relatorio": relatorio or self.criar_relatorio("RT-2026-DESP"),
            "ordem": 0,
            "data": date(2026, 5, 2),
            "tipo": TipoDespesa.ALIMENTACAO,
            "descricao": "Almoco",
            "valor": Decimal("50.00"),
            "quem_pagou": QuemPagou.TECNICO,
            "tipo_documento_comprovante": "recibo",
            "numero_documento_comprovante": "R-001",
        }
        dados.update(extra)
        return ItemDespesa.objects.create(**dados)

    def pdf_upload(self, nome, conteudo=b"conteudo"):
        return SimpleUploadedFile(
            nome,
            b"%PDF-1.4\n" + conteudo + b"\n%%EOF",
            content_type="application/pdf",
        )

    def test_anexos_existentes_na_mesma_despesa_recebem_terceiro_sem_sobrescrever(self):
        relatorio = self.criar_relatorio("RT-2026-ANEXOS-EXISTENTES")
        despesa = self.criar_despesa(relatorio)
        anexo_a = relatorio_views._criar_anexo_comprovante_adicional(
            relatorio,
            self.usuario_financeiro,
            despesa,
            self.pdf_upload("a.pdf", b"conteudo-a"),
        )
        anexo_b = relatorio_views._criar_anexo_comprovante_adicional(
            relatorio,
            self.usuario_financeiro,
            despesa,
            self.pdf_upload("b.pdf", b"conteudo-b"),
        )

        anexo_c = relatorio_views._criar_anexo_comprovante_adicional(
            relatorio,
            self.usuario_financeiro,
            despesa,
            self.pdf_upload("c.pdf", b"conteudo-c"),
        )

        self.assertEqual(AnexoRelatorio.objects.filter(despesa=despesa).count(), 3)
        self.assertTrue(AnexoRelatorio.objects.filter(pk=anexo_a.pk).exists())
        self.assertTrue(AnexoRelatorio.objects.filter(pk=anexo_b.pk).exists())
        self.assertTrue(AnexoRelatorio.objects.filter(pk=anexo_c.pk).exists())

    def test_registrar_comprovante_legado_com_dois_anexos_existentes_nao_falha(self):
        relatorio = self.criar_relatorio("RT-2026-LEGADO-MULTIPLOS")
        despesa = self.criar_despesa(relatorio)
        relatorio_views._criar_anexo_comprovante_adicional(
            relatorio,
            self.usuario_financeiro,
            despesa,
            self.pdf_upload("a.pdf", b"conteudo-a"),
        )
        relatorio_views._criar_anexo_comprovante_adicional(
            relatorio,
            self.usuario_financeiro,
            despesa,
            self.pdf_upload("b.pdf", b"conteudo-b"),
        )
        legado = self.pdf_upload("legado.pdf", b"conteudo-legado")
        despesa.comprovante = legado
        despesa.save(update_fields=["comprovante"])

        anexo_legado = AnexoRelatorio.registrar_comprovante(
            relatorio=relatorio,
            usuario=self.usuario_financeiro,
            despesa=despesa,
            arquivo=despesa.comprovante,
            arquivo_original=legado,
        )

        self.assertIsNotNone(anexo_legado)
        self.assertEqual(AnexoRelatorio.objects.filter(despesa=despesa).count(), 3)

    def test_varios_arquivos_novos_no_mesmo_campo_criam_anexos_distintos(self):
        dados = self.dados_relatorio_com_despesa(
            motivo="Relatorio com varios comprovantes",
            **{
                "despesas-0-comprovante": [
                    self.pdf_upload("nota_a.pdf", b"arquivo-a"),
                    self.pdf_upload("nota_b.pdf", b"arquivo-b"),
                ],
            },
        )

        response = self.client.post(reverse("relatorios:relatorio_create"), dados)

        self.assertEqual(response.status_code, 302)
        relatorio = RelatorioTecnico.objects.get(motivo="Relatorio com varios comprovantes")
        despesa = relatorio.despesas.get()
        self.assertTrue(despesa.comprovante)
        self.assertEqual(AnexoRelatorio.objects.filter(despesa=despesa).count(), 2)

    def test_reenvio_dos_mesmos_bytes_nao_duplica_anexo(self):
        relatorio = self.criar_relatorio("RT-2026-IDEMPOTENTE")
        despesa = self.criar_despesa(relatorio)
        primeiro = relatorio_views._criar_anexo_comprovante_adicional(
            relatorio,
            self.usuario_financeiro,
            despesa,
            self.pdf_upload("nota.pdf", b"mesmo-conteudo"),
        )

        segundo = relatorio_views._criar_anexo_comprovante_adicional(
            relatorio,
            self.usuario_financeiro,
            despesa,
            self.pdf_upload("nota.pdf", b"mesmo-conteudo"),
        )

        self.assertEqual(primeiro.pk, segundo.pk)
        self.assertEqual(AnexoRelatorio.objects.filter(despesa=despesa).count(), 1)

    def test_zip_cliente_inclui_anexos_legados_e_multiplos_sem_vazar_entre_clientes(self):
        from io import BytesIO
        from zipfile import ZipFile

        from relatorios.services import pdf_cliente_service

        relatorio = self.criar_relatorio("RT-2026-ZIP-CLIENTES")
        relatorio.status = StatusRelatorio.APROVADO
        relatorio.save(update_fields=["status"])
        outro_cliente = Cliente.objects.create(
            nome="Cliente Secundario",
            cidade="Maringa",
            uf="PR",
        )
        RelatorioCliente.objects.create(
            relatorio=relatorio,
            cliente=self.cliente,
            ordem=0,
            motivo_viagem="Atendimento principal",
        )
        RelatorioCliente.objects.create(
            relatorio=relatorio,
            cliente=outro_cliente,
            ordem=1,
            motivo_viagem="Atendimento secundario",
        )

        despesa_a = self.criar_despesa(
            relatorio,
            descricao="Comprovante legado e novo",
            valor=Decimal("20.00"),
            valor_aprovado=Decimal("20.00"),
        )
        DespesaCliente.objects.create(despesa=despesa_a, cliente=self.cliente)
        legado = self.pdf_upload("legado.pdf", b"legado-cliente-a")
        despesa_a.comprovante = legado
        despesa_a.save(update_fields=["comprovante"])
        anexo_novo_a = relatorio_views._criar_anexo_comprovante_adicional(
            relatorio,
            self.usuario_financeiro,
            despesa_a,
            self.pdf_upload("novo-a.pdf", b"novo-cliente-a"),
        )

        despesa_b = self.criar_despesa(
            relatorio,
            ordem=1,
            descricao="Comprovante do segundo cliente",
            valor=Decimal("30.00"),
            valor_aprovado=Decimal("30.00"),
        )
        DespesaCliente.objects.create(despesa=despesa_b, cliente=outro_cliente)
        anexo_novo_b = relatorio_views._criar_anexo_comprovante_adicional(
            relatorio,
            self.usuario_financeiro,
            despesa_b,
            self.pdf_upload("novo-b.pdf", b"novo-cliente-b"),
        )

        raiz_anexos = despesa_a.comprovante.storage.location
        with override_settings(ANEXOS_ROOT=raiz_anexos):
            with patch.object(pdf_cliente_service, "_render_pdf_cliente", return_value=b"%PDF-test"):
                conteudo, gerados, ignorados = pdf_cliente_service.gerar_zip_pdfs_clientes(relatorio)

        self.assertEqual(len(gerados), 2)
        self.assertEqual(ignorados, [])
        with ZipFile(BytesIO(conteudo)) as arquivo_zip:
            pasta_a = pdf_cliente_service._pasta_cliente({"nome": self.cliente.nome})
            pasta_b = pdf_cliente_service._pasta_cliente({"nome": outro_cliente.nome})
            nomes = arquivo_zip.namelist()
            anexos_a = sorted(nome for nome in nomes if nome.startswith(f"{pasta_a}/comprovantes/"))
            anexos_b = sorted(nome for nome in nomes if nome.startswith(f"{pasta_b}/comprovantes/"))
            self.assertEqual(len(anexos_a), 2)
            self.assertEqual(len(anexos_b), 1)
            anexo_novo_a.arquivo.open("rb")
            conteudo_novo_a = anexo_novo_a.arquivo.read()
            anexo_novo_a.arquivo.close()
            anexo_novo_b.arquivo.open("rb")
            conteudo_novo_b = anexo_novo_b.arquivo.read()
            anexo_novo_b.arquivo.close()
            self.assertEqual(
                {arquivo_zip.read(nome) for nome in anexos_a},
                {b"%PDF-1.4\nlegado-cliente-a\n%%EOF", conteudo_novo_a},
            )
            self.assertEqual(
                {arquivo_zip.read(nome) for nome in anexos_b},
                {conteudo_novo_b},
            )

    def test_hash_nao_consume_upload_e_conteudo_salvo_permanece_integro(self):
        relatorio = self.criar_relatorio("RT-2026-HASH-INTEGRO")
        despesa = self.criar_despesa(relatorio)
        conteudo = b"%PDF-1.4\nconteudo-preservado\n%%EOF"
        upload = SimpleUploadedFile(
            "integro.pdf",
            conteudo,
            content_type="application/pdf",
        )
        sha256 = calcular_sha256_arquivo(upload)

        self.assertEqual(len(sha256), 64)
        self.assertEqual(upload.tell(), 0)
        anexo = relatorio_views._criar_anexo_comprovante_adicional(
            relatorio,
            self.usuario_financeiro,
            despesa,
            upload,
        )

        self.assertEqual(len(anexo.sha256), 64)
        self.assertEqual(anexo.sha256, sha256)
        with anexo.arquivo.open("rb") as arquivo_salvo:
            self.assertEqual(arquivo_salvo.read(), conteudo)

    def test_mesmo_nome_com_bytes_diferentes_cria_dois_anexos(self):
        relatorio = self.criar_relatorio("RT-2026-MESMO-NOME")
        despesa = self.criar_despesa(relatorio)

        relatorio_views._criar_anexo_comprovante_adicional(
            relatorio,
            self.usuario_financeiro,
            despesa,
            self.pdf_upload("nota.pdf", b"conteudo-1"),
        )
        relatorio_views._criar_anexo_comprovante_adicional(
            relatorio,
            self.usuario_financeiro,
            despesa,
            self.pdf_upload("nota.pdf", b"conteudo-2"),
        )

        anexos = AnexoRelatorio.objects.filter(despesa=despesa)
        self.assertEqual(anexos.count(), 2)
        self.assertEqual(anexos.values("sha256").distinct().count(), 2)

    def test_mesmo_conteudo_em_despesas_diferentes_eh_permitido(self):
        relatorio = self.criar_relatorio("RT-2026-MESMO-CONTEUDO")
        despesa_a = self.criar_despesa(relatorio, descricao="Almoco A")
        despesa_b = self.criar_despesa(relatorio, descricao="Almoco B", ordem=1)

        anexo_a = relatorio_views._criar_anexo_comprovante_adicional(
            relatorio,
            self.usuario_financeiro,
            despesa_a,
            self.pdf_upload("nota.pdf", b"conteudo-compartilhado"),
        )
        anexo_b = relatorio_views._criar_anexo_comprovante_adicional(
            relatorio,
            self.usuario_financeiro,
            despesa_b,
            self.pdf_upload("nota.pdf", b"conteudo-compartilhado"),
        )

        self.assertNotEqual(anexo_a.pk, anexo_b.pk)
        self.assertEqual(anexo_a.sha256, anexo_b.sha256)

    def test_falha_intermediaria_reverte_banco_limpa_arquivos_novos_e_preserva_antigos(self):
        relatorio = self.criar_relatorio("RT-2026-ROLLBACK")
        despesa = self.criar_despesa(relatorio)
        anexo_antigo = relatorio_views._criar_anexo_comprovante_adicional(
            relatorio,
            self.usuario_financeiro,
            despesa,
            self.pdf_upload("antigo.pdf", b"antigo"),
        )
        storage_antigo = anexo_antigo.arquivo.storage
        nome_antigo = anexo_antigo.arquivo.name
        dados = self.dados_relatorio_com_despesa(
            motivo=relatorio.motivo,
            **{
                "numero": relatorio.numero,
                "despesas-0-id": str(despesa.pk),
                "despesas-0-comprovante": self.pdf_upload("novo.pdf", b"novo-arquivo"),
            },
        )

        with patch(
            "relatorios.views.sync_clientes_despesa",
            side_effect=relatorio_views.WorkflowError("Falha controlada"),
        ):
            response = self.client.post(reverse("relatorios:relatorio_update", args=[relatorio.pk]), dados)

        self.assertEqual(response.status_code, 200)
        self.assertEqual(AnexoRelatorio.objects.filter(despesa=despesa).count(), 1)
        self.assertTrue(AnexoRelatorio.objects.filter(pk=anexo_antigo.pk).exists())
        self.assertTrue(storage_antigo.exists(nome_antigo))
        nomes_storage = [
            caminho
            for raiz, _dirs, arquivos in os.walk(self.anexos_tempdir)
            for caminho in [os.path.join(raiz, nome) for nome in arquivos]
        ]
        self.assertEqual(len(nomes_storage), 1)
        self.assertTrue(nomes_storage[0].endswith(os.path.basename(nome_antigo)))

    def test_resposta_ajax_erro_generico_nao_gera_nameerror_e_registra_original(self):
        dados = self.dados_relatorio_com_despesa(
            motivo="Relatorio erro ajax",
            **{
                "despesas-0-comprovante": SimpleUploadedFile(
                    "nota.pdf",
                    b"%PDF-1.4\narquivo\n%%EOF",
                    content_type="application/pdf",
                ),
            },
        )

        with self.assertLogs("relatorios.views", level="ERROR") as logs:
            with patch(
                "relatorios.views.sync_clientes_despesa",
                side_effect=RuntimeError("Falha original controlada"),
            ):
                response = self.client.post(
                    reverse("relatorios:relatorio_create"),
                    dados,
                    HTTP_X_RELATORIO_ASYNC_SUBMIT="1",
                    HTTP_X_REQUESTED_WITH="XMLHttpRequest",
                )

        self.assertEqual(response.status_code, 500)
        payload = response.json()
        self.assertFalse(payload["ok"])
        self.assertIn("problema durante o envio dos anexos", payload["message"])
        self.assertNotIn("NameError", "\n".join(logs.output))
        self.assertIn("Falha original controlada", "\n".join(logs.output))
        self.assertFalse(RelatorioTecnico.objects.filter(motivo="Relatorio erro ajax").exists())

    def test_status_choices_atuais_incluem_fluxo_operacional(self):
        choices = dict(RelatorioTecnico._meta.get_field("status").choices)

        self.assertIn(StatusRelatorio.CONFERENCIA, choices)
        self.assertIn(StatusRelatorio.AJUSTE, choices)
        self.assertIn(StatusRelatorio.APROVADO, choices)
        self.assertIn(StatusRelatorio.REJEITADO, choices)
        self.assertNotIn("pendente", choices)
        self.assertNotIn("faturado", choices)
        self.assertNotIn("fechado", choices)
        self.assertNotIn("enviado", choices)

    def test_nao_reembolsavel_ignora_cliente_postado_e_vincula_empresa_grupo_canonica(self):
        self.usuario_financeiro.first_name = "Usuario"
        self.usuario_financeiro.last_name = "Financeiro"
        self.usuario_financeiro.email = "financeiro@example.com"
        self.usuario_financeiro.save(update_fields=["first_name", "last_name", "email"])
        PerfilUsuario.objects.update_or_create(
            usuario=self.usuario_financeiro,
            defaults={"cadastro_confirmado_em": timezone.now()},
        )
        casa_chico = Cliente.objects.create(
            nome="Casa Chico de Pneus Ltda",
            razao_social="CASA CHICO DE PNEUS LTDA",
            cnpj_cpf="77816478000119",
            origem_api=True,
            cidade="Curitiba",
            uf="PR",
            valor_km=Decimal("1.35"),
        )
        Cliente.objects.create(nome="CASA CHICO DE PNEUS LTDA")
        EmpresaGrupoCliente.objects.create(
            empresa_grupo=EmpresaGrupo.CASA_CHICO_DE_PNEUS,
            cliente=casa_chico,
        )
        dados = self.dados_relatorio(
            acao="rascunho",
            tipo_relatorio="operacional",
            tipo_reembolso="nao_reembolsavel",
            empresa_grupo=EmpresaGrupo.CASA_CHICO_DE_PNEUS,
            clientes_relatorio=str(self.cliente.pk),
            tecnico_reembolso=str(self.tecnico.pk),
            tecnicos_equipe=[],
        )
        dados.update(self.dados_formsets_vazios())
        dados.update(
            {
                "despesas-TOTAL_FORMS": "1",
                "despesas-0-id": "",
                "despesas-0-ordem": "0",
                "despesas-0-data": "2026-05-02",
                "despesas-0-tipo": "alimentacao",
                "despesas-0-descricao": "Almoco",
                "despesas-0-valor": "50.00",
                "despesas-0-quem_pagou": "tecnico",
                "despesas-0-clientes": "",
            }
        )

        response = self.client.post(reverse("relatorios:relatorio_create"), dados)

        relatorio = RelatorioTecnico.objects.order_by("-pk").first()
        self.assertIsNotNone(
            relatorio,
            msg=(
                f"status={response.status_code}; location={response.get('Location')}; "
                f"form={response.context['form'].errors if response.context else None}; "
                f"resumo={response.context.get('resumo_erros') if response.context else None}"
            ),
        )
        self.assertRedirects(
            response,
            reverse("relatorios:relatorio_detail", kwargs={"pk": relatorio.pk}),
        )
        self.assertEqual(relatorio.cliente_id, casa_chico.pk)
        self.assertEqual(
            list(relatorio.clientes_vinculados.values_list("cliente_id", flat=True)),
            [casa_chico.pk],
        )

    def test_nao_reembolsavel_blazius_usa_cliente_canonico_por_cnpj(self):
        self.usuario_financeiro.first_name = "Usuario"
        self.usuario_financeiro.last_name = "Financeiro"
        self.usuario_financeiro.email = "financeiro@example.com"
        self.usuario_financeiro.save(update_fields=["first_name", "last_name", "email"])
        PerfilUsuario.objects.update_or_create(
            usuario=self.usuario_financeiro,
            defaults={"cadastro_confirmado_em": timezone.now()},
        )
        blazius = Cliente.objects.create(
            nome="BLAZIUS & LORENZETTI ADVOGADOS ASSOCIADOS",
            razao_social="BLAZIUS & LORENZETTI ADVOGADOS ASSOCIADOS",
            cnpj_cpf="24649215000104",
            cidade="Cascavel",
            uf="PR",
            ativo=True,
        )
        Cliente.objects.create(nome="LEONARDO LORA BLAZIUS", ativo=True)
        EmpresaGrupoCliente.objects.create(
            empresa_grupo=EmpresaGrupo.BLAZIUS_E_LORENZETTI,
            cliente=blazius,
        )
        dados = self.dados_relatorio(
            acao="rascunho",
            tipo_relatorio="operacional",
            tipo_reembolso="nao_reembolsavel",
            empresa_grupo=EmpresaGrupo.BLAZIUS_E_LORENZETTI,
            clientes_relatorio=str(self.cliente.pk),
            tecnico_reembolso=str(self.tecnico.pk),
            tecnicos_equipe=[],
        )
        dados.update(self.dados_formsets_vazios())
        dados.update(
            {
                "despesas-TOTAL_FORMS": "1",
                "despesas-0-id": "",
                "despesas-0-ordem": "0",
                "despesas-0-data": "2026-05-02",
                "despesas-0-tipo": "alimentacao",
                "despesas-0-descricao": "Almoco",
                "despesas-0-valor": "50.00",
                "despesas-0-quem_pagou": "tecnico",
                "despesas-0-clientes": "",
            }
        )

        response = self.client.post(reverse("relatorios:relatorio_create"), dados)

        relatorio = RelatorioTecnico.objects.order_by("-pk").first()
        self.assertIsNotNone(
            relatorio,
            msg=(
                f"status={response.status_code}; location={response.get('Location')}; "
                f"form={response.context['form'].errors if response.context else None}; "
                f"resumo={response.context.get('resumo_erros') if response.context else None}"
            ),
        )
        self.assertRedirects(
            response,
            reverse("relatorios:relatorio_detail", kwargs={"pk": relatorio.pk}),
        )
        self.assertEqual(relatorio.cliente_id, blazius.pk)
        self.assertEqual(
            list(relatorio.clientes_vinculados.values_list("cliente_id", flat=True)),
            [blazius.pk],
        )

    def test_autosave_rascunho_substitui_versao_anterior(self):
        relatorio = self.criar_relatorio("RT-2026-AUTOSAVE")
        relatorio.criado_por = self.usuario_financeiro
        relatorio.status = StatusRelatorio.RASCUNHO
        relatorio.save(update_fields=["criado_por", "status"])
        url = reverse("relatorios:relatorio_autosave")

        payload = {
            "autosave_key": "autosave-teste",
            "relatorio_id": str(relatorio.pk),
            "motivo": "Primeira versao",
            "tecnico_reembolso": str(self.tecnico.pk),
            "despesas-TOTAL_FORMS": "1",
            "trechos-TOTAL_FORMS": "0",
        }
        response = self.client.post(url, payload)
        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.json()["success"])

        payload["motivo"] = "Segunda versao"
        payload["despesas-TOTAL_FORMS"] = "2"
        response = self.client.post(url, payload)
        self.assertEqual(response.status_code, 200)

        autosaves = RelatorioAutoSave.objects.filter(
            usuario=self.usuario_financeiro,
            chave="autosave-teste",
        )
        self.assertEqual(autosaves.count(), 1)
        autosave = autosaves.get()
        self.assertEqual(autosave.relatorio, relatorio)
        self.assertEqual(autosave.payload["motivo"], "Segunda versao")
        self.assertEqual(autosave.payload["tecnico_reembolso"], str(self.tecnico.pk))
        self.assertEqual(autosave.despesas_count, 2)

    def test_beneficiario_multiplos_rascunho_edicao_e_post_invalido(self):
        apoio = Tecnico.objects.create(nome="Apoio", email="apoio@example.com")
        externo = Tecnico.objects.create(nome="Externo", email="externo@example.com")
        url = reverse("relatorios:relatorio_create")
        dados = self.dados_relatorio_com_despesa(tecnicos_equipe=[str(apoio.pk)], tecnico_reembolso="",
            **{"despesas-0-tecnicos": str(self.tecnico.pk)})
        resposta = self.client.post(url, {**dados, "acao": "enviar"})
        self.assertContains(resposta, "Selecione o técnico que receberá o reembolso.")
        self.assertFalse(RelatorioTecnico.objects.exists())
        resposta = self.client.post(url, {**dados, "tecnico_reembolso": str(externo.pk)})
        self.assertIn("tecnico_reembolso", resposta.context["form"].errors)
        self.assertFalse(RelatorioTecnico.objects.exists())

        resposta = self.client.post(url, dados)
        self.assertEqual(resposta.status_code, 302, resposta.context and
            [resposta.context["form"].errors, resposta.context["resumo_erros"]])
        relatorio = RelatorioTecnico.objects.get()
        self.assertIsNone(relatorio.tecnico_reembolso_id)
        editar = reverse("relatorios:relatorio_update", args=[relatorio.pk])
        self.assertIsNone(self.client.get(editar).context["form"]["tecnico_reembolso"].value())

        resposta = self.client.post(url, {**dados, "tecnico_reembolso": str(apoio.pk), "data_inicio": "invalida"})
        self.assertIn("data_inicio", resposta.context["form"].errors)
        self.assertEqual(str(resposta.context["form"]["tecnico_reembolso"].value()), str(apoio.pk))

        relatorio.tecnico_reembolso = apoio
        relatorio.save(update_fields=["tecnico_reembolso"])
        self.assertEqual(self.client.get(editar).context["form"]["tecnico_reembolso"].value(), apoio.pk)

    def test_sugestao_exata_nao_confirma_beneficiario_e_rejeita_conflitos(self):
        from .forms import sugerir_tecnico_reembolso

        usuario = self.usuario_financeiro
        self.tecnico.nome = usuario.get_full_name()
        self.tecnico.save(update_fields=["nome"])
        self.assertIsNone(sugerir_tecnico_reembolso(usuario))
        self.tecnico.ad_username = usuario.username.upper()
        self.tecnico.email = usuario.email
        self.tecnico.save(update_fields=["ad_username", "email"])
        self.assertEqual(sugerir_tecnico_reembolso(usuario), self.tecnico.pk)
        campo = self.client.get(reverse("relatorios:relatorio_create")).context["form"]["tecnico_reembolso"]
        self.assertEqual(campo.field.widget.attrs["data-tecnico-sugerido"], self.tecnico.pk)
        self.assertIsNone(campo.value())
        conflito = Tecnico.objects.create(nome="Outro", email="duplicado@example.com")
        usuario.email = conflito.email
        self.assertIsNone(sugerir_tecnico_reembolso(usuario))

    def test_beneficiario_nao_e_copiado_na_duplicacao_ou_importacao(self):
        apoio = Tecnico.objects.create(nome="Apoio", email="apoio@example.com")
        original = self.criar_relatorio("RT-2026-BENEFICIARIO")
        RelatorioTecnicoEquipe.objects.create(relatorio=original, tecnico=apoio)
        original.tecnico_reembolso = apoio
        original.save(update_fields=["tecnico_reembolso"])
        dados = self.client.get(reverse("relatorios:relatorio_import_detail", args=[original.pk])).json()
        self.assertEqual(dados["apoio_ids"], [apoio.pk])
        self.assertNotIn("tecnico_reembolso", dados)
        resposta = self.client.post(reverse("relatorios:relatorio_duplicate", args=[original.pk]))
        self.assertEqual(resposta.status_code, 302)
        copia = RelatorioTecnico.objects.exclude(pk=original.pk).get()
        self.assertIsNone(copia.tecnico_reembolso_id)
        self.assertTrue(copia.equipe.filter(tecnico=apoio).exists())

    def test_autosave_bloqueia_relatorio_fora_de_rascunho(self):
        relatorio = self.criar_relatorio("RT-2026-AUTOSAVE-BLOQUEADO")
        relatorio.criado_por = self.usuario_financeiro
        relatorio.status = StatusRelatorio.CONFERENCIA
        relatorio.save(update_fields=["criado_por", "status"])

        response = self.client.post(
            reverse("relatorios:relatorio_autosave"),
            {
                "autosave_key": "autosave-bloqueado",
                "relatorio_id": str(relatorio.pk),
                "motivo": "Nao deve salvar",
            },
        )

        self.assertEqual(response.status_code, 409)
        self.assertFalse(
            RelatorioAutoSave.objects.filter(chave="autosave-bloqueado").exists()
        )

    def test_submit_assincrono_invalido_retorna_422_sem_criar_relatorio_ou_anexo(self):
        arquivo_a = SimpleUploadedFile(
            "nota_a.pdf",
            b"arquivo-a",
            content_type="application/pdf",
        )
        arquivo_b = SimpleUploadedFile(
            "nota_b.pdf",
            b"arquivo-b",
            content_type="application/pdf",
        )
        dados = self.dados_relatorio_com_despesa(
            **{
                "despesas-0-descricao": "",
                "upload_expected_manifest": json.dumps(
                    [
                        {
                            "campo": "despesas-0-comprovante",
                            "nome": "nota_a.pdf",
                            "tamanho": len(b"arquivo-a"),
                            "mime": "application/pdf",
                        },
                        {
                            "campo": "despesas-0-comprovante",
                            "nome": "nota_b.pdf",
                            "tamanho": len(b"arquivo-b"),
                            "mime": "application/pdf",
                        },
                    ]
                ),
                "despesas-0-comprovante": [arquivo_a, arquivo_b],
            }
        )

        response = self.client.post(
            reverse("relatorios:relatorio_create"),
            dados,
            HTTP_X_RELATORIO_ASYNC_SUBMIT="1",
            HTTP_X_REQUESTED_WITH="XMLHttpRequest",
        )

        self.assertEqual(response.status_code, 422)
        payload = response.json()
        self.assertFalse(payload["ok"])
        self.assertTrue(payload["validation_error"])
        self.assertTrue(
            any(
                erro.get("name") == "despesas-0-descricao"
                for erro in payload["field_errors"]
            )
        )
        self.assertFalse(RelatorioTecnico.objects.filter(motivo="Atendimento tecnico").exists())
        self.assertFalse(AnexoRelatorio.objects.exists())

    def test_submit_normal_invalido_mantem_render_html_existente(self):
        dados = self.dados_relatorio_com_despesa(**{"despesas-0-descricao": ""})

        response = self.client.post(reverse("relatorios:relatorio_create"), dados)

        self.assertEqual(response.status_code, 200)
        self.assertContains(response, "Corrija os erros indicados antes de salvar.")
        self.assertFalse(RelatorioTecnico.objects.filter(motivo="Atendimento tecnico").exists())

    def test_submit_assincrono_valido_preserva_redirect_de_sucesso(self):
        dados = self.dados_relatorio_com_despesa(
            motivo="Relatorio async valido",
        )

        response = self.client.post(
            reverse("relatorios:relatorio_create"),
            dados,
            HTTP_X_RELATORIO_ASYNC_SUBMIT="1",
            HTTP_X_REQUESTED_WITH="XMLHttpRequest",
        )

        relatorio = RelatorioTecnico.objects.get(motivo="Relatorio async valido")
        self.assertEqual(response.status_code, 302)
        self.assertEqual(
            response["Location"],
            reverse("relatorios:relatorio_detail", kwargs={"pk": relatorio.pk}),
        )

    def test_trecho_calcula_valor_total_no_save(self):
        relatorio = self.criar_relatorio("RT-2026-002")

        trecho = TrechoKm.objects.create(
            relatorio=relatorio,
            ordem=0,
            data="2026-05-02",
            origem="Curitiba",
            destino="Ponta Grossa",
            km=Decimal("100.0"),
            valor_km=Decimal("2.50"),
        )

        self.assertEqual(trecho.valor_calculado, Decimal("250.00"))
        self.assertFalse(trecho.km_fora_politica)

    def test_cria_relatorio_com_despesa_e_trecho_em_conferencia(self):
        dados = self.dados_relatorio(acao="enviar")
        dados.update(self.dados_cidade_oficial())
        dados.update(
            {
                "despesas-TOTAL_FORMS": "1",
                "despesas-INITIAL_FORMS": "0",
                "despesas-MIN_NUM_FORMS": "0",
                "despesas-MAX_NUM_FORMS": "1000",
                "despesas-0-id": "",
                "despesas-0-ordem": "0",
                "despesas-0-data": "2026-05-02",
                "despesas-0-tipo": "alimentacao",
                "despesas-0-descricao": "Almoco",
                "despesas-0-valor": "50.00",
                "despesas-0-quem_pagou": "tecnico",
                "despesas-0-observacoes": "",
                "trechos-TOTAL_FORMS": "1",
                "trechos-INITIAL_FORMS": "0",
                "trechos-MIN_NUM_FORMS": "0",
                "trechos-MAX_NUM_FORMS": "1000",
                "trechos-0-id": "",
                "trechos-0-ordem": "0",
                "trechos-0-data": "2026-05-02",
                "trechos-0-origem": "Curitiba",
                "trechos-0-destino": "Ponta Grossa",
                "trechos-0-km": "100.0",
                "trechos-0-valor_km": "2.50",
                "trechos-0-observacao": "",
            }
        )

        response = self.client.post(reverse("relatorios:relatorio_create"), dados)

        relatorio = RelatorioTecnico.objects.get(motivo="Atendimento tecnico")
        self.assertRedirects(
            response,
            reverse("relatorios:relatorio_detail", kwargs={"pk": relatorio.pk}),
        )
        self.assertEqual(relatorio.status, StatusRelatorio.CONFERENCIA)
        self.assertEqual(relatorio.despesas.count(), 1)
        self.assertEqual(relatorio.trechos.count(), 1)
        self.assertEqual(relatorio.total_despesas, Decimal("185.00"))
        self.assertEqual(relatorio.numero, "1")
        self.assertTrue(
            HistoricoRelatorio.objects.filter(
                relatorio=relatorio,
                acao="Relatório criado",
            ).exists()
        )
        self.assertTrue(
            HistoricoRelatorio.objects.filter(
                relatorio=relatorio,
                acao="Relatório enviado para conferência",
            ).exists()
        )

    def test_salva_datas_em_formato_pt_br_no_formulario(self):
        dados = self.dados_relatorio(
            acao="enviar",
            data_inicio="01/05/2026",
            data_fim="03/05/2026",
            motivo="Atendimento com datas pt-br",
        )
        dados.update(self.dados_cidade_oficial())
        dados.update(
            {
                "despesas-TOTAL_FORMS": "1",
                "despesas-INITIAL_FORMS": "0",
                "despesas-MIN_NUM_FORMS": "0",
                "despesas-MAX_NUM_FORMS": "1000",
                "despesas-0-id": "",
                "despesas-0-ordem": "0",
                "despesas-0-data": "02/05/2026",
                "despesas-0-tipo": "alimentacao",
                "despesas-0-descricao": "Almoco",
                "despesas-0-valor": "50.00",
                "despesas-0-quem_pagou": "tecnico",
                "despesas-0-observacoes": "",
                "trechos-TOTAL_FORMS": "1",
                "trechos-INITIAL_FORMS": "0",
                "trechos-MIN_NUM_FORMS": "0",
                "trechos-MAX_NUM_FORMS": "1000",
                "trechos-0-id": "",
                "trechos-0-ordem": "0",
                "trechos-0-data": "02/05/2026",
                "trechos-0-origem": "Curitiba",
                "trechos-0-destino": "Ponta Grossa",
                "trechos-0-km": "100.0",
                "trechos-0-valor_km": "2.50",
                "trechos-0-observacao": "",
            }
        )

        response = self.client.post(reverse("relatorios:relatorio_create"), dados)

        relatorio = RelatorioTecnico.objects.get(motivo="Atendimento com datas pt-br")
        self.assertRedirects(
            response,
            reverse("relatorios:relatorio_detail", kwargs={"pk": relatorio.pk}),
        )
        self.assertEqual(relatorio.data_inicio.isoformat(), "2026-05-01")
        self.assertEqual(relatorio.data_fim.isoformat(), "2026-05-03")
        self.assertEqual(relatorio.despesas.get().data.isoformat(), "2026-05-02")
        self.assertEqual(relatorio.trechos.get().data.isoformat(), "2026-05-02")

    def test_numero_manual_do_post_e_ignorado_no_cadastro(self):
        self.criar_relatorio("10")
        dados = self.dados_relatorio_com_despesa(
            numero="999",
            motivo="Cadastro com numero automatico",
        )

        response = self.client.post(reverse("relatorios:relatorio_create"), dados)

        relatorio = RelatorioTecnico.objects.get(
            motivo="Cadastro com numero automatico"
        )
        self.assertRedirects(
            response,
            reverse("relatorios:relatorio_detail", kwargs={"pk": relatorio.pk}),
        )
        self.assertIsNone(relatorio.numero)
        self.assertEqual(relatorio.identificador, f"Rascunho #{relatorio.pk}")

    def test_envio_para_conferencia_gera_numero_oficial_no_momento_do_envio(self):
        self.criar_relatorio("10")
        dados = self.dados_relatorio(
            numero="999",
            acao="enviar",
            motivo="Envio com numero oficial tardio",
        )
        dados.update(
            {
                "despesas-TOTAL_FORMS": "1",
                "despesas-INITIAL_FORMS": "0",
                "despesas-MIN_NUM_FORMS": "0",
                "despesas-MAX_NUM_FORMS": "1000",
                "despesas-0-id": "",
                "despesas-0-ordem": "0",
                "despesas-0-data": "2026-05-02",
                "despesas-0-tipo": "alimentacao",
                "despesas-0-descricao": "Almoco",
                "despesas-0-valor": "50.00",
                "despesas-0-quem_pagou": "tecnico",
                "despesas-0-observacoes": "",
                "trechos-TOTAL_FORMS": "0",
                "trechos-INITIAL_FORMS": "0",
                "trechos-MIN_NUM_FORMS": "0",
                "trechos-MAX_NUM_FORMS": "1000",
            }
        )
        dados.update(self.dados_cidade_oficial())

        response = self.client.post(reverse("relatorios:relatorio_create"), dados)

        relatorio = RelatorioTecnico.objects.get(
            motivo="Envio com numero oficial tardio"
        )
        self.assertRedirects(
            response,
            reverse("relatorios:relatorio_detail", kwargs={"pk": relatorio.pk}),
        )
        self.assertEqual(relatorio.status, StatusRelatorio.CONFERENCIA)
        self.assertEqual(relatorio.numero, "11")

    def test_duplica_relatorio_com_linhas_sem_datas_e_sem_dados_financeiros(self):
        apoio = Tecnico.objects.create(
            nome="Tecnico Apoio",
            email="apoio@example.com",
        )
        relatorio = self.criar_relatorio("RT-2026-011")
        relatorio.status = StatusRelatorio.APROVADO
        relatorio.aprovado_por = self.usuario_financeiro
        relatorio.save(update_fields=["status", "aprovado_por"])
        RelatorioTecnicoEquipe.objects.create(relatorio=relatorio, tecnico=apoio)
        despesa = ItemDespesa.objects.create(
            relatorio=relatorio,
            ordem=0,
            data="2026-05-02",
            tipo="alimentacao",
            descricao="Almoco",
            valor=Decimal("50.00"),
            valor_aprovado=Decimal("45.00"),
            quem_pagou="tecnico",
            comprovante="comprovantes/original.pdf",
            observacoes="Observacao da despesa",
        )
        trecho = TrechoKm.objects.create(
            relatorio=relatorio,
            ordem=0,
            data="2026-05-02",
            origem="Curitiba",
            destino="Ponta Grossa",
            km=Decimal("100.0"),
            valor_km=Decimal("2.50"),
            valor_km_aprovado=Decimal("2.00"),
            observacao="Observacao do trecho",
        )

        response = self.client.post(
            reverse("relatorios:relatorio_duplicate", kwargs={"pk": relatorio.pk})
        )

        novo = RelatorioTecnico.objects.exclude(pk=relatorio.pk).get()
        self.assertRedirects(
            response,
            reverse("relatorios:relatorio_update", kwargs={"pk": novo.pk}),
        )
        self.assertNotEqual(novo.pk, relatorio.pk)
        self.assertNotEqual(novo.numero, relatorio.numero)
        self.assertEqual(novo.status, StatusRelatorio.RASCUNHO)
        self.assertIsNone(novo.aprovado_por)
        self.assertIsNone(novo.aprovado_em)
        self.assertEqual(novo.valor_adiantamento, relatorio.valor_adiantamento)
        self.assertEqual(novo.cliente, relatorio.cliente)
        self.assertEqual(novo.tecnico_responsavel, relatorio.tecnico_responsavel)
        self.assertEqual(novo.observacoes, relatorio.observacoes)
        self.assertTrue(novo.equipe.filter(tecnico=apoio).exists())

        nova_despesa = novo.despesas.get()
        self.assertIsNone(nova_despesa.data)
        self.assertEqual(nova_despesa.tipo, despesa.tipo)
        self.assertEqual(nova_despesa.descricao, despesa.descricao)
        self.assertEqual(nova_despesa.valor, despesa.valor)
        self.assertIsNone(nova_despesa.valor_aprovado)
        self.assertFalse(nova_despesa.comprovante)

        novo_trecho = novo.trechos.get()
        self.assertIsNone(novo_trecho.data)
        self.assertEqual(novo_trecho.origem, trecho.origem)
        self.assertEqual(novo_trecho.destino, trecho.destino)
        self.assertEqual(novo_trecho.km, trecho.km)
        self.assertEqual(novo_trecho.valor_km, trecho.valor_km)
        self.assertIsNone(novo_trecho.valor_km_aprovado)

        relatorio.refresh_from_db()
        despesa.refresh_from_db()
        trecho.refresh_from_db()
        self.assertEqual(relatorio.status, StatusRelatorio.APROVADO)
        self.assertEqual(despesa.valor_aprovado, Decimal("45.00"))
        self.assertEqual(trecho.valor_km_aprovado, Decimal("2.00"))

        detalhe = self.client.get(
            reverse("relatorios:relatorio_detail", kwargs={"pk": novo.pk})
        )
        self.assertContains(detalhe, "A preencher")

    def test_duplicacao_preserva_coordenadas_do_trecho_sem_alterar_original(self):
        original = self.criar_relatorio("RT-2026-GEOCODE")
        original.status = StatusRelatorio.APROVADO
        original.save(update_fields=["status"])
        trecho = TrechoKm.objects.create(
            relatorio=original, ordem=0, data="2026-05-02",
            origem="Cascavel", destino="Toledo", km=Decimal("42"),
            origem_lat=Decimal("-24.955"), origem_lon=Decimal("-53.455"),
            destino_lat=Decimal("-24.724"), destino_lon=Decimal("-53.743"),
            km_calculado_api=Decimal("40"), fonte_calculo_rota="manual",
        )
        resposta = self.client.post(reverse("relatorios:relatorio_duplicate", args=[original.pk]))
        self.assertEqual(resposta.status_code, 302)
        copia = RelatorioTecnico.objects.exclude(pk=original.pk).get().trechos.get()
        trecho.refresh_from_db()
        for campo in ("origem_lat", "origem_lon", "destino_lat", "destino_lon", "km", "km_calculado_api", "fonte_calculo_rota"):
            self.assertEqual(getattr(copia, campo), getattr(trecho, campo), campo)

    def test_endpoints_importacao_expoem_apenas_dados_operacionais(self):
        relatorio = self.criar_relatorio("RT-2026-013")
        relatorio.status = StatusRelatorio.APROVADO
        relatorio.aprovado_por = self.usuario_financeiro
        relatorio.save(update_fields=["status", "aprovado_por"])
        despesa = ItemDespesa.objects.create(
            relatorio=relatorio,
            ordem=0,
            data="2026-05-02",
            tipo="alimentacao",
            descricao="Almoco",
            valor=Decimal("50.00"),
            valor_aprovado=Decimal("45.00"),
            quem_pagou="tecnico",
            comprovante="comprovantes/original.pdf",
            observacoes="Observacao da despesa",
        )
        trecho = TrechoKm.objects.create(
            relatorio=relatorio,
            ordem=0,
            data="2026-05-02",
            origem="Curitiba",
            destino="Ponta Grossa",
            km=Decimal("100.0"),
            valor_km=Decimal("2.50"),
            valor_km_aprovado=Decimal("2.00"),
            observacao="Observacao financeira",
        )

        lista = self.client.get(
            reverse("relatorios:relatorio_import_list"),
            {"busca": relatorio.numero},
        )
        self.assertEqual(lista.status_code, 200)
        self.assertEqual(lista.json()["relatorios"][0]["id"], relatorio.pk)

        detalhe = self.client.get(
            reverse("relatorios:relatorio_import_detail", kwargs={"pk": relatorio.pk})
        )
        self.assertEqual(detalhe.status_code, 200)
        payload = detalhe.json()
        self.assertEqual(payload["cliente_id"], self.cliente.pk)
        self.assertEqual(payload["tecnico_id"], self.tecnico.pk)
        self.assertEqual(payload["valor_adiantamento"], "100.00")
        self.assertEqual(payload["despesas"][0]["tipo"], despesa.tipo)
        self.assertEqual(payload["despesas"][0]["descricao"], despesa.descricao)
        self.assertEqual(payload["despesas"][0]["valor"], "50.00")
        self.assertEqual(payload["despesas"][0]["observacoes"], despesa.observacoes)
        self.assertEqual(payload["trechos"][0]["origem"], trecho.origem)
        self.assertEqual(payload["trechos"][0]["destino"], trecho.destino)
        self.assertEqual(payload["trechos"][0]["km"], "100.0")
        self.assertEqual(payload["trechos"][0]["valor_km"], "2.5000")
        self.assertNotIn("aprovado_por", payload)
        self.assertNotIn("aprovado_em", payload)
        self.assertNotIn("valor_aprovado", payload["despesas"][0])
        self.assertNotIn("comprovante", payload["despesas"][0])
        self.assertNotIn("valor_km_aprovado", payload["trechos"][0])
        self.assertNotIn("observacao", payload["trechos"][0])

    def test_linha_vazia_adicionada_nao_cria_despesa_em_rascunho(self):
        dados = self.dados_relatorio_com_despesa(numero="RT-2026-003")
        dados.update(
            {
                "despesas-TOTAL_FORMS": "2",
                "despesas-1-id": "",
                "despesas-1-ordem": "1",
                "despesas-1-data": "",
                "despesas-1-tipo": "",
                "despesas-1-descricao": "",
                "despesas-1-valor": "",
                "despesas-1-quem_pagou": "tecnico",
                "despesas-1-observacoes": "",
            }
        )

        response = self.client.post(reverse("relatorios:relatorio_create"), dados)

        relatorio = RelatorioTecnico.objects.get(motivo="Atendimento tecnico")
        self.assertRedirects(
            response,
            reverse("relatorios:relatorio_detail", kwargs={"pk": relatorio.pk}),
        )
        self.assertEqual(relatorio.status, StatusRelatorio.RASCUNHO)
        self.assertEqual(relatorio.despesas.count(), 1)
        self.assertEqual(relatorio.despesas.get().descricao, "Almoco")

    def test_delete_do_formset_remove_despesa_existente(self):
        relatorio = self.criar_relatorio("RT-2026-004")
        despesa = ItemDespesa.objects.create(
            relatorio=relatorio,
            ordem=0,
            data="2026-05-02",
            tipo="alimentacao",
            descricao="Almoco",
            valor=Decimal("50.00"),
            quem_pagou="tecnico",
        )

        dados = self.dados_relatorio(numero="RT-2026-004", acao="rascunho")
        dados.update(
            {
                "despesas-TOTAL_FORMS": "1",
                "despesas-INITIAL_FORMS": "1",
                "despesas-MIN_NUM_FORMS": "0",
                "despesas-MAX_NUM_FORMS": "1000",
                "despesas-0-id": str(despesa.pk),
                "despesas-0-ordem": "0",
                "despesas-0-data": "2026-05-02",
                "despesas-0-tipo": "alimentacao",
                "despesas-0-descricao": "Almoco",
                "despesas-0-valor": "50.00",
                "despesas-0-quem_pagou": "tecnico",
                "despesas-0-observacoes": "",
                "despesas-0-DELETE": "on",
            }
        )
        dados.update(
            {
                "trechos-TOTAL_FORMS": "0",
                "trechos-INITIAL_FORMS": "0",
                "trechos-MIN_NUM_FORMS": "0",
                "trechos-MAX_NUM_FORMS": "1000",
            }
        )

        response = self.client.post(
            reverse("relatorios:relatorio_update", kwargs={"pk": relatorio.pk}),
            dados,
        )

        self.assertRedirects(
            response,
            reverse("relatorios:relatorio_detail", kwargs={"pk": relatorio.pk}),
        )
        self.assertFalse(ItemDespesa.objects.filter(pk=despesa.pk).exists())

    def test_edicao_renderiza_valores_existentes_dos_formsets(self):
        relatorio = self.criar_relatorio("RT-2026-008")
        ItemDespesa.objects.create(
            relatorio=relatorio,
            ordem=0,
            data="2026-05-02",
            tipo="alimentacao",
            descricao="Almoco",
            valor=Decimal("50.00"),
            quem_pagou="tecnico",
        )
        TrechoKm.objects.create(
            relatorio=relatorio,
            ordem=0,
            data="2026-05-02",
            origem="Curitiba",
            destino="Ponta Grossa",
            km=Decimal("100.0"),
            valor_km=Decimal("2.50"),
        )

        response = self.client.get(
            reverse("relatorios:relatorio_update", kwargs={"pk": relatorio.pk})
        )

        self.assertContains(response, 'name="despesas-0-data"')
        self.assertContains(response, 'value="2026-05-02"')
        self.assertContains(response, 'value="Almoco"')
        self.assertContains(response, 'value="50.00"')
        self.assertContains(response, 'name="trechos-0-data"')
        self.assertContains(response, 'value="Curitiba"')
        self.assertContains(response, 'value="100.00"')

    def test_formset_com_indice_fantasma_salva_linha_valida(self):
        dados = self.dados_relatorio(numero="RT-2026-009", acao="rascunho")
        dados.update(
            {
                "despesas-TOTAL_FORMS": "2",
                "despesas-INITIAL_FORMS": "0",
                "despesas-MIN_NUM_FORMS": "0",
                "despesas-MAX_NUM_FORMS": "1000",
                "despesas-0-id": "",
                "despesas-0-ordem": "0",
                "despesas-0-DELETE": "on",
                "despesas-1-id": "",
                "despesas-1-ordem": "1",
                "despesas-1-data": "2026-05-02",
                "despesas-1-tipo": "alimentacao",
                "despesas-1-descricao": "Almoco",
                "despesas-1-valor": "50.00",
                "despesas-1-quem_pagou": "tecnico",
                "despesas-1-observacoes": "",
                "trechos-TOTAL_FORMS": "0",
                "trechos-INITIAL_FORMS": "0",
                "trechos-MIN_NUM_FORMS": "0",
                "trechos-MAX_NUM_FORMS": "1000",
            }
        )

        response = self.client.post(reverse("relatorios:relatorio_create"), dados)

        relatorio = RelatorioTecnico.objects.get(motivo="Atendimento tecnico")
        self.assertRedirects(
            response,
            reverse("relatorios:relatorio_detail", kwargs={"pk": relatorio.pk}),
        )
        self.assertEqual(relatorio.despesas.count(), 1)

    def test_descricao_despesa_exibe_erro_inline(self):
        dados = self.dados_relatorio(numero="RT-2026-010", acao="rascunho")
        dados.update(
            {
                "despesas-TOTAL_FORMS": "1",
                "despesas-INITIAL_FORMS": "0",
                "despesas-MIN_NUM_FORMS": "0",
                "despesas-MAX_NUM_FORMS": "1000",
                "despesas-0-id": "",
                "despesas-0-ordem": "0",
                "despesas-0-data": "2026-05-02",
                "despesas-0-tipo": "alimentacao",
                "despesas-0-descricao": "",
                "despesas-0-valor": "50.00",
                "despesas-0-quem_pagou": "tecnico",
                "despesas-0-observacoes": "",
                "trechos-TOTAL_FORMS": "0",
                "trechos-INITIAL_FORMS": "0",
                "trechos-MIN_NUM_FORMS": "0",
                "trechos-MAX_NUM_FORMS": "1000",
            }
        )

        response = self.client.post(reverse("relatorios:relatorio_create"), dados)

        self.assertEqual(response.status_code, 200)
        self.assertContains(response, "Informe a descrição.")
        self.assertContains(response, 'id="id_despesas-0-descricao"')
        self.assertContains(response, "is-invalid")

    def test_aprovacao_salva_valores_aprovados_inline(self):
        self.client.force_login(self.usuario_financeiro)
        relatorio = self.criar_relatorio("RT-2026-005")
        relatorio.status = StatusRelatorio.CONFERENCIA
        relatorio.tecnico_reembolso = self.tecnico
        relatorio.save(update_fields=["status", "tecnico_reembolso"])
        despesa = ItemDespesa.objects.create(
            relatorio=relatorio,
            ordem=0,
            data="2026-05-02",
            tipo="alimentacao",
            descricao="Almoco",
            valor=Decimal("50.00"),
            quem_pagou="tecnico",
        )
        trecho = TrechoKm.objects.create(
            relatorio=relatorio,
            ordem=0,
            data="2026-05-02",
            origem="Curitiba",
            destino="Ponta Grossa",
            km=Decimal("100.0"),
            valor_km=Decimal("2.50"),
        )

        response = self.client.post(
            reverse(
                "relatorios:relatorio_status",
                kwargs={"pk": relatorio.pk, "status": StatusRelatorio.APROVADO},
            ),
            {
                f"despesa_{despesa.pk}_valor_aprovado": "45.50",
                f"trecho_{trecho.pk}_valor_km_aprovado": "",
            },
        )

        self.assertRedirects(
            response,
            reverse("relatorios:relatorio_detail", kwargs={"pk": relatorio.pk}),
            fetch_redirect_response=False,
        )
        despesa.refresh_from_db()
        trecho.refresh_from_db()
        relatorio.refresh_from_db()
        self.assertEqual(despesa.valor_aprovado, Decimal("45.50"))
        self.assertIsNone(trecho.valor_km_aprovado)
        self.assertEqual(relatorio.status, StatusRelatorio.APROVADO)
        self.assertIsNotNone(relatorio.aprovado_em)
        self.assertEqual(relatorio.aprovado_por, self.usuario_financeiro)
        self.assertTrue(
            HistoricoRelatorio.objects.filter(
                relatorio=relatorio,
                usuario=self.usuario_financeiro,
                acao="Relatório aprovado",
            ).exists()
        )
        self.assertTrue(
            HistoricoRelatorio.objects.filter(
                relatorio=relatorio,
                usuario=self.usuario_financeiro,
                acao="Valor aprovado alterado",
            ).exists()
        )
        adiantamento = Adiantamento.objects.get(relatorio=relatorio)
        self.assertEqual(adiantamento.tipo, TipoAdiantamento.ADIANTAMENTO)
        self.assertEqual(adiantamento.valor, Decimal("100.00"))
        self.assertEqual(adiantamento.tecnico, self.tecnico)
        self.assertIn(relatorio.numero, adiantamento.descricao)

    def test_usuario_autorizado_reabre_relatorio_aprovado_recalculando_financeiro_vivo(self):
        usuario_autorizado = get_user_model().objects.create_user(
            username=r"control.local\gabriel.oliveira",
            password="senha-teste",
        )
        _marcar_cadastro_usuario_completo(usuario_autorizado)
        usuario_autorizado.groups.add(self.grupo_financeiro)
        PoliticaValor.objects.create(
            chave="REFEICAO_INTERIOR",
            tipo_politica=PoliticaValor.TipoPolitica.REFEICAO,
            tipo_despesa=TipoDespesa.ALIMENTACAO,
            tipo_localidade="interior",
            descricao="Refeicao Interior",
            limite_valor=Decimal("80.00"),
            vigencia_inicio=date(2026, 1, 1),
            ativo=True,
        )
        relatorio = self.criar_relatorio("RT-2026-REABRIR")
        relatorio.status = StatusRelatorio.APROVADO
        relatorio.aprovado_em = timezone.now()
        relatorio.aprovado_por = self.usuario_financeiro
        relatorio.tecnico_reembolso = self.tecnico
        relatorio.save(
            update_fields=[
                "status",
                "aprovado_em",
                "aprovado_por",
                "tecnico_reembolso",
            ]
        )
        despesa = ItemDespesa.objects.create(
            relatorio=relatorio,
            ordem=0,
            data="2026-05-02",
            tipo="alimentacao",
            descricao="Almoco aprovado",
            valor=Decimal("90.20"),
            valor_aprovado=Decimal("90.20"),
            quem_pagou="tecnico",
        )
        snapshot = criar_snapshot_financeiro(relatorio, self.usuario_financeiro)
        snapshot_pk = snapshot.pk
        checksum = snapshot.checksum
        aprovado_em = relatorio.aprovado_em
        aprovado_por_id = relatorio.aprovado_por_id
        totais_antes = {
            "total_solicitado": relatorio.total_solicitado,
            "despesas": relatorio.despesas.count(),
            "trechos": relatorio.trechos.count(),
        }

        self.client.force_login(usuario_autorizado)
        response = self.client.post(
            reverse("relatorios:relatorio_reabrir", kwargs={"pk": relatorio.pk})
        )

        self.assertRedirects(
            response,
            reverse("relatorios:relatorio_detail", kwargs={"pk": relatorio.pk}),
        )
        relatorio.refresh_from_db()
        despesa.refresh_from_db()
        snapshot.refresh_from_db()
        self.assertEqual(relatorio.status, StatusRelatorio.CONFERENCIA)
        self.assertEqual(relatorio.aprovado_em, aprovado_em)
        self.assertEqual(relatorio.aprovado_por_id, aprovado_por_id)
        self.assertEqual(snapshot.checksum, checksum)
        self.assertEqual(relatorio.total_solicitado, totais_antes["total_solicitado"])
        self.assertEqual(relatorio.despesas.count(), totais_antes["despesas"])
        self.assertEqual(relatorio.trechos.count(), totais_antes["trechos"])
        self.assertEqual(despesa.valor_politica, Decimal("80.00"))
        self.assertEqual(despesa.valor_aprovado, Decimal("80.00"))
        self.assertEqual(despesa.valor_final, Decimal("80.00"))
        self.assertEqual(relatorio.total_aprovado, Decimal("80.00"))
        rateio = despesa.rateios.get(cliente=self.cliente)
        self.assertEqual(rateio.valor_original, Decimal("90.20"))
        self.assertEqual(rateio.valor_final, Decimal("80.00"))
        historico = HistoricoRelatorio.objects.get(
            relatorio=relatorio,
            usuario=usuario_autorizado,
            tipo_evento=TipoEventoHistorico.REABERTO,
        )
        self.assertEqual(historico.dados_json["status_anterior"], StatusRelatorio.APROVADO)
        self.assertEqual(historico.dados_json["status_novo"], StatusRelatorio.CONFERENCIA)
        self.assertIn('Status alterado de "Aprovado"', historico.descricao)

        aprovar_relatorio(relatorio.pk, self.usuario_financeiro, post_data={})
        relatorio.refresh_from_db()
        snapshot.refresh_from_db()
        self.assertEqual(relatorio.status, StatusRelatorio.APROVADO)
        self.assertEqual(snapshot.pk, snapshot_pk)
        self.assertNotEqual(snapshot.checksum, checksum)
        self.assertEqual(snapshot.total_aprovado, Decimal("80.00"))
        self.assertEqual(snapshot.payload["despesas"][0]["valor_final"], "80.00")
        versoes = list(
            RelatorioSnapshotFinanceiroVersao.objects.filter(relatorio=relatorio).order_by("versao")
        )
        self.assertEqual([versao.versao for versao in versoes], [1, 2])
        self.assertEqual(versoes[0].checksum, checksum)
        self.assertEqual(versoes[0].total_aprovado, Decimal("90.20"))
        self.assertEqual(versoes[1].checksum, snapshot.checksum)
        tarefa = TarefaFinalizacaoRelatorio.objects.get(relatorio=relatorio)
        self.assertEqual(tarefa.snapshot_id, versoes[1].pk)
        self.assertEqual(tarefa.status, TarefaFinalizacaoRelatorio.Status.PENDENTE)

    def test_aprovacao_e_tarefa_atomicas_worker_renderiza_revisao_congelada(self):
        from relatorios.services.finalizacao_queue_service import processar_proxima_tarefa

        relatorio = self.criar_relatorio("RT-2026-ASYNC-ATOMIC")
        relatorio.status = StatusRelatorio.CONFERENCIA
        relatorio.tecnico_reembolso = self.tecnico
        relatorio.valor_adiantamento = Decimal("0.00")
        relatorio.save(update_fields=["status", "tecnico_reembolso", "valor_adiantamento"])
        despesa = self.criar_despesa(relatorio, valor=Decimal("50.00"))

        aprovar_relatorio(relatorio.pk, self.usuario_financeiro, post_data={})
        primeira = TarefaFinalizacaoRelatorio.objects.select_related("snapshot").get(relatorio=relatorio)
        self.assertEqual(primeira.snapshot.status, StatusRelatorio.APROVADO)
        self.assertEqual(primeira.snapshot.payload["despesas"][0]["id"], despesa.pk)
        self.assertEqual(primeira.snapshot.total_aprovado, relatorio.total_aprovado)

        from relatorios.services.reabertura_relatorio_service import reabrir_relatorio_finalizado

        reabrir_relatorio_finalizado(relatorio.pk, self.usuario_financeiro)
        despesa.refresh_from_db()
        despesa.valor = Decimal("65.00")
        despesa.save(update_fields=["valor"])
        aprovar_relatorio(relatorio.pk, self.usuario_financeiro, post_data={})
        segunda = TarefaFinalizacaoRelatorio.objects.select_related("snapshot").get(
            relatorio=relatorio,
            snapshot__versao=2,
        )
        self.assertNotEqual(primeira.snapshot.checksum, segunda.snapshot.checksum)
        self.assertEqual(primeira.snapshot.payload["despesas"][0]["valor_solicitado"], "50.00")
        self.assertEqual(segunda.snapshot.payload["despesas"][0]["valor_solicitado"], "65.00")
        with self.assertRaises(ValidationError):
            primeira.snapshot.delete()

        payloads = []
        with (
            patch("relatorios.services.email_service._gerar_pdf_interno", return_value=b"%PDF-1.7 internal") as pdf_mock,
            patch("relatorios.services.pdf_cliente_service.gerar_zip_pdfs_clientes", return_value=(b"PK\\x03\\x04zip", ["client.pdf"], [])) as zip_mock,
            patch("relatorios.services.email_service.notificar_relatorio_aprovado_snapshot", side_effect=lambda report, payload, *_: payloads.append(payload) or 1) as notify_mock,
        ):
            result = processar_proxima_tarefa(worker_id="test-worker")

            tarefa = TarefaFinalizacaoRelatorio.objects.get(pk=primeira.pk)
            self.assertEqual(result, TarefaFinalizacaoRelatorio.Status.ENVIADO)
            self.assertEqual(tarefa.status, TarefaFinalizacaoRelatorio.Status.ENVIADO)
            self.assertLessEqual(tarefa.documentos_iniciados_em, tarefa.documentos_gerados_em)
            self.assertLessEqual(tarefa.notificacao_iniciada_em, tarefa.notificacao_enviada_em)
            self.assertTrue(tarefa.documentos_gerados_em)
            self.assertTrue(tarefa.notificacao_enviada_em)
            self.assertEqual(payloads[0]["relatorio"]["id"], relatorio.pk)
            self.assertEqual(payloads[0]["despesas"][0]["valor_solicitado"], "50.00")
            self.assertEqual(pdf_mock.call_args.kwargs["snapshot_payload"], tarefa.snapshot.payload)
            self.assertEqual(zip_mock.call_args.kwargs["snapshot_payload"], tarefa.snapshot.payload)
            notify_mock.assert_called_once()
            with tarefa.pdf_interno.open("rb") as arquivo:
                self.assertEqual(arquivo.read(), b"%PDF-1.7 internal")
            with tarefa.zip_clientes.open("rb") as arquivo:
                self.assertEqual(arquivo.read(), b"PK\\x03\\x04zip")

            result = processar_proxima_tarefa(worker_id="test-worker")
            segunda.refresh_from_db()
            self.assertEqual(result, TarefaFinalizacaoRelatorio.Status.ENVIADO)
            self.assertEqual(segunda.status, TarefaFinalizacaoRelatorio.Status.ENVIADO)
            self.assertEqual(payloads[1]["despesas"][0]["valor_solicitado"], "65.00")

    def test_notificacao_snapshot_formata_decimais_json_no_transporte_local(self):
        from django.core import mail
        from django.test import override_settings

        from relatorios.services.email_service import (
            _formatar_moeda,
            notificar_relatorio_aprovado_snapshot,
        )

        relatorio = self.criar_relatorio("RT-2026-ASYNC-EMAIL")
        payload = {
            "relatorio": {
                "numero": relatorio.numero,
                "identificador": relatorio.identificador,
                "data_inicio": "2026-05-02",
                "data_fim": "2026-05-03",
                "tipo_reembolso_label": "Reembolsável",
                "criado_por": {},
            },
            "totais": {"total_solicitado": "125.30", "total_aprovado": "100.25"},
            "clientes": [],
            "tecnicos": [{"nome": "Técnico Teste", "email": "tecnico@example.com"}],
        }
        self.assertEqual(_formatar_moeda("125.30"), "R$ 125,30")
        with (
            override_settings(EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend"),
            patch("relatorios.services.email_service.get_financeiro_recipients", return_value=[]),
        ):
            resultado = notificar_relatorio_aprovado_snapshot(
                relatorio,
                payload,
                b"%PDF-1.7 test",
                b"PK\\x03\\x04test",
                "e2e-idempotency-key",
                1,
            )
        self.assertEqual(resultado, 1)
        self.assertEqual(len(mail.outbox), 1)
        self.assertIn("R$ 100,25", mail.outbox[0].body)
        self.assertEqual(
            mail.outbox[0].extra_headers["Message-ID"],
            "<rv-v2-finalizacao-e2e-idempotency-key@controlsul.local>",
        )

    def test_worker_retry_recovery_and_authorized_uncertain_reprocessing(self):
        from datetime import timedelta

        from relatorios.services.finalizacao_queue_service import (
            LEASE_TIMEOUT,
            processar_proxima_tarefa,
            reprocessar_tarefa_finalizacao,
            recuperar_tarefas_abandonadas,
        )

        relatorio = self.criar_relatorio("RT-2026-QUEUE-RECOVERY")
        relatorio.status = StatusRelatorio.CONFERENCIA
        relatorio.tecnico_reembolso = self.tecnico
        relatorio.valor_adiantamento = Decimal("0.00")
        relatorio.save(update_fields=["status", "tecnico_reembolso", "valor_adiantamento"])
        self.criar_despesa(relatorio, valor=Decimal("25.00"))
        aprovar_relatorio(relatorio.pk, self.usuario_financeiro, post_data={})
        tarefa = TarefaFinalizacaoRelatorio.objects.get(relatorio=relatorio)

        with patch("relatorios.services.email_service._gerar_pdf_interno", side_effect=RuntimeError("temporary renderer error")):
            result = processar_proxima_tarefa(worker_id="test-worker")
        tarefa.refresh_from_db()
        self.assertEqual(result, TarefaFinalizacaoRelatorio.Status.PENDENTE)
        self.assertEqual(tarefa.status, TarefaFinalizacaoRelatorio.Status.PENDENTE)
        self.assertEqual(tarefa.tentativas_documentos, 1)
        self.assertGreater(tarefa.disponivel_em, timezone.now())

        tarefa.status = TarefaFinalizacaoRelatorio.Status.PROCESSANDO
        tarefa.reservado_em = timezone.now() - LEASE_TIMEOUT - timedelta(seconds=1)
        tarefa.save(update_fields=["status", "reservado_em"])
        documentos, notificacoes = recuperar_tarefas_abandonadas()
        tarefa.refresh_from_db()
        self.assertEqual((documentos, notificacoes), (1, 0))
        self.assertEqual(tarefa.status, TarefaFinalizacaoRelatorio.Status.PENDENTE)

        tarefa.status = TarefaFinalizacaoRelatorio.Status.PROCESSANDO
        tarefa.tentativas_documentos = tarefa.max_tentativas_documentos
        tarefa.reservado_em = timezone.now() - LEASE_TIMEOUT - timedelta(seconds=1)
        tarefa.save(update_fields=["status", "tentativas_documentos", "reservado_em"])
        documentos, notificacoes = recuperar_tarefas_abandonadas()
        tarefa.refresh_from_db()
        self.assertEqual((documentos, notificacoes), (1, 0))
        self.assertEqual(tarefa.status, TarefaFinalizacaoRelatorio.Status.FALHOU)

        tarefa.status = TarefaFinalizacaoRelatorio.Status.NOTIFICANDO
        tarefa.reservado_em = timezone.now() - LEASE_TIMEOUT - timedelta(seconds=1)
        tarefa.save(update_fields=["status", "reservado_em"])
        documentos, notificacoes = recuperar_tarefas_abandonadas()
        tarefa.refresh_from_db()
        self.assertEqual((documentos, notificacoes), (0, 1))
        self.assertEqual(tarefa.status, TarefaFinalizacaoRelatorio.Status.INCERTO)
        with self.assertRaises(ValueError):
            reprocessar_tarefa_finalizacao(tarefa.pk, self.usuario_financeiro)

        usuario_sem_financeiro = get_user_model().objects.create_user(username="nao-financeiro")
        with self.assertRaises(PermissionError):
            reprocessar_tarefa_finalizacao(
                tarefa.pk,
                usuario_sem_financeiro,
                confirmar_envio_incerto=True,
            )

        reprocessar_tarefa_finalizacao(
            tarefa.pk,
            self.usuario_financeiro,
            confirmar_envio_incerto=True,
        )
        tarefa.refresh_from_db()
        self.assertEqual(tarefa.status, TarefaFinalizacaoRelatorio.Status.PENDENTE)
        self.assertIn("pode duplicar", tarefa.ultimo_erro)

    def test_usuario_autorizado_reabre_relatorio_rejeitado_preservando_snapshot_e_motivo(self):
        usuario_autorizado = get_user_model().objects.create_user(
            username=r"control.local\gabriel.oliveira",
            password="senha-teste",
        )
        _marcar_cadastro_usuario_completo(usuario_autorizado)
        usuario_autorizado.groups.add(self.grupo_financeiro)
        PoliticaValor.objects.create(
            chave="REFEICAO_INTERIOR",
            tipo_politica=PoliticaValor.TipoPolitica.REFEICAO,
            tipo_despesa=TipoDespesa.ALIMENTACAO,
            tipo_localidade="interior",
            descricao="Refeicao Interior Rejeitado",
            limite_valor=Decimal("75.00"),
            vigencia_inicio=date(2026, 1, 1),
            ativo=True,
        )
        relatorio = self.criar_relatorio("RT-2026-REABRIR-REJEITADO")
        relatorio.status = StatusRelatorio.REJEITADO
        relatorio.motivo_rejeicao = "Relatório incompatível com o atendimento."
        relatorio.tecnico_reembolso = self.tecnico
        relatorio.save(update_fields=["status", "motivo_rejeicao", "tecnico_reembolso"])
        despesa = ItemDespesa.objects.create(
            relatorio=relatorio,
            ordem=0,
            data="2026-05-02",
            tipo="alimentacao",
            descricao="Almoco rejeitado",
            valor=Decimal("90.20"),
            valor_aprovado=Decimal("90.20"),
            quem_pagou="tecnico",
        )
        snapshot = criar_snapshot_financeiro(relatorio, self.usuario_financeiro)
        snapshot_pk = snapshot.pk
        checksum = snapshot.checksum
        numero = relatorio.numero
        motivo_rejeicao = relatorio.motivo_rejeicao

        self.client.force_login(usuario_autorizado)
        response = self.client.post(
            reverse("relatorios:relatorio_reabrir", kwargs={"pk": relatorio.pk})
        )

        self.assertRedirects(
            response,
            reverse("relatorios:relatorio_detail", kwargs={"pk": relatorio.pk}),
        )
        relatorio.refresh_from_db()
        despesa.refresh_from_db()
        snapshot.refresh_from_db()
        self.assertEqual(relatorio.status, StatusRelatorio.CONFERENCIA)
        self.assertEqual(relatorio.numero, numero)
        self.assertEqual(relatorio.motivo_rejeicao, motivo_rejeicao)
        self.assertEqual(snapshot.pk, snapshot_pk)
        self.assertEqual(snapshot.checksum, checksum)
        self.assertEqual(despesa.valor_politica, Decimal("75.00"))
        self.assertEqual(despesa.valor_aprovado, Decimal("75.00"))
        historico = HistoricoRelatorio.objects.get(
            relatorio=relatorio,
            usuario=usuario_autorizado,
            tipo_evento=TipoEventoHistorico.REABERTO,
        )
        self.assertEqual(historico.dados_json["status_anterior"], StatusRelatorio.REJEITADO)
        self.assertEqual(historico.dados_json["status_novo"], StatusRelatorio.CONFERENCIA)
        self.assertIn('Status alterado de "Rejeitado"', historico.descricao)

    def test_reabrir_bloqueia_status_nao_finalizados(self):
        usuario_autorizado = get_user_model().objects.create_user(
            username=r"control.local\gabriel.oliveira",
            password="senha-teste",
        )
        _marcar_cadastro_usuario_completo(usuario_autorizado)
        usuario_autorizado.groups.add(self.grupo_financeiro)
        self.client.force_login(usuario_autorizado)

        for status in [
            StatusRelatorio.RASCUNHO,
            StatusRelatorio.AJUSTE,
            StatusRelatorio.CONFERENCIA,
        ]:
            with self.subTest(status=status):
                relatorio = self.criar_relatorio(f"RT-2026-REABRIR-{status}")
                relatorio.status = status
                relatorio.save(update_fields=["status"])

                response = self.client.post(
                    reverse("relatorios:relatorio_reabrir", kwargs={"pk": relatorio.pk})
                )

                self.assertRedirects(
                    response,
                    reverse("relatorios:relatorio_consulta", kwargs={"pk": relatorio.pk}),
                    fetch_redirect_response=False,
                )
                relatorio.refresh_from_db()
                self.assertEqual(relatorio.status, status)
                self.assertFalse(
                    HistoricoRelatorio.objects.filter(
                        relatorio=relatorio,
                        tipo_evento=TipoEventoHistorico.REABERTO,
                    ).exists()
                )

    def test_usuario_nao_autorizado_nao_reabre_relatorio_aprovado(self):
        relatorio = self.criar_relatorio("RT-2026-REABRIR-NEGADO")
        relatorio.status = StatusRelatorio.APROVADO
        relatorio.aprovado_em = timezone.now()
        relatorio.aprovado_por = self.usuario_financeiro
        relatorio.save(update_fields=["status", "aprovado_em", "aprovado_por"])
        ItemDespesa.objects.create(
            relatorio=relatorio,
            ordem=0,
            data="2026-05-02",
            tipo="alimentacao",
            descricao="Despesa aprovada",
            valor=Decimal("50.00"),
            quem_pagou="tecnico",
        )
        snapshot = criar_snapshot_financeiro(relatorio, self.usuario_financeiro)
        checksum = snapshot.checksum

        self.client.force_login(self.usuario_financeiro)
        response = self.client.post(
            reverse("relatorios:relatorio_reabrir", kwargs={"pk": relatorio.pk})
        )

        self.assertEqual(response.status_code, 403)
        relatorio.refresh_from_db()
        snapshot.refresh_from_db()
        self.assertEqual(relatorio.status, StatusRelatorio.APROVADO)
        self.assertEqual(snapshot.checksum, checksum)
        self.assertFalse(
            HistoricoRelatorio.objects.filter(
                relatorio=relatorio,
                tipo_evento=TipoEventoHistorico.REABERTO,
            ).exists()
        )

    def test_endpoint_reabrir_continua_somente_post(self):
        usuario_autorizado = get_user_model().objects.create_user(
            username=r"control.local\gabriel.oliveira",
            password="senha-teste",
        )
        _marcar_cadastro_usuario_completo(usuario_autorizado)
        usuario_autorizado.groups.add(self.grupo_financeiro)
        relatorio = self.criar_relatorio("RT-2026-REABRIR-GET")
        relatorio.status = StatusRelatorio.APROVADO
        relatorio.save(update_fields=["status"])

        self.client.force_login(usuario_autorizado)
        response = self.client.get(
            reverse("relatorios:relatorio_reabrir", kwargs={"pk": relatorio.pk})
        )

        self.assertEqual(response.status_code, 405)
        relatorio.refresh_from_db()
        self.assertEqual(relatorio.status, StatusRelatorio.APROVADO)

    def test_botao_reabrir_aparece_para_aprovado_e_rejeitado_quando_autorizado(self):
        usuario_autorizado = get_user_model().objects.create_user(
            username=r"control.local\gabriel.oliveira",
            password="senha-teste",
        )
        _marcar_cadastro_usuario_completo(usuario_autorizado)
        usuario_autorizado.groups.add(self.grupo_financeiro)
        relatorio = self.criar_relatorio("RT-2026-REABRIR-BOTAO")
        relatorio.status = StatusRelatorio.APROVADO
        relatorio.aprovado_em = timezone.now()
        relatorio.aprovado_por = self.usuario_financeiro
        relatorio.save(update_fields=["status", "aprovado_em", "aprovado_por"])
        ItemDespesa.objects.create(
            relatorio=relatorio,
            ordem=0,
            data="2026-05-02",
            tipo="alimentacao",
            descricao="Despesa aprovada",
            valor=Decimal("50.00"),
            quem_pagou="tecnico",
        )
        criar_snapshot_financeiro(relatorio, self.usuario_financeiro)
        url = reverse("relatorios:relatorio_consulta", kwargs={"pk": relatorio.pk})

        self.client.force_login(self.usuario_financeiro)
        response = self.client.get(url)
        self.assertNotContains(response, "Reabrir relatório")

        self.client.force_login(usuario_autorizado)
        response = self.client.get(url)
        self.assertContains(response, "Reabrir relatório")

        relatorio.status = StatusRelatorio.REJEITADO
        relatorio.motivo_rejeicao = "Rejeição definitiva."
        relatorio.save(update_fields=["status", "motivo_rejeicao"])
        response = self.client.get(url)
        self.assertContains(response, "Reabrir relatório")

    def test_botao_reabrir_nao_aparece_para_status_nao_finalizados(self):
        usuario_autorizado = get_user_model().objects.create_user(
            username=r"control.local\gabriel.oliveira",
            password="senha-teste",
        )
        _marcar_cadastro_usuario_completo(usuario_autorizado)
        usuario_autorizado.groups.add(self.grupo_financeiro)
        self.client.force_login(usuario_autorizado)

        for status in [
            StatusRelatorio.RASCUNHO,
            StatusRelatorio.AJUSTE,
            StatusRelatorio.CONFERENCIA,
        ]:
            with self.subTest(status=status):
                relatorio = self.criar_relatorio(f"RT-2026-REABRIR-BOTAO-{status}")
                relatorio.status = status
                relatorio.save(update_fields=["status"])

                response = self.client.get(
                    reverse("relatorios:relatorio_detail", kwargs={"pk": relatorio.pk})
                )

                self.assertNotContains(response, "Reabrir relatório")

    def test_usuario_comum_sem_grupo_financeiro_nao_aprova_relatorio(self):
        usuario_comum = get_user_model().objects.create_user(
            username="tecnico",
            password="senha-teste",
            email=self.tecnico.email,
        )
        _marcar_cadastro_usuario_completo(usuario_comum)
        usuario_comum.groups.add(self.grupo_tecnico)
        self.client.force_login(usuario_comum)
        relatorio = self.criar_relatorio("RT-2026-006")
        relatorio.status = StatusRelatorio.CONFERENCIA
        relatorio.criado_por = usuario_comum
        relatorio.save(update_fields=["status", "criado_por"])
        despesa = ItemDespesa.objects.create(
            relatorio=relatorio,
            ordem=0,
            data="2026-05-02",
            tipo="alimentacao",
            descricao="Almoco",
            valor=Decimal("50.00"),
            quem_pagou="tecnico",
        )

        response = self.client.post(
            reverse(
                "relatorios:relatorio_status",
                kwargs={"pk": relatorio.pk, "status": StatusRelatorio.APROVADO},
            ),
            {f"despesa_{despesa.pk}_valor_aprovado": "10.00"},
        )

        self.assertRedirects(
            response,
            reverse("relatorios:relatorio_detail", kwargs={"pk": relatorio.pk}),
        )
        despesa.refresh_from_db()
        relatorio.refresh_from_db()
        self.assertIsNone(despesa.valor_aprovado)
        self.assertEqual(relatorio.status, StatusRelatorio.CONFERENCIA)
        self.assertIsNone(relatorio.aprovado_por)

    def test_usuario_anonimo_e_redirecionado_ao_tentar_aprovar(self):
        self.client.logout()
        relatorio = self.criar_relatorio("RT-2026-012")
        relatorio.status = StatusRelatorio.CONFERENCIA
        relatorio.save(update_fields=["status"])
        despesa = ItemDespesa.objects.create(
            relatorio=relatorio,
            ordem=0,
            data="2026-05-02",
            tipo="alimentacao",
            descricao="Almoco",
            valor=Decimal("50.00"),
            quem_pagou="tecnico",
        )

        response = self.client.post(
            reverse(
                "relatorios:relatorio_status",
                kwargs={"pk": relatorio.pk, "status": StatusRelatorio.APROVADO},
            ),
            {f"despesa_{despesa.pk}_valor_aprovado": "10.00"},
        )

        self.assertRedirects(
            response,
            f"/login/?next=/relatorios/{relatorio.pk}/status/aprovado/",
        )
        despesa.refresh_from_db()
        relatorio.refresh_from_db()
        self.assertIsNone(despesa.valor_aprovado)
        self.assertEqual(relatorio.status, StatusRelatorio.CONFERENCIA)
        self.assertIsNone(relatorio.aprovado_por)

    def test_aprovacao_bloqueia_total_aprovado_zerado(self):
        self.client.force_login(self.usuario_financeiro)
        relatorio = self.criar_relatorio("RT-2026-030")
        relatorio.status = StatusRelatorio.CONFERENCIA
        relatorio.save(update_fields=["status"])
        ItemDespesa.objects.create(
            relatorio=relatorio,
            ordem=0,
            data="2026-05-02",
            tipo="alimentacao",
            descricao="Despesa rejeitada",
            valor=Decimal("50.00"),
            quem_pagou="tecnico",
            rejeitado=True,
            status_financeiro=StatusFinanceiroItem.REJEITADO,
            motivo_rejeicao="Fora da politica",
            motivo_recusa="Fora da politica",
        )

        response = self.client.post(
            reverse(
                "relatorios:relatorio_status",
                kwargs={"pk": relatorio.pk, "status": StatusRelatorio.APROVADO},
            )
        )

        self.assertRedirects(
            response,
            reverse("relatorios:relatorio_detail", kwargs={"pk": relatorio.pk}),
        )
        relatorio.refresh_from_db()
        self.assertEqual(relatorio.status, StatusRelatorio.CONFERENCIA)
        self.assertFalse(
            HistoricoRelatorio.objects.filter(
                relatorio=relatorio,
                tipo_evento=TipoEventoHistorico.APROVADO,
            ).exists()
        )

    def test_transicao_invalida_nao_aprova_rascunho(self):
        self.client.force_login(self.usuario_financeiro)
        relatorio = self.criar_relatorio("RT-2026-031")
        relatorio.status = StatusRelatorio.RASCUNHO
        relatorio.save(update_fields=["status"])

        response = self.client.post(
            reverse(
                "relatorios:relatorio_status",
                kwargs={"pk": relatorio.pk, "status": StatusRelatorio.APROVADO},
            )
        )

        self.assertRedirects(
            response,
            reverse("relatorios:relatorio_detail", kwargs={"pk": relatorio.pk}),
        )
        relatorio.refresh_from_db()
        self.assertEqual(relatorio.status, StatusRelatorio.RASCUNHO)

    def test_solicitar_ajuste_exige_justificativa_e_mantem_status(self):
        self.client.force_login(self.usuario_financeiro)
        relatorio = self.criar_relatorio("RT-2026-016")
        relatorio.status = StatusRelatorio.CONFERENCIA
        relatorio.save(update_fields=["status"])

        response = self.client.post(
            reverse(
                "relatorios:relatorio_status",
                kwargs={"pk": relatorio.pk, "status": StatusRelatorio.AJUSTE},
            ),
            {"motivo_rejeicao": "   "},
        )

        self.assertRedirects(
            response,
            reverse("relatorios:relatorio_detail", kwargs={"pk": relatorio.pk}),
        )
        relatorio.refresh_from_db()
        self.assertEqual(relatorio.status, StatusRelatorio.CONFERENCIA)
        self.assertEqual(relatorio.motivo_rejeicao, "")

    def test_solicitar_ajuste_salva_justificativa_e_permite_edicao_tecnico(self):
        self.client.force_login(self.usuario_financeiro)
        relatorio = self.criar_relatorio("RT-2026-017")
        relatorio.status = StatusRelatorio.CONFERENCIA
        relatorio.save(update_fields=["status"])

        response = self.client.post(
            reverse(
                "relatorios:relatorio_status",
                kwargs={"pk": relatorio.pk, "status": StatusRelatorio.AJUSTE},
            ),
            {"motivo_rejeicao": "Corrigir comprovantes e descrições."},
        )

        self.assertRedirects(
            response,
            reverse("relatorios:relatorio_detail", kwargs={"pk": relatorio.pk}),
        )
        relatorio.refresh_from_db()
        self.assertEqual(relatorio.status, StatusRelatorio.AJUSTE)
        self.assertEqual(
            relatorio.motivo_rejeicao, "Corrigir comprovantes e descrições."
        )
        historico = HistoricoRelatorio.objects.get(
            relatorio=relatorio,
            acao="Financeiro solicitou ajustes",
        )
        self.assertEqual(historico.usuario, self.usuario_financeiro)
        self.assertIn("Corrigir comprovantes", historico.descricao)

        usuario_tecnico = get_user_model().objects.create_user(
            username="tecnico-ajuste",
            password="senha-teste",
            email=self.tecnico.email,
        )
        _marcar_cadastro_usuario_completo(usuario_tecnico)
        usuario_tecnico.groups.add(self.grupo_tecnico)
        relatorio.criado_por = usuario_tecnico
        relatorio.save(update_fields=["criado_por"])
        self.client.force_login(usuario_tecnico)
        response_get = self.client.get(
            reverse("relatorios:relatorio_update", kwargs={"pk": relatorio.pk})
        )
        self.assertEqual(response_get.status_code, 200)

    def test_rejeitar_relatorio_salva_justificativa_e_bloqueia_edicao(self):
        self.client.force_login(self.usuario_financeiro)
        relatorio = self.criar_relatorio("RT-2026-018")
        relatorio.status = StatusRelatorio.CONFERENCIA
        relatorio.save(update_fields=["status"])

        response = self.client.post(
            reverse(
                "relatorios:relatorio_status",
                kwargs={"pk": relatorio.pk, "status": StatusRelatorio.REJEITADO},
            ),
            {"motivo_rejeicao": "Relatório incompatível com o atendimento."},
        )

        self.assertRedirects(
            response,
            reverse("relatorios:relatorio_detail", kwargs={"pk": relatorio.pk}),
            fetch_redirect_response=False,
        )
        relatorio.refresh_from_db()
        self.assertEqual(relatorio.status, StatusRelatorio.REJEITADO)
        self.assertEqual(
            relatorio.motivo_rejeicao,
            "Relatório incompatível com o atendimento.",
        )
        historico = HistoricoRelatorio.objects.get(
            relatorio=relatorio,
            acao="Relatório rejeitado definitivamente",
        )
        self.assertEqual(historico.usuario, self.usuario_financeiro)
        self.assertIn("incompatível", historico.descricao)

        response_get = self.client.get(
            reverse("relatorios:relatorio_update", kwargs={"pk": relatorio.pk})
        )
        self.assertRedirects(
            response_get,
            reverse("relatorios:relatorio_detail", kwargs={"pk": relatorio.pk}),
            fetch_redirect_response=False,
        )

    def test_detalhe_exibe_historico_do_relatorio(self):
        relatorio = self.criar_relatorio("RT-2026-019")
        HistoricoRelatorio.objects.create(
            relatorio=relatorio,
            usuario=self.usuario_financeiro,
            acao="Relatório criado",
            descricao="Relatório RT-2026-019 criado.",
        )

        response = self.client.get(
            reverse("relatorios:relatorio_detail", kwargs={"pk": relatorio.pk})
        )

        self.assertContains(response, "Histórico do relatório")
        self.assertContains(response, "Relatório criado")
        self.assertContains(response, "Relatório RT-2026-019 criado.")

    def test_financeiro_rejeita_e_restaura_despesa_individual(self):
        self.client.force_login(self.usuario_financeiro)
        relatorio = self.criar_relatorio("RT-2026-020")
        relatorio.status = StatusRelatorio.CONFERENCIA
        relatorio.save(update_fields=["status"])
        despesa = ItemDespesa.objects.create(
            relatorio=relatorio,
            ordem=0,
            data="2026-05-02",
            tipo="alimentacao",
            descricao="Almoco",
            valor=Decimal("50.00"),
            quem_pagou="tecnico",
        )

        response = self.client.post(
            reverse(
                "relatorios:relatorio_item_financeiro",
                kwargs={
                    "pk": relatorio.pk,
                    "tipo": "despesa",
                    "item_pk": despesa.pk,
                    "acao": "rejeitar",
                },
            ),
            {"motivo_rejeicao": "Comprovante ilegível."},
        )

        self.assertRedirects(
            response,
            reverse("relatorios:relatorio_detail", kwargs={"pk": relatorio.pk}),
        )
        despesa.refresh_from_db()
        self.assertEqual(despesa.status_financeiro, StatusFinanceiroItem.REJEITADO)
        self.assertEqual(despesa.motivo_recusa, "Comprovante ilegível.")
        self.assertTrue(despesa.rejeitado)
        self.assertEqual(despesa.motivo_rejeicao, "Comprovante ilegível.")
        self.assertEqual(despesa.rejeitado_por, self.usuario_financeiro)
        self.assertIsNotNone(despesa.rejeitado_em)
        historico_rejeicao = HistoricoRelatorio.objects.get(
            relatorio=relatorio,
            tipo_evento=TipoEventoHistorico.ITEM_REJEITADO,
        )
        self.assertEqual(historico_rejeicao.dados_json["tipo_item"], "despesa")
        self.assertEqual(
            historico_rejeicao.dados_json["motivo"], "Comprovante ilegível."
        )

        response = self.client.post(
            reverse(
                "relatorios:relatorio_item_financeiro",
                kwargs={
                    "pk": relatorio.pk,
                    "tipo": "despesa",
                    "item_pk": despesa.pk,
                    "acao": "restaurar",
                },
            )
        )

        self.assertRedirects(
            response,
            reverse("relatorios:relatorio_detail", kwargs={"pk": relatorio.pk}),
        )
        despesa.refresh_from_db()
        self.assertEqual(despesa.status_financeiro, StatusFinanceiroItem.APROVADO)
        self.assertEqual(despesa.motivo_recusa, "")
        self.assertFalse(despesa.rejeitado)
        self.assertEqual(despesa.motivo_rejeicao, "")
        self.assertIsNone(despesa.rejeitado_por)
        self.assertIsNone(despesa.rejeitado_em)
        historico_reativacao = HistoricoRelatorio.objects.get(
            relatorio=relatorio,
            tipo_evento=TipoEventoHistorico.ITEM_REATIVADO,
        )
        self.assertEqual(historico_reativacao.dados_json["tipo_item"], "despesa")
        self.assertEqual(
            historico_reativacao.dados_json["item_id"], despesa.pk
        )

    def test_totais_aprovados_consideram_valor_aprovado_e_itens_rejeitados(self):
        relatorio = self.criar_relatorio("RT-2026-023")
        ItemDespesa.objects.create(
            relatorio=relatorio,
            ordem=0,
            data="2026-05-02",
            tipo="alimentacao",
            descricao="Despesa ajustada",
            valor=Decimal("100.00"),
            valor_aprovado=Decimal("80.00"),
            quem_pagou="tecnico",
        )
        ItemDespesa.objects.create(
            relatorio=relatorio,
            ordem=1,
            data="2026-05-02",
            tipo="pedagio",
            descricao="Despesa rejeitada",
            valor=Decimal("50.00"),
            quem_pagou="tecnico",
            status_financeiro=StatusFinanceiroItem.REJEITADO,
            motivo_recusa="Duplicada",
            rejeitado=True,
            motivo_rejeicao="Duplicada",
        )
        TrechoKm.objects.create(
            relatorio=relatorio,
            ordem=0,
            data="2026-05-02",
            origem="Curitiba",
            destino="Ponta Grossa",
            km=Decimal("100.0"),
            valor_km=Decimal("2.50"),
            valor_km_aprovado=Decimal("2.00"),
        )
        TrechoKm.objects.create(
            relatorio=relatorio,
            ordem=1,
            data="2026-05-02",
            origem="Curitiba",
            destino="Londrina",
            km=Decimal("50.0"),
            valor_km=Decimal("2.50"),
            status_financeiro=StatusFinanceiroItem.REJEITADO,
            motivo_recusa="Duplicado",
            rejeitado=True,
            motivo_rejeicao="Duplicado",
        )

        self.assertEqual(relatorio.total_solicitado, Decimal("352.50"))
        self.assertEqual(relatorio.total_aprovado_despesas, Decimal("80.00"))
        self.assertEqual(relatorio.total_aprovado_km, Decimal("135.00"))
        self.assertEqual(relatorio.total_aprovado, Decimal("215.00"))
        self.assertEqual(relatorio.valor_removido_reembolso, Decimal("137.50"))

    def test_total_despesas_renderiza_centavos_sem_truncar(self):
        relatorio = self.criar_relatorio("RT-2026-CENTAVOS")
        ItemDespesa.objects.create(
            relatorio=relatorio,
            ordem=0,
            data="2026-05-02",
            tipo="alimentacao",
            descricao="Despesa paga pelo técnico",
            valor=Decimal("1200.67"),
            quem_pagou="tecnico",
        )
        ItemDespesa.objects.create(
            relatorio=relatorio,
            ordem=1,
            data="2026-05-02",
            tipo="hospedagem",
            descricao="Despesa paga pela empresa",
            valor=Decimal("80.89"),
            quem_pagou="empresa",
        )

        response = self.client.get(
            reverse("relatorios:relatorio_detail", kwargs={"pk": relatorio.pk})
        )

        self.assertEqual(relatorio.total_despesas_itens, Decimal("1281.56"))
        self.assertContains(response, 'id="total-despesas-solicitadas"')
        self.assertRegex(response.content.decode(), r"R\$\s*1[.,]?281[,.]56")

    def test_resumo_financeiro_km_usa_reembolso_tecnico_e_separa_cobranca_cliente(self):
        self.cliente.valor_km = Decimal("1.85")
        self.cliente.save(update_fields=["valor_km"])
        relatorio = self.criar_relatorio("RT-2026-024")
        relatorio.km_excedente_interno = Decimal("4.00")
        relatorio.save(update_fields=["km_excedente_interno"])
        ItemDespesa.objects.create(
            relatorio=relatorio,
            ordem=0,
            data="2026-05-02",
            tipo="alimentacao",
            descricao="Despesa tecnico",
            valor=Decimal("660.65"),
            quem_pagou="tecnico",
        )
        TrechoKm.objects.create(
            relatorio=relatorio,
            ordem=0,
            data="2026-05-02",
            origem="Curitiba",
            destino="Ponta Grossa",
            km=Decimal("100.00"),
            valor_km=Decimal("1.85"),
        )

        self.assertEqual(relatorio.total_km, Decimal("192.40"))
        self.assertEqual(relatorio.total_km_reembolso_tecnico_solicitado, Decimal("140.40"))
        self.assertEqual(relatorio.total_km_reembolso_tecnico, Decimal("140.40"))
        self.assertEqual(relatorio.total_solicitado, Decimal("801.05"))
        self.assertEqual(relatorio.total_aprovado_km, Decimal("140.40"))
        self.assertEqual(relatorio.total_aprovado, Decimal("801.05"))
        self.assertEqual(relatorio.valor_removido_reembolso, Decimal("0.00"))
        self.assertEqual(relatorio.valor_adiantamento, Decimal("100.00"))
        self.assertEqual(relatorio.total_a_reembolsar, Decimal("701.05"))
        self.assertEqual(relatorio.total_km_excesso_reducao_clientes, Decimal("52.00"))
        resumo_clientes = resumo_financeiro_por_cliente(relatorio)
        self.assertEqual(resumo_clientes["erros"], [])
        self.assertEqual(resumo_clientes["clientes"][0].valor_km_solicitado, Decimal("192.40"))
        self.assertEqual(resumo_clientes["clientes"][0].valor_km_reembolso_tecnico, Decimal("140.40"))
        self.assertEqual(resumo_clientes["clientes"][0].total_solicitado, Decimal("801.05"))
        self.assertEqual(resumo_clientes["clientes"][0].total_aprovado, Decimal("801.05"))

    def _criar_trecho_compartilhado(self, km, clientes):
        from relatorios.services.trecho_km_calculo_service import sincronizar_calculo_trecho

        relatorio = self.criar_relatorio(f"RT-KM-SHARED-{TrechoKm.objects.count()}")
        for indice, cliente in enumerate(clientes):
            RelatorioCliente.objects.get_or_create(
                relatorio=relatorio,
                cliente=cliente,
                defaults={"ordem": indice},
            )
        trecho = TrechoKm.objects.create(
            relatorio=relatorio,
            ordem=0,
            data=date(2026, 5, 2),
            origem="Curitiba",
            destino="Ponta Grossa",
            km=Decimal(km),
            valor_km=Decimal("0.00") if len(clientes) > 1 else clientes[0].valor_km,
        )
        for cliente in clientes:
            TrechoKMCliente.objects.create(trecho=trecho, cliente=cliente)
        sincronizar_calculo_trecho(trecho)
        return relatorio, trecho

    def test_rateio_km_compartilhado_usa_apenas_clientes_do_trecho(self):
        cliente_extra = Cliente.objects.create(nome="Outro cliente", valor_km=Decimal("1.85"))
        relatorio, trecho = self._criar_trecho_compartilhado("100.00", [self.cliente])
        RelatorioCliente.objects.create(
            relatorio=relatorio, cliente=cliente_extra, ordem=1
        )

        rateio = trecho.rateios.get()
        self.assertEqual(rateio.km_cliente, Decimal("100.00"))
        self.assertEqual(rateio.valor_calculado, Decimal("250.00"))
        self.assertEqual(trecho.valor_reembolso_tecnico_solicitado, Decimal("135.00"))

    def test_rateio_km_tarifas_diferentes_fecha_km_e_centavos(self):
        from relatorios.services.km_financeiro_service import ratear_km_trecho

        self.cliente.valor_km = Decimal("1.85")
        self.cliente.save(update_fields=["valor_km"])
        cliente_b = Cliente.objects.create(nome="Cliente B", valor_km=Decimal("2.35"))
        _relatorio, trecho = self._criar_trecho_compartilhado(
            "100.01", [self.cliente, cliente_b]
        )
        parcelas = ratear_km_trecho(trecho.km, [self.cliente, cliente_b])

        self.assertEqual(sum((p["km_cliente"] for p in parcelas), Decimal("0.00")), Decimal("100.01"))
        self.assertEqual(sum((p["valor_calculado"] for p in parcelas), Decimal("0.00")), Decimal("210.02"))
        self.assertEqual(
            sum((p["valor_reembolso_tecnico"] for p in parcelas), Decimal("0.00")),
            trecho.valor_reembolso_tecnico_solicitado,
        )

    def test_rateio_km_tres_clientes_tarifas_iguais_e_sobra_deterministica(self):
        from relatorios.services.km_financeiro_service import ratear_km_trecho

        clientes = [self.cliente] + [
            Cliente.objects.create(nome=f"Cliente {indice}", valor_km=Decimal("2.50"))
            for indice in (2, 3)
        ]
        parcelas = ratear_km_trecho(Decimal("10.01"), clientes)

        self.assertEqual([p["km_cliente"] for p in parcelas], [Decimal("3.34"), Decimal("3.34"), Decimal("3.33")])
        self.assertEqual(sum((p["km_cliente"] for p in parcelas), Decimal("0.00")), Decimal("10.01"))
        self.assertEqual(sum((p["valor_calculado"] for p in parcelas), Decimal("0.00")), Decimal("25.03"))

    def test_sincronizacao_idempotente_preserva_valor_final_manual_compativel(self):
        from relatorios.models import StatusRateio
        from relatorios.services.trecho_km_calculo_service import sincronizar_calculo_trecho

        cliente_b = Cliente.objects.create(nome="Cliente B", valor_km=Decimal("2.50"))
        _relatorio, trecho = self._criar_trecho_compartilhado("10.00", [self.cliente, cliente_b])
        rateio = trecho.rateios.order_by("cliente_id").first()
        rateio.valor_final = Decimal("11.00")
        rateio.valor_rateado = Decimal("11.00")
        rateio.status = StatusRateio.ADJUSTED
        rateio.motivo_ajuste = "Ajuste aprovado em teste"
        rateio.save()

        before = list(trecho.rateios.order_by("cliente_id").values_list("km_cliente", "valor_calculado", "valor_final", "status"))
        sincronizar_calculo_trecho(trecho)
        sincronizar_calculo_trecho(trecho)
        after = list(trecho.rateios.order_by("cliente_id").values_list("km_cliente", "valor_calculado", "valor_final", "status"))
        self.assertEqual(before, after)

    def test_sincronizacao_nao_sobrescreve_rateio_manual_incompativel(self):
        from relatorios.models import StatusRateio
        from relatorios.services.rateio_exceptions import RateioError
        from relatorios.services.trecho_km_calculo_service import sincronizar_calculo_trecho

        cliente_b = Cliente.objects.create(nome="Cliente B", valor_km=Decimal("2.50"))
        _relatorio, trecho = self._criar_trecho_compartilhado("10.00", [self.cliente, cliente_b])
        rateio = trecho.rateios.order_by("cliente_id").first()
        rateio.km_cliente = Decimal("6.00")
        rateio.km_final = Decimal("6.00")
        rateio.status = StatusRateio.APPROVED
        rateio.save(update_fields=["km_cliente", "km_final", "status", "updated_at"])

        with self.assertRaisesRegex(RateioError, "revisão financeira"):
            sincronizar_calculo_trecho(trecho)
        rateio.refresh_from_db()
        self.assertEqual(rateio.km_cliente, Decimal("6.00"))

    def test_comando_audita_sem_escrever_e_aplica_idempotente_com_historico(self):
        from io import StringIO
        from relatorios.models import TipoEventoHistorico

        cliente_b = Cliente.objects.create(nome="Cliente B", valor_km=Decimal("2.50"))
        relatorio, trecho = self._criar_trecho_compartilhado("100.00", [self.cliente, cliente_b])
        for rateio in trecho.rateios.all():
            rateio.km_cliente = Decimal("100.00")
            rateio.km_original = Decimal("100.00")
            rateio.km_final = Decimal("100.00")
            rateio.valor_calculado = Decimal("250.00")
            rateio.valor_final = Decimal("250.00")
            rateio.valor_rateado = Decimal("250.00")
            rateio.save()
        before = list(trecho.rateios.order_by("cliente_id").values_list("km_cliente", "valor_final"))

        saida = StringIO()
        call_command("auditar_rateios_km_compartilhados", "--relatorio-id", relatorio.pk, stdout=saida)
        self.assertIn("SIMULAÇÃO SOMENTE LEITURA", saida.getvalue())
        self.assertEqual(
            before,
            list(trecho.rateios.order_by("cliente_id").values_list("km_cliente", "valor_final")),
        )

        usuario_staff = get_user_model().objects.create_user(
            username="auditor-km", password="senha", is_staff=True
        )
        call_command(
            "auditar_rateios_km_compartilhados",
            "--relatorio-id",
            relatorio.pk,
            "--apply",
            "--usuario-id",
            usuario_staff.pk,
            stdout=StringIO(),
        )
        self.assertEqual(
            sum(trecho.rateios.values_list("km_cliente", flat=True), Decimal("0.00")),
            Decimal("100.00"),
        )
        self.assertEqual(
            sum(trecho.rateios.values_list("valor_final", flat=True), Decimal("0.00")),
            Decimal("250.00"),
        )
        historicos = HistoricoRelatorio.objects.filter(
            relatorio=relatorio,
            tipo_evento=TipoEventoHistorico.VALOR_ALTERADO,
            dados_json__operacao="hotfix_rateio_km_compartilhado",
        )
        self.assertEqual(historicos.count(), 1)
        call_command(
            "auditar_rateios_km_compartilhados",
            "--relatorio-id",
            relatorio.pk,
            "--apply",
            "--usuario-id",
            usuario_staff.pk,
            stdout=StringIO(),
        )
        self.assertEqual(historicos.count(), 1)

    def test_resumo_km_sem_rateios_persistidos_usa_regra_canonica_sem_gravar(self):
        cliente_b = Cliente.objects.create(nome="Cliente B", valor_km=Decimal("1.75"))
        _relatorio, trecho = self._criar_trecho_compartilhado("10.00", [self.cliente, cliente_b])
        trecho.rateios.all().delete()

        self.assertEqual(trecho.rateios.count(), 0)
        self.assertEqual(trecho.valor_calculado_clientes, Decimal("21.25"))
        self.assertEqual(trecho.rateios.count(), 0)

    def test_rateio_legado_sem_vinculos_explicitos_no_trecho_exige_revisao(self):
        from relatorios.services.trecho_km_calculo_service import analisar_rateio_trecho
        from relatorios.models import RelatorioCliente

        cliente_b = Cliente.objects.create(nome="Cliente B", valor_km=Decimal("2.50"))
        relatorio = self.criar_relatorio("RT-KM-SEM-VINCULO")
        RelatorioCliente.objects.create(relatorio=relatorio, cliente=self.cliente, ordem=0)
        RelatorioCliente.objects.create(relatorio=relatorio, cliente=cliente_b, ordem=1)
        trecho = TrechoKm.objects.create(
            relatorio=relatorio,
            ordem=1,
            data=date(2026, 5, 2),
            origem="A",
            destino="B",
            km=Decimal("100.00"),
            valor_km=Decimal("0.00"),
        )
        TrechoRateioKM.objects.create(
            trecho=trecho,
            cliente=self.cliente,
            km_original=Decimal("100.00"),
            km_final=Decimal("100.00"),
            km_cliente=Decimal("100.00"),
            valor_km=Decimal("2.5000"),
            valor_calculado=Decimal("250.00"),
            valor_rateado=Decimal("250.00"),
            valor_final=Decimal("250.00"),
        )

        auditoria = analisar_rateio_trecho(trecho)

        self.assertEqual(auditoria["estado"], "revisao_financeira")
        self.assertEqual(auditoria["esperado"], {})

    def test_get_conferencia_sinaliza_rateio_antigo_sem_sincronizar_dados(self):
        cliente_b = Cliente.objects.create(nome="Cliente B", valor_km=Decimal("2.50"))
        relatorio, trecho = self._criar_trecho_compartilhado("100.00", [self.cliente, cliente_b])
        for rateio in trecho.rateios.all():
            rateio.km_cliente = Decimal("100.00")
            rateio.km_original = Decimal("100.00")
            rateio.km_final = Decimal("100.00")
            rateio.valor_calculado = Decimal("250.00")
            rateio.valor_final = Decimal("250.00")
            rateio.valor_rateado = Decimal("250.00")
            rateio.save()
        before = list(
            trecho.rateios.order_by("cliente_id").values_list(
                "km_cliente", "valor_calculado", "valor_final", "updated_at"
            )
        )

        response = self.client.get(
            reverse("relatorios:relatorio_detail", kwargs={"pk": relatorio.pk})
        )

        self.assertEqual(response.status_code, 200)
        self.assertContains(response, "rateio automático pendente de atualização explícita")
        self.assertEqual(
            before,
            list(
                trecho.rateios.order_by("cliente_id").values_list(
                    "km_cliente", "valor_calculado", "valor_final", "updated_at"
                )
            ),
        )

    def test_trecho_rejeitado_mantem_parcelas_referenciais_e_aprovado_zerado(self):
        cliente_b = Cliente.objects.create(nome="Cliente B", valor_km=Decimal("2.50"))
        _relatorio, trecho = self._criar_trecho_compartilhado("10.00", [self.cliente, cliente_b])
        trecho.rejeitado = True
        trecho.save(update_fields=["rejeitado"])

        from relatorios.services.trecho_km_calculo_service import (
            sincronizar_calculo_trecho,
            validar_calculos_trecho,
        )
        sincronizar_calculo_trecho(trecho)
        self.assertEqual(sum(trecho.rateios.values_list("km_cliente", flat=True), Decimal("0.00")), Decimal("10.00"))
        self.assertEqual(sum(trecho.rateios.values_list("valor_calculado", flat=True), Decimal("0.00")), Decimal("25.00"))
        self.assertEqual(sum(trecho.rateios.values_list("valor_final", flat=True), Decimal("0.00")), Decimal("0.00"))
        self.assertEqual(validar_calculos_trecho(trecho), [])

    def test_caso_referencia_relatorio_244_fecha_km_cobranca_e_reembolso(self):
        self.cliente.valor_km = Decimal("1.85")
        self.cliente.save(update_fields=["valor_km"])
        cliente_b = Cliente.objects.create(nome="Cliente B", valor_km=Decimal("1.85"))
        relatorio = self.criar_relatorio("RT-CASO-244")
        trechos = []
        for ordem in range(2):
            trecho = TrechoKm.objects.create(
                relatorio=relatorio,
                ordem=ordem,
                data=date(2026, 5, 2),
                origem="A" if ordem == 0 else "B",
                destino="B" if ordem == 0 else "A",
                km=Decimal("905.00"),
                valor_km=Decimal("0.00"),
            )
            for cliente in (self.cliente, cliente_b):
                TrechoKMCliente.objects.create(trecho=trecho, cliente=cliente)
            from relatorios.services.trecho_km_calculo_service import sincronizar_calculo_trecho
            sincronizar_calculo_trecho(trecho)
            trechos.append(trecho)

        self.assertEqual(
            sum(
                (row.km_cliente for trecho in trechos for row in trecho.rateios.all()),
                Decimal("0.00"),
            ),
            Decimal("1810.00"),
        )
        self.assertEqual(
            sum((trecho.valor_calculado_clientes for trecho in trechos), Decimal("0.00")),
            Decimal("3348.50"),
        )
        self.assertEqual(
            sum((trecho.valor_reembolso_tecnico_solicitado for trecho in trechos), Decimal("0.00")),
            Decimal("2443.50"),
        )
        parcelas_por_trecho = [
            sorted(
                trecho.rateios.values_list("valor_calculado", flat=True),
                reverse=True,
            )
            for trecho in trechos
        ]
        self.assertEqual(
            parcelas_por_trecho,
            [[Decimal("837.13"), Decimal("837.12")]] * 2,
        )

    def test_save_de_trecho_finalizado_preserva_valor_historico_persistido(self):
        _relatorio, trecho = self._criar_trecho_compartilhado(
            "100.00", [self.cliente]
        )
        trecho.valor_calculado = Decimal("777.77")
        TrechoKm.objects.filter(pk=trecho.pk).update(valor_calculado=Decimal("777.77"))
        trecho.relatorio.status = StatusRelatorio.APROVADO
        trecho.relatorio.save(update_fields=["status"])
        self.cliente.valor_km = Decimal("9.99")
        self.cliente.save(update_fields=["valor_km"])

        trecho.origem = "Origem histórica preservada"
        trecho.save(update_fields=["origem"])

        trecho.refresh_from_db()
        self.assertEqual(trecho.valor_calculado, Decimal("777.77"))

    def test_politica_automatica_reflete_reducao_no_resumo_financeiro(self):
        PoliticaValor.objects.create(
            chave="REFEICAO_CAPITAL",
            tipo_politica=PoliticaValor.TipoPolitica.REFEICAO,
            tipo_despesa=TipoDespesa.ALIMENTACAO,
            tipo_localidade="capital",
            descricao="Refeicao Capital",
            limite_valor=Decimal("80.00"),
            vigencia_inicio=date(2026, 1, 1),
            ativo=True,
        )
        tecnico_extra = Tecnico.objects.create(
            nome="Tecnico Extra",
            email="extra@example.com",
        )
        relatorio = self.criar_relatorio("RT-2026-POLITICA-RESUMO")
        relatorio.tipo_localidade = "capital"
        relatorio.save(update_fields=["tipo_localidade"])
        despesa = ItemDespesa.objects.create(
            relatorio=relatorio,
            ordem=0,
            data="2026-05-02",
            tipo=TipoDespesa.ALIMENTACAO,
            descricao="Almoco equipe",
            valor=Decimal("200.00"),
            quem_pagou="tecnico",
        )
        DespesaTecnico.objects.create(despesa=despesa, tecnico=self.tecnico)
        DespesaTecnico.objects.create(despesa=despesa, tecnico=tecnico_extra)

        aplicar_politica_valor_aprovado_inicial(despesa)
        despesa.refresh_from_db()

        self.assertEqual(despesa.valor_politica, Decimal("160.00"))
        self.assertEqual(despesa.valor_aprovado, Decimal("160.00"))
        self.assertTrue(despesa.politica_aplicada_automaticamente)
        self.assertFalse(despesa.politica_alterada_manualmente)
        self.assertEqual(relatorio.total_despesas_reembolsaveis, Decimal("160.00"))
        self.assertEqual(relatorio.valor_removido_reembolso, Decimal("40.00"))
        resumo_clientes = resumo_financeiro_por_cliente(relatorio)
        self.assertEqual(resumo_clientes["clientes"][0].total_solicitado, Decimal("200.00"))
        self.assertEqual(resumo_clientes["clientes"][0].total_aprovado, Decimal("160.00"))
        self.assertEqual(resumo_clientes["clientes"][0].diferenca_removida, Decimal("40.00"))
        self.assertTrue(resumo_clientes["clientes"][0].tem_politica_aplicada)

        despesa.valor_aprovado = Decimal("150.00")
        despesa.save(update_fields=["valor_aprovado"])
        self.assertFalse(despesa.politica_aplicada_automaticamente)
        self.assertTrue(despesa.politica_alterada_manualmente)

    def test_cobranca_cliente_menor_que_reembolso_nao_gera_valor_removido(self):
        self.cliente.valor_km = Decimal("1.00")
        self.cliente.save(update_fields=["valor_km"])
        relatorio = self.criar_relatorio("RT-2026-025")
        TrechoKm.objects.create(
            relatorio=relatorio,
            ordem=0,
            data="2026-05-02",
            origem="Curitiba",
            destino="Ponta Grossa",
            km=Decimal("100.00"),
            valor_km=Decimal("1.00"),
        )

        self.assertEqual(relatorio.valor_km_ressarcir, Decimal("135.00"))
        self.assertEqual(relatorio.valor_km_cobrar_cliente, Decimal("100.00"))
        self.assertEqual(relatorio.valor_removido_reembolso, Decimal("0.00"))

    def test_valor_km_nao_e_validado_quando_relatorio_nao_tem_trechos(self):
        self.cliente.valor_km = None
        self.cliente.save(update_fields=["valor_km"])
        relatorio = self.criar_relatorio("RT-2026-SEM-KM")
        RelatorioCliente.objects.create(
            relatorio=relatorio,
            cliente=self.cliente,
            motivo_viagem="Atendimento sem deslocamento",
        )

        self.assertEqual(clientes_relatorio_sem_valor_km(relatorio), [])

    def test_valor_km_valida_so_cliente_usado_e_reflete_atualizacao_imediata(self):
        cliente_sem_deslocamento = self.cliente
        cliente_sem_deslocamento.valor_km = None
        cliente_sem_deslocamento.save(update_fields=["valor_km"])
        cliente_do_trecho = Cliente.objects.create(
            nome="Cliente do Trecho",
            valor_km=None,
        )
        relatorio = self.criar_relatorio("RT-2026-CLIENTE-KM")
        RelatorioCliente.objects.create(
            relatorio=relatorio,
            cliente=cliente_sem_deslocamento,
            ordem=0,
            motivo_viagem="Apenas despesas",
        )
        RelatorioCliente.objects.create(
            relatorio=relatorio,
            cliente=cliente_do_trecho,
            ordem=1,
            motivo_viagem="Deslocamento",
        )
        trecho = TrechoKm.objects.create(
            relatorio=relatorio,
            ordem=0,
            data="2026-05-02",
            origem="Curitiba",
            destino="Ponta Grossa",
            km=Decimal("10.00"),
            valor_km=Decimal("1.35"),
        )
        TrechoKMCliente.objects.create(
            trecho=trecho,
            cliente=cliente_do_trecho,
        )

        pendentes = clientes_relatorio_sem_valor_km(relatorio)
        self.assertEqual([cliente.pk for cliente in pendentes], [cliente_do_trecho.pk])

        cliente_do_trecho.valor_km = Decimal("1.85")
        cliente_do_trecho.save(update_fields=["valor_km"])

        self.assertEqual(clientes_relatorio_sem_valor_km(relatorio), [])

    def test_empresa_interna_usa_valor_km_reembolso_control_sul(self):
        empresa = Cliente.objects.create(
            nome="FISCALMAX",
            razao_social="FISCALMAX",
            valor_km=Decimal("1.85"),
            ativo=True,
        )
        calculo = calcular_km_financeiro(Decimal("10.00"), empresa)

        self.assertEqual(calculo["valor_km_cliente"], Decimal("1.3500"))
        self.assertEqual(calculo["valor_cobranca_cliente"], Decimal("13.50"))

        relatorio = self.criar_relatorio("RT-2026-EMPRESA-INTERNA")
        relatorio.cliente = empresa
        relatorio.save(update_fields=["cliente"])
        RelatorioCliente.objects.create(relatorio=relatorio, cliente=empresa)
        trecho = TrechoKm.objects.create(
            relatorio=relatorio,
            ordem=0,
            data="2026-05-02",
            origem="Curitiba",
            destino="Ponta Grossa",
            km=Decimal("10.00"),
            valor_km=Decimal("1.35"),
        )
        TrechoKMCliente.objects.create(trecho=trecho, cliente=empresa)

        self.assertEqual(clientes_relatorio_sem_valor_km(relatorio), [])

    def test_nao_reembolsavel_com_empresa_interna_nao_exige_participacao_financeira(self):
        empresa = Cliente.objects.create(
            nome="CONTROLSUL",
            razao_social="CONTROLSUL",
            valor_km=None,
            ativo=True,
        )
        relatorio = self.criar_relatorio("RT-2026-NAO-REEMB-INTERNA")
        relatorio.tipo_reembolso = TipoReembolso.NAO_REEMBOLSAVEL
        relatorio.empresa_grupo = EmpresaGrupo.CONTROLSUL
        relatorio.cliente = empresa
        relatorio.save(update_fields=["tipo_reembolso", "empresa_grupo", "cliente"])
        RelatorioCliente.objects.create(relatorio=relatorio, cliente=empresa)
        ItemDespesa.objects.create(
            relatorio=relatorio,
            ordem=0,
            data="2026-05-02",
            tipo="outros",
            descricao="Despesa interna",
            valor=Decimal("100.00"),
        )

        erros = validar_integridade_financeira_relatorio(relatorio)

        self.assertNotIn(
            "Existem clientes no relatório sem participação em despesas ou deslocamentos.",
            erros,
        )

    def test_participacao_cliente_considera_rateio_financeiro_mesmo_sem_vinculo_visual(self):
        relatorio = self.criar_relatorio("RT-2026-RATEIO-PARTICIPACAO")
        RelatorioCliente.objects.create(relatorio=relatorio, cliente=self.cliente)
        trecho = TrechoKm.objects.create(
            relatorio=relatorio,
            ordem=0,
            data="2026-05-02",
            origem="Curitiba",
            destino="Ponta Grossa",
            km=Decimal("10.00"),
            valor_km=Decimal("1.35"),
        )
        TrechoRateioKM.objects.create(
            trecho=trecho,
            cliente=self.cliente,
            km_original=Decimal("10.00"),
            km_final=Decimal("10.00"),
            valor_rateado=Decimal("18.50"),
            km_cliente=Decimal("10.00"),
            valor_km=Decimal("1.8500"),
            valor_calculado=Decimal("18.50"),
            valor_final=Decimal("18.50"),
        )

        erros = validar_integridade_financeira_relatorio(relatorio)

        self.assertNotIn(
            "Existem clientes no relatório sem participação em despesas ou deslocamentos.",
            erros,
        )

    def test_cliente_sem_qualquer_participacao_continua_bloqueado(self):
        cliente_com_movimento = Cliente.objects.create(
            nome="Cliente Com Movimento",
            valor_km=Decimal("1.85"),
        )
        relatorio = self.criar_relatorio("RT-2026-SEM-PARTICIPACAO")
        RelatorioCliente.objects.create(relatorio=relatorio, cliente=self.cliente, ordem=0)
        RelatorioCliente.objects.create(relatorio=relatorio, cliente=cliente_com_movimento, ordem=1)
        despesa = ItemDespesa.objects.create(
            relatorio=relatorio,
            ordem=0,
            data="2026-05-02",
            tipo="outros",
            descricao="Despesa de outro cliente",
            valor=Decimal("100.00"),
        )
        despesa.clientes_vinculados.create(cliente=cliente_com_movimento)

        erros = validar_integridade_financeira_relatorio(relatorio)

        self.assertIn(
            "Existem clientes no relatório sem participação em despesas ou deslocamentos.",
            erros,
        )

    def test_resumo_financeiro_somente_km_reembolsa_tecnico_a_um_e_trinta_e_cinco(self):
        self.cliente.valor_km = Decimal("1.85")
        self.cliente.save(update_fields=["valor_km"])
        relatorio = self.criar_relatorio("RT-2026-026")
        relatorio.valor_adiantamento = Decimal("0.00")
        relatorio.save(update_fields=["valor_adiantamento"])
        TrechoKm.objects.create(
            relatorio=relatorio,
            ordem=0,
            data="2026-05-02",
            origem="Origem 1",
            destino="Destino 1",
            km=Decimal("26.81"),
            valor_km=Decimal("1.85"),
        )
        TrechoKm.objects.create(
            relatorio=relatorio,
            ordem=1,
            data="2026-05-02",
            origem="Origem 2",
            destino="Destino 2",
            km=Decimal("26.04"),
            valor_km=Decimal("1.85"),
        )

        self.assertEqual(relatorio.total_km_percorrido, Decimal("52.85"))
        self.assertEqual(relatorio.valor_km_ressarcir, Decimal("71.35"))
        self.assertEqual(relatorio.valor_km_cobrar_cliente, Decimal("97.77"))
        self.assertEqual(relatorio.valor_removido_reembolso, Decimal("0.00"))
        self.assertEqual(relatorio.total_a_reembolsar, Decimal("71.35"))

    def test_financeiro_rejeita_trecho_km_individual(self):
        self.client.force_login(self.usuario_financeiro)
        relatorio = self.criar_relatorio("RT-2026-021")
        relatorio.status = StatusRelatorio.CONFERENCIA
        relatorio.save(update_fields=["status"])
        trecho = TrechoKm.objects.create(
            relatorio=relatorio,
            ordem=0,
            data="2026-05-02",
            origem="Curitiba",
            destino="Ponta Grossa",
            km=Decimal("100.0"),
            valor_km=Decimal("2.50"),
        )

        response = self.client.post(
            reverse(
                "relatorios:relatorio_item_financeiro",
                kwargs={
                    "pk": relatorio.pk,
                    "tipo": "trecho",
                    "item_pk": trecho.pk,
                    "acao": "rejeitar",
                },
            ),
            {"motivo_rejeicao": "Deslocamento duplicado."},
        )

        self.assertRedirects(
            response,
            reverse("relatorios:relatorio_detail", kwargs={"pk": relatorio.pk}),
        )
        trecho.refresh_from_db()
        self.assertEqual(trecho.status_financeiro, StatusFinanceiroItem.REJEITADO)
        self.assertEqual(trecho.motivo_recusa, "Deslocamento duplicado.")
        self.assertTrue(trecho.rejeitado)
        self.assertEqual(trecho.motivo_rejeicao, "Deslocamento duplicado.")
        self.assertEqual(trecho.rejeitado_por, self.usuario_financeiro)
        self.assertIsNotNone(trecho.rejeitado_em)
        historico_rejeicao = HistoricoRelatorio.objects.get(
            relatorio=relatorio,
            tipo_evento=TipoEventoHistorico.ITEM_REJEITADO,
        )
        self.assertEqual(historico_rejeicao.dados_json["tipo_item"], "trecho")
        self.assertEqual(
            historico_rejeicao.dados_json["motivo"], "Deslocamento duplicado."
        )

    def test_usuario_comum_sem_grupo_financeiro_nao_rejeita_item(self):
        usuario_comum = get_user_model().objects.create_user(
            username="tecnico-item",
            password="senha-teste",
            email=self.tecnico.email,
        )
        _marcar_cadastro_usuario_completo(usuario_comum)
        usuario_comum.groups.add(self.grupo_tecnico)
        self.client.force_login(usuario_comum)
        relatorio = self.criar_relatorio("RT-2026-022")
        relatorio.status = StatusRelatorio.CONFERENCIA
        relatorio.criado_por = usuario_comum
        relatorio.save(update_fields=["status", "criado_por"])
        despesa = ItemDespesa.objects.create(
            relatorio=relatorio,
            ordem=0,
            data="2026-05-02",
            tipo="alimentacao",
            descricao="Almoco",
            valor=Decimal("50.00"),
            quem_pagou="tecnico",
        )

        response = self.client.post(
            reverse(
                "relatorios:relatorio_item_financeiro",
                kwargs={
                    "pk": relatorio.pk,
                    "tipo": "despesa",
                    "item_pk": despesa.pk,
                    "acao": "rejeitar",
                },
            ),
            {"motivo_rejeicao": "Tentativa indevida."},
        )

        self.assertRedirects(
            response,
            reverse("relatorios:relatorio_detail", kwargs={"pk": relatorio.pk}),
        )
        despesa.refresh_from_db()
        self.assertEqual(despesa.status_financeiro, StatusFinanceiroItem.APROVADO)
        self.assertEqual(despesa.motivo_recusa, "")
        self.assertFalse(despesa.rejeitado)
        self.assertEqual(despesa.motivo_rejeicao, "")
        self.assertIsNone(despesa.rejeitado_por)

    def test_relatorio_aprovado_bloqueia_edicao_e_status(self):
        self.client.force_login(self.usuario_financeiro)
        relatorio = self.criar_relatorio("RT-2026-007")
        relatorio.status = StatusRelatorio.APROVADO
        relatorio.save(update_fields=["status"])

        response_get = self.client.get(
            reverse("relatorios:relatorio_update", kwargs={"pk": relatorio.pk})
        )
        self.assertRedirects(
            response_get,
            reverse("relatorios:relatorio_detail", kwargs={"pk": relatorio.pk}),
        )

        response_status = self.client.post(
            reverse(
                "relatorios:relatorio_status",
                kwargs={"pk": relatorio.pk, "status": StatusRelatorio.REJEITADO},
            )
        )
        self.assertRedirects(
            response_status,
            reverse("relatorios:relatorio_detail", kwargs={"pk": relatorio.pk}),
        )
        relatorio.refresh_from_db()
        self.assertEqual(relatorio.status, StatusRelatorio.APROVADO)

    def test_pdf_reembolso_usa_valores_aprovados_e_omite_zerados(self):
        class FakeCSS:
            def __init__(self, filename):
                self.filename = filename

        class FakeHTML:
            rendered_html = ""

            def __init__(self, string, base_url, encoding=None):
                FakeHTML.rendered_html = string
                self.base_url = base_url

            def write_pdf(self, stylesheets):
                self.stylesheets = stylesheets
                return b"%PDF-FAKE"

        relatorio = self.criar_relatorio("RT-2026-014")
        relatorio.status = StatusRelatorio.APROVADO
        relatorio.save(update_fields=["status"])
        ItemDespesa.objects.create(
            relatorio=relatorio,
            ordem=0,
            data="2026-05-02",
            tipo="alimentacao",
            descricao="Despesa aprovada parcial",
            valor=Decimal("50.00"),
            valor_aprovado=Decimal("10.00"),
            quem_pagou="tecnico",
        )
        ItemDespesa.objects.create(
            relatorio=relatorio,
            ordem=1,
            data="2026-05-02",
            tipo="alimentacao",
            descricao="Despesa zerada",
            valor=Decimal("30.00"),
            valor_aprovado=Decimal("0.00"),
            quem_pagou="tecnico",
        )
        TrechoKm.objects.create(
            relatorio=relatorio,
            ordem=0,
            data="2026-05-02",
            origem="Curitiba",
            destino="Ponta Grossa",
            km=Decimal("100.0"),
            valor_km=Decimal("2.50"),
            valor_km_aprovado=Decimal("2.00"),
        )

        fake_weasyprint = SimpleNamespace(HTML=FakeHTML, CSS=FakeCSS)
        with patch.dict(sys.modules, {"weasyprint": fake_weasyprint}):
            response = self.client.get(
                reverse("relatorios:relatorio_reembolso_pdf", kwargs={"pk": relatorio.pk})
            )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response["Content-Type"], "application/pdf")
        self.assertIn("inline", response["Content-Disposition"])
        self.assertEqual(response.content, b"%PDF-FAKE")
        self.assertIn("CONTROLSUL GESTÃO EMPRESARIAL", FakeHTML.rendered_html)
        self.assertIn("RELATÓRIO DE REEMBOLSO", FakeHTML.rendered_html)
        self.assertIn("Despesa aprovada parcial", FakeHTML.rendered_html)
        self.assertIn("10,00", FakeHTML.rendered_html)
        self.assertIn("Deslocamento", FakeHTML.rendered_html)
        self.assertIn("200,00", FakeHTML.rendered_html)
        self.assertIn("210,00", FakeHTML.rendered_html)
        self.assertNotIn("Despesa zerada", FakeHTML.rendered_html)
        self.assertNotIn("50,00", FakeHTML.rendered_html)

    def test_pdf_reembolso_exige_relatorio_aprovado(self):
        relatorio = self.criar_relatorio("RT-2026-015")
        relatorio.status = StatusRelatorio.CONFERENCIA
        relatorio.save(update_fields=["status"])

        response = self.client.get(
            reverse("relatorios:relatorio_reembolso_pdf", kwargs={"pk": relatorio.pk})
        )

        self.assertRedirects(
            response,
            reverse("relatorios:relatorio_detail", kwargs={"pk": relatorio.pk}),
        )

    def test_pdf_interno_renderiza_dados_financeiros_reais(self):
        class FakeCSS:
            def __init__(self, filename):
                self.filename = filename

        class FakeHTML:
            rendered_html = ""

            def __init__(self, string, base_url, encoding=None):
                FakeHTML.rendered_html = string
                self.base_url = base_url

            def write_pdf(self, stylesheets):
                self.stylesheets = stylesheets
                return b"%PDF-INTERNO-FAKE"

        self.client.force_login(self.usuario_financeiro)
        relatorio = self.criar_relatorio("RT-2026-016")
        relatorio.status = StatusRelatorio.APROVADO
        relatorio.motivo_rejeicao = "Ajuste solicitado para conferência interna."
        relatorio.km_excedente_interno = Decimal("3.00")
        relatorio.observacao_km_excedente = "Deslocamento interno para atendimento."
        relatorio.save(update_fields=["status", "motivo_rejeicao", "km_excedente_interno", "observacao_km_excedente"])
        ItemDespesa.objects.create(
            relatorio=relatorio,
            ordem=0,
            data="2026-05-02",
            tipo="alimentacao",
            descricao="Almoço com valor ajustado",
            valor=Decimal("80.00"),
            valor_aprovado=Decimal("50.00"),
            quem_pagou="tecnico",
        )
        ItemDespesa.objects.create(
            relatorio=relatorio,
            ordem=1,
            data="2026-05-02",
            tipo="pedagio",
            descricao="Pedágio sem comprovante",
            valor=Decimal("20.00"),
            rejeitado=True,
            motivo_rejeicao="Comprovante ausente.",
            quem_pagou="tecnico",
        )
        TrechoKm.objects.create(
            relatorio=relatorio,
            ordem=0,
            data="2026-05-02",
            origem="Curitiba",
            destino="Ponta Grossa",
            km=Decimal("100.0"),
            valor_km=Decimal("2.50"),
            valor_km_aprovado=Decimal("2.00"),
        )
        HistoricoRelatorio.objects.create(
            relatorio=relatorio,
            usuario=self.usuario_financeiro,
            acao="Relatório enviado para conferência",
            descricao="Registro usado no PDF interno.",
        )

        fake_weasyprint = SimpleNamespace(HTML=FakeHTML, CSS=FakeCSS)
        with patch.dict(sys.modules, {"weasyprint": fake_weasyprint}):
            response = self.client.get(
                reverse("relatorios:relatorio_pdf_interno", kwargs={"pk": relatorio.pk})
            )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response["Content-Type"], "application/pdf")
        self.assertIn("inline", response["Content-Disposition"])
        self.assertEqual(response.content, b"%PDF-INTERNO-FAKE")
        self.assertIn("Relatório de Despesa de Viagem", FakeHTML.rendered_html)
        self.assertIn("Resumo contábil", FakeHTML.rendered_html)
        self.assertIn("Beneficiário do reembolso", FakeHTML.rendered_html)
        self.assertIn("Técnicos participantes", FakeHTML.rendered_html)
        self.assertIn("Almoço com valor ajustado", FakeHTML.rendered_html)
        self.assertIn("Pedágio sem comprovante", FakeHTML.rendered_html)
        self.assertIn("REJEITADO", FakeHTML.rendered_html)
        self.assertIn("AJUSTADO", FakeHTML.rendered_html)
        self.assertIn("Deslocamento interno para atendimento.", FakeHTML.rendered_html)
        self.assertIn("KM total percorrido", FakeHTML.rendered_html)
        self.assertIn("Comprovante ausente.", FakeHTML.rendered_html)
        self.assertIn("CONTROLSUL GESTÃO EMPRESARIAL", FakeHTML.rendered_html)

    def test_pdf_interno_nao_disponivel_em_conferencia(self):
        relatorio = self.criar_relatorio("RT-2026-PDF-CONFERENCIA")
        relatorio.status = StatusRelatorio.CONFERENCIA
        relatorio.save(update_fields=["status"])
        resposta = self.client.get(reverse("relatorios:relatorio_pdf_interno", kwargs={"pk": relatorio.pk}))
        self.assertRedirects(resposta, reverse("relatorios:relatorio_detail", kwargs={"pk": relatorio.pk}))


class EmailServiceTests(TestCase):
    @override_settings(FINANCEIRO_EMAIL="financeiro-central@controlsul.com.br")
    def test_destinatarios_financeiro_usam_email_central(self):
        usuario = get_user_model().objects.create_user(
            username="financeiro.pessoal",
            email="financeiro.pessoal@controlsul.com.br",
            password="x",
        )
        grupo, _ = Group.objects.get_or_create(name=GRUPO_FINANCEIRO)
        usuario.groups.add(grupo)

        from relatorios.services.email_service import get_financeiro_recipients

        self.assertEqual(get_financeiro_recipients(), ["financeiro-central@controlsul.com.br"])

    @override_settings(
        EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend",
        DEFAULT_FROM_EMAIL="sistema@controlsul.com.br",
    )
    def test_envio_base_registra_email_log_enviado(self):
        from relatorios.services.email_service import enviar_email_base

        enviados = enviar_email_base(
            "Assunto teste",
            "Corpo teste",
            ["destino@controlsul.com.br"],
            tipo_email="teste_unitario",
        )

        self.assertEqual(enviados, 1)
        log = EmailLog.objects.get(tipo="teste_unitario")
        self.assertEqual(log.status, "enviado")
        self.assertEqual(log.tentativas, 1)
        self.assertEqual(log.destinatarios, ["destino@controlsul.com.br"])


class IdentidadeAdPreparacaoTests(TestCase):
    @override_settings(
        AD_GROUP_MAPPING={
            "CN=ERP-Financeiro,OU=Grupos,DC=empresa,DC=local": "Financeiro",
            "ERP-Tecnicos": "Tecnico",
        }
    )
    def test_mapeia_grupos_ad_por_dn_e_nome_simples(self):
        grupos = mapear_grupos_ad_para_django(
            [
                "CN=ERP-Financeiro,OU=Grupos,DC=empresa,DC=local",
                "ERP-Tecnicos",
                "Grupo sem mapeamento",
            ]
        )

        self.assertEqual(grupos, ["Financeiro", "Tecnico"])

    def test_validacao_aponta_grupo_django_invalido_no_mapeamento(self):
        resultado = validar_mapeamento_grupos_ad(
            {
                "ERP-Financeiro": "Financeiro",
                "ERP-Inexistente": "Grupo que nao existe",
            }
        )

        self.assertFalse(resultado["valido"])
        self.assertEqual(resultado["grupos_invalidos"], ["Grupo que nao existe"])

    def test_sincronizacao_usuario_externo_atualiza_dados_e_grupos_erp(self):
        usuario = get_user_model().objects.create_user(
            username="usuario.ad",
            password="senha-local",
            email="antigo@empresa.local",
        )
        grupo_antigo, _ = Group.objects.get_or_create(name="Tecnico")
        grupo_preservado = Group.objects.create(name="Grupo externo preservado")
        usuario.groups.add(grupo_antigo, grupo_preservado)

        resultado = sincronizar_usuario_externo(
            UsuarioExternoSnapshot(
                username="usuario.ad",
                email="usuario@empresa.local",
                first_name="Usuario",
                last_name="AD",
                grupos_ad=("ERP-Financeiro",),
            ),
            mapeamento_grupos={"ERP-Financeiro": "Financeiro"},
        )

        usuario.refresh_from_db()
        grupos = set(usuario.groups.values_list("name", flat=True))
        self.assertTrue(resultado.atualizado)
        self.assertEqual(resultado.grupos_adicionados, ("Financeiro",))
        self.assertEqual(resultado.grupos_removidos, ("Tecnico",))
        self.assertEqual(usuario.email, "usuario@empresa.local")
        self.assertEqual(usuario.first_name, "Usuario")
        self.assertEqual(usuario.last_name, "AD")
        self.assertIn("Financeiro", grupos)
        self.assertNotIn("Tecnico", grupos)
        self.assertIn("Grupo externo preservado", grupos)

    def test_sincronizacao_dry_run_nao_altera_usuario(self):
        usuario = get_user_model().objects.create_user(
            username="dryrun",
            password="senha-local",
            email="original@empresa.local",
        )

        resultado = sincronizar_usuario_externo(
            UsuarioExternoSnapshot(
                username="dryrun",
                email="novo@empresa.local",
                grupos_ad=("ERP-Financeiro",),
            ),
            mapeamento_grupos={"ERP-Financeiro": "Financeiro"},
            dry_run=True,
        )

        usuario.refresh_from_db()
        self.assertTrue(resultado.dry_run)
        self.assertTrue(resultado.atualizado)
        self.assertEqual(usuario.email, "original@empresa.local")
        self.assertFalse(usuario.groups.filter(name="Financeiro").exists())

    def test_normaliza_username_ad_windows_e_upn(self):
        self.assertEqual(normalizar_username_ad("EMPRESA\\Gabriel.Oliveira"), "gabriel.oliveira")
        self.assertEqual(normalizar_username_ad("Gabriel.Oliveira@empresa.local"), "gabriel.oliveira")

    def test_snapshot_ldap_usa_atributos_padrao_do_ad(self):
        snapshot = construir_snapshot_ldap(
            "EMPRESA\\usuario",
            {
                "sAMAccountName": [b"usuario"],
                "mail": [b"usuario@empresa.local"],
                "givenName": [b"Usuario"],
                "sn": [b"Teste"],
                "distinguishedName": [b"CN=Usuario Teste,OU=Users,DC=empresa,DC=local"],
            },
            grupos_ad=("CN=ERP-Financeiro,OU=Grupos,DC=empresa,DC=local",),
        )

        self.assertEqual(snapshot.username, "usuario")
        self.assertEqual(snapshot.email, "usuario@empresa.local")
        self.assertEqual(snapshot.first_name, "Usuario")
        self.assertEqual(snapshot.last_name, "Teste")
        self.assertEqual(
            snapshot.grupos_ad,
            ("CN=ERP-Financeiro,OU=Grupos,DC=empresa,DC=local",),
        )

    @override_settings(LDAP_AUTH_ENABLED=False)
    def test_backend_ldap_desligado_nao_interfere_no_login_local(self):
        backend = ActiveDirectoryBackend()

        self.assertIsNone(
            backend.authenticate(None, username="usuario", password="senha")
        )

    def test_sincronizacao_ldap_marca_senha_local_como_inutilizavel(self):
        usuario = get_user_model().objects.create_user(
            username="usuario.ldap",
            password="senha-local",
        )
        self.assertTrue(usuario.has_usable_password())

        resultado = sincronizar_usuario_externo(
            UsuarioExternoSnapshot(
                username="usuario.ldap",
                grupos_ad=("ERP-Financeiro",),
            ),
            mapeamento_grupos={"ERP-Financeiro": "Financeiro"},
            marcar_senha_inutilizavel=True,
        )

        usuario.refresh_from_db()
        self.assertFalse(usuario.has_usable_password())
        self.assertTrue(usuario.groups.filter(name="Financeiro").exists())
        self.assertTrue(resultado.usuario_local_migrado)

    def test_backend_bloqueia_fallback_local_quando_usuario_existe_no_ad(self):
        backend = ActiveDirectoryBackend()

        with (
            override_settings(LDAP_AUTH_ENABLED=True),
            patch.object(backend, "_usuario_existe_no_ad", return_value=True),
            patch.object(backend, "_autenticar_em_dcs", return_value=None),
        ):
            with self.assertRaises(PermissionDenied):
                backend.authenticate(None, username="usuario.ad", password="senha-errada")


class IdentidadeAdUtilitariosTests(SimpleTestCase):
    def test_detecta_conta_ad_desativada_bloqueada_e_expirada(self):
        attrs = {
            "userAccountControl": [b"514"],
            "lockoutTime": [b"123456"],
            "accountExpires": [b"1"],
        }

        self.assertTrue(conta_ad_desativada(attrs))
        self.assertTrue(conta_ad_bloqueada(attrs))
        self.assertTrue(conta_ad_expirada(attrs))
        self.assertFalse(usuario_ad_ativo(attrs))

    def test_conta_ad_sem_flags_especiais_fica_ativa(self):
        attrs = {
            "userAccountControl": [b"512"],
            "lockoutTime": [b"0"],
            "accountExpires": [b"0"],
        }

        self.assertFalse(conta_ad_desativada(attrs))
        self.assertFalse(conta_ad_bloqueada(attrs))
        self.assertFalse(conta_ad_expirada(attrs))
        self.assertTrue(usuario_ad_ativo(attrs))

    def test_extrai_domain_users_quando_grupo_primario_do_ad(self):
        grupos = extrair_grupos_ad(attrs={"primaryGroupID": [b"513"]})

        self.assertIn("Domain Users", grupos)

    @override_settings(LDAP_SERVER_URIS=["ldap://dc01", "ldap://dc02"])
    def test_backend_usa_lista_de_dcs_configurada(self):
        from relatorios.services.identidade import ldap_backend

        self.assertEqual(ldap_backend._ldap_server_uris(), ["ldap://dc01", "ldap://dc02"])


@override_settings(
    PERMISSOES_CENTRAL_ENABLED=True,
    PERMISSOES_CENTRAL_PILOT_USERS=[],
    ERP_FULL_ACCESS_USERS=["CONTROL\\gabriel.oliveira", "gabriel.postgres"],
    ERP_LOCAL_CONTINGENCY_USERS=["gabriel.postgres"],
    EXTRA_ADMIN_USERS=[],
    LDAP_AUTH_ENABLED=False,
)
class PermissoesEtapa07E4VisibilidadeContingenciaTests(_RelatorioVisibilidadeMixin, TestCase):
    def setUp(self):
        self.User = get_user_model()
        self.full_principal = self.User.objects.create_user(username="CONTROL\\gabriel.oliveira")
        self.full_contingencia = self.User.objects.create_user(
            username="gabriel.postgres",
            password="local-secret",
        )
        self.owner = self.User.objects.create_user(username="owner.07e4")
        self.participante = self.User.objects.create_user(username="participante.07e4")
        self.beneficiario = self.User.objects.create_user(username="beneficiario.07e4")
        self.sem_vinculo = self.User.objects.create_user(username="sem.vinculo.07e4")
        for user in (
            self.full_principal,
            self.full_contingencia,
            self.owner,
            self.participante,
            self.beneficiario,
            self.sem_vinculo,
        ):
            _marcar_cadastro_usuario_completo(user)
        self.cliente = Cliente.objects.create(nome="Cliente 07E4", cidade="Cascavel", uf="PR")
        self.tecnico = Tecnico.objects.create(
            nome="Técnico responsável 07E4",
            email="responsavel.07e4@example.com",
            ad_username="responsavel.07e4",
        )
        self.tecnico_participante = Tecnico.objects.create(
            nome="Técnico participante 07E4",
            email="participante.07e4@example.com",
            ad_username=self.participante.username,
        )
        self.tecnico_beneficiario = Tecnico.objects.create(
            nome="Técnico beneficiário 07E4",
            email="beneficiario.07e4@example.com",
            ad_username=self.beneficiario.username,
        )
        self.relatorio = self.criar_relatorio_visibilidade(99741, self.owner, self.tecnico)
        RelatorioTecnicoEquipe.objects.create(
            relatorio=self.relatorio,
            tecnico=self.tecnico_participante,
        )
        self.relatorio.tecnico_reembolso = self.tecnico_beneficiario
        self.relatorio.save(update_fields=["tecnico_reembolso"])
        self.relatorio_aprovado = self.criar_relatorio_visibilidade(
            99742,
            self.owner,
            self.tecnico,
            status=StatusRelatorio.APROVADO,
        )
        RelatorioTecnicoEquipe.objects.create(
            relatorio=self.relatorio_aprovado,
            tecnico=self.tecnico_participante,
        )
        self.relatorio_aprovado.tecnico_reembolso = self.tecnico_beneficiario
        self.relatorio_aprovado.save(update_fields=["tecnico_reembolso"])

    def _grant(self, user, code, state=EstadoPermissaoUsuario.PERMITIR):
        definir_override_permissao(user, code, state, alterado_por=self.full_principal)

    def test_criador_participante_e_beneficiario_consultam_sem_trocar_propriedade(self):
        for user in (self.owner, self.participante, self.beneficiario):
            self._grant(user, CodigoPermissao.RELATORIOS_VISUALIZAR)
            self._grant(user, CodigoPermissao.RELATORIOS_EDITAR)
        self._grant(self.sem_vinculo, CodigoPermissao.RELATORIOS_VISUALIZAR)

        self.assertEqual(self.relatorio.criado_por_id, self.owner.pk)
        for user in (self.owner, self.participante, self.beneficiario):
            with self.subTest(user=user.username):
                self.assertTrue(usuario_pode_visualizar_relatorio(user, self.relatorio))
                self.assertIn(
                    self.relatorio.pk,
                    queryset_relatorios_visiveis(user, RelatorioTecnico.objects.all()).values_list("pk", flat=True),
                )
        self.assertFalse(usuario_pode_visualizar_relatorio(self.sem_vinculo, self.relatorio))
        self.assertFalse(
            queryset_relatorios_visiveis(
                self.sem_vinculo,
                RelatorioTecnico.objects.filter(pk=self.relatorio.pk),
            ).exists()
        )

    def test_responsavel_e_participante_de_despesa_usam_vinculo_canonico(self):
        responsavel = self.User.objects.create_user(username="responsavel.07e4")
        participante_despesa = self.User.objects.create_user(username="despesa.07e4")
        _marcar_cadastro_usuario_completo(responsavel)
        _marcar_cadastro_usuario_completo(participante_despesa)
        tecnico_despesa = Tecnico.objects.create(
            nome="Técnico da despesa 07E4",
            email="despesa.07e4@example.com",
            ad_username=participante_despesa.username,
        )
        despesa = ItemDespesa.objects.create(
            relatorio=self.relatorio,
            tipo=TipoDespesa.ALIMENTACAO,
            descricao="Refeição de teste 07E4",
            valor=Decimal("25.00"),
        )
        DespesaTecnico.objects.create(despesa=despesa, tecnico=tecnico_despesa)

        for user in (responsavel, participante_despesa):
            self._grant(user, CodigoPermissao.RELATORIOS_VISUALIZAR)
            with self.subTest(username=user.username):
                self.assertTrue(usuario_pode_visualizar_relatorio(user, self.relatorio))
                self.assertIn(
                    self.relatorio.pk,
                    queryset_relatorios_visiveis(
                        user,
                        RelatorioTecnico.objects.filter(pk=self.relatorio.pk),
                    ).values_list("pk", flat=True),
                )
                self.assertFalse(usuario_pode_editar_relatorio(user, self.relatorio))

    def test_participante_e_beneficiario_nao_recebem_edicao_ou_duplicacao_alheia(self):
        for user in (self.participante, self.beneficiario):
            self._grant(user, CodigoPermissao.RELATORIOS_VISUALIZAR)
            self._grant(user, CodigoPermissao.RELATORIOS_EDITAR)
            self._grant(user, CodigoPermissao.RELATORIOS_DUPLICAR)
            self._grant(user, CodigoPermissao.RELATORIOS_PDF_CLIENTE)
            self.assertTrue(usuario_pode_visualizar_relatorio(user, self.relatorio))
            self.assertFalse(usuario_pode_editar_relatorio(user, self.relatorio))
            self.assertFalse(usuario_pode_duplicar_relatorio(user, self.relatorio))
            self.assertFalse(usuario_pode_gerar_pdf_cliente(user, self.relatorio_aprovado))
            self._grant(user, CodigoPermissao.FINANCEIRO_ACESSAR)
            self.assertFalse(usuario_pode_alterar_valores_financeiros(user, self.relatorio))

    def test_identidade_ambigua_por_case_nao_herda_vinculo_tecnico(self):
        self._grant(self.participante, CodigoPermissao.RELATORIOS_VISUALIZAR)
        self.User.objects.create_user(username="PARTICIPANTE.07E4")
        self.assertFalse(usuario_pode_visualizar_relatorio(self.participante, self.relatorio))
        self.assertFalse(
            queryset_relatorios_visiveis(
                self.participante,
                RelatorioTecnico.objects.filter(pk=self.relatorio.pk),
            ).exists()
        )

    def test_detalhe_por_url_usa_vinculo_e_nao_concede_acesso_a_intruso(self):
        self._grant(self.participante, CodigoPermissao.ERP_ACESSAR)
        self._grant(self.participante, CodigoPermissao.RELATORIOS_VISUALIZAR)
        self._grant(self.sem_vinculo, CodigoPermissao.ERP_ACESSAR)
        self._grant(self.sem_vinculo, CodigoPermissao.RELATORIOS_VISUALIZAR)
        self.client.force_login(self.participante)
        self.assertEqual(
            self.client.get(reverse("relatorios:relatorio_detail", args=[self.relatorio.pk])).status_code,
            200,
        )
        self._grant(self.participante, CodigoPermissao.RELATORIOS_PDF_CLIENTE)
        self._grant(self.beneficiario, CodigoPermissao.ERP_ACESSAR)
        self._grant(self.beneficiario, CodigoPermissao.RELATORIOS_VISUALIZAR)
        self.client.force_login(self.beneficiario)
        self.assertEqual(
            self.client.get(reverse("relatorios:relatorio_consulta", args=[self.relatorio_aprovado.pk])).status_code,
            200,
        )
        self.assertEqual(
            self.client.get(
                reverse("relatorios:relatorio_clientes_pdf", args=[self.relatorio_aprovado.pk])
            ).status_code,
            403,
        )
        self.client.force_login(self.sem_vinculo)
        self.assertEqual(
            self.client.get(reverse("relatorios:relatorio_detail", args=[self.relatorio.pk])).status_code,
            404,
        )

    def test_vinculo_de_leitura_nao_expoe_dados_financeiros_nas_telas(self):
        self._grant(self.participante, CodigoPermissao.ERP_ACESSAR)
        self._grant(self.participante, CodigoPermissao.RELATORIOS_VISUALIZAR)
        self.client.force_login(self.participante)

        detalhe = self.client.get(
            reverse("relatorios:relatorio_detail", args=[self.relatorio.pk])
        )
        self.assertEqual(detalhe.status_code, 200)
        self.assertFalse(detalhe.context["exibir_dados_financeiros"])
        self.assertNotContains(detalhe, "Resumo Financeiro")
        self.assertNotContains(detalhe, "Técnico reembolsado")
        self.assertNotContains(detalhe, "Valor Aprovado")

        consulta = self.client.get(
            reverse("relatorios:relatorio_consulta", args=[self.relatorio_aprovado.pk])
        )
        self.assertEqual(consulta.status_code, 200)
        self.assertFalse(consulta.context["exibir_dados_financeiros"])
        self.assertNotContains(consulta, "Beneficiário do reembolso")
        self.assertNotContains(consulta, "Despesas originais e rateio")
        self.assertNotContains(consulta, "Resultado final consolidado por cliente")
        self.assertNotContains(consulta, "R$")

    def test_criador_e_beneficiario_veem_financeiro_do_relatorio_sem_ganhar_edicao_financeira(self):
        self._grant(self.owner, CodigoPermissao.ERP_ACESSAR)
        self._grant(self.owner, CodigoPermissao.RELATORIOS_VISUALIZAR)
        self._grant(self.beneficiario, CodigoPermissao.ERP_ACESSAR)
        self._grant(self.beneficiario, CodigoPermissao.RELATORIOS_VISUALIZAR)

        for user, report in (
            (self.owner, self.relatorio),
            (self.beneficiario, self.relatorio_aprovado),
        ):
            with self.subTest(username=user.username, report=report.pk):
                self.client.force_login(user)
                url = (
                    reverse("relatorios:relatorio_consulta", args=[report.pk])
                    if report.status == StatusRelatorio.APROVADO
                    else reverse("relatorios:relatorio_detail", args=[report.pk])
                )
                response = self.client.get(
                    url
                )
                self.assertEqual(response.status_code, 200)
                self.assertTrue(response.context["exibir_dados_financeiros"])
                self.assertFalse(usuario_pode_alterar_valores_financeiros(user, report))
                self.assertFalse(usuario_pode_alterar_itens_financeiros(user, report))
                self.assertFalse(usuario_pode_alterar_rateios_financeiros(user, report))

        self.client.force_login(self.beneficiario)
        consulta = self.client.get(
            reverse("relatorios:relatorio_consulta", args=[self.relatorio_aprovado.pk])
        )
        self.assertEqual(consulta.status_code, 200)
        self.assertTrue(consulta.context["exibir_dados_financeiros"])

    def test_joao_ro_tem_leitura_global_financeira_sem_exportacao_ou_mutacao(self):
        joao = self.User.objects.create_user(username="joao.martins")
        _marcar_cadastro_usuario_completo(joao)
        self._grant(joao, CodigoPermissao.ERP_SOMENTE_LEITURA_GLOBAL)
        self._grant(joao, CodigoPermissao.RELATORIOS_PDF_CLIENTE, EstadoPermissaoUsuario.NEGAR)
        self._grant(joao, CodigoPermissao.RELATORIOS_PDF_INTERNO, EstadoPermissaoUsuario.NEGAR)

        status_extra = (
            StatusRelatorio.AJUSTE,
            StatusRelatorio.CONFERENCIA,
            StatusRelatorio.REJEITADO,
        )
        relatorios = [self.relatorio, self.relatorio_aprovado]
        relatorios.extend(
            self.criar_relatorio_visibilidade(99743 + index, self.owner, self.tecnico, status=status)
            for index, status in enumerate(status_extra)
        )
        for relatorio in relatorios:
            self.assertTrue(usuario_pode_visualizar_relatorio(joao, relatorio))
            self.assertIn(
                relatorio.pk,
                queryset_relatorios_visiveis(joao, RelatorioTecnico.objects.all()).values_list("pk", flat=True),
            )
        self.assertTrue(usuario_tem_permissao_central(joao, CodigoPermissao.DASHBOARD_GLOBAL))
        self.assertTrue(usuario_tem_permissao_central(joao, CodigoPermissao.FINANCEIRO_ACESSAR))
        self.assertFalse(usuario_tem_permissao_central(joao, CodigoPermissao.RELATORIOS_CRIAR))
        self.assertFalse(usuario_pode_editar_relatorio(joao, self.relatorio))
        self.assertFalse(usuario_pode_gerar_pdf_cliente(joao, self.relatorio_aprovado))
        self.assertFalse(
            usuario_pode_gerar_pdf_interno(joao, self.relatorio_aprovado)
        )
        self.client.force_login(joao)
        dashboard = self.client.get(reverse("relatorios:dashboard_dados"))
        self.assertEqual(dashboard.status_code, 200)
        self.assertEqual(dashboard.json()["escopo"], "global")
        self.assertTrue(dashboard.json()["financeiro_disponivel"])
        self.assertEqual(
            self.client.post(reverse("relatorios:relatorio_autosave"), {}).status_code,
            403,
        )

    def test_as_duas_identidades_full_access_nao_entram_na_replicacao(self):
        from relatorios.services.usuarios_permissoes_service import usuarios_disponiveis_replicacao

        linhas = usuarios_disponiveis_replicacao(self.owner, self.full_principal)
        logins = {linha.usuario.username for linha in linhas}
        self.assertNotIn(self.full_principal.username, logins)
        self.assertNotIn(self.full_contingencia.username, logins)
        self.assertTrue(usuario_tem_full_access_erp(self.full_principal))
        self.assertTrue(usuario_tem_full_access_erp(self.full_contingencia))

    def test_fallback_local_e_restrito_a_conta_configurada_durante_indisponibilidade_ad(self):
        class TimeoutBackend:
            def authenticate(self, *args, **kwargs):
                raise TimeoutError("simulated directory outage")

        request = RequestFactory().post("/login/")
        ad = ActiveDirectoryBackend()
        with (
            override_settings(LDAP_AUTH_ENABLED=True, ERP_LOCAL_CONTINGENCY_USERS=["gabriel.postgres"]),
            patch("relatorios.services.identidade.ldap_backend._ldap_server_uris", return_value=["dc-a", "dc-b"]),
            patch.object(ad, "_criar_backend_ldap", return_value=TimeoutBackend()),
            patch.object(ad, "_erro_permite_failover", return_value=True),
            patch.object(ad, "_usuario_existe_no_ad", return_value=True),
            patch.dict(sys.modules, {"django_auth_ldap": object()}),
        ):
            self.assertIsNone(ad.authenticate(request, username="gabriel.postgres", password="local-secret"))
            self.assertTrue(request._erp_ldap_unavailable)
            local = LocalContingencyBackend()
            self.assertEqual(
                local.authenticate(request, username="gabriel.postgres", password="local-secret"),
                self.full_contingencia,
            )
            self.assertIsNone(
                local.authenticate(request, username="owner.07e4", password="local-secret")
            )
            self.assertIsNone(
                local.authenticate(request, username="gabriel.postgres", password="wrong")
            )

    def test_local_fallback_nao_esta_disponivel_quando_ad_responde(self):
        request = RequestFactory().post("/login/")
        request._erp_ldap_unavailable = False
        backend = LocalContingencyBackend()
        with override_settings(LDAP_AUTH_ENABLED=True, ERP_LOCAL_CONTINGENCY_USERS=["gabriel.postgres"]):
            self.assertIsNone(
                backend.authenticate(request, username="gabriel.postgres", password="local-secret")
            )

    def test_contingencia_local_funciona_se_ad_confirma_identidade_inexistente(self):
        request = RequestFactory().post("/login/")
        ad = ActiveDirectoryBackend()
        with (
            override_settings(LDAP_AUTH_ENABLED=True, ERP_LOCAL_CONTINGENCY_USERS=["gabriel.postgres"]),
            patch.object(ad, "_autenticar_em_dcs", return_value=None),
            patch.object(ad, "_usuario_existe_no_ad", return_value=False) as lookup,
        ):
            self.assertIsNone(
                ad.authenticate(request, username="gabriel.postgres", password="local-secret")
            )
            lookup.assert_called_once_with("gabriel.postgres", force_directory_check=True)
            self.assertTrue(request._erp_contingency_identity_absent)
            self.assertEqual(
                LocalContingencyBackend().authenticate(
                    request,
                    username="gabriel.postgres",
                    password="local-secret",
                ),
                self.full_contingencia,
            )
            self.assertIsNone(
                LocalContingencyBackend().authenticate(
                    request,
                    username="gabriel.postgres",
                    password="wrong",
                )
            )

    def test_identidade_allowlisted_existente_no_ad_nao_usa_cache_negativo(self):
        request = RequestFactory().post("/login/")
        ad = ActiveDirectoryBackend()
        with (
            override_settings(LDAP_AUTH_ENABLED=True, ERP_LOCAL_CONTINGENCY_USERS=["gabriel.postgres"]),
            patch.object(ad, "_autenticar_em_dcs", return_value=None),
            patch.object(ad, "_usuario_existe_no_ad", return_value=True) as lookup,
        ):
            with self.assertRaises(PermissionDenied):
                ad.authenticate(request, username="gabriel.postgres", password="local-secret")
            lookup.assert_called_once_with("gabriel.postgres", force_directory_check=True)
            self.assertFalse(request._erp_contingency_identity_absent)
            self.assertIsNone(
                LocalContingencyBackend().authenticate(
                    request,
                    username="gabriel.postgres",
                    password="local-secret",
                )
            )

    def test_dc_que_responde_impede_fallback_mesmo_com_outro_dc_indisponivel(self):
        class TimeoutBackend:
            def authenticate(self, *args, **kwargs):
                raise TimeoutError("first directory unavailable")

        class RejectingBackend:
            def authenticate(self, *args, **kwargs):
                return None

        request = RequestFactory().post("/login/")
        ad = ActiveDirectoryBackend()
        with (
            override_settings(LDAP_AUTH_ENABLED=True, ERP_LOCAL_CONTINGENCY_USERS=["gabriel.postgres"]),
            patch("relatorios.services.identidade.ldap_backend._ldap_server_uris", return_value=["dc-a", "dc-b"]),
            patch.object(ad, "_criar_backend_ldap", side_effect=[TimeoutBackend(), RejectingBackend()]),
            patch.object(ad, "_erro_permite_failover", return_value=True),
            patch.object(ad, "_usuario_existe_no_ad", return_value=True),
            patch.dict(sys.modules, {"django_auth_ldap": object()}),
        ):
            with self.assertRaises(PermissionDenied):
                ad.authenticate(request, username="gabriel.postgres", password="local-secret")
            self.assertFalse(request._erp_ldap_unavailable)
            self.assertIsNone(
                LocalContingencyBackend().authenticate(
                    request,
                    username="gabriel.postgres",
                    password="local-secret",
                )
            )

class CompletarCadastroUsuarioTests(TestCase):
    def setUp(self):
        self.grupo_tecnico, _ = Group.objects.get_or_create(name="Tecnico")

    def criar_usuario(self, completo=False):
        usuario = get_user_model().objects.create_user(
            username="usuario.cadastro",
            password="senha-teste",
            first_name="Usuario" if completo else "",
            last_name="Teste" if completo else "",
            email="usuario.cadastro@example.com" if completo else "",
        )
        usuario.groups.add(self.grupo_tecnico)
        if completo:
            PerfilUsuario.objects.create(
                usuario=usuario,
                cadastro_confirmado_em=timezone.now(),
            )
        return usuario

    def test_usuario_incompleto_e_redirecionado_para_confirmacao(self):
        usuario = self.criar_usuario(completo=False)
        self.client.force_login(usuario)

        response = self.client.get(reverse("relatorios:relatorio_list"))

        self.assertEqual(response.status_code, 302)
        self.assertIn(reverse("relatorios:completar_cadastro"), response["Location"])
        self.assertIn("next=", response["Location"])

    def test_usuario_completo_acessa_url_protegida(self):
        usuario = self.criar_usuario(completo=True)
        self.client.force_login(usuario)

        response = self.client.get(reverse("relatorios:relatorio_list"))

        self.assertEqual(response.status_code, 200)

    def test_confirmacao_salva_dados_e_redireciona_para_next(self):
        usuario = self.criar_usuario(completo=False)
        self.client.force_login(usuario)
        next_url = reverse("relatorios:relatorio_list")

        response = self.client.post(
            f"{reverse('relatorios:completar_cadastro')}?next={next_url}",
            {
                "first_name": "Gabriel",
                "last_name": "Oliveira",
                "email": "gabriel.oliveira@example.com",
                "next": next_url,
            },
        )

        self.assertRedirects(response, next_url)
        usuario.refresh_from_db()
        self.assertEqual(usuario.first_name, "Gabriel")
        self.assertEqual(usuario.last_name, "Oliveira")
        self.assertEqual(usuario.email, "gabriel.oliveira@example.com")
        self.assertIsNotNone(usuario.perfil_usuario.cadastro_confirmado_em)


@override_settings(
    PERMISSOES_CENTRAL_ENABLED=False,
    PERMISSOES_CENTRAL_PILOT_USERS=[],
    ERP_FULL_ACCESS_USERS=["CONTROL\\full.relatorios"],
    EXTRA_ADMIN_USERS=[],
    LDAP_AUTH_ENABLED=False,
)
class PermissoesEtapa02RelatoriosPilotTests(_RelatorioVisibilidadeMixin, TestCase):
    def setUp(self):
        self.User = get_user_model()
        self.piloto = self.User.objects.create_user(username="piloto.relatorios")
        self.legacy = self.User.objects.create_user(username="legado.relatorios")
        self.outro = self.User.objects.create_user(username="outro.relatorios")
        self.full = self.User.objects.create_user(username="CONTROL\\full.relatorios")
        for usuario in (self.piloto, self.legacy, self.outro, self.full):
            _marcar_cadastro_usuario_completo(usuario)
        self.legacy.groups.add(Group.objects.create(name=GRUPO_TECNICO))
        self.cliente = Cliente.objects.create(
            nome="Cliente Permissoes Etapa 02", cidade="Cascavel", uf="PR"
        )
        self.tecnico = Tecnico.objects.create(
            nome="Tecnico Permissoes Etapa 02", email="tecnico.etapa02@example.com"
        )
        self.relatorio_proprio = self.criar_relatorio_visibilidade(
            99801, self.piloto
        )
        self.relatorio_alheio = self.criar_relatorio_visibilidade(
            99802, self.outro
        )
        self.relatorio_ajuste = self.criar_relatorio_visibilidade(
            99803, self.outro, status=StatusRelatorio.AJUSTE
        )
        self.relatorio_aprovado = self.criar_relatorio_visibilidade(
            99804, self.piloto, status=StatusRelatorio.APROVADO
        )

    def _permitir(self, usuario, codigo):
        definir_override_permissao(
            usuario,
            codigo,
            EstadoPermissaoUsuario.PERMITIR,
            alterado_por=self.full,
        )

    def _negar(self, usuario, codigo):
        definir_override_permissao(
            usuario,
            codigo,
            EstadoPermissaoUsuario.NEGAR,
            alterado_por=self.full,
        )

    def _ativar_piloto(self, usuario=None):
        usuario = usuario or self.piloto
        return override_settings(PERMISSOES_CENTRAL_PILOT_USERS=[usuario.username])

    def test_criar_e_autosave_exigem_capacidade_para_piloto_nao_para_legado(self):
        self.client.force_login(self.legacy)
        with override_settings(PERMISSOES_CENTRAL_PILOT_USERS=[]):
            self.assertEqual(
                self.client.get(reverse("relatorios:relatorio_create")).status_code,
                200,
            )
            self.assertEqual(
                self.client.post(reverse("relatorios:relatorio_autosave"), {}).status_code,
                200,
            )

        self._permitir(self.piloto, CodigoPermissao.ERP_ACESSAR)
        self.client.force_login(self.piloto)
        with self._ativar_piloto():
            self.assertEqual(
                self.client.get(reverse("relatorios:relatorio_create")).status_code,
                403,
            )
            self.assertEqual(
                self.client.post(reverse("relatorios:relatorio_autosave"), {}).status_code,
                403,
            )
            self.assertFalse(RelatorioAutoSave.objects.filter(usuario=self.piloto).exists())

            self._permitir(self.piloto, CodigoPermissao.RELATORIOS_CRIAR)
            self.assertEqual(
                self.client.get(reverse("relatorios:relatorio_create")).status_code,
                200,
            )
            resposta_form_post = self.client.post(
                reverse("relatorios:relatorio_create"), {}
            )
            self.assertNotEqual(resposta_form_post.status_code, 403)
            dados_criacao = {
                "numero": "RT-PILOTO-ETAPA02",
                "cliente": str(self.cliente.pk),
                "tecnico_responsavel": str(self.tecnico.pk),
                "cidade_atendimento": "Cascavel",
                "uf_atendimento": "PR",
                "tipo_localidade": "interior",
                "data_inicio": "2026-05-01",
                "data_fim": "2026-05-02",
                "motivo": "Teste de autorizacao de criacao",
                "centro_custo": "Operacional",
                "valor_adiantamento": "0.00",
                "observacoes": "",
                "acao": "rascunho",
                "tipo_relatorio": "operacional",
                "tipo_reembolso": "reembolsavel",
                "clientes_relatorio": str(self.cliente.pk),
                "tecnico_reembolso": str(self.tecnico.pk),
                "tecnicos_equipe": [],
                "cidades-TOTAL_FORMS": "0",
                "cidades-INITIAL_FORMS": "0",
                "despesas-TOTAL_FORMS": "1",
                "despesas-INITIAL_FORMS": "0",
                "despesas-0-id": "",
                "despesas-0-ordem": "0",
                "despesas-0-data": "2026-05-01",
                "despesas-0-tipo": "alimentacao",
                "despesas-0-descricao": "Almoco de teste",
                "despesas-0-valor": "35.00",
                "despesas-0-quem_pagou": "tecnico",
                "despesas-0-clientes": str(self.cliente.pk),
                "trechos-TOTAL_FORMS": "0",
                "trechos-INITIAL_FORMS": "0",
            }
            resposta_criacao_valida = self.client.post(
                reverse("relatorios:relatorio_create"), dados_criacao
            )
            self.assertEqual(resposta_criacao_valida.status_code, 302)
            self.assertTrue(
                RelatorioTecnico.objects.filter(criado_por=self.piloto).exclude(
                    pk=self.relatorio_proprio.pk
                ).exists()
            )
            self.assertEqual(
                self.client.post(reverse("relatorios:relatorio_autosave"), {}).status_code,
                200,
            )
            self.assertTrue(RelatorioAutoSave.objects.filter(usuario=self.piloto).exists())

    def test_visibilidade_edicao_envio_e_anexos_sao_consistentes_por_objeto(self):
        self._permitir(self.piloto, CodigoPermissao.ERP_ACESSAR)
        self.client.force_login(self.piloto)
        with tempfile.TemporaryDirectory() as media_root:
            with override_settings(MEDIA_ROOT=media_root):
                anexo = AnexoRelatorio.objects.create(
                    relatorio=self.relatorio_alheio,
                    arquivo=SimpleUploadedFile("comprovante.txt", b"conteudo"),
                    nome_original="comprovante.txt",
                    tipo_mime="text/plain",
                    tamanho_bytes=8,
                    enviado_por=self.outro,
                )
                despesa = ItemDespesa.objects.create(
                    relatorio=self.relatorio_alheio,
                    data=date(2026, 5, 1),
                    tipo=TipoDespesa.ALIMENTACAO,
                    descricao="Comprovante legado",
                    valor=Decimal("12.00"),
                    quem_pagou=QuemPagou.TECNICO,
                    comprovante=SimpleUploadedFile("recibo.txt", b"recibo"),
                )
                with self._ativar_piloto():
                    self.assertEqual(
                        self.client.get(
                            reverse("relatorios:relatorio_detail", args=[self.relatorio_proprio.pk])
                        ).status_code,
                        200,
                    )
                    self.assertEqual(
                        self.client.get(
                            reverse("relatorios:relatorio_detail", args=[self.relatorio_alheio.pk])
                        ).status_code,
                        404,
                    )
                    self.assertTrue(usuario_pode_editar_relatorio(self.piloto, self.relatorio_proprio))
                    self.assertTrue(usuario_pode_enviar_relatorio(self.piloto, self.relatorio_proprio))
                    self.assertFalse(usuario_pode_editar_relatorio(self.piloto, self.relatorio_alheio))
                    self.assertFalse(usuario_pode_enviar_relatorio(self.piloto, self.relatorio_alheio))
                    self.assertEqual(
                        self.client.get(reverse("relatorios:anexo_preview", args=[anexo.pk])).status_code,
                        403,
                    )
                    self.assertEqual(
                        self.client.get(
                            reverse("relatorios:despesa_comprovante_preview", args=[despesa.pk])
                        ).status_code,
                        403,
                    )

                    self._permitir(self.piloto, CodigoPermissao.RELATORIOS_VISUALIZAR_ALHEIOS)
                    self.assertTrue(
                        usuario_pode_visualizar_relatorio(self.piloto, self.relatorio_alheio)
                    )
                    self.assertEqual(
                        self.client.get(
                            reverse("relatorios:relatorio_detail", args=[self.relatorio_alheio.pk])
                        ).status_code,
                        200,
                    )
                    self.assertEqual(
                        self.client.get(reverse("relatorios:anexo_preview", args=[anexo.pk])).status_code,
                        200,
                    )
                    self.assertEqual(
                        self.client.get(
                            reverse("relatorios:despesa_comprovante_preview", args=[despesa.pk])
                        ).status_code,
                        200,
                    )
                    self.assertEqual(
                        self.client.get(
                            reverse("relatorios:relatorio_update", args=[self.relatorio_alheio.pk])
                        ).status_code,
                        302,
                    )
                    resposta_envio_sem_editar_alheios = self.client.post(
                        reverse(
                            "relatorios:relatorio_status",
                            args=[self.relatorio_alheio.pk, StatusRelatorio.CONFERENCIA],
                        )
                    )
                    self.assertEqual(resposta_envio_sem_editar_alheios.status_code, 302)
                    self.relatorio_alheio.refresh_from_db()
                    self.assertEqual(self.relatorio_alheio.status, StatusRelatorio.RASCUNHO)
                    self._permitir(self.piloto, CodigoPermissao.RELATORIOS_EDITAR_ALHEIOS)
                    self.assertTrue(usuario_pode_editar_relatorio(self.piloto, self.relatorio_alheio))
                    self.assertTrue(usuario_pode_enviar_relatorio(self.piloto, self.relatorio_alheio))
                    self.assertEqual(
                        self.client.get(
                            reverse("relatorios:relatorio_update", args=[self.relatorio_alheio.pk])
                        ).status_code,
                        200,
                    )

                    resposta_envio = self.client.post(
                        reverse(
                            "relatorios:relatorio_status",
                            args=[self.relatorio_alheio.pk, StatusRelatorio.CONFERENCIA],
                        )
                    )
                    self.assertEqual(resposta_envio.status_code, 302)
                    self.relatorio_alheio.refresh_from_db()
                    self.assertEqual(self.relatorio_alheio.status, StatusRelatorio.RASCUNHO)

    def test_duplicar_excluir_e_pdf_cliente_exigem_capacidade_e_status(self):
        self._permitir(self.piloto, CodigoPermissao.ERP_ACESSAR)
        self.client.force_login(self.piloto)
        with self._ativar_piloto():
            self.assertFalse(usuario_pode_duplicar_relatorio(self.piloto, self.relatorio_proprio))
            self.assertFalse(usuario_pode_excluir_rascunho(self.piloto, self.relatorio_proprio))
            self.assertFalse(usuario_pode_duplicar_relatorio(self.piloto, self.relatorio_ajuste))
            self.assertFalse(usuario_pode_gerar_pdf_cliente(self.piloto, self.relatorio_aprovado))

            lista = self.client.get(reverse("relatorios:relatorio_list"))
            self.assertEqual(lista.status_code, 200)
            self.assertNotContains(lista, reverse("relatorios:relatorio_duplicate", args=[self.relatorio_proprio.pk]))
            self.assertNotContains(lista, reverse("relatorios:relatorio_excluir_rascunho", args=[self.relatorio_proprio.pk]))
            self.assertEqual(
                self.client.post(
                    reverse("relatorios:relatorio_duplicate", args=[self.relatorio_proprio.pk])
                ).status_code,
                403,
            )
            self.assertEqual(
                self.client.get(reverse("relatorios:relatorio_clientes_pdf", args=[self.relatorio_aprovado.pk])).status_code,
                403,
            )
            self.assertEqual(
                self.client.get(
                    reverse(
                        "relatorios:relatorio_cliente_pdf",
                        args=[self.relatorio_aprovado.pk, self.cliente.pk],
                    )
                ).status_code,
                403,
            )
            consulta = self.client.get(
                reverse("relatorios:relatorio_consulta", args=[self.relatorio_aprovado.pk])
            )
            self.assertNotContains(
                consulta,
                reverse("relatorios:relatorio_clientes_pdf", args=[self.relatorio_aprovado.pk]),
            )

            self._permitir(self.piloto, CodigoPermissao.RELATORIOS_DUPLICAR)
            self._permitir(self.piloto, CodigoPermissao.RELATORIOS_EXCLUIR_RASCUNHO)
            self._permitir(self.piloto, CodigoPermissao.RELATORIOS_PDF_CLIENTE)
            self.assertTrue(usuario_pode_duplicar_relatorio(self.piloto, self.relatorio_proprio))
            self.assertTrue(usuario_pode_excluir_rascunho(self.piloto, self.relatorio_proprio))
            self.assertFalse(usuario_pode_excluir_rascunho(self.piloto, self.relatorio_aprovado))
            self.assertTrue(usuario_pode_gerar_pdf_cliente(self.piloto, self.relatorio_aprovado))

            self._negar(self.piloto, CodigoPermissao.RELATORIOS_DUPLICAR)
            self._negar(self.piloto, CodigoPermissao.RELATORIOS_EXCLUIR_RASCUNHO)
            self._negar(self.piloto, CodigoPermissao.RELATORIOS_PDF_CLIENTE)
            self.assertFalse(usuario_pode_duplicar_relatorio(self.piloto, self.relatorio_proprio))
            self.assertFalse(usuario_pode_excluir_rascunho(self.piloto, self.relatorio_proprio))
            self.assertFalse(usuario_pode_gerar_pdf_cliente(self.piloto, self.relatorio_aprovado))
            self._permitir(self.piloto, CodigoPermissao.RELATORIOS_DUPLICAR)
            self._permitir(self.piloto, CodigoPermissao.RELATORIOS_EXCLUIR_RASCUNHO)
            self._permitir(self.piloto, CodigoPermissao.RELATORIOS_PDF_CLIENTE)

            with patch(
                "relatorios.views.gerar_zip_pdfs_clientes",
                return_value=(b"zip", [], []),
            ), patch(
                "relatorios.views.gerar_pdf_cliente",
                return_value=(b"pdf", {"cliente": {"nome": self.cliente.nome}}),
            ):
                pdf_individual = self.client.get(
                    reverse(
                        "relatorios:relatorio_cliente_pdf",
                        args=[self.relatorio_aprovado.pk, self.cliente.pk],
                    )
                )
                pdf = self.client.get(
                    reverse("relatorios:relatorio_clientes_pdf", args=[self.relatorio_aprovado.pk])
                )
            self.assertEqual(pdf_individual.status_code, 200)
            self.assertEqual(pdf.status_code, 200)
            consulta = self.client.get(
                reverse("relatorios:relatorio_consulta", args=[self.relatorio_aprovado.pk])
            )
            self.assertContains(
                consulta,
                reverse("relatorios:relatorio_clientes_pdf", args=[self.relatorio_aprovado.pk]),
            )

            duplicada = self.client.post(
                reverse("relatorios:relatorio_duplicate", args=[self.relatorio_proprio.pk])
            )
            self.assertEqual(duplicada.status_code, 302)
            self.assertEqual(RelatorioTecnico.objects.filter(criado_por=self.piloto).count(), 3)

            excluida = self.client.post(
                reverse("relatorios:relatorio_excluir_rascunho", args=[self.relatorio_proprio.pk])
            )
            self.assertEqual(excluida.status_code, 302)
            self.assertFalse(RelatorioTecnico.objects.filter(pk=self.relatorio_proprio.pk).exists())

    def test_negacao_explicita_ro_e_full_protegido_respeitam_status(self):
        self._permitir(self.piloto, CodigoPermissao.ERP_ACESSAR)
        self.client.force_login(self.piloto)
        with self._ativar_piloto():
            self._negar(self.piloto, CodigoPermissao.RELATORIOS_VISUALIZAR)
            self.assertFalse(
                usuario_pode_visualizar_relatorio(self.piloto, self.relatorio_proprio)
            )
            self.assertFalse(
                queryset_relatorios_visiveis(
                    self.piloto, RelatorioTecnico.objects.all()
                ).exists()
            )
            self.assertEqual(
                self.client.get(reverse("relatorios:relatorio_detail", args=[self.relatorio_proprio.pk])).status_code,
                404,
            )
            self._permitir(self.piloto, CodigoPermissao.RELATORIOS_VISUALIZAR)
            self.assertEqual(
                self.client.get(reverse("relatorios:relatorio_detail", args=[self.relatorio_proprio.pk])).status_code,
                200,
            )

            self._negar(self.piloto, CodigoPermissao.RELATORIOS_EDITAR)
            self.assertFalse(usuario_pode_editar_relatorio(self.piloto, self.relatorio_proprio))
            self._permitir(self.piloto, CodigoPermissao.RELATORIOS_EDITAR)
            self.assertTrue(usuario_pode_editar_relatorio(self.piloto, self.relatorio_proprio))
            self._negar(self.piloto, CodigoPermissao.RELATORIOS_ENVIAR)
            self.assertFalse(usuario_pode_enviar_relatorio(self.piloto, self.relatorio_proprio))
            self._permitir(self.piloto, CodigoPermissao.RELATORIOS_ENVIAR)
            self.assertTrue(usuario_pode_enviar_relatorio(self.piloto, self.relatorio_proprio))

            self._permitir(self.piloto, CodigoPermissao.RELATORIOS_CRIAR)
            self._permitir(self.piloto, CodigoPermissao.RELATORIOS_DUPLICAR)
            self._permitir(self.piloto, CodigoPermissao.RELATORIOS_EXCLUIR_RASCUNHO)
            self._permitir(self.piloto, CodigoPermissao.RELATORIOS_PDF_CLIENTE)
            self.assertTrue(usuario_pode_criar_relatorio(self.piloto))
            self._negar(self.piloto, CodigoPermissao.RELATORIOS_CRIAR)
            self.assertFalse(usuario_pode_criar_relatorio(self.piloto))

            definir_override_permissao(
                self.piloto,
                CodigoPermissao.ERP_SOMENTE_LEITURA_GLOBAL,
                EstadoPermissaoUsuario.PERMITIR,
                alterado_por=self.full,
            )
            self.assertFalse(usuario_pode_criar_relatorio(self.piloto))
            self.assertFalse(usuario_pode_duplicar_relatorio(self.piloto, self.relatorio_proprio))
            self.assertFalse(usuario_pode_excluir_rascunho(self.piloto, self.relatorio_proprio))
            self.assertTrue(usuario_pode_gerar_pdf_cliente(self.piloto, self.relatorio_aprovado))

        with override_settings(PERMISSOES_CENTRAL_ENABLED=True):
            self.assertTrue(motor_central_ativo_para(self.full))
            self.assertTrue(usuario_pode_criar_relatorio(self.full))
            self.assertTrue(usuario_pode_duplicar_relatorio(self.full, self.relatorio_proprio))
            self.assertTrue(usuario_pode_excluir_rascunho(self.full, self.relatorio_proprio))
            self.assertTrue(usuario_pode_gerar_pdf_cliente(self.full, self.relatorio_aprovado))
            self.assertFalse(usuario_pode_duplicar_relatorio(self.full, self.relatorio_ajuste))
            self.assertFalse(usuario_pode_excluir_rascunho(self.full, self.relatorio_aprovado))
            self.assertFalse(usuario_pode_gerar_pdf_cliente(self.full, self.relatorio_proprio))


@override_settings(
    PERMISSOES_CENTRAL_ENABLED=False,
    PERMISSOES_CENTRAL_PILOT_USERS=["piloto.etapa05"],
    ERP_FULL_ACCESS_USERS=["full.etapa05"],
    EXTRA_ADMIN_USERS=[],
    LDAP_AUTH_ENABLED=False,
)
class PermissoesEtapa05DashboardManutencaoAjudaHistoricosTests(_RelatorioVisibilidadeMixin, TestCase):
    def setUp(self):
        self.User = get_user_model()
        self.piloto = self.User.objects.create_user(
            username="piloto.etapa05",
            first_name="Piloto",
            last_name="Etapa Cinco",
            email="piloto.etapa05@example.com",
        )
        self.outro = self.User.objects.create_user(username="outro.etapa05")
        self.full = self.User.objects.create_user(username="full.etapa05")
        self.legado_admin = self.User.objects.create_user(username="admin.legado.etapa05")
        for user in (self.piloto, self.outro, self.full, self.legado_admin):
            _marcar_cadastro_usuario_completo(user)
        self.admin_group = Group.objects.create(name=GRUPO_ADMIN_ERP)
        self.legado_admin.groups.add(self.admin_group)
        self.cliente = Cliente.objects.create(nome="Cliente etapa 05", cidade="Cascavel", uf="PR")
        self.tecnico_piloto = Tecnico.objects.create(
            nome="Tecnico Piloto Etapa 05",
            email="tecnico.piloto.etapa05@example.com",
            ad_username="piloto.etapa05",
        )
        self.tecnico_sem_identidade = Tecnico.objects.create(
            nome="Tecnico sem identidade confiavel",
            email="tecnico.sem.identidade.etapa05@example.com",
        )
        self.tecnico = Tecnico.objects.create(
            nome="Tecnico de relatório etapa 05",
            email="tecnico.relatorio.etapa05@example.com",
        )
        self.relatorio_proprio = self.criar_relatorio_visibilidade(99501, self.piloto)
        self.relatorio_alheio = self.criar_relatorio_visibilidade(99502, self.outro)
        self.historico_proprio = RelatorioLegado.objects.create(
            numero_original_legado="LEG-ETAPA05-1",
            tecnico_nome=self.tecnico_piloto.nome,
            tecnico_nome_normalizado="tecnico piloto etapa 05",
            tecnico_vinculado=self.tecnico_piloto,
            cliente_nome=self.cliente.nome,
            cliente_vinculado=self.cliente,
            data_inicio=date(2026, 4, 10),
            total_geral=Decimal("321.00"),
        )
        self.historico_sem_vinculo = RelatorioLegado.objects.create(
            numero_original_legado="LEG-ETAPA05-2",
            tecnico_nome="Piloto Etapa Cinco",
            tecnico_nome_normalizado="piloto etapa cinco",
            importado_por=self.piloto,
            cliente_nome="Cliente não vinculado",
            data_inicio=date(2026, 4, 11),
            total_geral=Decimal("999.00"),
        )
        self.categoria_ajuda = CategoriaAjuda.objects.create(
            titulo="Ajuda etapa 05",
            slug="ajuda-etapa-05",
        )
        self.artigo_ajuda = ArtigoAjuda.objects.create(
            categoria=self.categoria_ajuda,
            titulo="Artigo de leitura",
            slug="artigo-leitura-etapa-05",
            conteudo="Conteudo para leitores comuns.",
        )
        definir_override_permissao(
            self.piloto,
            CodigoPermissao.ERP_ACESSAR,
            EstadoPermissaoUsuario.PERMITIR,
            alterado_por=self.full,
        )

    def _permitir(self, user, codigo):
        definir_override_permissao(
            user,
            codigo,
            EstadoPermissaoUsuario.PERMITIR,
            alterado_por=self.full,
        )

    def _negar(self, user, codigo):
        definir_override_permissao(
            user,
            codigo,
            EstadoPermissaoUsuario.NEGAR,
            alterado_por=self.full,
        )

    def test_dashboard_global_muda_escopo_sem_vazar_relatorios_ou_conceder_financeiro(self):
        self._permitir(self.piloto, CodigoPermissao.DASHBOARD_GLOBAL)
        self.client.force_login(self.piloto)

        resposta = self.client.get(reverse("relatorios:dashboard_dados"))
        self.assertEqual(resposta.status_code, 200)
        dados = resposta.json()
        self.assertEqual(dados["escopo"], "global")
        self.assertEqual(dados["kpis"]["total_relatorios"], 1)
        self.assertEqual(dados["kpis"]["total_relatorios_historicos"], 1)
        self.assertFalse(dados["financeiro_disponivel"])
        self.assertNotIn("total_solicitado", dados["kpis"])
        self.assertNotIn("total_aprovado", dados["kpis"])
        self.assertEqual(dados["charts"]["evolucao_financeira"], {"labels": [], "series": []})
        self.assertEqual(dados["charts"]["gastos_por_cliente"], {"labels": [], "series": []})
        self.assertFalse(
            usuario_tem_permissao_central(self.piloto, CodigoPermissao.FINANCEIRO_ACESSAR)
        )
        self.assertNotIn("outro.etapa05", str(dados))
        pagina = self.client.get(reverse("relatorios:dashboard"))
        self.assertNotContains(pagina, "Total solicitado")
        self.assertNotRegex(
            pagina.content.decode(),
            rf'(?s)<a[^>]*href="{re.escape(reverse("relatorios:relatorio_create"))}"[^>]*>.*?Novo relatório',
        )

        self._permitir(self.piloto, CodigoPermissao.FINANCEIRO_ACESSAR)
        dados_financeiros = self.client.get(reverse("relatorios:dashboard_dados")).json()
        self.assertTrue(dados_financeiros["financeiro_disponivel"])
        self.assertIn("total_solicitado", dados_financeiros["kpis"])

    def test_dashboard_global_respeita_negacao_e_escopo_individual(self):
        self._permitir(self.piloto, CodigoPermissao.DASHBOARD_GLOBAL)
        self._negar(self.piloto, CodigoPermissao.DASHBOARD_GLOBAL)
        self.client.force_login(self.piloto)

        resposta = self.client.get(reverse("relatorios:dashboard_dados"))
        self.assertEqual(resposta.status_code, 200)
        self.assertEqual(resposta.json()["escopo"], "individual")
        self.assertFalse(usuario_pode_ver_dashboard_global(self.piloto))

    def test_legacy_requer_vinculo_tecnico_e_username_unicos_ou_universal(self):
        self._permitir(self.piloto, CodigoPermissao.RELATORIOS_VISUALIZAR)
        visiveis = queryset_relatorios_legados_visiveis(
            self.piloto,
            RelatorioLegado.objects.all(),
        )
        self.assertEqual(list(visiveis.values_list("pk", flat=True)), [self.historico_proprio.pk])
        self.client.force_login(self.piloto)
        self.assertEqual(
            self.client.get(
                reverse("relatorios:relatorio_legado_detail", args=[self.historico_proprio.pk])
            ).status_code,
            200,
        )
        self.assertEqual(
            self.client.get(
                reverse("relatorios:relatorio_legado_detail", args=[self.historico_sem_vinculo.pk])
            ).status_code,
            404,
        )

        self._permitir(self.piloto, CodigoPermissao.RELATORIOS_VISUALIZAR_ALHEIOS)
        self.assertEqual(
            queryset_relatorios_legados_visiveis(
                self.piloto,
                RelatorioLegado.objects.all(),
            ).count(),
            2,
        )
        self._negar(self.piloto, CodigoPermissao.RELATORIOS_VISUALIZAR)
        self.assertFalse(
            queryset_relatorios_legados_visiveis(
                self.piloto,
                RelatorioLegado.objects.all(),
            ).exists()
        )

    def test_link_tecnico_ambiguo_falha_fechado(self):
        self._permitir(self.piloto, CodigoPermissao.RELATORIOS_VISUALIZAR)
        Tecnico.objects.create(
            nome="Duplicata de identidade AD",
            email="duplicata.etapa05@example.com",
            ad_username="PILOTO.ETAPA05",
        )
        self.assertFalse(
            queryset_relatorios_legados_visiveis(
                self.piloto,
                RelatorioLegado.objects.filter(pk=self.historico_proprio.pk),
            ).exists()
        )

    def test_manutencao_exige_acesso_e_capacidade_separada_por_area(self):
        self._permitir(self.piloto, CodigoPermissao.MANUTENCAO_ACESSAR)
        self.client.force_login(self.piloto)
        resposta_logs = self.client.get(reverse("relatorios:manutencao"))
        self.assertEqual(resposta_logs.status_code, 200)
        self.assertContains(resposta_logs, reverse("relatorios:manutencao") + "?aba=logs")
        html_logs = resposta_logs.content.decode()
        self.assertNotRegex(html_logs, r'(?s)<a[^>]*href="/manutencao/politicas/"[^>]*>.*?Politicas')
        self.assertNotRegex(html_logs, r'(?s)<a[^>]*href="/manutencao/\?aba=emails"[^>]*>.*?E-mails')
        self.assertEqual(self.client.get(reverse("relatorios:manutencao_politicas")).status_code, 403)
        self.assertEqual(
            self.client.get(reverse("relatorios:manutencao"), {"aba": "emails"}).status_code,
            403,
        )
        resposta = self.client.post(
            reverse("relatorios:manutencao_politica_criar"),
            {"chave": "NAO_AUTORIZADA"},
        )
        self.assertEqual(resposta.status_code, 403)
        self.assertFalse(PoliticaValor.objects.filter(chave="NAO_AUTORIZADA").exists())
        with patch("relatorios.views.enviar_email_teste") as enviar_teste:
            resposta_email = self.client.post(
                reverse("relatorios:manutencao_email_teste"),
                {"destinatario_teste": "alguem@example.com"},
            )
        self.assertEqual(resposta_email.status_code, 403)
        enviar_teste.assert_not_called()

        self._permitir(self.piloto, CodigoPermissao.MANUTENCAO_POLITICAS)
        resposta_politicas = self.client.get(reverse("relatorios:manutencao_politicas"))
        self.assertEqual(resposta_politicas.status_code, 200)
        self.assertContains(resposta_politicas, reverse("relatorios:manutencao_politicas"))
        self.assertNotRegex(
            resposta_politicas.content.decode(),
            r'(?s)<a[^>]*href="/manutencao/\?aba=emails"[^>]*>.*?E-mails',
        )
        self.assertEqual(
            self.client.get(reverse("relatorios:manutencao"), {"aba": "emails"}).status_code,
            403,
        )

        self._permitir(self.piloto, CodigoPermissao.MANUTENCAO_EMAILS)
        resposta_emails = self.client.get(reverse("relatorios:manutencao"), {"aba": "emails"})
        self.assertEqual(resposta_emails.status_code, 200)
        self.assertContains(resposta_emails, reverse("relatorios:manutencao") + "?aba=emails")
        self._negar(self.piloto, CodigoPermissao.MANUTENCAO_POLITICAS)
        self.assertEqual(self.client.get(reverse("relatorios:manutencao_politicas")).status_code, 403)

    def test_perfil_ro_consulta_manutencao_e_ajuda_mas_nao_muta(self):
        self._permitir(self.piloto, CodigoPermissao.ERP_SOMENTE_LEITURA_GLOBAL)
        self.client.force_login(self.piloto)
        self.assertEqual(self.client.get(reverse("relatorios:manutencao")).status_code, 200)
        self.assertEqual(self.client.get(reverse("relatorios:manutencao_politicas")).status_code, 403)
        self.assertEqual(
            self.client.post(reverse("relatorios:manutencao_email_teste"), {}).status_code,
            403,
        )
        self.assertEqual(
            self.client.get(
                reverse("relatorios:ajuda_artigo", args=[self.artigo_ajuda.slug])
            ).status_code,
            200,
        )
        self.assertEqual(
            self.client.post(
                reverse("relatorios:ajuda_artigo_excluir", args=[self.artigo_ajuda.slug])
            ).status_code,
            403,
        )

    def test_ajuda_aberta_para_leitura_e_mutacao_exige_capacidade_especifica(self):
        self.client.force_login(self.piloto)
        artigo_url = reverse("relatorios:ajuda_artigo", args=[self.artigo_ajuda.slug])
        editar_url = reverse("relatorios:ajuda_artigo_editar", args=[self.artigo_ajuda.slug])
        self.assertEqual(self.client.get(artigo_url).status_code, 200)
        self.assertEqual(self.client.get(editar_url).status_code, 403)
        self.assertEqual(self.client.get(reverse("relatorios:ajuda_artigo_criar", args=[self.categoria_ajuda.slug])).status_code, 403)
        self.assertEqual(
            self.client.post(reverse("relatorios:ajuda_artigo_excluir", args=[self.artigo_ajuda.slug])).status_code,
            403,
        )
        self.assertEqual(
            self.client.post(reverse("relatorios:ajuda_imagem_upload"), {}).status_code,
            403,
        )
        self.artigo_ajuda.refresh_from_db()
        self.assertTrue(self.artigo_ajuda.ativo)

        self._permitir(self.piloto, CodigoPermissao.AJUDA_EDITAR)
        self.assertEqual(self.client.get(editar_url).status_code, 200)

        admin_piloto = self.User.objects.create_user(username="admin.ajuda.piloto")
        _marcar_cadastro_usuario_completo(admin_piloto)
        admin_piloto.groups.add(self.admin_group)
        self._permitir(admin_piloto, CodigoPermissao.ERP_ACESSAR)
        self._negar(admin_piloto, CodigoPermissao.AJUDA_EDITAR)
        with self.settings(PERMISSOES_CENTRAL_PILOT_USERS=["piloto.etapa05", "admin.ajuda.piloto"]):
            self.client.force_login(admin_piloto)
            self.assertEqual(self.client.get(editar_url).status_code, 403)

    def test_nao_piloto_preserva_manutencao_e_edicao_de_ajuda_legadas(self):
        self.client.force_login(self.legado_admin)
        self.assertEqual(self.client.get(reverse("relatorios:manutencao_politicas")).status_code, 200)
        self.assertEqual(
            self.client.get(reverse("relatorios:manutencao"), {"aba": "emails"}).status_code,
            200,
        )
        self.assertTrue(usuario_pode_gerenciar_politicas_manutencao(self.legado_admin))
        self.assertTrue(usuario_pode_gerenciar_emails_manutencao(self.legado_admin))
        self.assertTrue(usuario_pode_editar_ajuda(self.legado_admin))
        self.assertTrue(usuario_pode_ver_dashboard_global(self.legado_admin))

    def test_dashboard_legado_funciona_quando_evaluator_central_falha(self):
        self.client.force_login(self.legado_admin)
        with patch(
            "relatorios.services.permissoes_service.usuario_tem_permissao_central",
            side_effect=RuntimeError("central indisponivel"),
        ):
            resposta = self.client.get(reverse("relatorios:dashboard_dados"))
        self.assertEqual(resposta.status_code, 200)
        self.assertTrue(resposta.json()["financeiro_disponivel"])

    def test_dashboard_compartilha_leituras_de_overrides_sem_cache_entre_requests(self):
        from django.db import connection
        from django.test.utils import CaptureQueriesContext

        self.client.force_login(self.piloto)
        url = reverse("relatorios:dashboard")
        with CaptureQueriesContext(connection) as consultas:
            pagina = self.client.get(url)
        self.assertEqual(pagina.status_code, 200)
        self.assertFalse(pagina.context["dashboard_financeiro"])
        leituras = sum("relatorios_permissaousuariooverride" in q["sql"] for q in consultas.captured_queries)
        self.assertLessEqual(leituras, 10)
        self._permitir(self.piloto, CodigoPermissao.FINANCEIRO_ACESSAR)
        self.assertTrue(self.client.get(url).context["dashboard_financeiro"])

    def test_full_protegido_tem_capacidades_sem_override_e_lista_v1_expoe_toggles(self):
        for codigo in (
            CodigoPermissao.DASHBOARD_GLOBAL,
            CodigoPermissao.MANUTENCAO_ACESSAR,
            CodigoPermissao.MANUTENCAO_POLITICAS,
            CodigoPermissao.MANUTENCAO_EMAILS,
            CodigoPermissao.AJUDA_EDITAR,
        ):
            self.assertIn(codigo, CODIGOS_CENTRAL_USUARIOS_V1)
            self.assertTrue(usuario_tem_permissao_central(self.full, codigo))
        with self.settings(PERMISSOES_CENTRAL_PILOT_USERS=["piloto.etapa05", "full.etapa05"]):
            self.client.force_login(self.full)
            self.assertEqual(self.client.get(reverse("relatorios:manutencao_politicas")).status_code, 200)
            self.assertEqual(
                self.client.get(reverse("relatorios:ajuda_artigo_editar", args=[self.artigo_ajuda.slug])).status_code,
                200,
            )

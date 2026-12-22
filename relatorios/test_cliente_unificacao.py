from datetime import datetime, timezone
from decimal import Decimal

from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from django.db.models import Sum
from django.test import TestCase

from relatorios.models import (
    Cliente,
    ClienteUnificacao,
    DespesaCliente,
    DespesaRateio,
    EmpresaGrupo,
    EmpresaGrupoCliente,
    ItemDespesa,
    RelatorioLegado,
    RelatorioCliente,
    RelatorioSnapshotFinanceiro,
    RelatorioTecnico,
    Tecnico,
    TipoDespesa,
    TrechoKMCliente,
    TrechoKm,
    TrechoRateioKM,
)
from relatorios.services.cliente_unificacao_service import (
    resolver_cliente_api,
    sugerir_unificacoes,
    unificar_cliente,
    visualizar_unificacao,
)
from relatorios.services.clientes_sync_service import criar_ou_atualizar_cliente


class ClienteUnificacaoTests(TestCase):
    def setUp(self):
        self.user = get_user_model().objects.create_superuser(
            username="unificacao-admin",
            password="test-only",
            email="unificacao@example.test",
        )

    def _clientes(self, api_rate=None, local_rate=Decimal("1.85")):
        api = Cliente.objects.create(
            nome="Italianinha Tour",
            razao_social="Italianinha Transportes de Passageiros LTDA",
            nome_fantasia="Italianinha Tour",
            cnpj_cpf="12.345.678/0001-90",
            cidade="Matelândia",
            uf="PR",
            logradouro="BR 277",
            telefone="45999990000",
            email="api@example.test",
            valor_km=api_rate,
            origem_api=True,
            hash_dados_api="api-hash",
        )
        local = Cliente.objects.create(
            nome="Italianinha Transportes de Passageiros LTDA",
            valor_km=local_rate,
            valor_km_observacao="Tarifa aprovada no cadastro local",
            contato="Contato local",
            email="financeiro@example.test",
        )
        return api, local

    def test_sugestoes_nao_truncam_a_lista_sem_limite_explicito(self):
        Cliente.objects.create(nome="Cliente Exemplo LTDA", origem_api=True)
        for index in range(101):
            Cliente.objects.create(nome=f"Cliente Exemplo LTDA {index}", razao_social="Cliente Exemplo LTDA")

        self.assertEqual(len(sugerir_unificacoes()), 101)
        self.assertEqual(len(sugerir_unificacoes(limite=100)), 100)

    def test_importacao_api_adicional_pode_ser_unificada_no_canonico_auditado(self):
        api, local = self._clientes()
        api.cnpj_cpf = None
        api.save(update_fields=["cnpj_cpf"])
        unificar_cliente(
            origem_id=api.pk,
            canonico_id=local.pk,
            operador=self.user,
            justificativa="Correspondência inicial confirmada por cadastro.",
        )
        api_adicional = Cliente.objects.create(
            nome="Italianinha Tour",
            razao_social="Italianinha Transportes de Passageiros LTDA",
            cnpj_cpf="12.345.678/0001-90",
            origem_api=True,
            hash_dados_api="second-api-hash",
        )

        preview = visualizar_unificacao(api_adicional.pk, local.pk)
        self.assertTrue(preview["can_apply"])
        audit = unificar_cliente(
            origem_id=api_adicional.pk,
            canonico_id=local.pk,
            operador=self.user,
            justificativa="Carga API duplicada identificada e confirmada.",
        )

        local.refresh_from_db()
        api_adicional.refresh_from_db()
        self.assertEqual(audit.cliente_canonico_id, local.pk)
        self.assertEqual(local.valor_km, Decimal("1.85"))
        self.assertEqual(local.cnpj_cpf, "12.345.678/0001-90")
        self.assertEqual(api_adicional.unificado_com_id, local.pk)

    def test_preview_nao_grava_e_unificacao_preserva_id_tarifa_historico_e_snapshot(self):
        api, local = self._clientes()
        legado = RelatorioLegado.objects.create(
            numero_original_legado="LEGADO-UNIFICACAO-01",
            cliente_vinculado=api,
            cliente_nome="Nome original do relatório",
            total_despesas=Decimal("801.05"),
        )
        tecnico = Tecnico.objects.create(nome="Técnico Snapshot", email="snapshot@example.test")
        relatorio = RelatorioTecnico.objects.create(
            numero="RV-UNIFICACAO-01",
            status="aprovado",
            cliente=api,
            tecnico_responsavel=tecnico,
            data_inicio=datetime(2025, 1, 1, tzinfo=timezone.utc).date(),
            data_fim=datetime(2025, 1, 1, tzinfo=timezone.utc).date(),
        )
        payload_snapshot = {"cliente_id": api.pk, "cliente": api.nome, "total": "801.05"}
        snapshot = RelatorioSnapshotFinanceiro.objects.create(
            relatorio=relatorio,
            numero="RV-UNIFICACAO-01",
            status="aprovado",
            total_solicitado=Decimal("801.05"),
            total_aprovado=Decimal("801.05"),
            diferenca_removida=Decimal("0.00"),
            payload=payload_snapshot,
            checksum="a" * 64,
            finalizado_em=datetime(2025, 1, 1, tzinfo=timezone.utc),
        )
        RelatorioCliente.objects.create(relatorio=relatorio, cliente=api, ordem=0)
        outro_relatorio = RelatorioTecnico.objects.create(
            numero="RV-UNIFICACAO-02",
            status="rascunho",
            cliente=local,
            tecnico_responsavel=tecnico,
            data_inicio=datetime(2025, 1, 2, tzinfo=timezone.utc).date(),
            data_fim=datetime(2025, 1, 2, tzinfo=timezone.utc).date(),
        )
        RelatorioCliente.objects.create(relatorio=outro_relatorio, cliente=local, ordem=0)
        despesa_api = ItemDespesa.objects.create(
            relatorio=relatorio, tipo=TipoDespesa.ALIMENTACAO, descricao="Almoço", valor=Decimal("30.00")
        )
        despesa_local = ItemDespesa.objects.create(
            relatorio=outro_relatorio, tipo=TipoDespesa.ALIMENTACAO, descricao="Café", valor=Decimal("12.00")
        )
        DespesaCliente.objects.create(despesa=despesa_api, cliente=api)
        DespesaRateio.objects.create(
            despesa=despesa_api, cliente=api, valor_original=Decimal("30.00"), valor_final=Decimal("30.00")
        )
        DespesaCliente.objects.create(despesa=despesa_local, cliente=local)
        DespesaRateio.objects.create(
            despesa=despesa_local, cliente=local, valor_original=Decimal("12.00"), valor_final=Decimal("12.00")
        )
        trecho_api = TrechoKm.objects.create(
            relatorio=relatorio, origem="A", destino="B", km=Decimal("80.00")
        )
        trecho_local = TrechoKm.objects.create(
            relatorio=outro_relatorio, origem="B", destino="C", km=Decimal("40.00")
        )
        TrechoKMCliente.objects.create(trecho=trecho_api, cliente=api)
        TrechoRateioKM.objects.create(
            trecho=trecho_api, cliente=api, km_original=Decimal("80.00"), km_final=Decimal("80.00"),
            valor_rateado=Decimal("148.00"), km_cliente=Decimal("80.00"), valor_km=Decimal("1.85"),
            valor_calculado=Decimal("148.00"), valor_final=Decimal("148.00"),
        )
        TrechoKMCliente.objects.create(trecho=trecho_local, cliente=local)
        TrechoRateioKM.objects.create(
            trecho=trecho_local, cliente=local, km_original=Decimal("40.00"), km_final=Decimal("40.00"),
            valor_rateado=Decimal("74.00"), km_cliente=Decimal("40.00"), valor_km=Decimal("1.85"),
            valor_calculado=Decimal("74.00"), valor_final=Decimal("74.00"),
        )

        preview = visualizar_unificacao(api.pk, local.pk)
        self.assertTrue(preview["can_apply"])
        self.assertEqual(ClienteUnificacao.objects.count(), 0)
        self.assertEqual(relatorio.cliente_id, api.pk)

        audit = unificar_cliente(
            origem_id=api.pk,
            canonico_id=local.pk,
            operador=self.user,
            justificativa="Razão social coincide e revisão cadastral autorizada.",
        )

        relatorio.refresh_from_db()
        legado.refresh_from_db()
        snapshot.refresh_from_db()
        api.refresh_from_db()
        local.refresh_from_db()
        self.assertEqual(relatorio.cliente_id, local.pk)
        self.assertEqual(legado.cliente_vinculado_id, local.pk)
        self.assertEqual(local.nome, "Italianinha Tour")
        self.assertEqual(local.cnpj_cpf, "12.345.678/0001-90")
        self.assertEqual(local.valor_km, Decimal("1.85"))
        self.assertEqual(local.valor_km_observacao, "Tarifa aprovada no cadastro local")
        self.assertEqual(local.email, "financeiro@example.test")
        self.assertEqual(api.unificado_com_id, local.pk)
        self.assertFalse(api.ativo)
        self.assertIsNone(api.cnpj_cpf)
        self.assertEqual(audit.documento_api_normalizado, "12345678000190")
        self.assertEqual(audit.dados_origem_antes["cnpj_cpf"], "12.345.678/0001-90")
        self.assertEqual(snapshot.payload, payload_snapshot)
        self.assertEqual(snapshot.checksum, "a" * 64)
        self.assertEqual(audit.referencias_transferidas["relatorios.RelatorioTecnico.cliente"], 1)
        self.assertEqual(RelatorioCliente.objects.filter(cliente=local).count(), 2)
        self.assertEqual(DespesaCliente.objects.filter(cliente=local).count(), 2)
        self.assertEqual(DespesaRateio.objects.filter(cliente=local).count(), 2)
        self.assertEqual(TrechoKMCliente.objects.filter(cliente=local).count(), 2)
        self.assertEqual(TrechoRateioKM.objects.filter(cliente=local).count(), 2)
        self.assertEqual(DespesaRateio.objects.filter(cliente=local).aggregate(total=Sum("valor_final"))["total"], Decimal("42.00"))
        self.assertEqual(TrechoRateioKM.objects.filter(cliente=local).aggregate(total=Sum("valor_final"))["total"], Decimal("222.00"))

    def test_tarifas_divergentes_bloqueiam_sem_alterar_registros(self):
        api, local = self._clientes(api_rate=Decimal("1.78"))
        preview = visualizar_unificacao(api.pk, local.pk)
        self.assertFalse(preview["can_apply"])
        with self.assertRaises(ValidationError):
            unificar_cliente(
                origem_id=api.pk,
                canonico_id=local.pk,
                operador=self.user,
                justificativa="Não aplicar enquanto as tarifas divergirem.",
            )
        api.refresh_from_db()
        self.assertIsNone(api.unificado_com_id)
        self.assertEqual(ClienteUnificacao.objects.count(), 0)

    def test_id_api_canonico_preserva_tarifa_local_e_atualiza_sem_cnpj_duplicado(self):
        api, local = self._clientes()
        report = RelatorioLegado.objects.create(
            numero_original_legado="LEGADO-UNIFICACAO-02",
            cliente_vinculado=local,
            cliente_nome="Italianinha legado",
            total_despesas=Decimal("100.00"),
        )
        preview = visualizar_unificacao(local.pk, api.pk)
        self.assertTrue(preview["can_apply"])

        audit = unificar_cliente(
            origem_id=local.pk,
            canonico_id=api.pk,
            operador=self.user,
            justificativa="Cadastro API canônico; tarifa local preservada.",
        )

        api.refresh_from_db()
        local.refresh_from_db()
        report.refresh_from_db()
        self.assertEqual(report.cliente_vinculado_id, api.pk)
        self.assertEqual(local.unificado_com_id, api.pk)
        self.assertEqual(api.valor_km, Decimal("1.85"))
        self.assertEqual(api.contato, "Contato local")
        self.assertEqual(api.cnpj_cpf, "12.345.678/0001-90")
        self.assertIsNone(local.cnpj_cpf)
        self.assertEqual(audit.documento_api_normalizado, "12345678000190")
        self.assertEqual(Cliente.objects.filter(cnpj_cpf="12.345.678/0001-90").count(), 1)

    def test_colisao_de_referencia_one_to_one_bloqueia_fusao(self):
        api, local = self._clientes()
        choices = [value for value, _ in EmpresaGrupo.choices]
        EmpresaGrupoCliente.objects.create(empresa_grupo=choices[0], cliente=api)
        EmpresaGrupoCliente.objects.create(empresa_grupo=choices[1], cliente=local)
        preview = visualizar_unificacao(api.pk, local.pk)
        self.assertFalse(preview["can_apply"])
        self.assertTrue(any(item["modelo"].endswith("EmpresaGrupoCliente") for item in preview["colisoes"]))

    def test_sincronizacao_futura_resolve_alias_e_atualiza_canonico(self):
        api, local = self._clientes()
        unificar_cliente(
            origem_id=api.pk,
            canonico_id=local.pk,
            operador=self.user,
            justificativa="Cadastro consolidado com evidência documental e revisão.",
        )
        canonical, consolidated = resolver_cliente_api("12345678000190")
        self.assertTrue(consolidated)
        self.assertEqual(canonical.pk, local.pk)

        data = {
            "nome": "Italianinha Tour Atualizada",
            "cnpj_cpf": "12345678000190",
            "razao_social": "Italianinha Transportes de Passageiros LTDA",
            "nome_fantasia": "Italianinha Tour Atualizada",
            "cep": "85887000",
            "uf": "PR",
            "cidade": "Matelândia",
            "logradouro": "BR 277",
            "numero": "100",
            "bairro": "Centro",
            "complemento": "",
            "telefone": "45999990001",
            "ativo": True,
            "api_created_at": None,
            "api_updated_at": None,
            "hash_dados_api": "new-api-hash",
        }
        status, updated = criar_ou_atualizar_cliente(data, force=True)
        self.assertEqual(status, "atualizado")
        self.assertEqual(updated.pk, local.pk)
        self.assertEqual(Cliente.objects.count(), 2)
        self.assertEqual(updated.valor_km, Decimal("1.85"))
        self.assertEqual(updated.nome, "Italianinha Tour Atualizada")
        self.assertEqual(ClienteUnificacao.objects.count(), 1)

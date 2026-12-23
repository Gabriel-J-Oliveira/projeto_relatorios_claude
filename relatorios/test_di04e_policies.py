from datetime import date
from decimal import Decimal
from django.test import TestCase
from relatorios.models import (
    CategoriaDespesaCorporativa,
    EmpresaGrupo,
    EscopoPoliticaValor,
    ModalidadeSolicitacaoCorporativa,
    OrigemSolicitacaoCorporativa,
    PoliticaValor,
    PoliticaValorEmpresaGrupo,
    Tecnico,
)
from relatorios.services.corporate_reports_service import (
    SolicitacaoCorporativaError,
    criar_solicitacao_corporativa,
    enviar_para_conferencia,
)
from relatorios.services.politica_valor_service import resolver_politica_corporativa

class CorporatePolicyResolutionTests(TestCase):
    def policy(self, *, scope, amount, start, end=None, mode=ModalidadeSolicitacaoCorporativa.ALIMENTACAO):
        return PoliticaValor.objects.create(
            escopo=scope, chave='DA', descricao='Alimentação corporativa',
            tipo_politica=PoliticaValor.TipoPolitica.REFEICAO,
            modalidade_corporativa=mode, limite_valor=amount,
            vigencia_inicio=start, vigencia_fim=end,
        )

    def test_company_policy_wins_and_expired_policy_is_not_selected(self):
        self.policy(scope=EscopoPoliticaValor.GLOBAL, amount=Decimal('100'), start=date(2026, 1, 1))
        specific = self.policy(scope=EscopoPoliticaValor.EMPRESAS, amount=Decimal('75'), start=date(2026, 2, 1))
        PoliticaValorEmpresaGrupo.objects.create(politica=specific, empresa_grupo=EmpresaGrupo.CONTROLSUL)
        snapshot = resolver_politica_corporativa(
            modalidade=ModalidadeSolicitacaoCorporativa.ALIMENTACAO,
            data=date(2026, 3, 1), empresa_grupo=EmpresaGrupo.CONTROLSUL,
        )
        self.assertEqual(snapshot['id'], specific.pk)
        self.assertEqual(snapshot['limite_valor'], '75.00')
        self.assertEqual(snapshot['empresa_grupo'], EmpresaGrupo.CONTROLSUL)

    def test_policy_requirements_are_snapshotted_and_default_is_absent(self):
        policy = self.policy(scope=EscopoPoliticaValor.GLOBAL, amount=Decimal('50'), start=date(2026, 1, 1))
        policy.exigir_comprovante = True
        policy.limite_diarias = 2
        policy.save(update_fields=['exigir_comprovante', 'limite_diarias'])
        snapshot = resolver_politica_corporativa(
            modalidade=ModalidadeSolicitacaoCorporativa.ALIMENTACAO,
            data=date(2026, 3, 1),
        )
        policy.exigir_comprovante = False
        policy.save(update_fields=['exigir_comprovante'])
        self.assertTrue(snapshot['exigir_comprovante'])
        self.assertEqual(snapshot['limite_diarias'], 2)
        self.assertIsNone(snapshot['valor_km'])

    def test_overlapping_company_policies_are_scoped_to_modality(self):
        from relatorios.services.politica_valor_service import politicas_empresariais_conflitantes
        current = self.policy(scope=EscopoPoliticaValor.EMPRESAS, amount=Decimal('70'), start=date(2026, 1, 1))
        PoliticaValorEmpresaGrupo.objects.create(politica=current, empresa_grupo=EmpresaGrupo.CONTROLSUL)
        other = self.policy(scope=EscopoPoliticaValor.EMPRESAS, amount=Decimal('35'), start=date(2026, 1, 1), mode=ModalidadeSolicitacaoCorporativa.HOTEL)
        PoliticaValorEmpresaGrupo.objects.create(politica=other, empresa_grupo=EmpresaGrupo.CONTROLSUL)
        self.assertFalse(politicas_empresariais_conflitantes(current, [EmpresaGrupo.CONTROLSUL]).exists())


class CorporatePolicyApplicationTests(TestCase):
    def setUp(self):
        from django.contrib.auth import get_user_model
        from django.utils import timezone

        self.user = get_user_model().objects.create_user(username="di04e-policy-test")
        self.technician = Tecnico.objects.create(
            nome="Beneficiário de teste DI04E",
            email="di04e-policy-test@example.test",
            ativo=True,
        )
        self.today = timezone.localdate()

    def test_km_tariff_and_policy_terms_are_snapshotted_on_submission(self):
        policy = PoliticaValor.objects.create(
            escopo=EscopoPoliticaValor.GLOBAL,
            chave="DKM",
            descricao="KM corporativo de teste",
            tipo_politica=PoliticaValor.TipoPolitica.VALOR_KM,
            modalidade_corporativa=ModalidadeSolicitacaoCorporativa.QUILOMETRAGEM,
            valor_km=Decimal("2.00"),
            vigencia_inicio=self.today,
        )
        payload = {
            "owner": self.technician.nome,
            "company": EmpresaGrupo.CONTROLSUL,
            "purpose": "Teste DI-04E de snapshot da tarifa",
            "lines": [{
                "id": "km-policy", "category": CategoriaDespesaCorporativa.QUILOMETRAGEM,
                "date": self.today.isoformat(), "origin": "Origem teste", "destination": "Destino teste",
                "initial": "100", "final": "150", "docType": "",
            }],
        }
        request = criar_solicitacao_corporativa(
            origem=OrigemSolicitacaoCorporativa.DESPESAS_AVULSAS,
            modalidade=ModalidadeSolicitacaoCorporativa.QUILOMETRAGEM,
            criado_por=self.user,
            dados_formulario=payload,
        )
        request = enviar_para_conferencia(request, ator=self.user)
        item = request.itens.get()
        self.assertEqual(item.valor_solicitado, Decimal("100.00"))
        self.assertEqual(item.tarifa_km_snapshot, Decimal("2.00"))
        self.assertEqual(item.politica_snapshot["id"], policy.pk)
        self.assertEqual(Decimal(item.politica_snapshot["valor_km"]), Decimal("2.00"))

        policy.valor_km = Decimal("3.00")
        policy.save(update_fields=["valor_km"])
        item.refresh_from_db()
        self.assertEqual(Decimal(item.politica_snapshot["valor_km"]), Decimal("2.00"))
        self.assertEqual(item.valor_solicitado, Decimal("100.00"))

    def test_document_requirement_blocks_submission_without_repricing_draft(self):
        policy = PoliticaValor.objects.create(
            escopo=EscopoPoliticaValor.GLOBAL,
            chave="DA",
            descricao="Documento fiscal obrigatório DI-04E",
            tipo_politica=PoliticaValor.TipoPolitica.REFEICAO,
            modalidade_corporativa=ModalidadeSolicitacaoCorporativa.ALIMENTACAO,
            exigir_documento_fiscal=True,
            vigencia_inicio=self.today,
        )
        payload = {
            "owner": self.technician.nome,
            "company": EmpresaGrupo.CONTROLSUL,
            "lines": [{
                "id": "meal-policy", "category": CategoriaDespesaCorporativa.ALIMENTACAO,
                "date": self.today.isoformat(), "place": "Local de teste", "why": "Teste DI-04E",
                "amount": "40.00", "payer": "Colaborador", "docType": "recibo",
            }],
        }
        request = criar_solicitacao_corporativa(
            origem=OrigemSolicitacaoCorporativa.DESPESAS_AVULSAS,
            modalidade=ModalidadeSolicitacaoCorporativa.ALIMENTACAO,
            criado_por=self.user,
            dados_formulario=payload,
        )
        draft_amount = request.itens.get().valor_solicitado
        self.assertEqual(request.itens.get().politica_snapshot, {})
        with self.assertRaises(SolicitacaoCorporativaError):
            enviar_para_conferencia(request, ator=self.user)
        request.refresh_from_db()
        self.assertEqual(request.status, "rascunho")
        self.assertEqual(request.itens.get().valor_solicitado, draft_amount)
        self.assertTrue(policy.pk)

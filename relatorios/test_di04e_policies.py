from datetime import date
from decimal import Decimal
from django.test import TestCase
from relatorios.models import EmpresaGrupo, EscopoPoliticaValor, ModalidadeSolicitacaoCorporativa, PoliticaValor, PoliticaValorEmpresaGrupo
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

from types import SimpleNamespace
from unittest.mock import Mock
from decimal import Decimal

from django.template.loader import render_to_string
from django.test import SimpleTestCase

from .services.pdf_interno_service import (
    _aplicar_visao_contabil,
    _distribuicao_snapshot,
    _km_excedente_snapshot,
    _relatorio_snapshot,
    _totais_snapshot,
    _trechos_snapshot,
    _relatorio_vivo,
)


class PdfInternoVisualTests(SimpleTestCase):
    @staticmethod
    def criar_pdf_contabil(*, trechos=None, km_excedente=None, totais=None, status="aprovado", tipo_reembolso="reembolsavel"):
        return SimpleNamespace(
            despesas=[],
            trechos=trechos or [],
            km_excedente=km_excedente or SimpleNamespace(km_total=0, observacao="", rateios=[], total_reembolso_tecnico=0, total_cliente=0, total_excesso_reducao=0),
            totais=totais or SimpleNamespace(
                total_despesas_tecnico=None,
                total_despesas_empresa=None,
                km_total_cobrar_cliente=None,
                km_reembolso_tecnico=None,
                km_percorrido=None,
                km_reembolso_solicitado=None,
                total_a_reembolsar=None,
                total_solicitado=0,
                total_aprovado=0,
                diferenca_removida=0,
                valor_removido_reembolso=0,
                valor_adiantamento=0,
                saldo_aprovado=None,
            ),
            distribuicao_clientes=[],
            relatorio=SimpleNamespace(status=status, tipo_reembolso=tipo_reembolso, tecnico_reembolso_nome="João Exemplo"),
        )

    def test_relatorio_211_equivalente_inclui_deslocamento_interno_sem_dupla_contagem(self):
        payload = {
            "totais": {
                "total_despesas_reembolsaveis": "110.17",
                "total_despesas_empresa": "0.00",
                "total_km_percorrido": "30.89",
                "total_km_reembolso_tecnico": "41.70",
                "valor_km_cobrar_cliente": "57.15",
                "total_a_reembolsar": "151.87",
                "valor_adiantamento": "0.00",
            },
            "km_excedente": {
                "km_total": "3.00",
                "observacao": "Deslocamento na cidade (desvio de rota)",
                "rateios": [{
                    "cliente_nome": "KOLTUN & COLATUSSO LTDA",
                    "km": "3.00",
                    "valor_km": "1.85",
                    "valor_km_control_sul": "1.35",
                    "valor_reembolso_tecnico": "4.05",
                    "valor_calculado": "5.55",
                    "valor_final": "5.55",
                    "excesso_reducao": "1.50",
                }],
            },
            "distribuicao_clientes": {"clientes": [{
                "cliente": {"nome": "KOLTUN & COLATUSSO LTDA"},
                "km_total": "30.89",
                "valor_km_reembolso_tecnico": "41.70",
                "excesso_reducao_km": "15.45",
                "despesas_solicitadas": "110.17",
                "total_solicitado": "151.87",
                "total_aprovado": "151.87",
                "diferenca_removida": "0.00",
                "itens_rejeitados": 0,
                "status_financeiro": "Aprovado",
            }]},
        }
        totais = _totais_snapshot(payload)
        interno = _km_excedente_snapshot(payload)
        pdf = self.criar_pdf_contabil(
            trechos=[SimpleNamespace(
                km=27.89, rejeitado=False, valor_reembolso_tecnico=37.65,
                valor_km_reembolso_tecnico_unitario=1.35, total_final=51.60,
                excesso_reducao=13.95,
            )],
            km_excedente=interno,
            totais=totais,
        )
        pdf.distribuicao_clientes = _distribuicao_snapshot(payload)
        resultado = _aplicar_visao_contabil(pdf)

        self.assertEqual(resultado.km_rota_percorrido, Decimal("27.89"))
        self.assertEqual(resultado.km_interno_percorrido, Decimal("3.00"))
        self.assertEqual(resultado.km_total_percorrido, Decimal("30.89"))
        self.assertEqual(resultado.km_ressarcivel, Decimal("30.89"))
        self.assertEqual(resultado.total_km_reembolso_tecnico, Decimal("41.70"))
        self.assertEqual(resultado.total_km_cobrar_cliente, Decimal("57.15"))
        self.assertEqual(resultado.total_reembolso_tecnico, Decimal("151.87"))
        quilometragem = next(row for row in resultado.lancamentos_contabeis if row.categoria == "Quilometragem")
        self.assertEqual(quilometragem.tecnico, Decimal("41.70"))
        self.assertEqual(resultado.distribuicao_clientes[0].itens_rejeitados, 0)
        self.assertEqual(resultado.km_excedente.rateios[0].valor_reembolso_tecnico, Decimal("4.05"))

    def test_snapshot_preserva_zero_explicito_em_removidos_e_saldo(self):
        totais = _totais_snapshot({"totais": {
            "valor_removido_reembolso": "0.00",
            "diferenca_removida": "25.00",
            "total_a_reembolsar": "0.00",
            "saldo_aprovado": "90.00",
        }})
        self.assertEqual(totais.valor_removido_reembolso, Decimal("0.00"))
        self.assertEqual(totais.saldo_aprovado, Decimal("0.00"))

    def test_fallback_distingue_km_percorrido_e_ressarcivel_com_trecho_rejeitado(self):
        pdf = self.criar_pdf_contabil(
            trechos=[
                SimpleNamespace(km=10, rejeitado=False, valor_reembolso_tecnico=13.50, valor_km_reembolso_tecnico_unitario=1.35, total_final=18.50, excesso_reducao=5),
                SimpleNamespace(km=5, rejeitado=True, valor_reembolso_tecnico=0, valor_km_reembolso_tecnico_unitario=1.35, total_final=0, excesso_reducao=0),
            ],
            km_excedente=SimpleNamespace(km_total=3, observacao="Cidade", rateios=[SimpleNamespace(valor_reembolso_tecnico=4.05, valor_final=5.55, valor_km_control_sul=1.35, excesso_reducao=1.50)]),
            totais=SimpleNamespace(total_despesas_tecnico=20, total_despesas_empresa=0, km_total_cobrar_cliente=None, km_reembolso_tecnico=None, km_percorrido=None, km_reembolso_solicitado=None, total_a_reembolsar=None, total_solicitado=0, total_aprovado=0, diferenca_removida=0, valor_removido_reembolso=0, valor_adiantamento=2, saldo_aprovado=None),
        )
        resultado = _aplicar_visao_contabil(pdf)
        self.assertEqual(resultado.km_total_percorrido, Decimal("18.00"))
        self.assertEqual(resultado.km_ressarcivel, Decimal("13.00"))
        self.assertTrue(resultado.km_divergencia_ressarcivel)
        self.assertEqual(resultado.total_km_reembolso_tecnico, Decimal("17.55"))
        self.assertEqual(resultado.total_reembolso_tecnico, Decimal("35.55"))
        self.assertFalse(resultado.exibe_composicao_tarifa)

    def test_apenas_deslocamento_interno_aparece_na_composicao(self):
        pdf = self.criar_pdf_contabil(
            km_excedente=SimpleNamespace(km_total=3, observacao="Cidade", rateios=[SimpleNamespace(valor_reembolso_tecnico=4.05, valor_final=5.55, valor_km_control_sul=1.35, excesso_reducao=1.50)]),
            totais=SimpleNamespace(total_despesas_tecnico=0, total_despesas_empresa=0, km_total_cobrar_cliente=5.55, km_reembolso_tecnico=4.05, km_percorrido=3, km_reembolso_solicitado=4.05, total_a_reembolsar=4.05, total_solicitado=0, total_aprovado=0, diferenca_removida=0, valor_removido_reembolso=0, valor_adiantamento=0, saldo_aprovado=4.05),
        )
        resultado = _aplicar_visao_contabil(pdf)
        self.assertEqual(resultado.km_rota_percorrido, 0)
        self.assertEqual(resultado.km_total_percorrido, Decimal("3.00"))
        self.assertEqual(resultado.total_km_reembolso_tecnico, Decimal("4.05"))
        self.assertTrue(resultado.exibe_composicao_tarifa)
        self.assertEqual(resultado.km_composicao, "3.00 km × R$ 1.35/km = R$ 4.05")

    def test_tarifas_distintas_nao_geram_media_apresentada_como_tarifa(self):
        pdf = self.criar_pdf_contabil(
            trechos=[SimpleNamespace(km=10, rejeitado=False, valor_reembolso_tecnico=13.50, valor_km_reembolso_tecnico_unitario=1.35, total_final=18.50, excesso_reducao=5), SimpleNamespace(km=10, rejeitado=False, valor_reembolso_tecnico=15, valor_km_reembolso_tecnico_unitario=1.50, total_final=18, excesso_reducao=3)],
            totais=SimpleNamespace(total_despesas_tecnico=0, total_despesas_empresa=0, km_total_cobrar_cliente=36.50, km_reembolso_tecnico=28.50, km_percorrido=20, km_reembolso_solicitado=28.50, total_a_reembolsar=28.50, total_solicitado=0, total_aprovado=0, diferenca_removida=0, valor_removido_reembolso=0, valor_adiantamento=0, saldo_aprovado=28.50),
        )
        resultado = _aplicar_visao_contabil(pdf)
        self.assertIsNone(resultado.tarifa_km_uniforme)
        self.assertFalse(resultado.exibe_composicao_tarifa)

    def test_snapshot_historico_sem_campos_novos_usa_detalhes_sem_dupla_soma(self):
        payload = {"trechos_km": [{
            "km": "12.00",
            "valor_reembolso_tecnico": "16.20",
            "valor_km_reembolso_tecnico": "1.35",
            "valor_cobranca_cliente": "22.20",
            "valor_cobranca_calculado": "22.20",
            "rejeitado": False,
        }]}
        pdf = self.criar_pdf_contabil(
            trechos=_trechos_snapshot(payload),
            km_excedente=_km_excedente_snapshot(payload),
            totais=_totais_snapshot(payload),
        )
        resultado = _aplicar_visao_contabil(pdf)
        self.assertEqual(resultado.km_total_percorrido, Decimal("12.00"))
        self.assertEqual(resultado.total_km_reembolso_tecnico, Decimal("16.20"))
        self.assertEqual(resultado.total_km_cobrar_cliente, Decimal("22.20"))
        self.assertEqual(resultado.total_reembolso_tecnico, Decimal("16.20"))

    def test_rateios_de_multiplos_clientes_preservam_tarifas_e_componentes(self):
        interno = _km_excedente_snapshot({"km_excedente": {
            "km_total": "2.00",
            "rateios": [
                {"cliente_nome": "Cliente A", "km": "1.00", "valor_km": "1.80", "valor_km_control_sul": "1.35", "valor_reembolso_tecnico": "1.35", "valor_calculado": "1.80", "valor_final": "1.80", "excesso_reducao": "0.45"},
                {"cliente_nome": "Cliente B", "km": "1.00", "valor_km": "2.00", "valor_km_control_sul": "1.35", "valor_reembolso_tecnico": "1.35", "valor_calculado": "2.00", "valor_final": "2.00", "excesso_reducao": "0.65"},
            ],
        }})
        pdf = self.criar_pdf_contabil(
            km_excedente=interno,
            totais=SimpleNamespace(total_despesas_tecnico=0, total_despesas_empresa=0, km_total_cobrar_cliente=Decimal("3.80"), km_reembolso_tecnico=Decimal("2.70"), km_percorrido=Decimal("2.00"), km_reembolso_solicitado=Decimal("2.70"), total_a_reembolsar=Decimal("2.70"), total_solicitado=0, total_aprovado=0, diferenca_removida=0, valor_removido_reembolso=0, valor_adiantamento=0, saldo_aprovado=Decimal("2.70")),
        )
        resultado = _aplicar_visao_contabil(pdf)
        self.assertEqual(len(resultado.km_excedente.rateios), 2)
        self.assertEqual([r.cliente for r in resultado.km_excedente.rateios], ["Cliente A", "Cliente B"])
        self.assertEqual([r.valor_km for r in resultado.km_excedente.rateios], [Decimal("1.80"), Decimal("2.00")])
        self.assertEqual(resultado.total_km_cobrar_cliente, Decimal("3.80"))
        self.assertEqual(resultado.total_km_reembolso_tecnico, Decimal("2.70"))
        self.assertTrue(resultado.exibe_composicao_tarifa)

    def test_despesas_empresa_adiantamento_e_saldos_preservam_composicao(self):
        pdf = self.criar_pdf_contabil(
            trechos=[SimpleNamespace(km=10, rejeitado=False, valor_reembolso_tecnico=13.50, valor_km_reembolso_tecnico_unitario=1.35, total_final=18.50, excesso_reducao=5)],
            totais=SimpleNamespace(total_despesas_tecnico=None, total_despesas_empresa=None, km_total_cobrar_cliente=18.50, km_reembolso_tecnico=13.50, km_percorrido=10, km_reembolso_solicitado=13.50, total_a_reembolsar=None, total_solicitado=0, total_aprovado=0, diferenca_removida=0, valor_removido_reembolso=0, valor_adiantamento=10, saldo_aprovado=None),
        )
        pdf.despesas = [
            SimpleNamespace(quem_pagou="tecnico", tipo_codigo="alimentacao", aprovado=Decimal("50.00")),
            SimpleNamespace(quem_pagou="empresa", tipo_codigo="hospedagem", aprovado=Decimal("40.00")),
        ]
        resultado = _aplicar_visao_contabil(pdf)
        self.assertEqual(resultado.total_despesas_tecnico_aprovadas, Decimal("50.00"))
        self.assertEqual(resultado.total_despesas_empresa_aprovadas, Decimal("40.00"))
        self.assertEqual(resultado.total_reembolso_tecnico, Decimal("53.50"))
        self.assertEqual(resultado.status_valor_beneficiario, "Valor aprovado para pagamento")

        pdf.totais.valor_adiantamento = Decimal("63.50")
        resultado = _aplicar_visao_contabil(pdf)
        self.assertEqual(resultado.total_reembolso_tecnico, Decimal("0.00"))
        self.assertEqual(resultado.status_valor_beneficiario, "Sem valor líquido a pagar")

        pdf.totais.valor_adiantamento = Decimal("70.00")
        resultado = _aplicar_visao_contabil(pdf)
        self.assertEqual(resultado.total_reembolso_tecnico, Decimal("-6.50"))
        self.assertEqual(resultado.status_valor_beneficiario, "Saldo a devolver à empresa")

    def test_nao_reembolsavel_e_rejeitado_nao_sugerem_pagamento_ou_cobranca(self):
        pdf = self.criar_pdf_contabil(tipo_reembolso="nao_reembolsavel")
        pdf.totais.total_despesas_tecnico = Decimal("35.00")
        pdf.totais.total_a_reembolsar = Decimal("35.00")
        resultado = _aplicar_visao_contabil(pdf)
        self.assertEqual(resultado.status_valor_beneficiario, "Custo da empresa responsável")
        self.assertFalse(resultado.exibe_cobranca_cliente)

        pdf = self.criar_pdf_contabil(status="rejeitado")
        pdf.totais.total_a_reembolsar = Decimal("35.00")
        resultado = _aplicar_visao_contabil(pdf)
        self.assertEqual(resultado.status_valor_beneficiario, "Relatório rejeitado — valor não liberado para pagamento")

    def test_html_distribui_oito_indicadores_e_explica_limite_de_faturamento(self):
        pdf = self.criar_pdf_contabil()
        pdf.distribuicao_clientes = [SimpleNamespace(
            cliente="Cliente de teste extenso", motivo_viagem="Reunião técnica",
            km_total=Decimal("12.00"), valor_km_reembolso_tecnico=Decimal("16.20"),
            excesso_reducao_km=Decimal("3.00"), despesas_solicitadas=Decimal("50.00"),
            total_solicitado=Decimal("66.20"), total_aprovado=Decimal("60.00"),
            diferenca_removida=Decimal("6.20"), itens_rejeitados=1,
            status_financeiro="Ajustado", tem_divergencia=True,
        )]
        pdf = _aplicar_visao_contabil(pdf)
        pdf.relatorio.empresa_grupo_label = "Empresa"
        pdf.relatorio.tipo_reembolso_label = "Reembolsável"
        pdf.relatorio.tipo_relatorio_label = "Operacional"
        pdf.relatorio.cliente_principal = "Cliente de teste extenso"
        pdf.relatorio.cliente_extra_count = 0
        pdf.relatorio.clientes = []
        pdf.relatorio.cidade_principal = "Cascavel/PR"
        pdf.relatorio.cidade_extra_count = 0
        pdf.relatorio.cidades = []
        pdf.relatorio.data_inicio = None
        pdf.relatorio.data_fim = None
        pdf.relatorio.tecnicos = []
        pdf.relatorio.status_label = "Aprovado"
        pdf.relatorio.identificador = "T-TESTE"
        pdf.relatorio.numero = "T-TESTE"
        pdf.relatorio.aprovado_em = None
        pdf.relatorio.tecnico_reembolso_fallback_historico = False
        pdf.emitido_em = None
        pdf.usuario_gerador = None
        pdf.despesas = []
        pdf.avisos = []
        pdf.justificativas = []
        pdf.historicos = []
        pdf.anexos = []
        html = render_to_string("relatorios/pdf/interno.html", {"pdf": pdf, "empresa": "CONTROLSUL"})
        for rotulo in (
            "Quilometragem", "Reembolso de KM ao técnico", "Excesso/redução de KM",
            "Despesas solicitadas", "Total solicitado", "Total aprovado",
            "Diferença", "Itens rejeitados",
        ):
            self.assertIn(rotulo, html)
        self.assertIn("não representa necessariamente cobrança ou faturamento", html)
        self.assertIn("Cliente de teste extenso", html)

    def test_snapshot_lista_participantes_e_beneficiario(self):
        nomes = ["André da Silva", "João José de Oliveira", "Patrícia Gonçalves"]
        relatorio = _relatorio_snapshot({"relatorio": {"tecnico_reembolso": {"nome": nomes[1]}}, "tecnicos": [{"nome": n} for n in nomes]})
        html = render_to_string("relatorios/pdf/interno.html", {"pdf": SimpleNamespace(relatorio=relatorio, total_reembolso_tecnico=0, status_valor_beneficiario="Sem valor líquido a pagar"), "empresa": "CONTROLSUL GESTÃO EMPRESARIAL"})
        for nome in nomes:
            self.assertIn(nome, html)
        self.assertIn("Técnicos participantes", html)
        self.assertIn("Beneficiário do reembolso", html)
        self.assertIn("Sem valor líquido a pagar", html)
        self.assertIn("CONTROLSUL GESTÃO EMPRESARIAL", html)

    def test_fallback_vivo_unico_tecnico_e_multiplos(self):
        relatorio = Mock()
        relatorio.clientes_exibicao.return_value = []
        relatorio.tecnicos_exibicao.return_value = [SimpleNamespace(nome="Maria")]
        relatorio.cidades_exibicao.return_value = []
        relatorio.tecnico_reembolso_id = None
        relatorio.aprovado_por = None
        contexto = _relatorio_vivo(relatorio)
        self.assertEqual(contexto.tecnico_reembolso_nome, "Maria")
        self.assertTrue(contexto.tecnico_reembolso_fallback_historico)
        self.assertEqual(contexto.tecnicos[0].nome, "Maria")
        relatorio.tecnicos_exibicao.return_value.append(SimpleNamespace(nome="João"))
        contexto = _relatorio_vivo(relatorio)
        self.assertEqual(contexto.tecnico_reembolso_nome, "Não informado")
        self.assertFalse(contexto.tecnico_reembolso_fallback_historico)
        relatorio.tecnico_reembolso_id = 2
        relatorio.tecnico_reembolso.nome = "João"
        contexto = _relatorio_vivo(relatorio)
        self.assertEqual(contexto.tecnico_reembolso_nome, "João")
        self.assertFalse(contexto.tecnico_reembolso_fallback_historico)

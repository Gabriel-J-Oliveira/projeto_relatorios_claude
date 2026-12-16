import gc
from datetime import date, datetime, timezone
from decimal import Decimal
from types import SimpleNamespace
from unittest.mock import Mock

from django.template.loader import render_to_string
from django.test import SimpleTestCase
from django.utils.translation import override

from .services.pdf_interno_layout import TABLE_WIDTH, logo_controlsul_uri, montar_tabelas_pdf_interno
from .services.pdf_interno_service import (
    _aplicar_visao_contabil,
    _distribuicao_snapshot,
    _km_excedente_snapshot,
    _justificativas_snapshot,
    _justificativas_vivas,
    _relatorio_snapshot,
    _totais_snapshot,
    _trechos_snapshot,
    _relatorio_vivo,
)
from .services.pdf_table_layout import (
    Column, Line, Row, _pango_modules, criar_medidor_texto, dimensionar_tabela,
)


def _medir_teste(text, size, bold):
    return len(text) * size * (0.68 if bold else 0.60)


class PdfInternoTabelasTests(SimpleTestCase):
    def test_medidor_nativo_mantem_fontconfig_apos_coleta(self):
        if _pango_modules() is None:
            self.skipTest("Pango nativo indisponivel")
        medir = criar_medidor_texto()
        gc.collect()
        self.assertGreater(medir("WWW", 10, False), medir("iii", 10, False))
        self.assertGreater(medir("R$ 151,87", 10, True), 0)

    def test_reserva_colunas_criticas_com_base_em_todas_as_linhas(self):
        columns = (Column("ID", "id"), Column("Descrição", priority=1), Column("Total", "money"))
        short = Row(((Line("#753"),), (Line("Alimentação"),), (Line("R$ 1,00"),)))
        long = Row(((Line("#987654321"),), (Line("Despesa extensa " * 5),), (Line("R$ 1234567890,12"),)))
        one = dimensionar_tabela(columns, (short,), 350, _medir_teste)
        many = dimensionar_tabela(columns, (short,) * 49 + (long,), 350, _medir_teste)
        reversed_rows = dimensionar_tabela(columns, (long,) + (short,) * 49, 350, _medir_teste)
        widths = [float(width.removesuffix("px")) for width in many.widths]
        self.assertEqual(many.widths, reversed_rows.widths)
        self.assertLessEqual(sum(widths), 350)
        self.assertGreaterEqual(widths[0], _medir_teste("#987654321", 10, False))
        self.assertGreaterEqual(widths[2], _medir_teste("R$ 1234567890,12", 10, False))
        self.assertGreater(widths[2], float(one.widths[2].removesuffix("px")))

    def test_tenta_espacamento_e_fonte_antes_da_apresentacao_alternativa(self):
        columns = (Column("ID", "id"), Column("Data", "date"))
        rows = (Row(((Line("#123456789"),), (Line("25/11/2026"),))),)
        self.assertEqual(dimensionar_tabela(columns, rows, 133, _medir_teste).density, "tight")
        self.assertEqual(dimensionar_tabela(columns, rows, 125, _medir_teste).density, "small-type")
        self.assertFalse(dimensionar_tabela(columns, rows, 100, _medir_teste).widths)

    def test_registro_extremo_preserva_texto_e_rotulos_no_fallback(self):
        text = "Documento" * 300
        columns = (Column("Documento", "long", maximum=60), Column("Total", "money"))
        rows = (Row(((Line(text),), (Line("R$ 1234567890,12"),))),)
        # Restrict the document column with another flexible column present.
        columns += (Column("Descrição", priority=1),)
        rows = (Row(rows[0].cells + ((Line("Não truncar também."),),)),)
        table = dimensionar_tabela(columns, rows, 300, _medir_teste)
        html = render_to_string("relatorios/pdf/partials/_interno_data_table.html", {"table": table})
        self.assertFalse(table.widths)
        self.assertIn('<div class="table-records">', html)
        self.assertIn("<dt>Documento</dt>", html)
        self.assertIn(text, html)
        self.assertIn("R$ 1234567890,12", html)

    @override("pt-br")
    def test_tabela_despesas_mede_e_renderiza_o_mesmo_conteudo(self):
        despesas = [
            SimpleNamespace(item_id=num, data=date(2026, 11, 25), descricao="Almoço e reunião com o cliente",
                            numero_documento="ABC123" * 8, tipo="Material / Ferramentas", clientes_rateio="Cliente A; Cliente B",
                            valor_politica=Decimal("120.00"), politica_descricao="Política de atendimento em município de fronteira",
                            solicitado=Decimal("9876543210.99"), aprovado=Decimal("120.00"),
                            rejeitado=False, badge="warning", status="AJUSTADO")
            for num in (7, 753, 123456789)
        ]
        pdf = SimpleNamespace(despesas_tecnico=despesas, despesas_empresa=despesas[:1], trechos=[],
                              km_excedente=SimpleNamespace(km_total=0), km_total_percorrido=0,
                              total_km_reembolso_tecnico=0, total_km_cobrar_cliente=0,
                              total_excesso_reducao_km=0, lancamentos_contabeis=[])
        for table in montar_tabelas_pdf_interno(pdf, _medir_teste).values():
            if table.rows:
                self.assertTrue(table.widths)
                self.assertLessEqual(sum(float(w.removesuffix("px")) for w in table.widths), TABLE_WIDTH)
        table = montar_tabelas_pdf_interno(pdf, _medir_teste)["tecnico"]
        html = render_to_string("relatorios/pdf/partials/_interno_data_table.html", {"table": table})
        self.assertEqual(html.count("<col style="), 9)
        self.assertIn('class="cell-id">#753', html)
        self.assertIn('class="cell-date">25/11/2026', html)
        self.assertIn('class="cell-money">R$ 9876543210,99', html)
        self.assertIn("Política de atendimento em município de fronteira", html)
        self.assertIn("ABC123" * 8, html)


class PdfInternoJustificativasTests(SimpleTestCase):
    def test_snapshot_preserva_eventos_distintos_e_so_atribui_metadados_registrados(self):
        quando = "2026-11-30T16:43:00-03:00"
        payload = {
            "observacoes": [
                {"titulo": "Justificativa financeira", "texto": "Ajustar técnicos nas refeições."},
                {"titulo": "Despesa 753", "texto": "Mesmo motivo de outro item."},
                {"titulo": "Observações gerais", "texto": "Texto histórico sem vínculo."},
            ],
            "despesas": [{"id": 753, "rateios": [{"motivo_ajuste": "Ajuste sem evento correspondente."}]}],
            "historico": [
                {"tipo_evento": "ajuste_solicitado", "data_hora": quando, "usuario": {"nome": "João Exemplo"},
                 "dados_json": {"motivo": "Ajustar técnicos nas refeições."}},
                {"tipo_evento": "item_rejeitado", "data_hora": quando, "usuario": {"nome": "Outra pessoa"},
                 "dados_json": {"motivo": "Mesmo motivo de outro item.", "tipo_item": "trecho", "item_id": 753}},
                {"tipo_evento": "ajuste_solicitado", "data_hora": quando,
                 "dados_json": {"motivo": "Primeira devolução do relatório."}},
            ],
        }
        notes = _justificativas_snapshot(payload)
        self.assertEqual(len(notes), 6)
        self.assertEqual(notes[0].autor, "João Exemplo")
        self.assertEqual(notes[0].data_hora.isoformat(), quando)
        self.assertEqual(notes[0].acao, "Financeiro solicitou ajustes")
        self.assertIsNone(notes[1].autor)
        self.assertIsNone(notes[2].data_hora)
        self.assertIsNone(notes[3].acao)
        self.assertEqual(notes[4].titulo, "Trecho KM 753")
        self.assertIsNone(notes[5].autor)
        html = render_to_string("relatorios/pdf/interno.html", {"pdf": {"justificativas": notes}})
        self.assertIn("Por: João Exemplo", html)
        self.assertIn("Ajuste sem evento correspondente.", html)

    def test_sem_snapshot_nao_inventa_autoria_e_mantem_repeticoes_registradas(self):
        relatorio = Mock(motivo_rejeicao="Ajuste recorrente.")
        relatorio.despesas.all.return_value = []
        relatorio.trechos.all.return_value = []
        eventos = [SimpleNamespace(
            tipo_evento="ajuste_solicitado", data_hora=datetime(2026, 11, 30, h, tzinfo=timezone.utc),
            dados_json={"motivo": "Ajuste recorrente."}, usuario=None,
        ) for h in (18, 19)]
        notes = _justificativas_vivas(relatorio, eventos)
        self.assertEqual(len(notes), 2)
        self.assertNotEqual(notes[0].data_hora, notes[1].data_hora)
        self.assertTrue(all(n.autor is None for n in notes))
        self.assertTrue(all(n.texto == "Ajuste recorrente." for n in notes))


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

    def test_nao_reembolsavel_preserva_reembolso_tecnico_sem_cobranca_cliente(self):
        pdf = self.criar_pdf_contabil(tipo_reembolso="nao_reembolsavel")
        pdf.totais.total_despesas_tecnico = Decimal("35.00")
        pdf.totais.total_a_reembolsar = Decimal("35.00")
        resultado = _aplicar_visao_contabil(pdf)
        self.assertEqual(resultado.total_reembolso_tecnico, Decimal("35.00"))
        self.assertEqual(resultado.status_valor_beneficiario, "Valor aprovado para pagamento")
        self.assertFalse(resultado.exibe_cobranca_cliente)

        pdf.relatorio.tecnico_reembolso_nome = "Técnico beneficiário"
        pdf.relatorio.empresa_grupo_label = "CONTROLSUL"
        html = render_to_string("relatorios/pdf/interno.html", {"pdf": pdf, "empresa": "CONTROLSUL"})
        self.assertIn("Técnico beneficiário", html)
        self.assertIn("Empresa responsável pelo custo: CONTROLSUL", html)
        self.assertIn("Reembolso ao técnico", html)
        self.assertIn("Valor líquido a reembolsar ao técnico", html)
        self.assertNotIn("Saldo contábil (não representa reembolso)", html)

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

    def test_cabecalho_usa_marca_local_e_lista_extensa_sem_limite(self):
        nomes = [f"Técnico {i:02}: Ângela Gonçalves de Albuquerque e Sá" for i in range(1, 81)]
        relatorio = _relatorio_snapshot({"tecnicos": [{"nome": n} for n in nomes]})
        logo_src = logo_controlsul_uri()
        html = render_to_string("relatorios/pdf/interno.html", {"pdf": {"relatorio": relatorio, "logo_src": logo_src}})
        self.assertTrue(logo_src.startswith("file:"))
        self.assertIn(f'src="{logo_src}"', html)
        self.assertNotIn('class="brand-mark"', html)
        self.assertEqual(html.count("<td>Técnico "), len(nomes))
        self.assertIn(nomes[-1], html)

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

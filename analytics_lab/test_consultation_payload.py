from decimal import Decimal
from types import SimpleNamespace as Row
from unittest.mock import Mock, patch

from django.test import SimpleTestCase
from django.urls import get_script_prefix, set_script_prefix

from relatorios.models import StatusRelatorio

from .consultation_payload import build_consultation_payload


def related(*rows):
    return Row(all=lambda: rows)


def attachment(pk, path, expense=None, leg=None):
    return Row(pk=pk, arquivo=Row(name=path), despesa_id=expense, trecho_id=leg,
               nome_original="recibo.pdf", tipo_mime="application/pdf", tamanho_bytes=100)


class ConsultationPayloadTests(SimpleTestCase):
    def test_snapshot_values_rateios_and_proofs_are_not_reconstructed(self):
        rv = Row(
            pk=18, status=StatusRelatorio.APROVADO, identificador="live",
            anexos=related(attachment(81, "stored/old.pdf", expense=71),
                           attachment(82, "stored/new.pdf", leg=91),
                           attachment(83, "stored/unrelated.pdf", expense=999)),
            despesas=related(Row(pk=71, comprovante=Row(name="stored/old.pdf")),
                             Row(pk=72, comprovante=Row(name="stored/replacement.png")),
                             Row(pk=73, comprovante=Row(name="stored/legacy.png"))),
            snapshot_financeiro=Row(payload={
                "relatorio": {"identificador": "RV-HIST", "status_label": "Aprovado",
                              "tecnico_reembolso": {"nome": "Pessoa no snapshot"}},
                "clientes": [{"id": 8, "nome": "Cliente com mesmo nome"},
                             {"id": 9, "nome": "Cliente com mesmo nome"}],
                "totais": {"total_solicitado": "104.66", "total_aprovado": "90.65",
                           "diferenca_removida": "10.05", "valor_km_ressarcir": "0.00",
                           "total_km_reembolso_tecnico": "30.00", "saldo_aprovado": "-8.15"},
                "despesas": [{
                    "id": 71, "descricao": "Despesa congelada", "valor_solicitado": "50.06",
                    "valor_final": "40.01", "observacoes": "Nota registrada",
                    "comprovante": {"path": "stored/old.pdf", "url": "/media/never"},
                    "rateios": [{"cliente_id": 8, "cliente_nome": "Cliente com mesmo nome",
                                 "percentual": "25.22", "valor_original": "9.00", "valor_final": "8.01"}],
                }, {"id": 72, "comprovante": {"path": "stored/original.png"}},
                    {"id": 73, "comprovante": {"path": "stored/legacy.png"}}],
                "trechos_km": [{
                    "id": 91, "origem_endereco_completo": "Rua A, 1", "km": "10.88",
                    "valor_reembolso_tecnico": "10.16", "valor_cobranca_cliente": "22.45",
                    "rateios": [{"cliente_id": 9, "cliente_nome": "Cliente com mesmo nome",
                                 "km_cliente": "0.00", "km_final": "10.88", "valor_km": "1.8132",
                                 "valor_cobranca_cliente": "0.00", "valor_final": "42.00"}],
                }],
                "distribuicao_clientes": {"clientes": [{
                    "cliente": {"id": 8, "nome": "Cliente com mesmo nome"},
                    "total_aprovado": "9.01", "motivo_viagem": "Atendimento",
                }], "erros": ["Divergência registrada"]},
                "historico": [{"acao": "Decisão registrada", "usuario": None}],
            }),
        )
        prefix = get_script_prefix()
        self.addCleanup(set_script_prefix, prefix)
        set_script_prefix("/rv-v2/")
        with patch("analytics_lab.consultation_payload.montar_consulta_relatorio") as legacy:
            result = build_consultation_payload(rv)
        legacy.assert_not_called()
        record, data = result["record"], result["data"]
        self.assertEqual((record["identifier"], record["beneficiary"]), ("RV-HIST", "Pessoa no snapshot"))
        self.assertEqual((data["approved"], data["removed"], data["approvedKm"], data["balance"]),
                         (9065, 1005, 0, -815))
        self.assertIsNone(data["approvedExpenses"])
        self.assertIsNone(data["histories"][0]["author"])
        first, missing, legacy_proof = data["expenses"]
        self.assertEqual(first["allocations"][0]["percent"], "25.22")
        self.assertEqual([file["preview"] for file in first["attachments"]], ["/rv-v2/anexos/81/preview/"])
        self.assertTrue(missing["proofUnavailable"])
        self.assertEqual(missing["attachments"], [])
        self.assertEqual(legacy_proof["attachments"][0]["download"], "/rv-v2/despesas/73/comprovante/baixar/")
        route = data["routes"][0]
        self.assertEqual((route["approved"], route["charge"], route["origin"]), (1016, 2245, "Rua A, 1"))
        self.assertEqual((route["allocations"][0]["km"], route["allocations"][0]["approved"]), ("0.00", 0))
        self.assertEqual(route["attachments"][0]["preview"], "/rv-v2/anexos/82/preview/")
        a, b = data["clientSummaries"]
        self.assertEqual((a["approved"], a["expenseApproved"], a["purpose"], b["approved"]), (901, 801, "Atendimento", None))
        self.assertEqual((a["routes"], b["routes"][0]["approved"], b["expenses"]), ([], 0, []))

    def test_sparse_snapshot_keeps_column_totals_and_no_author_requirement(self):
        rv = Row(
            pk=7, status=StatusRelatorio.REJEITADO, identificador="RV-7",
            get_status_display=lambda: "Rejeitado", anexos=related(), despesas=related(),
            snapshot_financeiro=Row(payload={
                                   "tecnicos": [{"nome": "Participante sem designação financeira"}],
                                   "totais": {"saldo_aprovado": "0.00"}},
                                   total_aprovado=Decimal("0.00"), total_solicitado=Decimal("22.01")),
        )
        data = build_consultation_payload(rv)["data"]
        self.assertEqual((data["approved"], data["requested"], data["balance"]), (0, 2201, 0))
        self.assertEqual(data["expenses"], [])
        self.assertIsNone(data["finalAuthor"])
        self.assertIsNone(build_consultation_payload(rv)["record"]["beneficiary"])
        self.assertIsNone(data["kmCharges"])

    def test_unfinished_report_does_not_read_financial_relations(self):
        rv = Mock(status=StatusRelatorio.CONFERENCIA)
        self.assertIsNone(build_consultation_payload(rv))
        self.assertEqual(rv.mock_calls, [])

    def test_legacy_uses_official_totals_but_does_not_manufacture_item_allocations(self):
        technician = Row(pk=81, nome="Equipe legada")
        rv = Row(
            pk=82, status=StatusRelatorio.APROVADO, identificador="RV-82",
            get_status_display=lambda: "Aprovado", get_tipo_relatorio_display=lambda: "",
            get_tipo_reembolso_display=lambda: "", get_empresa_grupo_display=lambda: "",
            tipo_reembolso="", data_inicio=None, data_fim=None, observacoes="", motivo="",
            tecnicos_exibicao=lambda: [technician], tecnico_responsavel_id=technician.pk,
            clientes_exibicao=lambda: [Row(pk=12, nome="Cliente")],
            clientes_vinculados=related(Row(cliente_id=12, motivo_viagem="Motivo gravado")),
            total_aprovado_km=Decimal("4.00"), total_aprovado_despesas=Decimal("5.60"),
            anexos=related(), despesas=related(), trechos=related(),
        )
        consultation = {
            "relatorio": Row(tecnico_reembolso_nome=technician.nome),
            "cidades": [], "totais": Row(total_aprovado=Decimal("9.60")),
            "km_excedente": Row(km_total=0, observacao=""),
            "historicos": [], "observacoes": [], "finalizado_em": None,
            "distribuicao_clientes": {"clientes": [Row(total_aprovado=Decimal("9.60"))]},
        }
        with patch("analytics_lab.consultation_payload.montar_consulta_relatorio", return_value=consultation):
            data = build_consultation_payload(rv)["data"]
        self.assertEqual((data["source"], data["approved"]), ("legacy", 960))
        client, = data["clientSummaries"]
        self.assertEqual((client["purpose"], client["approved"], client["expenses"]), ("Motivo gravado", None, []))

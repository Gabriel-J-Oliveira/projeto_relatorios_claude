from datetime import date
from decimal import Decimal
from types import SimpleNamespace
from unittest import TestCase
from unittest.mock import patch

from django.db import connection
from django.test.utils import CaptureQueriesContext

from relatorios.services.km_financeiro_service import rateios_efetivos_trecho
from relatorios.services.politica_valor_service import (
    cache_valor_km_control_sul_na_operacao,
    valor_km_control_sul,
)


class DashboardQueryOptimizationTests(TestCase):
    def test_internal_km_policy_is_memoized_only_for_one_operation_and_date(self):
        politica = SimpleNamespace(valor_km=Decimal("1.35"))
        with patch(
            "relatorios.services.politica_valor_service._buscar_chave",
            return_value=politica,
        ) as buscar:
            with cache_valor_km_control_sul_na_operacao():
                self.assertEqual(valor_km_control_sul(date(2026, 1, 1)), Decimal("1.35"))
                self.assertEqual(valor_km_control_sul(date(2026, 1, 1)), Decimal("1.35"))
                self.assertEqual(valor_km_control_sul(date(2026, 1, 2)), Decimal("1.35"))
                self.assertEqual(buscar.call_count, 2)

            valor_km_control_sul(date(2026, 1, 1))
            self.assertEqual(buscar.call_count, 3)

    def test_prefetched_trecho_clients_and_rateios_do_not_issue_queries(self):
        cliente = SimpleNamespace(
            pk=7,
            nome="Cliente de teste",
            razao_social="Cliente de teste",
            nome_fantasia="Cliente de teste",
            valor_km=Decimal("1.85"),
        )
        vinculo = SimpleNamespace(cliente_id=cliente.pk, cliente=cliente)
        rateio = SimpleNamespace(
            cliente_id=cliente.pk,
            cliente=cliente,
            status="auto",
            valor_final=Decimal("0.00"),
            motivo_ajuste="",
        )
        trecho = SimpleNamespace(
            km=Decimal("100.00"),
            rejeitado=False,
            status_financeiro="",
            _prefetched_objects_cache={
                "clientes_vinculados": [vinculo],
                "rateios": [rateio],
            },
        )

        with patch(
            "relatorios.services.km_financeiro_service.valor_km_reembolso_tecnico",
            return_value=Decimal("1.35"),
        ):
            with CaptureQueriesContext(connection) as queries:
                linhas = rateios_efetivos_trecho(trecho)

        self.assertEqual(len(queries), 0)
        self.assertEqual(len(linhas), 1)
        self.assertEqual(linhas[0]["km_cliente"], Decimal("100.00"))
        self.assertEqual(linhas[0]["valor_calculado"], Decimal("185.00"))
        self.assertEqual(linhas[0]["valor_reembolso_tecnico"], Decimal("135.00"))

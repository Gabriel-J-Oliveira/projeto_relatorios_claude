import importlib
import unittest


migration = importlib.import_module(
    "relatorios.migrations.0066_corporate_modalities_and_history"
)


class LegacyModalityBackfillTests(unittest.TestCase):
    def test_single_legacy_category_is_preserved(self):
        self.assertEqual(
            migration.modality_for_legacy_request({"categories": {"hospedagem": [{"amount": 1}]}}),
            ("hotel", ""),
        )

    def test_multiple_categories_are_not_arbitrarily_collapsed(self):
        modality, reason = migration.modality_for_legacy_request(
            {"categories": {"hospedagem": [{"amount": 1}], "alimentação": [{"amount": 2}]}},
            ["alimentacao", "hotel"],
        )
        self.assertEqual((modality, reason), ("legado", "multicategoria"))

    def test_missing_category_stays_unclassified(self):
        self.assertEqual(
            migration.modality_for_legacy_request({}),
            ("legado", "sem_categoria_identificavel"),
        )

    def test_unsupported_single_category_is_not_mislabeled_as_multicategory(self):
        self.assertEqual(
            migration.modality_for_legacy_request({"lines": [{"category": "servico_externo"}]}),
            ("legado", "categoria_nao_classificada"),
        )

    def test_empty_category_tabs_do_not_influence_backfill(self):
        self.assertEqual(
            migration.modality_for_legacy_request(
                {"categories": {"hotel": [{"amount": 1}], "alimentação": []}}
            ),
            ("hotel", ""),
        )

    def test_items_and_payload_are_combined_before_classification(self):
        self.assertEqual(
            migration.modality_for_legacy_request(
                {"lines": [{"category": "alimentacao"}]}, ["hotel"]
            ),
            ("legado", "multicategoria"),
        )

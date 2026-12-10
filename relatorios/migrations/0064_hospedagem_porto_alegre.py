from datetime import date
from decimal import Decimal

from django.db import migrations


def criar_politica_hospedagem_porto_alegre(apps, schema_editor):
    PoliticaValor = apps.get_model("relatorios", "PoliticaValor")
    PoliticaValor.objects.update_or_create(
        chave="HOSPEDAGEM_PORTO_ALEGRE",
        defaults={
            "escopo": "global",
            "tipo_politica": "hospedagem",
            "tipo_despesa": "hospedagem",
            "tipo_localidade": "",
            "cidade": "Porto Alegre",
            "origem": "",
            "destino": "",
            "descricao": "Hospedagem Porto Alegre",
            "limite_valor": Decimal("450.00"),
            "valor_km": None,
            "vigencia_inicio": date(2026, 1, 1),
            "vigencia_fim": None,
            "ativo": True,
        },
    )


class Migration(migrations.Migration):
    dependencies = [("relatorios", "0063_anexorelatorio_sha256")]

    operations = [
        migrations.RunPython(
            criar_politica_hospedagem_porto_alegre,
            migrations.RunPython.noop,
        )
    ]

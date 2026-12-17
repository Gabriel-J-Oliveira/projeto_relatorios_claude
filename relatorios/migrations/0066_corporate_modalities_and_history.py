from django.db import migrations, models
import django.db.models.deletion
from django.conf import settings


MODALITIES = {
    "alimentacao": "DA",
    "hotel": "DH",
    "estacionamento": "DE",
    "uber": "DU",
    "quilometragem": "DKM",
    "clientes_parceiros": "DCP",
    "legado": "DLEG",
}
ALIASES = {
    "hospedagem": "hotel", "hotel": "hotel",
    "estacionamento": "estacionamento", "quilometragem": "quilometragem",
    "uber": "uber", "alimentação": "alimentacao", "alimentacao": "alimentacao",
    "passagem": "passagem", "taxi": "taxi", "táxi": "taxi",
    "locacao": "locacao", "locação": "locacao", "combustivel": "combustivel",
    "combustível": "combustivel", "pedagio": "pedagio", "pedágio": "pedagio",
    "outros": "outros",
}


def modality_for_legacy_request(payload, item_categories=()):
    payload_categories = payload.get("categories") if isinstance(payload, dict) else {}
    raw_categories = set()
    if isinstance(payload_categories, dict):
        raw_categories.update(
            str(key).strip().casefold()
            for key, value in payload_categories.items()
            if value
        )
    lines = payload.get("lines", []) if isinstance(payload, dict) else []
    if isinstance(lines, list):
        raw_categories.update(
            str(line.get("category", "")).strip().casefold()
            for line in lines if isinstance(line, dict) and line.get("category")
        )
    raw_categories.update(str(category).strip().casefold() for category in item_categories if category)
    categories_found = {ALIASES.get(value, "legacy:" + value) for value in raw_categories}
    if len(categories_found) == 1:
        category = next(iter(categories_found))
        if category in MODALITIES and category != "clientes_parceiros":
            return category, ""
    if len(categories_found) > 1:
        return "legado", "multicategoria"
    if categories_found:
        return "legado", "categoria_nao_classificada"
    return "legado", "sem_categoria_identificavel"


def backfill_identifiers_and_history(apps, schema_editor):
    Request = apps.get_model("relatorios", "SolicitacaoCorporativa")
    Sequence = apps.get_model("relatorios", "SequenciaSolicitacaoCorporativa")
    History = apps.get_model("relatorios", "HistoricoSolicitacaoCorporativa")
    Item = apps.get_model("relatorios", "ItemSolicitacaoCorporativa")
    counters = {key: 1 for key in MODALITIES}
    for request in Request.objects.order_by("pk").iterator():
        if request.origem == "clientes_parceiros":
            modality = "clientes_parceiros"
            legacy_classification = ""
        else:
            payload = request.dados_formulario if isinstance(request.dados_formulario, dict) else {}
            item_categories = Item.objects.filter(solicitacao_id=request.pk).values_list("categoria", flat=True).distinct()
            modality, legacy_classification = modality_for_legacy_request(payload, item_categories)
        number = counters[modality]
        counters[modality] += 1
        request.modalidade = modality
        request.identificador = f"{MODALITIES[modality]}-{number:04d}"
        request.save(update_fields=["modalidade", "identificador"])
        History.objects.create(
            solicitacao_id=request.pk,
            ator_id=request.criado_por_id,
            evento="migrada",
            detalhes={
                "modalidade": modality,
                "identificador": request.identificador,
                **({"classificacao_legada": legacy_classification} if legacy_classification else {}),
            },
        )
    for modality, number in counters.items():
        Sequence.objects.create(modalidade=modality, proximo_numero=number)


class Migration(migrations.Migration):
    dependencies = [
        ("relatorios", "0065_solicitacaocorporativa_itemsolicitacaocorporativa_and_more"),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.AddField(
            model_name="solicitacaocorporativa",
            name="modalidade",
            field=models.CharField(blank=True, choices=[
                ("alimentacao", "Alimentação"), ("hotel", "Hospedagem"),
                ("estacionamento", "Estacionamento"), ("uber", "Uber"),
                ("quilometragem", "Quilometragem"), ("clientes_parceiros", "Clientes e parceiros"),
                ("legado", "Legado multicategoria/não classificado"),
            ], max_length=24, null=True),
        ),
        migrations.AddField(
            model_name="solicitacaocorporativa",
            name="identificador",
            field=models.CharField(blank=True, max_length=24, null=True),
        ),
        migrations.CreateModel(
            name="SequenciaSolicitacaoCorporativa",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("modalidade", models.CharField(choices=[
                    ("alimentacao", "Alimentação"), ("hotel", "Hospedagem"),
                    ("estacionamento", "Estacionamento"), ("uber", "Uber"),
                    ("quilometragem", "Quilometragem"), ("clientes_parceiros", "Clientes e parceiros"),
                    ("legado", "Legado multicategoria/não classificado"),
                ], max_length=24, unique=True)),
                ("proximo_numero", models.PositiveBigIntegerField(default=1)),
            ],
        ),
        migrations.CreateModel(
            name="HistoricoSolicitacaoCorporativa",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("evento", models.CharField(max_length=40)),
                ("detalhes", models.JSONField(blank=True, default=dict)),
                ("criado_em", models.DateTimeField(auto_now_add=True, db_index=True)),
                ("ator", models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, to=settings.AUTH_USER_MODEL)),
                ("solicitacao", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name="historico", to="relatorios.solicitacaocorporativa")),
            ],
            options={"ordering": ["criado_em", "pk"]},
        ),
        migrations.RunPython(backfill_identifiers_and_history, migrations.RunPython.noop),
        migrations.AlterField(
            model_name="solicitacaocorporativa", name="modalidade",
            field=models.CharField(choices=[
                ("alimentacao", "Alimentação"), ("hotel", "Hospedagem"),
                ("estacionamento", "Estacionamento"), ("uber", "Uber"),
                ("quilometragem", "Quilometragem"), ("clientes_parceiros", "Clientes e parceiros"),
                ("legado", "Legado multicategoria/não classificado"),
            ], max_length=24),
        ),
        migrations.AlterField(
            model_name="solicitacaocorporativa", name="identificador",
            field=models.CharField(max_length=24, unique=True),
        ),
        migrations.RemoveField(model_name="itemsolicitacaocorporativa", name="hora_inicio"),
        migrations.RemoveField(model_name="itemsolicitacaocorporativa", name="hora_fim"),
        migrations.AddIndex(
            model_name="solicitacaocorporativa",
            index=models.Index(fields=["modalidade", "status", "criado_em"], name="sol_corp_mod_status_date_idx"),
        ),
    ]

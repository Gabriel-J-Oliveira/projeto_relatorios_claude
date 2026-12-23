import hashlib
import json
from decimal import Decimal

from django.conf import settings
from django.db import migrations, models
import django.db.models.deletion


def _json_default(value):
    if hasattr(value, "isoformat"):
        return value.isoformat()
    return str(value)


def _json_safe(value):
    if isinstance(value, dict):
        return {key: _json_safe(entry) for key, entry in value.items()}
    if isinstance(value, (list, tuple)):
        return [_json_safe(entry) for entry in value]
    if isinstance(value, Decimal):
        return format(value, "f")
    if hasattr(value, "isoformat"):
        return value.isoformat()
    return value


def backfill_final_snapshots(apps, schema_editor):
    Request = apps.get_model("relatorios", "SolicitacaoCorporativa")
    Snapshot = apps.get_model("relatorios", "SnapshotFinanceiroCorporativo")
    SnapshotAttachment = apps.get_model("relatorios", "SnapshotAnexoFinanceiroCorporativo")
    User = apps.get_model(*settings.AUTH_USER_MODEL.split("."))
    Item = apps.get_model("relatorios", "ItemSolicitacaoCorporativa")
    Attachment = apps.get_model("relatorios", "AnexoSolicitacaoCorporativa")
    History = apps.get_model("relatorios", "HistoricoSolicitacaoCorporativa")
    Technician = apps.get_model("relatorios", "Tecnico")
    status_choices = dict(Request._meta.get_field("status").choices)
    modality_choices = dict(Request._meta.get_field("modalidade").choices)
    origin_choices = dict(Request._meta.get_field("origem").choices)
    company_choices = dict(Request._meta.get_field("empresa_grupo").choices)
    category_choices = dict(Item._meta.get_field("categoria").choices)
    payer_choices = dict(Item._meta.get_field("pagador").choices)
    document_choices = dict(Item._meta.get_field("tipo_documento").choices or [])
    final_states = {"aprovado", "rejeitado"}

    for request in Request.objects.filter(status__in=final_states).iterator():
        if Snapshot.objects.filter(solicitacao_id=request.pk).exists():
            continue
        lines = list(Item.objects.filter(solicitacao_id=request.pk).order_by("ordem", "pk"))
        events = list(History.objects.filter(solicitacao_id=request.pk).order_by("pk"))
        final_event = next((event for event in reversed(events)
                            if (event.detalhes or {}).get("status") == request.status), None)
        decision_event = next((event for event in reversed(events)
                               if event.evento in ("conferencia", "enviada_para_conferencia")), None)
        decisions = (decision_event.detalhes or {}).get("decisions", {}) if decision_event else {}
        approved = company_paid = pending = removed = Decimal("0.00")
        if request.status == "rejeitado":
            removed = sum((line.valor_solicitado for line in lines), Decimal("0.00"))
        else:
            for line in lines:
                entry = decisions.get(str(line.pk))
                if not entry:
                    pending += line.valor_solicitado
                    continue
                amount = Decimal(str(entry.get("amount", "0.00")))
                approved += amount
                removed += line.valor_solicitado - amount
                if line.pagador == "empresa":
                    company_paid += amount
        employee = approved - company_paid
        advance = request.adiantamento_informado or Decimal("0.00")
        balance = approved - company_paid - advance if request.status == "aprovado" or approved else None
        lines_payload = []
        for line in lines:
            row = {field: getattr(line, field) for field in (
                "id", "chave_formulario", "ordem", "categoria", "data", "local", "origem", "destino",
                "descricao", "valor_solicitado", "hodometro_inicial", "hodometro_final", "km_percorrido",
                "tarifa_km_snapshot", "politica_snapshot", "entrada_hospedagem", "saida_hospedagem",
                "condutor", "pagador", "tipo_documento", "numero_documento", "observacoes",
            )}
            row["categoriaLabel"] = category_choices.get(line.categoria, line.categoria)
            row["pagadorLabel"] = payer_choices.get(line.pagador, line.pagador)
            row["tipo_documento_label"] = document_choices.get(line.tipo_documento, line.tipo_documento or "")
            row["files"] = list(Attachment.objects.filter(
                solicitacao_id=request.pk, chave_formulario=line.chave_formulario
            ).order_by("pk").values_list("nome_original", flat=True))
            lines_payload.append(row)
        beneficiary = Technician.objects.filter(pk=request.beneficiario_id).values("nome").first()
        participants = list(request.participantes.order_by("pk").values_list("nome", flat=True))
        history_payload = []
        for event in events:
            username = User.objects.filter(pk=event.ator_id).values_list("username", flat=True).first() if event.ator_id else "Sistema"
            history_payload.append({
                "evento": event.evento, "ator_id": event.ator_id, "actor_username": username,
                "detalhes": event.detalhes, "criado_em": event.criado_em,
            })
        payload = {
            "version": 1, "source": "migration_backfill", "identifier": request.identificador,
            "origin": request.origem, "modality": request.modalidade, "status": request.status,
            "originLabel": origin_choices.get(request.origem, request.origem),
            "beneficiary": {"id": request.beneficiario_id, "name": beneficiary["nome"] if beneficiary else ""},
            "company": request.empresa_grupo,
            "companyLabel": company_choices.get(request.empresa_grupo, request.empresa_grupo),
            "purpose": request.finalidade, "city": request.cidade,
            "period": [request.periodo_inicio, request.periodo_fim],
            "advance": advance, "formData": request.dados_formulario,
            "participants": participants, "modalityLabel": modality_choices.get(request.modalidade, request.modalidade),
            "statusLabel": status_choices.get(request.status, request.status),
            "decisions": decisions,
            "totals": {
                "approved": approved, "companyPaid": company_paid, "pending": pending,
                "removed": removed, "advance": advance, "employee": employee,
                "balance": balance, "provisional": False,
            },
            "items": lines_payload,
            "attachments": list(Attachment.objects.filter(solicitacao_id=request.pk).order_by("pk").values(
                "id", "item_id", "chave_formulario", "nome_original", "tipo_mime", "tamanho_bytes", "sha256",
            )),
            "finalizedBy": {"id": final_event.ator_id if final_event else None,
                            "username": (User.objects.filter(pk=final_event.ator_id).values_list("username", flat=True).first()
                                         if final_event and final_event.ator_id else "Sistema")},
            "decidedAt": final_event.criado_em if final_event else request.atualizado_em,
            "history": history_payload,
        }
        payload = _json_safe(payload)
        canonical = json.dumps(payload, sort_keys=True, separators=(",", ":"), default=_json_default)
        snapshot = Snapshot.objects.create(
            solicitacao_id=request.pk, versao=1, status_final=request.status,
            payload=payload, checksum=hashlib.sha256(canonical.encode("utf-8")).hexdigest(),
            finalizado_por_id=final_event.ator_id if final_event else None,
        )
        SnapshotAttachment.objects.bulk_create([
            SnapshotAttachment(snapshot_id=snapshot.pk, anexo_id=entry["id"])
            for entry in payload["attachments"]
        ])


def noop_reverse(apps, schema_editor):
    # Historical snapshot records are intentionally retained on migration rollback.
    pass


def install_postgresql_immutability_trigger(apps, schema_editor):
    if schema_editor.connection.vendor != "postgresql":
        return
    schema_editor.execute("""
        CREATE FUNCTION relatorios_corp_snapshot_immutable() RETURNS trigger AS $$
        BEGIN
            RAISE EXCEPTION 'financial corporate snapshots are append-only';
        END;
        $$ LANGUAGE plpgsql
    """)
    schema_editor.execute("""
        CREATE TRIGGER relatorios_corp_snapshot_immutable
        BEFORE UPDATE OR DELETE ON relatorios_snapshotfinanceirocorporativo
        FOR EACH ROW EXECUTE FUNCTION relatorios_corp_snapshot_immutable();
    """)
    schema_editor.execute("""
        CREATE TRIGGER relatorios_corp_snapshot_attachment_immutable
        BEFORE UPDATE OR DELETE ON relatorios_snapshotanexofinanceirocorporativo
        FOR EACH ROW EXECUTE FUNCTION relatorios_corp_snapshot_immutable();
    """)


def remove_postgresql_immutability_trigger(apps, schema_editor):
    if schema_editor.connection.vendor != "postgresql":
        return
    schema_editor.execute("""
        DROP TRIGGER IF EXISTS relatorios_corp_snapshot_immutable
        ON relatorios_snapshotfinanceirocorporativo
    """)
    schema_editor.execute("""
        DROP TRIGGER IF EXISTS relatorios_corp_snapshot_attachment_immutable
        ON relatorios_snapshotanexofinanceirocorporativo
    """)
    schema_editor.execute("""
        DROP FUNCTION IF EXISTS relatorios_corp_snapshot_immutable();
    """)


class Migration(migrations.Migration):

    dependencies = [
        ("relatorios", "0070_di04e_snapshot_policy_corporativa"),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.CreateModel(
            name="SnapshotFinanceiroCorporativo",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("versao", models.PositiveIntegerField()),
                ("status_final", models.CharField(choices=[("rascunho", "Rascunho"), ("conferencia_pendente", "Conferência pendente"), ("ajuste_pendente", "Ajuste pendente"), ("aprovado", "Aprovado"), ("rejeitado", "Rejeitado")], max_length=30)),
                ("payload", models.JSONField()),
                ("checksum", models.CharField(max_length=64)),
                ("criado_em", models.DateTimeField(auto_now_add=True)),
                ("finalizado_por", models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.PROTECT, to=settings.AUTH_USER_MODEL)),
                ("solicitacao", models.ForeignKey(on_delete=django.db.models.deletion.PROTECT, related_name="snapshots_financeiros", to="relatorios.solicitacaocorporativa")),
            ],
            options={"ordering": ["solicitacao_id", "versao"]},
        ),
        migrations.CreateModel(
            name="SnapshotAnexoFinanceiroCorporativo",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("anexo", models.ForeignKey(on_delete=django.db.models.deletion.PROTECT, to="relatorios.anexosolicitacaocorporativa")),
                ("snapshot", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, to="relatorios.snapshotfinanceirocorporativo")),
            ],
        ),
        migrations.AddConstraint(
            model_name="snapshotfinanceirocorporativo",
            constraint=models.UniqueConstraint(fields=("solicitacao", "versao"), name="uniq_corp_snapshot_version"),
        ),
        migrations.AddConstraint(
            model_name="snapshotanexofinanceirocorporativo",
            constraint=models.UniqueConstraint(fields=("snapshot", "anexo"), name="uniq_corp_snapshot_attachment"),
        ),
        migrations.AddField(
            model_name="snapshotfinanceirocorporativo",
            name="anexos",
            field=models.ManyToManyField(related_name="snapshots_financeiros", through="relatorios.SnapshotAnexoFinanceiroCorporativo", to="relatorios.anexosolicitacaocorporativa"),
        ),
        migrations.RunPython(backfill_final_snapshots, noop_reverse),
        migrations.RunPython(install_postgresql_immutability_trigger, remove_postgresql_immutability_trigger),
    ]

import uuid

import django.db.models.deletion
from django.conf import settings
from django.db import migrations, models
from django.utils import timezone
import relatorios.storage


def copy_current_snapshots(apps, schema_editor):
    Current = apps.get_model("relatorios", "RelatorioSnapshotFinanceiro")
    Version = apps.get_model("relatorios", "RelatorioSnapshotFinanceiroVersao")
    db = schema_editor.connection.alias
    Version.objects.using(db).bulk_create(
        [
            Version(
                relatorio_id=snapshot.relatorio_id,
                versao=1,
                schema_version=snapshot.schema_version,
                numero=snapshot.numero,
                status=snapshot.status,
                total_solicitado=snapshot.total_solicitado,
                total_aprovado=snapshot.total_aprovado,
                diferenca_removida=snapshot.diferenca_removida,
                payload=snapshot.payload,
                checksum=snapshot.checksum,
                finalizado_em=snapshot.finalizado_em,
                finalizado_por_id=snapshot.finalizado_por_id,
                criado_em=snapshot.criado_em,
            )
            for snapshot in Current.objects.using(db).all().iterator()
        ],
        batch_size=500,
    )


def install_snapshot_immutability(apps, schema_editor):
    if schema_editor.connection.vendor != "postgresql":
        return
    table = schema_editor.quote_name("relatorios_relatoriosnapshotfinanceiroversao")
    schema_editor.execute(
        """
        CREATE OR REPLACE FUNCTION relatorios_snapshot_version_no_mutation()
        RETURNS trigger AS $$
        BEGIN
            IF current_setting('rv_v2.allow_e2e_snapshot_cleanup', true) = 'on' THEN
                IF TG_OP = 'DELETE' THEN
                    RETURN OLD;
                END IF;
                RETURN NEW;
            END IF;
            RAISE EXCEPTION 'Financial snapshot versions are immutable';
        END;
        $$ LANGUAGE plpgsql;
        """
    )
    schema_editor.execute(
        f"CREATE TRIGGER rv_snapshot_fin_version_immutable "
        f"BEFORE UPDATE OR DELETE ON {table} "
        "FOR EACH ROW EXECUTE FUNCTION relatorios_snapshot_version_no_mutation()"
    )


def remove_snapshot_immutability(apps, schema_editor):
    if schema_editor.connection.vendor != "postgresql":
        return
    table = schema_editor.quote_name("relatorios_relatoriosnapshotfinanceiroversao")
    schema_editor.execute(
        f"DROP TRIGGER IF EXISTS rv_snapshot_fin_version_immutable ON {table}"
    )
    schema_editor.execute(
        "DROP FUNCTION IF EXISTS relatorios_snapshot_version_no_mutation()"
    )


class Migration(migrations.Migration):
    dependencies = [
        ("relatorios", "0071_snapshot_financeiro_corporativo"),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.CreateModel(
            name="RelatorioSnapshotFinanceiroVersao",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("versao", models.PositiveIntegerField()),
                ("schema_version", models.PositiveSmallIntegerField(default=1)),
                ("numero", models.CharField(db_index=True, max_length=30)),
                ("status", models.CharField(choices=[("rascunho", "Rascunho"), ("conferencia_pendente", "Conferência pendente"), ("ajuste_pendente", "Ajuste pendente"), ("aprovado", "Aprovado"), ("rejeitado", "Rejeitado")], max_length=30)),
                ("total_solicitado", models.DecimalField(decimal_places=2, max_digits=12)),
                ("total_aprovado", models.DecimalField(decimal_places=2, max_digits=12)),
                ("diferenca_removida", models.DecimalField(decimal_places=2, max_digits=12)),
                ("payload", models.JSONField(default=dict)),
                ("checksum", models.CharField(max_length=64)),
                ("finalizado_em", models.DateTimeField()),
                ("criado_em", models.DateTimeField(auto_now_add=True)),
                ("finalizado_por", models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name="snapshots_financeiros_versoes_finalizados", to=settings.AUTH_USER_MODEL)),
                ("relatorio", models.ForeignKey(on_delete=django.db.models.deletion.PROTECT, related_name="snapshots_financeiros_versoes", to="relatorios.relatoriotecnico")),
            ],
            options={"ordering": ["relatorio_id", "versao"]},
        ),
        migrations.AddConstraint(
            model_name="relatoriosnapshotfinanceiroversao",
            constraint=models.UniqueConstraint(fields=("relatorio", "versao"), name="uniq_rv_snapshot_financeiro_version"),
        ),
        migrations.AddIndex(
            model_name="relatoriosnapshotfinanceiroversao",
            index=models.Index(fields=["status", "finalizado_em"], name="relatorios__status_056a0e_idx"),
        ),
        migrations.CreateModel(
            name="TarefaFinalizacaoRelatorio",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("idempotency_key", models.UUIDField(default=uuid.uuid4, editable=False, unique=True)),
                ("status", models.CharField(choices=[("pending", "Pendente"), ("processing", "Processando documentos"), ("notifying", "Notificacao em andamento"), ("sent", "Concluido"), ("failed", "Falha"), ("uncertain", "Envio incerto")], db_index=True, default="pending", max_length=16)),
                ("tentativas_documentos", models.PositiveSmallIntegerField(default=0)),
                ("max_tentativas_documentos", models.PositiveSmallIntegerField(default=5)),
                ("disponivel_em", models.DateTimeField(db_index=True, default=timezone.now)),
                ("reservado_em", models.DateTimeField(blank=True, db_index=True, null=True)),
                ("worker_id", models.CharField(blank=True, max_length=120)),
                ("pdf_interno", models.FileField(blank=True, storage=relatorios.storage.AnexosStorage(), upload_to="finalizacoes_relatorios/%Y/%m/")),
                ("zip_clientes", models.FileField(blank=True, storage=relatorios.storage.AnexosStorage(), upload_to="finalizacoes_relatorios/%Y/%m/")),
                ("documentos_iniciados_em", models.DateTimeField(blank=True, null=True)),
                ("documentos_gerados_em", models.DateTimeField(blank=True, null=True)),
                ("notificacao_iniciada_em", models.DateTimeField(blank=True, null=True)),
                ("notificacao_enviada_em", models.DateTimeField(blank=True, null=True)),
                ("ultimo_erro", models.TextField(blank=True)),
                ("criado_em", models.DateTimeField(auto_now_add=True)),
                ("atualizado_em", models.DateTimeField(auto_now=True)),
                ("relatorio", models.ForeignKey(on_delete=django.db.models.deletion.PROTECT, related_name="tarefas_finalizacao", to="relatorios.relatoriotecnico")),
                ("snapshot", models.ForeignKey(on_delete=django.db.models.deletion.PROTECT, related_name="tarefas_finalizacao", to="relatorios.relatoriosnapshotfinanceiroversao")),
                ("solicitado_por", models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name="tarefas_finalizacao_solicitadas", to=settings.AUTH_USER_MODEL)),
            ],
            options={
                "ordering": ["criado_em", "pk"],
                "permissions": [("reprocess_finalizacaorelatorio", "Pode reprocessar documentos de finalizacao de relatorio")],
            },
        ),
        migrations.AddConstraint(
            model_name="tarefafinalizacaorelatorio",
            constraint=models.UniqueConstraint(fields=("snapshot",), name="uniq_rv_finalizacao_snapshot"),
        ),
        migrations.AddIndex(
            model_name="tarefafinalizacaorelatorio",
            index=models.Index(fields=["status", "disponivel_em"], name="rv_final_job_ready_idx"),
        ),
        migrations.RunPython(copy_current_snapshots, migrations.RunPython.noop),
        migrations.RunPython(install_snapshot_immutability, remove_snapshot_immutability),
    ]

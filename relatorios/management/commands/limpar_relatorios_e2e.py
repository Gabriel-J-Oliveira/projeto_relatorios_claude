from django.core.management.base import BaseCommand, CommandError
from django.db import connections, transaction
from django.db.models import Q

from relatorios.models import (
    ItemDespesa,
    RelatorioSnapshotFinanceiroVersao,
    RelatorioTecnico,
    TarefaFinalizacaoRelatorio,
)


class Command(BaseCommand):
    help = "Remove apenas RVs inequivocamente identificados como artefatos do E2E integrado."

    def add_arguments(self, parser):
        parser.add_argument("--dry-run", action="store_true")
        parser.add_argument("--confirmar", action="store_true")

    def handle(self, *args, **options):
        if options["dry_run"] and options["confirmar"]:
            raise CommandError("Escolha apenas --dry-run ou --confirmar.")
        connection = connections["default"]
        if connection.vendor != "postgresql" or connection.settings_dict["NAME"] != "rv_v2_homol":
            raise CommandError("Limpeza E2E restrita ao PostgreSQL rv_v2_homol.")

        markers = ("Browser DI-03C ", "RV-V2-E2E ")
        predicate = Q()
        for marker in markers:
            predicate |= Q(motivo__startswith=marker)
        reports = RelatorioTecnico.objects.filter(predicate).distinct()
        ids = list(reports.order_by("pk").values_list("pk", flat=True))
        confirmed = []
        for report in reports.order_by("pk"):
            descriptions = list(report.despesas.values_list("descricao", flat=True))
            marker = next((m for m in markers if report.motivo.startswith(m)), None)
            if marker and descriptions and all(value.startswith(marker) for value in descriptions):
                confirmed.append(report.pk)
            else:
                self.stderr.write(f"Preservado por evidência incompleta: pk={report.pk}")
        # Two historical E2E fixtures were explicitly documented by official
        # number and purpose, but predate the stable marker used by the runner.
        legacy = {
            "TESTE-306-246-H": ("Validação operacional DI-03C.1", "Despesa de teste DI-03C.1"),
            "TESTE-309-247-H": ("Integracao de teste", None),
        }
        for number, (purpose, expense_prefix) in legacy.items():
            report = RelatorioTecnico.objects.filter(numero=number, motivo=purpose).first()
            if report and (
                expense_prefix is None
                or report.despesas.filter(descricao__startswith=expense_prefix).exists()
            ):
                confirmed.append(report.pk)
        ids = sorted(set(confirmed))
        if not ids:
            self.stdout.write("Nenhum artefato E2E identificado.")
            return
        self.stdout.write(f"Banco: {connection.settings_dict['NAME']}")
        self.stdout.write(f"PKs com motivo e descrições de teste coincidentes: {ids}")
        self.stdout.write(f"Relatórios={len(ids)} despesas={ItemDespesa.objects.filter(relatorio_id__in=ids).count()}")
        self.stdout.write(
            "Finalizacoes={} snapshots_versionados={}".format(
                TarefaFinalizacaoRelatorio.objects.filter(relatorio_id__in=ids).count(),
                RelatorioSnapshotFinanceiroVersao.objects.filter(relatorio_id__in=ids).count(),
            )
        )
        if not options["confirmar"]:
            self.stdout.write("Dry-run; nenhum dado removido. Use --confirmar após revisar a saída.")
            return
        task_files = []
        pdf_storage = TarefaFinalizacaoRelatorio._meta.get_field("pdf_interno").storage
        zip_storage = TarefaFinalizacaoRelatorio._meta.get_field("zip_clientes").storage
        for tarefa in TarefaFinalizacaoRelatorio.objects.filter(relatorio_id__in=ids).only(
            "pdf_interno", "zip_clientes"
        ):
            if tarefa.pdf_interno.name:
                task_files.append((pdf_storage, tarefa.pdf_interno.name))
            if tarefa.zip_clientes.name:
                task_files.append((zip_storage, tarefa.zip_clientes.name))
        with transaction.atomic():
            with connection.cursor() as cursor:
                cursor.execute("SET LOCAL rv_v2.allow_e2e_snapshot_cleanup = 'on'")
            TarefaFinalizacaoRelatorio.objects.filter(relatorio_id__in=ids).delete()
            RelatorioSnapshotFinanceiroVersao.objects.filter(relatorio_id__in=ids).delete()
            count, details = RelatorioTecnico.objects.filter(pk__in=ids).delete()
        for storage, name in task_files:
            storage.delete(name)
        self.stdout.write(self.style.SUCCESS(f"Artefatos removidos: {count}; detalhes={details}"))

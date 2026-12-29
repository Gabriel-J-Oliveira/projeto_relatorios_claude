from django.core.management.base import BaseCommand, CommandError
from django.db.models import Count
from django.utils import timezone

from relatorios.models import TarefaFinalizacaoRelatorio
from relatorios.services.finalizacao_queue_service import LEASE_TIMEOUT


class Command(BaseCommand):
    help = "Exibe contagens operacionais da fila duravel de finalizacao."

    def add_arguments(self, parser):
        parser.add_argument(
            "--check",
            action="store_true",
            help="Retorna status diferente de zero se houver reserva expirada, falha ou envio incerto.",
        )
        parser.add_argument("--recent", type=int, default=0, help="Exibe tempos de estagio das ultimas N tarefas.")

    def handle(self, *args, **options):
        counts = {
            item["status"]: item["total"]
            for item in TarefaFinalizacaoRelatorio.objects.values("status").annotate(total=Count("pk"))
        }
        agora = timezone.now()
        stale = TarefaFinalizacaoRelatorio.objects.filter(
            status__in=[
                TarefaFinalizacaoRelatorio.Status.PROCESSANDO,
                TarefaFinalizacaoRelatorio.Status.NOTIFICANDO,
            ],
            reservado_em__lt=agora - LEASE_TIMEOUT,
        ).count()
        order = ["pending", "processing", "notifying", "sent", "failed", "uncertain"]
        resumo = " ".join(f"{status}={counts.get(status, 0)}" for status in order)
        self.stdout.write(f"finalization_queue {resumo} stale={stale}")
        recent = max(0, min(options["recent"], 100))
        if recent:
            tasks = TarefaFinalizacaoRelatorio.objects.select_related("snapshot").order_by("-criado_em", "-pk")[:recent]
            for task in tasks:
                def elapsed_ms(start, end):
                    if not start or not end:
                        return "-"
                    return str(max(0, round((end - start).total_seconds() * 1000)))

                self.stdout.write(
                    "job={} report={} snapshot=v{} status={} queue_wait_ms={} docs_ms={} notification_ms={} attempts={}".format(
                        task.pk,
                        task.relatorio_id,
                        task.snapshot.versao,
                        task.status,
                        elapsed_ms(task.criado_em, task.documentos_iniciados_em),
                        elapsed_ms(task.documentos_iniciados_em, task.documentos_gerados_em),
                        elapsed_ms(task.notificacao_iniciada_em, task.notificacao_enviada_em),
                        task.tentativas_documentos,
                    )
                )
        if stale or counts.get("failed", 0) or counts.get("uncertain", 0):
            self.stderr.write("Fila requer atencao operacional.")
            if options["check"]:
                raise CommandError("Fila de finalizacao requer atencao.")
            return
        self.stdout.write("Fila sem falhas ou reservas expiradas.")

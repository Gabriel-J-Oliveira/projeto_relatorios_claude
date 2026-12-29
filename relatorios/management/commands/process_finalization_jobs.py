import os
import socket
import time

from django.core.management.base import BaseCommand
from django.db import close_old_connections

from relatorios.services.finalizacao_queue_service import processar_proxima_tarefa


class Command(BaseCommand):
    help = "Processa a fila persistida de documentos e notificacoes de relatorios aprovados."

    def add_arguments(self, parser):
        parser.add_argument("--once", action="store_true", help="Processa no maximo uma tarefa.")
        parser.add_argument("--poll-interval", type=float, default=2.0)

    def handle(self, *args, **options):
        worker_id = f"{socket.gethostname()}:{os.getpid()}"
        intervalo = max(0.25, options["poll_interval"])
        self.stdout.write(f"Worker de finalizacao iniciado ({worker_id}).")
        while True:
            close_old_connections()
            resultado = processar_proxima_tarefa(worker_id=worker_id)
            if resultado is not None:
                self.stdout.write(f"Tarefa processada: {resultado}.")
            if options["once"]:
                return
            if resultado is None:
                time.sleep(intervalo)

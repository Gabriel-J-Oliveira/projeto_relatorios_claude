import logging
import socket
from datetime import timedelta

from django.core.files.base import ContentFile
from django.db import transaction
from django.db.models import Case, F, Value, When
from django.utils import timezone

from relatorios.models import (
    RelatorioTecnico,
    TarefaFinalizacaoRelatorio,
    TipoEventoHistorico,
    registrar_historico,
)


logger = logging.getLogger(__name__)
LEASE_TIMEOUT = timedelta(minutes=30)


def recuperar_tarefas_abandonadas(agora=None):
    agora = agora or timezone.now()
    limite = agora - LEASE_TIMEOUT
    with transaction.atomic():
        documentos_qs = TarefaFinalizacaoRelatorio.objects.filter(
            status=TarefaFinalizacaoRelatorio.Status.PROCESSANDO,
            reservado_em__lt=limite,
        )
        documentos = documentos_qs.update(
            status=Case(
                When(
                    tentativas_documentos__gte=F("max_tentativas_documentos"),
                    then=Value(TarefaFinalizacaoRelatorio.Status.FALHOU),
                ),
                default=Value(TarefaFinalizacaoRelatorio.Status.PENDENTE),
            ),
            reservado_em=None,
            worker_id="",
            ultimo_erro="Worker reiniciado durante geracao de documentos; tarefa reencaminhada.",
            disponivel_em=agora,
        )
        notificacoes = TarefaFinalizacaoRelatorio.objects.filter(
            status=TarefaFinalizacaoRelatorio.Status.NOTIFICANDO,
            reservado_em__lt=limite,
        ).update(
            status=TarefaFinalizacaoRelatorio.Status.INCERTO,
            reservado_em=None,
            worker_id="",
            ultimo_erro=(
                "Worker reiniciado durante a chamada de email. O provedor pode ter "
                "aceitado a mensagem; reenvio automatico bloqueado para evitar duplicidade."
            ),
        )
    if documentos or notificacoes:
        logger.warning(
            "finalizacao_queue_recovery documentos_reencaminhados=%s notificacoes_incertas=%s",
            documentos,
            notificacoes,
        )
    return documentos, notificacoes


def reivindicar_tarefa(worker_id=None, agora=None):
    agora = agora or timezone.now()
    worker_id = worker_id or socket.gethostname()
    with transaction.atomic():
        tarefa = (
            TarefaFinalizacaoRelatorio.objects.select_for_update(skip_locked=True)
            .filter(
                status=TarefaFinalizacaoRelatorio.Status.PENDENTE,
                disponivel_em__lte=agora,
                tentativas_documentos__lt=F("max_tentativas_documentos"),
            )
            .order_by("disponivel_em", "pk")
            .first()
        )
        if tarefa is None:
            return None
        tarefa.status = TarefaFinalizacaoRelatorio.Status.PROCESSANDO
        tarefa.tentativas_documentos += 1
        tarefa.reservado_em = agora
        tarefa.worker_id = worker_id[:120]
        tarefa.save(
            update_fields=["status", "tentativas_documentos", "reservado_em", "worker_id", "atualizado_em"]
        )
        return tarefa


def _registrar_falha_documental(tarefa, exc):
    agora = timezone.now()
    erro = str(exc)[:4000] or exc.__class__.__name__
    if tarefa.tentativas_documentos >= tarefa.max_tentativas_documentos:
        status = TarefaFinalizacaoRelatorio.Status.FALHOU
        disponivel = tarefa.disponivel_em
    else:
        status = TarefaFinalizacaoRelatorio.Status.PENDENTE
        atraso_segundos = min(30 * (2 ** (tarefa.tentativas_documentos - 1)), 1800)
        disponivel = agora + timedelta(seconds=atraso_segundos)
    TarefaFinalizacaoRelatorio.objects.filter(pk=tarefa.pk).update(
        status=status,
        disponivel_em=disponivel,
        reservado_em=None,
        worker_id="",
        ultimo_erro=erro,
        atualizado_em=agora,
    )
    logger.exception(
        "finalizacao_documentos_falha tarefa=%s relatorio=%s snapshot=%s status=%s tentativa=%s",
        tarefa.pk,
        tarefa.relatorio_id,
        tarefa.snapshot_id,
        status,
        tarefa.tentativas_documentos,
        exc_info=exc,
    )
    return status


def processar_tarefa(tarefa):
    from relatorios.services.email_service import (
        _gerar_pdf_interno,
        notificar_relatorio_aprovado_snapshot,
    )
    from relatorios.services.pdf_cliente_service import gerar_zip_pdfs_clientes

    relatorio = RelatorioTecnico.objects.get(pk=tarefa.relatorio_id)
    payload = tarefa.snapshot.payload
    inicio_documentos = timezone.now()
    TarefaFinalizacaoRelatorio.objects.filter(pk=tarefa.pk).update(
        documentos_iniciados_em=inicio_documentos,
        reservado_em=inicio_documentos,
        atualizado_em=inicio_documentos,
    )

    def heartbeat_documentos():
        agora = timezone.now()
        TarefaFinalizacaoRelatorio.objects.filter(
            pk=tarefa.pk,
            status=TarefaFinalizacaoRelatorio.Status.PROCESSANDO,
        ).update(reservado_em=agora, atualizado_em=agora)

    try:
        pdf = _gerar_pdf_interno(relatorio, snapshot_payload=payload)
        zip_clientes, gerados, ignorados = gerar_zip_pdfs_clientes(
            relatorio,
            snapshot_payload=payload,
            on_progress=heartbeat_documentos,
        )
        tarefa.pdf_interno.save(
            f"relatorio-{tarefa.relatorio_id}-v{tarefa.snapshot.versao}-interno.pdf",
            ContentFile(pdf),
            save=False,
        )
        tarefa.zip_clientes.save(
            f"relatorio-{tarefa.relatorio_id}-v{tarefa.snapshot.versao}-clientes.zip",
            ContentFile(zip_clientes),
            save=False,
        )
        tarefa.documentos_gerados_em = timezone.now()
        tarefa.status = TarefaFinalizacaoRelatorio.Status.NOTIFICANDO
        tarefa.notificacao_iniciada_em = timezone.now()
        tarefa.reservado_em = tarefa.notificacao_iniciada_em
        tarefa.ultimo_erro = ""
        tarefa.save(
            update_fields=[
                "pdf_interno",
                "zip_clientes",
                "documentos_gerados_em",
                "status",
                "notificacao_iniciada_em",
                "reservado_em",
                "ultimo_erro",
                "atualizado_em",
            ]
        )
        if ignorados:
            logger.info(
                "finalizacao_clientes_sem_pdf tarefa=%s ignorados=%s",
                tarefa.pk,
                len(ignorados),
            )
        logger.info(
            "finalizacao_documentos_ok tarefa=%s relatorio=%s snapshot=%s pdf_bytes=%s zip_bytes=%s pdfs_clientes=%s",
            tarefa.pk,
            tarefa.relatorio_id,
            tarefa.snapshot.versao,
            len(pdf),
            len(zip_clientes),
            len(gerados),
        )
    except Exception as exc:
        return _registrar_falha_documental(tarefa, exc)

    tarefa.refresh_from_db()
    try:
        notificar_relatorio_aprovado_snapshot(
            relatorio,
            payload,
            tarefa.pdf_interno.read(),
            tarefa.zip_clientes.read(),
            tarefa.idempotency_key,
            tarefa.snapshot.versao,
        )
    except Exception as exc:
        erro = str(exc)[:4000] or exc.__class__.__name__
        entrega_incerta = bool(getattr(exc, "delivery_uncertain", False))
        TarefaFinalizacaoRelatorio.objects.filter(pk=tarefa.pk).update(
            status=(
                TarefaFinalizacaoRelatorio.Status.INCERTO
                if entrega_incerta
                else TarefaFinalizacaoRelatorio.Status.FALHOU
            ),
            reservado_em=None,
            worker_id="",
            ultimo_erro=(
                "Resultado do transporte de email incerto; nao sera repetido automaticamente. "
                if entrega_incerta
                else "Falha antes da chamada ao transporte de email. "
            )[:4000] + erro,
            atualizado_em=timezone.now(),
        )
        logger.exception(
            "finalizacao_notificacao_falha tarefa=%s relatorio=%s snapshot=%s incerta=%s",
            tarefa.pk,
            tarefa.relatorio_id,
            tarefa.snapshot_id,
            entrega_incerta,
        )
        return (
            TarefaFinalizacaoRelatorio.Status.INCERTO
            if entrega_incerta
            else TarefaFinalizacaoRelatorio.Status.FALHOU
        )

    agora = timezone.now()
    TarefaFinalizacaoRelatorio.objects.filter(pk=tarefa.pk).update(
        status=TarefaFinalizacaoRelatorio.Status.ENVIADO,
        reservado_em=None,
        worker_id="",
        notificacao_enviada_em=agora,
        ultimo_erro="",
        atualizado_em=agora,
    )
    logger.info(
        "finalizacao_notificacao_ok tarefa=%s relatorio=%s snapshot=%s",
        tarefa.pk,
        tarefa.relatorio_id,
        tarefa.snapshot.versao,
    )
    return TarefaFinalizacaoRelatorio.Status.ENVIADO


def processar_proxima_tarefa(worker_id=None):
    recuperar_tarefas_abandonadas()
    tarefa = reivindicar_tarefa(worker_id=worker_id)
    if tarefa is None:
        return None
    return processar_tarefa(tarefa)


@transaction.atomic
def reprocessar_tarefa_finalizacao(tarefa_id, usuario, confirmar_envio_incerto=False):
    from relatorios.services.autorizacao_service import (
        usuario_pode_acessar_financeiro,
        usuario_pode_visualizar_relatorio,
    )

    tarefa = TarefaFinalizacaoRelatorio.objects.select_for_update().select_related("relatorio").get(pk=tarefa_id)
    if not (
        usuario_pode_acessar_financeiro(usuario)
        and usuario_pode_visualizar_relatorio(usuario, tarefa.relatorio)
    ):
        raise PermissionError("Usuario sem permissao financeira para reprocessar esta finalizacao.")
    permitidos = {TarefaFinalizacaoRelatorio.Status.FALHOU}
    if confirmar_envio_incerto:
        permitidos.add(TarefaFinalizacaoRelatorio.Status.INCERTO)
    if tarefa.status not in permitidos:
        raise ValueError("Somente tarefas com falha, ou envio incerto explicitamente confirmado, podem ser reprocessadas.")
    era_incerto = tarefa.status == TarefaFinalizacaoRelatorio.Status.INCERTO
    tarefa.status = TarefaFinalizacaoRelatorio.Status.PENDENTE
    tarefa.disponivel_em = timezone.now()
    tarefa.reservado_em = None
    tarefa.worker_id = ""
    tarefa.ultimo_erro = (
        "Reprocessamento manual autorizado; o transporte anterior estava incerto e pode duplicar a mensagem."
        if era_incerto
        else ""
    )
    tarefa.solicitado_por = usuario
    tarefa.save(
        update_fields=[
            "status", "disponivel_em", "reservado_em", "worker_id", "ultimo_erro",
            "solicitado_por", "atualizado_em",
        ]
    )
    registrar_historico(
        tarefa.relatorio,
        usuario,
        TipoEventoHistorico.EMAIL_FALHA,
        f"Reprocessamento autorizado da finalizacao v{tarefa.snapshot.versao}.",
        {
            "finalizacao_tarefa_id": tarefa.pk,
            "snapshot_versao": tarefa.snapshot.versao,
            "envio_anterior_incerto": era_incerto,
        },
    )
    return tarefa

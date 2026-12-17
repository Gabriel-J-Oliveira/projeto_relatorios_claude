import json
from decimal import Decimal

from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from relatorios.models import (
    RelatorioTecnico,
    StatusRelatorio,
    TipoEventoHistorico,
    TrechoKm,
)
from relatorios.services.historico_service import registrar_evento
from relatorios.services.trecho_km_calculo_service import (
    TrechoKMCalculoService,
    analisar_rateio_trecho,
)


def _payload_rateios(rateios):
    return [
        {
            "cliente_id": rateio.cliente_id,
            "cliente": rateio.cliente.nome,
            "km_cliente": str(rateio.km_cliente),
            "tarifa": str(rateio.valor_km),
            "referencia_automatica": str(rateio.valor_calculado),
            "valor_final": str(rateio.valor_final),
            "status": rateio.status,
        }
        for rateio in sorted(rateios, key=lambda item: item.cliente_id)
    ]


class Command(BaseCommand):
    help = (
        "Audita rateios de KM em relatórios não finalizados. Por padrão, "
        "somente leitura; --apply aplica rateios automáticos compatíveis e audita a mudança."
    )

    def add_arguments(self, parser):
        parser.add_argument("--relatorio-id", type=int)
        parser.add_argument("--apply", action="store_true")
        parser.add_argument("--usuario-id", type=int)

    def handle(self, *args, **options):
        aplicar = options["apply"]
        usuario = None
        if aplicar:
            if not options["usuario_id"]:
                raise CommandError("--apply exige --usuario-id para registrar autoria.")
            usuario = get_user_model().objects.filter(
                pk=options["usuario_id"], is_active=True, is_staff=True
            ).first()
            if usuario is None:
                raise CommandError("O usuário de auditoria precisa existir, estar ativo e ser staff.")

        relatorios = RelatorioTecnico.objects.exclude(
            status__in=[StatusRelatorio.APROVADO, StatusRelatorio.REJEITADO]
        )
        if options["relatorio_id"]:
            relatorios = relatorios.filter(pk=options["relatorio_id"])
        total_lidos = total_atualizados = total_revisao = 0

        for relatorio_id in relatorios.order_by("pk").values_list("pk", flat=True).iterator():
            trechos = TrechoKm.objects.filter(relatorio_id=relatorio_id).select_related(
                "relatorio"
            ).prefetch_related("clientes_vinculados__cliente", "rateios__cliente")
            for trecho in trechos:
                auditoria = analisar_rateio_trecho(trecho)
                if auditoria["estado"] == "atualizado":
                    continue
                total_lidos += 1
                atuais = _payload_rateios(list(auditoria["existente"].values()))
                esperados = [
                    {
                        "cliente_id": parcela["cliente_id"],
                        "cliente": parcela["cliente"].nome,
                        "km_cliente": str(parcela["km_cliente"]),
                        "tarifa": str(parcela["valor_km"]),
                        "referencia_automatica": str(parcela["valor_calculado"]),
                        "valor_final": str(
                            Decimal("0.00")
                            if trecho.rejeitado or trecho.status_financeiro == "rejeitado"
                            else parcela["valor_calculado"]
                        ),
                        "status": "auto",
                    }
                    for parcela in auditoria["esperado"].values()
                ]
                status = auditoria["estado"]
                self.stdout.write(
                    json.dumps(
                        {
                            "relatorio_id": relatorio_id,
                            "trecho_id": trecho.pk,
                            "status": status,
                            "km_trecho": str(trecho.km),
                            "antes": atuais,
                            "referencia_depois": esperados,
                            "snapshot_preservado": hasattr(trecho.relatorio, "snapshot_financeiro"),
                        },
                        ensure_ascii=False,
                    )
                )
                if status == "revisao_financeira":
                    total_revisao += 1
                    continue
                if not aplicar:
                    continue

                with transaction.atomic():
                    relatorio = RelatorioTecnico.objects.select_for_update().get(
                        pk=relatorio_id
                    )
                    trecho_bloqueado = TrechoKm.objects.select_for_update().get(pk=trecho.pk)
                    if relatorio.status in {
                        StatusRelatorio.APROVADO,
                        StatusRelatorio.REJEITADO,
                    }:
                        raise CommandError(
                            f"Relatório {relatorio.pk} finalizou durante a auditoria; nada aplicado neste trecho."
                        )
                    antes = _payload_rateios(
                        list(trecho_bloqueado.rateios.select_related("cliente"))
                    )
                    try:
                        TrechoKMCalculoService.sincronizar(trecho_bloqueado)
                    except Exception as exc:
                        raise CommandError(
                            f"Trecho {trecho.pk} não foi alterado: {exc}"
                        ) from exc
                    depois = _payload_rateios(
                        list(trecho_bloqueado.rateios.select_related("cliente"))
                    )
                    if antes != depois:
                        registrar_evento(
                            relatorio,
                            usuario,
                            TipoEventoHistorico.VALOR_ALTERADO,
                            f"Rateio automático de quilometragem do trecho {trecho.pk} atualizado conforme a regra de divisão por clientes vinculados.",
                            {
                                "operacao": "hotfix_rateio_km_compartilhado",
                                "trecho_id": trecho.pk,
                                "antes": antes,
                                "depois": depois,
                                "regra": "distancia_do_trecho_dividida_igualmente_entre_clientes_do_trecho_x_tarifa_contratual_individual",
                            },
                        )
                        total_atualizados += 1

        modo = "APLICAÇÃO" if aplicar else "SIMULAÇÃO SOMENTE LEITURA"
        self.stdout.write(
            self.style.SUCCESS(
                f"{modo}: {total_lidos} trechos divergentes; "
                f"{total_atualizados} atualizados; {total_revisao} requerem revisão financeira."
            )
        )

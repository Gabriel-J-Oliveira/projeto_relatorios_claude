from decimal import Decimal, InvalidOperation, ROUND_HALF_UP

from django.db import transaction

from relatorios.models import (
    RelatorioTecnico,
    StatusRateio,
    StatusRelatorio,
    TipoEventoHistorico,
    TrechoKm,
    TrechoRateioKM,
)
from relatorios.services.historico_service import registrar_evento
from relatorios.services.km_financeiro_service import (
    clientes_do_trecho,
    ratear_km_trecho,
)
from relatorios.services.rateio_exceptions import RateioError


CENTAVO = Decimal("0.01")
DECIMAL_KM = Decimal("0.01")
DECIMAL_VALOR_KM = Decimal("0.0001")
ESTADOS_FINAIS = {StatusRelatorio.APROVADO, StatusRelatorio.REJEITADO}


def _bloquear_finalizado(relatorio):
    if relatorio.status in ESTADOS_FINAIS:
        raise RateioError("Relatorio finalizado nao pode ter calculo de KM alterado.")


def _decimal(valor, casas, mensagem):
    texto = str(valor or "0").strip()
    if "," in texto:
        texto = texto.replace(".", "").replace(",", ".")
    try:
        numero = Decimal(texto).quantize(casas, rounding=ROUND_HALF_UP)
    except (InvalidOperation, ValueError):
        raise RateioError(mensagem)
    if numero < 0:
        raise RateioError("Valores de KM não podem ser negativos.")
    return numero


def _money(valor):
    return _decimal(valor, CENTAVO, "Valor de KM inválido.")


def _km(valor):
    return _decimal(valor, DECIMAL_KM, "KM inválido.")


def _valor_km(valor):
    return _decimal(valor, DECIMAL_VALOR_KM, "Valor/KM inválido.")


def _status_manual(status):
    return status in {StatusRateio.ADJUSTED, StatusRateio.APPROVED}


def analisar_rateio_trecho(trecho):
    """Audita o rateio sem persistir alterações nem normalizar dados legados."""
    esperado = {
        linha["cliente_id"]: linha
        for linha in ratear_km_trecho(trecho.km, clientes_do_trecho(trecho))
    }
    existentes = {
        calculo.cliente_id: calculo
        for calculo in trecho.rateios.select_related("cliente").all()
    }
    divergencias = []
    # Sem vínculos de cliente no trecho, rateios legados não podem ser
    # atribuídos com segurança a partir da carteira inteira do relatório.
    manual = bool(
        (existentes and not esperado)
        or (not existentes and esperado and trecho.valor_km_aprovado is not None)
    )
    for cliente_id in set(esperado) | set(existentes):
        linha = esperado.get(cliente_id)
        calculo = existentes.get(cliente_id)
        if linha is None or calculo is None:
            divergencias.append(cliente_id)
            manual = manual or bool(calculo and _status_manual(calculo.status))
            continue
        referencia_diverge = (
            calculo.km_cliente != linha["km_cliente"]
            or calculo.valor_km != linha["valor_km"]
            or calculo.valor_calculado != linha["valor_calculado"]
        )
        valor_manual_invalido = (
            _status_manual(calculo.status)
            and trecho.rejeitado
            and calculo.valor_final != Decimal("0.00")
        )
        final_esperado = (
            Decimal("0.00")
            if trecho.rejeitado
            else linha["valor_calculado"]
        )
        final_auto_diverge = (
            calculo.status == StatusRateio.AUTO
            and calculo.valor_final != final_esperado
        )
        if referencia_diverge or valor_manual_invalido or final_auto_diverge:
            divergencias.append(cliente_id)
            manual = manual or _status_manual(calculo.status)
    estado = "revisao_financeira" if manual else (
        "desatualizado" if divergencias else "atualizado"
    )
    return {
        "estado": estado,
        "cliente_ids": sorted(set(divergencias)),
        "esperado": esperado,
        "existente": existentes,
    }


class TrechoKMCalculoService:
    @staticmethod
    def sincronizar(trecho):
        with transaction.atomic():
            relatorio_id = TrechoKm.objects.values_list("relatorio_id", flat=True).get(pk=trecho.pk)
            relatorio = RelatorioTecnico.objects.select_for_update().get(pk=relatorio_id)
            _bloquear_finalizado(relatorio)
            trecho = TrechoKm.objects.select_for_update().get(pk=trecho.pk)
            trecho.relatorio = relatorio
            clientes = clientes_do_trecho(trecho)
            if not clientes:
                if trecho.rateios.exists():
                    raise RateioError(
                        "O trecho tem rateios, mas não possui clientes vinculados válidos para recalculá-los."
                    )
                return []

            rejeitado = trecho.rejeitado or trecho.status_financeiro == "rejeitado"
            esperado = {linha["cliente_id"]: linha for linha in ratear_km_trecho(trecho.km, clientes)}
            cliente_ids = set(esperado)
            existentes = {
                calculo.cliente_id: calculo
                for calculo in trecho.rateios.select_for_update().select_related("cliente")
            }

            fora_do_trecho = set(existentes) - cliente_ids
            incompatíveis = []
            for cliente_id, calculo in existentes.items():
                if not _status_manual(calculo.status):
                    continue
                esperado_cliente = esperado.get(cliente_id)
                if esperado_cliente is None or (
                    calculo.km_cliente != esperado_cliente["km_cliente"]
                    or calculo.valor_km != esperado_cliente["valor_km"]
                    or calculo.valor_calculado != esperado_cliente["valor_calculado"]
                ):
                    incompatíveis.append(calculo.cliente.nome)
                elif rejeitado and calculo.valor_final != Decimal("0.00"):
                    incompatíveis.append(calculo.cliente.nome)
            manuais_fora = [
                calculo.cliente.nome
                for cliente_id, calculo in existentes.items()
                if cliente_id in fora_do_trecho and _status_manual(calculo.status)
            ]
            incompatíveis.extend(manuais_fora)
            if incompatíveis:
                nomes = ", ".join(sorted(set(incompatíveis)))
                raise RateioError(
                    "Rateio KM manual/aprovado incompatível com a divisão atual "
                    f"({nomes}); encaminhe para revisão financeira antes de sincronizar."
                )

            if manuais_fora:
                raise RateioError("Há rateio manual para cliente não vinculado ao trecho.")
            if fora_do_trecho:
                trecho.rateios.filter(cliente_id__in=fora_do_trecho).delete()

            for cliente_id, linha in esperado.items():
                calculo = existentes.get(cliente_id)
                if calculo and _status_manual(calculo.status):
                    continue
                valor_final = Decimal("0.00") if rejeitado else linha["valor_calculado"]
                defaults = {
                    "km_original": linha["km_cliente"],
                    "km_final": linha["km_cliente"],
                    "valor_rateado": valor_final,
                    "km_cliente": linha["km_cliente"],
                    "valor_km": linha["valor_km"],
                    "valor_calculado": linha["valor_calculado"],
                    "valor_final": valor_final,
                    "status": StatusRateio.AUTO,
                }
                if calculo is None:
                    TrechoRateioKM.objects.create(
                        trecho=trecho, cliente_id=cliente_id, **defaults
                    )
                    continue
                alterados = [
                    campo
                    for campo, valor in defaults.items()
                    if getattr(calculo, campo) != valor
                ]
                if alterados:
                    for campo in alterados:
                        setattr(calculo, campo, defaults[campo])
                    calculo.save(update_fields=alterados + ["updated_at"])

            valor_referencia = sum(
                (linha["valor_calculado"] for linha in esperado.values()),
                Decimal("0.00"),
            )
            if trecho.valor_calculado != valor_referencia:
                TrechoKm.objects.filter(pk=trecho.pk).update(
                    valor_calculado=valor_referencia
                )
                trecho.valor_calculado = valor_referencia

            return list(trecho.rateios.select_related("cliente"))

    @staticmethod
    def salvar(trecho, dados_calculo, usuario, motivo="", aprovar=False):
        _bloquear_finalizado(trecho.relatorio)
        motivo = (motivo or "").strip()
        TrechoKMCalculoService.sincronizar(trecho)
        atuais_pre = {calculo.cliente_id: calculo for calculo in trecho.rateios.all()}
        try:
            payload_clientes = {int(item["cliente_id"]) for item in dados_calculo}
        except (KeyError, TypeError, ValueError):
            raise RateioError("Payload de cálculo de KM inválido.")
        if payload_clientes != set(atuais_pre):
            raise RateioError("O cálculo enviado não corresponde aos clientes do trecho.")

        houve_alteracao = False
        for item in dados_calculo:
            calculo_pre = atuais_pre.get(int(item["cliente_id"]))
            if not calculo_pre:
                continue
            houve_alteracao = (
                houve_alteracao
                or calculo_pre.valor_final
                != _money(item.get("valor_final", item.get("valor_rateado")))
            )
        if houve_alteracao and not motivo:
            raise RateioError("Informe o motivo da alteracao manual do KM.")

        with transaction.atomic():
            atuais = {
                calculo.cliente_id: calculo
                for calculo in trecho.rateios.select_for_update().select_related("cliente")
            }
            alteracoes = []
            for item in dados_calculo:
                cliente_id = int(item["cliente_id"])
                if cliente_id not in atuais:
                    raise RateioError("Cliente invalido para o calculo deste trecho.")
                calculo = atuais[cliente_id]
                valor_anterior = calculo.valor_final
                valor_novo = _money(item.get("valor_final", item.get("valor_rateado")))
                status = StatusRateio.APPROVED if aprovar else (
                    StatusRateio.ADJUSTED
                    if valor_anterior != valor_novo
                    else calculo.status
                )
                calculo.valor_final = valor_novo
                calculo.valor_rateado = valor_novo
                calculo.status = status
                if valor_anterior != valor_novo or aprovar:
                    calculo.alterado_por = usuario
                    if motivo:
                        calculo.motivo_ajuste = motivo
                calculo.save()
                if valor_anterior != valor_novo:
                    alteracoes.append(
                        {
                            "cliente_id": cliente_id,
                            "valor_anterior": str(valor_anterior),
                            "valor_novo": str(valor_novo),
                        }
                    )

            if alteracoes or aprovar:
                registrar_evento(
                    trecho.relatorio,
                    usuario,
                    TipoEventoHistorico.VALOR_ALTERADO,
                    "Cálculo de KM alterado pelo financeiro."
                    if alteracoes
                    else "Cálculo de KM aprovado.",
                    {
                        "tipo_item": "trecho",
                        "item_id": trecho.pk,
                        "motivo": motivo,
                        "alteracoes": alteracoes,
                        "aprovado": aprovar,
                    },
                )
        return list(trecho.rateios.select_related("cliente"))

    @staticmethod
    def validar_trecho(trecho):
        erros = []
        rejeitado = trecho.rejeitado or trecho.status_financeiro == "rejeitado"
        clientes = clientes_do_trecho(trecho)
        esperadas = {
            parcela["cliente_id"]: parcela
            for parcela in ratear_km_trecho(trecho.km, clientes)
        }
        calculos = list(trecho.rateios.select_related("cliente"))
        if set(esperadas) != {calculo.cliente_id for calculo in calculos}:
            erros.append(f"Trecho {trecho.pk}: rateios não correspondem aos clientes vinculados.")
        soma_km = Decimal("0.00")
        soma_reembolso = Decimal("0.00")
        for calculo in calculos:
            if calculo.valor_final < 0 or calculo.valor_calculado < 0:
                erros.append(f"Trecho {trecho.pk}: cálculo de KM negativo.")
            parcela = esperadas.get(calculo.cliente_id)
            if not parcela:
                continue
            soma_km += calculo.km_cliente
            soma_reembolso += parcela["valor_reembolso_tecnico"]
            if (
                calculo.km_cliente != parcela["km_cliente"]
                or calculo.valor_km != parcela["valor_km"]
                or calculo.valor_calculado != parcela["valor_calculado"]
                or (
                    calculo.status == StatusRateio.AUTO
                    and calculo.valor_final
                    != (Decimal("0.00") if rejeitado else parcela["valor_calculado"])
                )
            ):
                erros.append(
                    f"Trecho {trecho.pk}: rateio de referência incompatível para {calculo.cliente.nome}; revisão financeira necessária."
                )
        if calculos and soma_km != _km(trecho.km):
            erros.append(f"Trecho {trecho.pk}: parcelas de KM não fecham com a distância.")
        if calculos and soma_reembolso != _money(trecho.valor_reembolso_tecnico_solicitado):
            erros.append(f"Trecho {trecho.pk}: reembolso rateado não fecha com o total do trecho.")
        if trecho.valor_final > 0 and not trecho.rateios.exists():
            erros.append(f"Trecho {trecho.pk} não possui cálculo por cliente.")
        return erros


def sincronizar_calculo_trecho(trecho):
    return TrechoKMCalculoService.sincronizar(trecho)


def salvar_calculo_trecho(trecho, dados_calculo, usuario, motivo="", aprovar=False):
    return TrechoKMCalculoService.salvar(
        trecho, dados_calculo, usuario, motivo=motivo, aprovar=aprovar
    )


def validar_calculos_trecho(trecho):
    return TrechoKMCalculoService.validar_trecho(trecho)


def serializar_calculo_trecho(calculo):
    efetivo = next(
        (
            linha
            for linha in rateios_efetivos_trecho(calculo.trecho)
            if linha["cliente_id"] == calculo.cliente_id
        ),
        None,
    )
    referencia = efetivo or {
        "km_cliente": calculo.km_cliente,
        "valor_km": calculo.valor_km,
        "valor_calculado": calculo.valor_calculado,
        "valor_final": calculo.valor_final,
        "valor_reembolso_tecnico": calculo.valor_reembolso_tecnico,
        "status": calculo.status,
    }
    return {
        "cliente_id": calculo.cliente_id,
        "cliente": calculo.cliente.nome,
        "km_cliente": str(referencia["km_cliente"]),
        "valor_km": str(referencia["valor_km"]),
        "valor_km_cliente_contratual": str(referencia["valor_km"]),
        "valor_calculado": str(referencia["valor_calculado"]),
        "valor_cobranca_calculado": str(referencia["valor_calculado"]),
        "valor_final": str(referencia["valor_final"]),
        "valor_cobranca_cliente": str(referencia["valor_final"]),
        "valor_km_control_sul": str(calculo.valor_km_control_sul),
        "valor_km_reembolso_tecnico": str(calculo.valor_km_control_sul),
        "valor_reembolso_tecnico": str(
            referencia.get("valor_reembolso_tecnico", calculo.valor_reembolso_tecnico)
        ),
        "excesso_reducao": str(
            referencia["valor_final"] - referencia.get("valor_reembolso_tecnico", calculo.valor_reembolso_tecnico)
        ),
        "diferenca": str(
            referencia["valor_final"] - referencia.get("valor_reembolso_tecnico", calculo.valor_reembolso_tecnico)
        ),
        "status": referencia["status"],
        "status_label": calculo.get_status_display(),
    }

from decimal import Decimal, ROUND_DOWN, ROUND_HALF_UP
import unicodedata

from django.conf import settings
from django.db.models import Q

from relatorios.services.politica_valor_service import valor_km_control_sul


CENTAVO = Decimal("0.01")
DECIMAL_KM = Decimal("0.01")
DECIMAL_VALOR_KM = Decimal("0.0001")
VALOR_KM_REEMBOLSO_TECNICO = Decimal("1.35")
EMPRESAS_INTERNAS_GRUPO_TERMOS = (
    "BLAZIUS E LORENZETTI",
    "CONTROLSUL",
    "FISCALMAX",
    "FISCAL MAX",
    "CASA CHICO DE PNEUS",
)


def _decimal(valor, casas):
    return Decimal(str(valor or "0")).quantize(casas, rounding=ROUND_HALF_UP)


def money(valor):
    return _decimal(valor, CENTAVO)


def km_decimal(valor):
    return _decimal(valor, DECIMAL_KM)


def valor_km_decimal(valor):
    return _decimal(valor, DECIMAL_VALOR_KM)


def valor_km_reembolso_tecnico():
    return valor_km_decimal(
        valor_km_control_sul()
        or getattr(settings, "VALOR_KM_CONTROLSUL", VALOR_KM_REEMBOLSO_TECNICO)
    )


def _normalizar_texto(valor):
    texto = unicodedata.normalize("NFKD", str(valor or ""))
    texto = "".join(ch for ch in texto if not unicodedata.combining(ch))
    return " ".join(texto.upper().split())


def cliente_e_empresa_interna_grupo(cliente):
    if cliente is None:
        return False
    campos = (
        getattr(cliente, "nome", ""),
        getattr(cliente, "razao_social", ""),
        getattr(cliente, "nome_fantasia", ""),
    )
    textos = [_normalizar_texto(campo) for campo in campos]
    return any(
        _normalizar_texto(termo) in texto
        for termo in EMPRESAS_INTERNAS_GRUPO_TERMOS
        for texto in textos
    )


def filtro_empresas_internas_grupo_q():
    filtro = Q()
    for termo in EMPRESAS_INTERNAS_GRUPO_TERMOS:
        filtro |= (
            Q(nome__icontains=termo)
            | Q(razao_social__icontains=termo)
            | Q(nome_fantasia__icontains=termo)
        )
    return filtro


def valor_km_cliente_contratual(cliente):
    if cliente_e_empresa_interna_grupo(cliente):
        return valor_km_reembolso_tecnico()
    valor = getattr(cliente, "valor_km", None)
    if valor not in (None, ""):
        valor = valor_km_decimal(valor)
        if valor > 0:
            return valor
    return None


def clientes_do_trecho(trecho):
    """Clientes do próprio trecho, com fallback legado somente para cliente único."""
    prefetch_cache = getattr(trecho, "_prefetched_objects_cache", {})
    vinculos_prefetched = prefetch_cache.get("clientes_vinculados")
    vinculos = (
        vinculos_prefetched
        if vinculos_prefetched is not None
        else trecho.clientes_vinculados.select_related("cliente").all()
    )
    vinculados = [
        vinculo.cliente
        for vinculo in vinculos
    ]
    if vinculados:
        por_id = {cliente.pk: cliente for cliente in vinculados}
        return [por_id[cliente_id] for cliente_id in sorted(por_id)]

    relatorio = trecho.relatorio
    clientes_relatorio = relatorio.clientes_exibicao()
    if len(clientes_relatorio) == 1:
        return clientes_relatorio
    return []


def _unidades_distribuidas(total, quantidade, casas):
    """Divide um decimal em unidades inteiras, distribuindo o resto por ordem."""
    if quantidade <= 0:
        return []
    unidade = Decimal(1).scaleb(-casas)
    total = Decimal(str(total)).quantize(unidade, rounding=ROUND_HALF_UP)
    if total < 0:
        raise ValueError("A distribuição de KM e valores não aceita totais negativos.")
    unidades = int((total / unidade).to_integral_value(rounding=ROUND_HALF_UP))
    base, resto = divmod(unidades, quantidade)
    return [Decimal(base + (indice < resto)) * unidade for indice in range(quantidade)]


def _ratear_centavos(valores_exatos, chaves):
    """Arredonda o agregado e distribui os centavos residuais por maior resto."""
    valores_exatos = [Decimal(valor) for valor in valores_exatos]
    if any(valor < 0 for valor in valores_exatos):
        raise ValueError("A distribuição monetária não aceita parcelas negativas.")
    alvo = money(sum(valores_exatos, Decimal("0.00")))
    pisos = []
    restos = []
    for valor in valores_exatos:
        centavos = valor * 100
        piso = int(centavos.to_integral_value(rounding=ROUND_DOWN))
        pisos.append(piso)
        restos.append(centavos - Decimal(piso))
    residuais = int((alvo * 100).to_integral_value()) - sum(pisos)
    ordem = sorted(range(len(chaves)), key=lambda indice: (-restos[indice], chaves[indice]))
    for indice in ordem[:residuais]:
        pisos[indice] += 1
    return [Decimal(valor) / 100 for valor in pisos]


def ratear_km_trecho(km, clientes):
    """Calcula a parcela de distância, cobrança e reembolso de cada cliente.

    Os clientes são ordenados pelo ID para que sobras de 0,01 km e centavos
    sejam distribuídas de modo estável entre execuções e concorrência.
    """
    clientes_unicos = {cliente.pk: cliente for cliente in clientes if cliente is not None}
    clientes_ordenados = [
        cliente
        for _cliente_id, cliente in sorted(clientes_unicos.items(), key=lambda item: item[0])
    ]
    if not clientes_ordenados:
        return []

    km_total = km_decimal(km)
    if km_total < 0:
        raise ValueError("A quilometragem do trecho não pode ser negativa.")
    km_parcelas = _unidades_distribuidas(km_total, len(clientes_ordenados), 2)
    tarifas = [valor_km_cliente_contratual(cliente) or Decimal("0.0000") for cliente in clientes_ordenados]
    tarifa_reembolso = valor_km_reembolso_tecnico()
    cobrancas_exatas = [km_cliente * tarifa for km_cliente, tarifa in zip(km_parcelas, tarifas)]
    reembolsos_exatos = [km_cliente * tarifa_reembolso for km_cliente in km_parcelas]
    cobrancas = _ratear_centavos(cobrancas_exatas, [cliente.pk for cliente in clientes_ordenados])
    reembolsos = _ratear_centavos(reembolsos_exatos, [cliente.pk for cliente in clientes_ordenados])

    return [
        {
            "cliente": cliente,
            "cliente_id": cliente.pk,
            "km_cliente": km_cliente,
            "percentual_km": (
            (km_cliente / km_total * Decimal("100")).quantize(
                Decimal("0.0001"), rounding=ROUND_HALF_UP
            )
                if km_total
                else Decimal("0.0000")
            ),
            "valor_km": tarifa,
            "valor_calculado": valor_calculado,
            "valor_reembolso_tecnico": valor_reembolso,
        }
        for cliente, km_cliente, tarifa, valor_calculado, valor_reembolso in zip(
            clientes_ordenados, km_parcelas, tarifas, cobrancas, reembolsos
        )
    ]


def rateios_efetivos_trecho(trecho):
    """Retorna a referência canônica e preserva finais manuais persistidos."""
    prefetch_cache = getattr(trecho, "_prefetched_objects_cache", {})
    rateios_prefetched = prefetch_cache.get("rateios")
    rateios = (
        rateios_prefetched
        if rateios_prefetched is not None
        else trecho.rateios.select_related("cliente").all()
    )
    existentes = {
        rateio.cliente_id: rateio
        for rateio in rateios
    }
    rejeitado = bool(
        getattr(trecho, "rejeitado", False)
        or getattr(trecho, "status_financeiro", "") == "rejeitado"
    )
    linhas = []
    for parcela in ratear_km_trecho(trecho.km, clientes_do_trecho(trecho)):
        existente = existentes.get(parcela["cliente_id"])
        status = existente.status if existente else "auto"
        valor_final = (
            Decimal("0.00")
            if rejeitado
            else existente.valor_final
            if existente and status != "auto"
            else parcela["valor_calculado"]
        )
        linhas.append(
            {
                **parcela,
                "valor_final": money(valor_final),
                "status": status,
                "motivo_ajuste": existente.motivo_ajuste if existente else "",
                "rateio": existente,
            }
        )
    return linhas


def tipo_diferenca(valor):
    valor = money(valor)
    if valor > 0:
        return "EXCESSO"
    if valor < 0:
        return "REDUCAO"
    return "NEUTRO"


def calcular_km_financeiro(km, cliente=None, valor_final_cliente=None):
    km = km_decimal(km)
    valor_reembolso_unitario = valor_km_reembolso_tecnico()
    valor_reembolso_tecnico = money(km * valor_reembolso_unitario)
    valor_km_cliente = valor_km_cliente_contratual(cliente) if cliente is not None else None
    valor_cobranca_calculado = (
        money(km * valor_km_cliente) if valor_km_cliente is not None else None
    )
    valor_cobranca_cliente = (
        money(valor_final_cliente)
        if valor_final_cliente is not None
        else valor_cobranca_calculado
    )
    diferenca = (
        money(valor_cobranca_cliente - valor_reembolso_tecnico)
        if valor_cobranca_cliente is not None
        else None
    )
    return {
        "km": km,
        "valor_km_reembolso_tecnico": valor_reembolso_unitario,
        "valor_reembolso_tecnico": valor_reembolso_tecnico,
        "valor_km_cliente": valor_km_cliente,
        "valor_cobranca_calculado": valor_cobranca_calculado,
        "valor_cobranca_cliente": valor_cobranca_cliente,
        "diferenca": diferenca,
        "tipo_diferenca": tipo_diferenca(diferenca or Decimal("0.00")),
        "cliente_sem_valor_km": valor_km_cliente is None,
    }

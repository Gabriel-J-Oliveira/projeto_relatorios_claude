import hashlib
import json
import logging
import time
from collections import defaultdict
from datetime import timedelta
from decimal import Decimal

from django.conf import settings
from django.core.cache import cache
from django.db.models import Q
from django.utils import timezone

from relatorios.models import (
    Cliente,
    RelatorioLegado,
    RelatorioTecnico,
    StatusRelatorio,
    Tecnico,
)
from relatorios.services.autorizacao_service import (
    queryset_relatorios_legados_visiveis,
    queryset_relatorios_visiveis,
    usuario_eh_administrativo,
    usuario_pode_acessar_financeiro,
    usuario_pode_criar_relatorio,
    usuario_pode_ver_dashboard_global,
)
from relatorios.services.permissoes_service import motor_central_ativo_para
from relatorios.services.km_financeiro_service import rateios_efetivos_trecho
from relatorios.services.politica_valor_service import (
    cache_valor_km_control_sul_na_operacao,
)

logger = logging.getLogger(__name__)

STATUS_CORES = {
    StatusRelatorio.RASCUNHO: "#6c757d",
    StatusRelatorio.CONFERENCIA: "#f0ad4e",
    StatusRelatorio.AJUSTE: "#fd7e14",
    StatusRelatorio.APROVADO: "#198754",
    StatusRelatorio.REJEITADO: "#dc3545",
}


def _money(valor):
    return Decimal(valor or "0.00").quantize(Decimal("0.01"))


def _decimal_json(valor):
    return float(_money(valor))


def _moeda(valor):
    valor = _money(valor)
    return f"R$ {valor:,.2f}".replace(",", "X").replace(".", ",").replace("X", ".")


def _periodo_label(data):
    if not data:
        return "Sem data"
    return data.strftime("%m/%Y")


def _usar_bucket_diario(filtros):
    data_inicio = filtros.get("data_inicio")
    data_fim = filtros.get("data_fim")
    if not data_inicio or not data_fim:
        return False
    return (data_fim - data_inicio).days <= 120


def _bucket_periodo(data, filtros):
    if not data:
        return "sem-data", "Sem data"
    if _usar_bucket_diario(filtros):
        return data.isoformat(), data.strftime("%d/%m")
    return data.strftime("%Y-%m"), data.strftime("%m/%Y")


def _parse_date(valor):
    if not valor:
        return None
    try:
        return timezone.datetime.fromisoformat(str(valor)).date()
    except ValueError:
        return None


def usuario_tem_dashboard_global(user):
    return usuario_pode_ver_dashboard_global(user)


def filtros_dashboard(user, params):
    hoje = timezone.localdate()
    inicio_padrao = hoje - timedelta(days=365)
    status = (params.get("status") or "").strip()
    filtros = {
        "data_inicio": _parse_date(params.get("data_inicio")) or inicio_padrao,
        "data_fim": _parse_date(params.get("data_fim")) or hoje,
        "cliente": None,
        "tecnico": None,
        "status": status,
    }

    try:
        filtros["cliente"] = int(params.get("cliente") or 0) or None
    except (TypeError, ValueError):
        filtros["cliente"] = None

    if usuario_tem_dashboard_global(user):
        try:
            filtros["tecnico"] = int(params.get("tecnico") or 0) or None
        except (TypeError, ValueError):
            filtros["tecnico"] = None

    status_validos = {choice[0] for choice in StatusRelatorio.choices}
    if filtros["status"] not in status_validos:
        filtros["status"] = ""

    if filtros["data_fim"] and filtros["data_inicio"] and filtros["data_fim"] < filtros["data_inicio"]:
        filtros["data_inicio"], filtros["data_fim"] = filtros["data_fim"], filtros["data_inicio"]

    return filtros


def get_dashboard_queryset(user, filtros):
    qs = queryset_relatorios_visiveis(
        user,
        RelatorioTecnico.objects.select_related(
            "cliente",
            "tecnico_responsavel",
            "criado_por",
        ).prefetch_related(
            "clientes_vinculados__cliente",
            "equipe__tecnico",
            "despesas__clientes_vinculados__cliente",
            "despesas__rateios__cliente",
            "trechos__clientes_vinculados__cliente",
            "trechos__rateios__cliente",
        ),
    )

    data_inicio = filtros.get("data_inicio")
    data_fim = filtros.get("data_fim")
    if data_inicio:
        qs = qs.filter(data_inicio__gte=data_inicio)
    if data_fim:
        qs = qs.filter(data_inicio__lte=data_fim)
    if filtros.get("status"):
        qs = qs.filter(status=filtros["status"])
    if filtros.get("cliente"):
        cliente_id = filtros["cliente"]
        qs = qs.filter(
            Q(cliente_id=cliente_id)
            | Q(clientes_vinculados__cliente_id=cliente_id)
        )
    if usuario_tem_dashboard_global(user) and filtros.get("tecnico"):
        tecnico_id = filtros["tecnico"]
        qs = qs.filter(
            Q(tecnico_responsavel_id=tecnico_id)
            | Q(equipe__tecnico_id=tecnico_id)
        )

    return qs.distinct()


def get_dashboard_queryset_legados(user, filtros):
    qs = queryset_relatorios_legados_visiveis(user, RelatorioLegado.objects.all())
    if filtros.get("data_inicio"):
        qs = qs.filter(data_inicio__gte=filtros["data_inicio"])
    if filtros.get("data_fim"):
        qs = qs.filter(data_inicio__lte=filtros["data_fim"])
    if filtros.get("cliente"):
        qs = qs.filter(cliente_vinculado_id=filtros["cliente"])
    if filtros.get("tecnico"):
        qs = qs.filter(tecnico_vinculado_id=filtros["tecnico"])
    # RelatorioLegado nao possui status validado; nao o associe a um status moderno.
    if filtros.get("status"):
        return qs.none()
    return qs


def _relatorios_materializados(user, filtros):
    return list(get_dashboard_queryset(user, filtros))


def get_kpis(relatorios):
    total_solicitado = sum((r.total_solicitado for r in relatorios), Decimal("0.00"))
    total_aprovado = sum((r.total_aprovado for r in relatorios), Decimal("0.00"))
    km_total = sum((r.total_km_percorrido for r in relatorios), Decimal("0.00"))
    pendentes = sum(1 for r in relatorios if r.status == StatusRelatorio.CONFERENCIA)
    ajustes = sum(1 for r in relatorios if r.status == StatusRelatorio.AJUSTE)
    diferenca = total_solicitado - total_aprovado
    if diferenca < 0:
        diferenca = Decimal("0.00")

    return {
        "total_solicitado": total_solicitado,
        "total_aprovado": total_aprovado,
        "diferenca_removida": diferenca,
        "relatorios_pendentes": pendentes,
        "relatorios_ajuste": ajustes,
        "km_total": km_total,
        "total_relatorios": len(relatorios),
        "total_relatorios_historicos": 0,
    }


def get_evolucao_financeira(relatorios, filtros):
    buckets = defaultdict(
        lambda: {
            "label": "",
            "solicitado": Decimal("0.00"),
            "aprovado": Decimal("0.00"),
        }
    )
    for relatorio in relatorios:
        chave, label = _bucket_periodo(relatorio.data_inicio, filtros)
        buckets[chave]["label"] = label
        buckets[chave]["solicitado"] += relatorio.total_solicitado
        buckets[chave]["aprovado"] += relatorio.total_aprovado

    chaves = sorted(buckets)
    labels = [buckets[chave]["label"] for chave in chaves]
    solicitado = [_decimal_json(buckets[chave]["solicitado"]) for chave in chaves]
    aprovado = [_decimal_json(buckets[chave]["aprovado"]) for chave in chaves]
    diferenca = [
        _decimal_json(max(buckets[chave]["solicitado"] - buckets[chave]["aprovado"], Decimal("0.00")))
        for chave in chaves
    ]
    return {
        "labels": labels,
        "series": [
            {"name": "Solicitado", "data": solicitado},
            {"name": "Aprovado", "data": aprovado},
            {"name": "Diferença removida", "data": diferenca},
        ],
    }


def get_gastos_por_cliente(relatorios):
    totais = defaultdict(Decimal)
    for relatorio in relatorios:
        for despesa in relatorio.despesas.all():
            if despesa.rejeitado or despesa.status_financeiro == "rejeitado":
                continue
            rateios = list(despesa.rateios.all())
            if rateios:
                for rateio in rateios:
                    totais[rateio.cliente.nome] += _money(rateio.valor_final)
            else:
                for cliente in despesa.clientes_vinculados.all():
                    totais[cliente.cliente.nome] += _money(despesa.valor_final)
        for trecho in relatorio.trechos.all():
            if trecho.rejeitado or trecho.status_financeiro == "rejeitado":
                continue
            for parcela in rateios_efetivos_trecho(trecho):
                totais[parcela["cliente"].nome] += _money(parcela["valor_final"])
        for linha in relatorio.rateio_km_excedente_clientes():
            totais[linha["cliente"].nome] += _money(linha["valor_calculado"])

    ranking = sorted(totais.items(), key=lambda item: item[1], reverse=True)[:10]
    return {
        "labels": [nome for nome, _total in ranking],
        "series": [_decimal_json(total) for _nome, total in ranking],
    }


def get_relatorios_por_tecnico(relatorios):
    totais = defaultdict(int)
    for relatorio in relatorios:
        tecnicos = list(relatorio.tecnicos_exibicao())
        if not tecnicos:
            totais["Não informado"] += 1
            continue
        for tecnico in tecnicos:
            totais[tecnico.nome] += 1
    ranking = sorted(totais.items(), key=lambda item: item[1], reverse=True)[:12]
    return {
        "labels": [nome for nome, _total in ranking],
        "series": [total for _nome, total in ranking],
    }


def get_km_por_tecnico(relatorios):
    totais = defaultdict(Decimal)
    for relatorio in relatorios:
        tecnicos = list(relatorio.tecnicos_exibicao())
        if not tecnicos:
            totais["Não informado"] += _money(relatorio.total_km_percorrido)
            continue
        for tecnico in tecnicos:
            totais[tecnico.nome] += _money(relatorio.total_km_percorrido)
    ranking = sorted(totais.items(), key=lambda item: item[1], reverse=True)[:12]
    return {
        "labels": [nome for nome, _total in ranking],
        "series": [_decimal_json(total) for _nome, total in ranking],
    }


def _tecnicos_relatorio_para_dashboard(relatorio):
    tecnicos = []
    vistos = set()
    if relatorio.tecnico_responsavel_id:
        tecnicos.append(relatorio.tecnico_responsavel)
        vistos.add(relatorio.tecnico_responsavel_id)

    prefetched = getattr(relatorio, "_prefetched_objects_cache", {})
    equipe = prefetched.get("equipe")
    if equipe is None:
        equipe = relatorio.equipe.select_related("tecnico").all()
    for membro in equipe:
        if membro.tecnico_id in vistos:
            continue
        tecnicos.append(membro.tecnico)
        vistos.add(membro.tecnico_id)
    return tecnicos


def get_relatorios_por_tecnico_dashboard(relatorios):
    totais = defaultdict(int)
    for relatorio in relatorios:
        tecnicos = _tecnicos_relatorio_para_dashboard(relatorio)
        if not tecnicos:
            totais["Nao informado"] += 1
            continue
        for tecnico in tecnicos:
            totais[tecnico.nome] += 1
    ranking = sorted(totais.items(), key=lambda item: item[1], reverse=True)[:12]
    return {
        "labels": [nome for nome, _total in ranking],
        "series": [total for _nome, total in ranking],
    }


def get_km_por_tecnico_dashboard(relatorios):
    totais = defaultdict(Decimal)
    for relatorio in relatorios:
        km_relatorio = _money(relatorio.total_km_percorrido)
        tecnicos = _tecnicos_relatorio_para_dashboard(relatorio)
        if not tecnicos:
            totais["Nao informado"] += km_relatorio
            continue
        for tecnico in tecnicos:
            totais[tecnico.nome] += km_relatorio
    ranking = sorted(totais.items(), key=lambda item: item[1], reverse=True)[:12]
    return {
        "labels": [nome for nome, _total in ranking],
        "series": [_decimal_json(total) for _nome, total in ranking],
    }


def get_status_relatorios(relatorios):
    labels = dict(StatusRelatorio.choices)
    contadores = {status: 0 for status in labels}
    for relatorio in relatorios:
        contadores[relatorio.status] = contadores.get(relatorio.status, 0) + 1
    return {
        "labels": [labels[status] for status in contadores],
        "series": [contadores[status] for status in contadores],
        "colors": [STATUS_CORES.get(status, "#6c757d") for status in contadores],
    }


def _dashboard_cache_key(user, filtros):
    from relatorios.services.permissoes_service import (
        CodigoPermissao,
        motor_central_ativo_para,
        usuario_tem_full_access_erp,
        usuario_tem_negacao_central,
        usuario_tem_permissao_central,
    )

    central_ativo = motor_central_ativo_para(user)
    payload = {
        "user": getattr(user, "pk", None),
        "engine_central": central_ativo,
        "global": usuario_tem_dashboard_global(user),
        "legacy_admin": usuario_eh_administrativo(user),
        "legacy_owner_name": getattr(user, "get_full_name", lambda: "")() or getattr(user, "username", ""),
        "groups": sorted(user.groups.values_list("name", flat=True)) if getattr(user, "is_authenticated", False) else [],
        "filtros": serializar_filtros(filtros),
    }
    if central_ativo:
        payload.update(
            full=usuario_tem_full_access_erp(user),
            universal=usuario_tem_permissao_central(user, CodigoPermissao.RELATORIOS_VISUALIZAR_ALHEIOS),
            visibilidade_negada=usuario_tem_negacao_central(user, CodigoPermissao.RELATORIOS_VISUALIZAR),
            overrides=sorted(user.permissoes_overrides.values_list("codigo", "estado")),
        )
    raw = json.dumps(payload, sort_keys=True, default=str)
    digest = hashlib.sha256(raw.encode("utf-8")).hexdigest()
    return f"dashboard:v4:{digest}"


def _dashboard_cache_ttl():
    return getattr(settings, "DASHBOARD_CACHE_TTL", 180)


def get_dashboard_data(user, params):
    with cache_valor_km_control_sul_na_operacao():
        return _get_dashboard_data(user, params)


def _get_dashboard_data(user, params):
    filtros = filtros_dashboard(user, params)
    cache_key = _dashboard_cache_key(user, filtros)
    cached = cache.get(cache_key)
    if cached is not None:
        return cached

    inicio = time.perf_counter()
    relatorios = _relatorios_materializados(user, filtros)
    historicos = get_dashboard_queryset_legados(user, filtros).count()
    global_view = usuario_tem_dashboard_global(user)
    exibir_financeiro = (
        not motor_central_ativo_para(user)
        or usuario_pode_acessar_financeiro(user)
    )
    kpis = get_kpis(relatorios)
    kpis["total_relatorios_historicos"] = historicos
    charts = {
        "evolucao_financeira": (
            get_evolucao_financeira(relatorios, filtros)
            if exibir_financeiro
            else {"labels": [], "series": []}
        ),
        "gastos_por_cliente": (
            get_gastos_por_cliente(relatorios)
            if exibir_financeiro
            else {"labels": [], "series": []}
        ),
        "status_relatorios": get_status_relatorios(relatorios),
    }
    if global_view:
        charts["relatorios_por_tecnico"] = get_relatorios_por_tecnico_dashboard(relatorios)
        charts["km_por_tecnico"] = get_km_por_tecnico_dashboard(relatorios)
    else:
        charts["relatorios_por_tecnico"] = get_status_relatorios(relatorios)
        charts["km_por_tecnico"] = get_evolucao_km_individual(relatorios, filtros)

    dados = {
        "escopo": "global" if global_view else "individual",
        "filtros": serializar_filtros(filtros),
        "kpis": serializar_kpis(kpis, incluir_financeiro=exibir_financeiro),
        "charts": charts,
        "financeiro_disponivel": exibir_financeiro,
    }
    cache.set(cache_key, dados, _dashboard_cache_ttl())
    duracao = time.perf_counter() - inicio
    if duracao > 2:
        logger.warning(
            "Dashboard calculado lentamente para usuario=%s escopo=%s filtros=%s duracao=%.2fs",
            getattr(user, "pk", None),
            dados["escopo"],
            dados["filtros"],
            duracao,
        )
    return dados


def get_evolucao_km_individual(relatorios, filtros):
    buckets = defaultdict(lambda: {"label": "", "km": Decimal("0.00")})
    for relatorio in relatorios:
        chave, label = _bucket_periodo(relatorio.data_inicio, filtros)
        buckets[chave]["label"] = label
        buckets[chave]["km"] += _money(relatorio.total_km_percorrido)
    chaves = sorted(buckets)
    labels = [buckets[chave]["label"] for chave in chaves]
    return {
        "labels": labels,
        "series": [{"name": "KM", "data": [_decimal_json(buckets[chave]["km"]) for chave in chaves]}],
    }


def serializar_kpis(kpis, incluir_financeiro=True):
    resultado = {
        "relatorios_pendentes": kpis["relatorios_pendentes"],
        "relatorios_ajuste": kpis["relatorios_ajuste"],
        "km_total": _decimal_json(kpis["km_total"]),
        "km_total_formatado": f"{kpis['km_total']:.2f}".replace(".", ","),
        "total_relatorios": kpis["total_relatorios"],
        "total_relatorios_historicos": kpis["total_relatorios_historicos"],
    }
    if incluir_financeiro:
        resultado.update({
            "total_solicitado": _decimal_json(kpis["total_solicitado"]),
            "total_solicitado_formatado": _moeda(kpis["total_solicitado"]),
            "total_aprovado": _decimal_json(kpis["total_aprovado"]),
            "total_aprovado_formatado": _moeda(kpis["total_aprovado"]),
            "diferenca_removida": _decimal_json(kpis["diferenca_removida"]),
            "diferenca_removida_formatado": _moeda(kpis["diferenca_removida"]),
        })
    return resultado


def serializar_filtros(filtros):
    return {
        "data_inicio": filtros["data_inicio"].isoformat() if filtros.get("data_inicio") else "",
        "data_fim": filtros["data_fim"].isoformat() if filtros.get("data_fim") else "",
        "cliente": filtros.get("cliente") or "",
        "tecnico": filtros.get("tecnico") or "",
        "status": filtros.get("status") or "",
    }


def get_dashboard_context(user, params):
    dados = get_dashboard_data(user, params)
    filtros = dados["filtros"]
    qs_recentes = get_dashboard_queryset(user, filtros_dashboard(user, params)).order_by("-criado_em")[:8]
    pode_filtrar_tecnico = usuario_tem_dashboard_global(user)
    qs_visivel = queryset_relatorios_visiveis(user, RelatorioTecnico.objects.all())
    qs_legados = queryset_relatorios_legados_visiveis(user, RelatorioLegado.objects.all())
    clientes_filtro = Cliente.objects.filter(
        Q(relatorios_cliente__relatorio__in=qs_visivel)
        | Q(relatorios__in=qs_visivel)
        | Q(relatorios_legados__in=qs_legados)
    ).filter(ativo=True).distinct().order_by("nome_fantasia", "razao_social", "nome")
    tecnicos_filtro = (
        Tecnico.objects.filter(
            Q(relatorios_responsavel__in=qs_visivel)
            | Q(relatorios_equipe__in=qs_visivel)
            | Q(relatorios_legados__in=qs_legados)
        )
        .filter(ativo=True)
        .distinct()
        .order_by("nome")
        if pode_filtrar_tecnico
        else Tecnico.objects.none()
    )
    return {
        "dashboard_data": dados,
        "dashboard_global": dados["escopo"] == "global",
        "dashboard_individual": dados["escopo"] != "global",
        "filtros_dashboard": filtros,
        "clientes_filtro": clientes_filtro,
        "tecnicos_filtro": tecnicos_filtro,
        "status_filtro": StatusRelatorio.choices,
        "pode_filtrar_tecnico": pode_filtrar_tecnico,
        "relatorios_recentes": qs_recentes,
        "pode_criar_relatorio": usuario_pode_criar_relatorio(user),
        "cards": dashboard_cards(
            dados["kpis"],
            incluir_financeiro=dados["financeiro_disponivel"],
        ),
        "dashboard_financeiro": dados["financeiro_disponivel"],
    }


def dashboard_cards(kpis, incluir_financeiro=True):
    cards = [
        {
            "id": "total_solicitado",
            "titulo": "Total solicitado",
            "valor": kpis.get("total_solicitado_formatado", "Restrito"),
            "icone": "bi-currency-dollar",
            "cor": "primary",
        },
        {
            "id": "total_aprovado",
            "titulo": "Total aprovado",
            "valor": kpis.get("total_aprovado_formatado", "Restrito"),
            "icone": "bi-check2-circle",
            "cor": "success",
        },
        {
            "id": "diferenca_removida",
            "titulo": "Diferença removida",
            "valor": kpis.get("diferenca_removida_formatado", "Restrito"),
            "icone": "bi-scissors",
            "cor": "danger",
        },
        {
            "id": "relatorios_pendentes",
            "titulo": "Conferência pendente",
            "valor": kpis["relatorios_pendentes"],
            "icone": "bi-hourglass-split",
            "cor": "warning",
        },
        {
            "id": "relatorios_ajuste",
            "titulo": "Em ajuste",
            "valor": kpis["relatorios_ajuste"],
            "icone": "bi-arrow-repeat",
            "cor": "orange",
        },
        {
            "id": "km_total",
            "titulo": "KM total",
            "valor": f"{kpis['km_total_formatado']} km",
            "icone": "bi-speedometer2",
            "cor": "info",
        },
        {
            "id": "total_relatorios_historicos",
            "titulo": "Relatórios históricos",
            "valor": kpis["total_relatorios_historicos"],
            "icone": "bi-archive",
            "cor": "secondary",
        },
    ]
    if not incluir_financeiro:
        ids_financeiros = {"total_solicitado", "total_aprovado", "diferenca_removida"}
        cards = [card for card in cards if card["id"] not in ids_financeiros]
    return cards

import logging
from datetime import date, datetime
from decimal import Decimal
from types import SimpleNamespace

from django.core.exceptions import ObjectDoesNotExist
from django.utils import timezone

from relatorios.models import StatusFinanceiroItem, StatusRelatorio, TipoEventoHistorico
from relatorios.services.pdf_interno_layout import logo_controlsul_uri, montar_tabelas_pdf_interno
from relatorios.services.km_financeiro_service import rateios_efetivos_trecho
from relatorios.services.resumo_cliente_service import resumo_financeiro_por_cliente
from relatorios.services.snapshot_service import SnapshotError, validar_snapshot_payload


logger = logging.getLogger(__name__)


def _ns(**kwargs):
    return SimpleNamespace(**kwargs)


def _money(valor):
    return Decimal(str(valor or "0.00")).quantize(Decimal("0.01"))


def _first_present(dados, *keys, default=None):
    for key in keys:
        if key in dados and dados[key] is not None:
            return dados[key]
    return default


def _date(valor):
    if not valor:
        return None
    if isinstance(valor, date):
        return valor
    try:
        return date.fromisoformat(str(valor)[:10])
    except ValueError:
        return None


def _datetime(valor):
    if not valor:
        return None
    if isinstance(valor, datetime):
        dt = valor
    else:
        try:
            dt = datetime.fromisoformat(str(valor).replace("Z", "+00:00"))
        except ValueError:
            return None
    return timezone.localtime(dt) if timezone.is_aware(dt) else dt


def _status_badge(status):
    return {
        "aprovado": "success",
        "rejeitado": "danger",
        "adjusted": "warning",
        "auto": "success",
        "approved": "success",
    }.get(status, "secondary")


def _item_status(rejeitado, solicitado, aprovado):
    if rejeitado:
        return "REJEITADO", "danger"
    if _money(solicitado) != _money(aprovado):
        return "AJUSTADO", "warning"
    return "APROVADO", "success"


def _item_rejeitado(item):
    return (
        getattr(item, "rejeitado", False)
        or getattr(item, "status_financeiro", "") == StatusFinanceiroItem.REJEITADO
    )


def _texto_clientes_rateio(rateios, valor_key="valor_final"):
    partes = []
    for rateio in rateios:
        nome = rateio.get("cliente_nome") or "Cliente"
        valor = _money(rateio.get(valor_key))
        partes.append(f"{nome}: R$ {valor:.2f}".replace(".", ","))
    return "; ".join(partes) if partes else "-"


def _clientes_snapshot(payload):
    return [_ns(**cliente) for cliente in payload.get("clientes") or []]


def _tecnicos_snapshot(payload):
    return [_ns(**tecnico) for tecnico in payload.get("tecnicos") or []]


def _cidades_snapshot(payload):
    relatorio = payload.get("relatorio") or {}
    cidades = payload.get("cidades_atendimento") or relatorio.get("cidades_atendimento") or []
    if not cidades and (relatorio.get("cidade_atendimento") or relatorio.get("uf_atendimento")):
        cidades = [
            {
                "nome": "%s/%s" % (
                    relatorio.get("cidade_atendimento") or "",
                    relatorio.get("uf_atendimento") or "",
                ),
                "cidade": relatorio.get("cidade_atendimento") or "",
                "uf": relatorio.get("uf_atendimento") or "",
            }
        ]
    return [_ns(**cidade) for cidade in cidades]


def _relatorio_snapshot(payload):
    relatorio = payload.get("relatorio") or {}
    assinatura = payload.get("assinatura_temporal") or {}
    clientes = _clientes_snapshot(payload)
    tecnicos = _tecnicos_snapshot(payload)
    cidades = _cidades_snapshot(payload)
    return _ns(
        identificador=relatorio.get("identificador") or relatorio.get("numero") or "",
        numero=relatorio.get("numero") or "",
        status=relatorio.get("status") or "",
        status_label=relatorio.get("status_label") or "",
        tipo_relatorio=relatorio.get("tipo_relatorio") or "",
        tipo_relatorio_label=relatorio.get("tipo_relatorio_label") or "Não informado",
        tipo_reembolso=relatorio.get("tipo_reembolso") or "reembolsavel",
        tipo_reembolso_label=relatorio.get("tipo_reembolso_label") or "Reembolsável",
        empresa_grupo=relatorio.get("empresa_grupo") or "",
        empresa_grupo_label=relatorio.get("empresa_grupo_label") or "",
        tecnico_reembolso_nome=(relatorio.get("tecnico_reembolso") or {}).get("nome") or "Não informado",
        data_inicio=_date(relatorio.get("data_inicio")),
        data_fim=_date(relatorio.get("data_fim")),
        emitido_em=None,
        aprovado_em=_datetime(assinatura.get("aprovado_em") or assinatura.get("finalizado_em")),
        aprovado_por=(assinatura.get("aprovado_por") or {}).get("nome") or "",
        cidade_atendimento=relatorio.get("cidade_atendimento") or "",
        uf_atendimento=relatorio.get("uf_atendimento") or "",
        cidades=cidades,
        cidade_principal=cidades[0].nome if cidades else "Não informado",
        cidade_extra_count=max(len(cidades) - 1, 0),
        clientes=clientes,
        tecnicos=tecnicos,
        cliente_principal=clientes[0].nome if clientes else "Não informado",
        cliente_extra_count=max(len(clientes) - 1, 0),
        tecnico_principal=tecnicos[0].nome if tecnicos else "Não informado",
        tecnico_extra_count=max(len(tecnicos) - 1, 0),
    )


def _totais_snapshot(payload):
    totais = payload.get("totais") or {}
    aliases = {
        "total_despesas_tecnico": ("total_despesas_reembolsaveis", "total_despesas_tecnico"),
        "total_despesas_empresa": ("total_despesas_empresa",),
        "km_total_cobrar_cliente": ("valor_km_cobrar_cliente",),
        "km_reembolso_tecnico": ("total_km_reembolso_tecnico", "valor_km_ressarcir"),
        "km_percorrido": ("total_km_percorrido",),
        "km_reembolso_solicitado": ("total_km_reembolso_tecnico_solicitado",),
        "total_a_reembolsar": ("total_a_reembolsar", "saldo_aprovado"),
    }
    values = {
        name: _money(_first_present(totais, *keys)) if any(key in totais and totais[key] is not None for key in keys) else None
        for name, keys in aliases.items()
    }
    values.update(
        total_solicitado=_money(totais.get("total_solicitado")),
        total_aprovado=_money(totais.get("total_aprovado")),
        diferenca_removida=_money(totais.get("diferenca_removida")),
        valor_removido_reembolso=_money(
            _first_present(totais, "valor_removido_reembolso", "diferenca_removida", default=0)
        ),
        valor_adiantamento=_money(totais.get("valor_adiantamento")),
        saldo_aprovado=values["total_a_reembolsar"],
    )
    return _ns(**values)


def _distribuicao_snapshot(payload):
    linhas = []
    for item in (payload.get("distribuicao_clientes") or {}).get("clientes") or []:
        cliente = item.get("cliente") or {}
        linhas.append(
            _ns(
                cliente=cliente.get("nome") or "Não informado",
                km_total=_money(item.get("km_total")),
                valor_km_reembolso_tecnico=_money(item.get("valor_km_reembolso_tecnico")),
                excesso_reducao_km=_money(item.get("excesso_reducao_km")),
                despesas_solicitadas=_money(item.get("despesas_solicitadas")),
                total_solicitado=_money(item.get("total_solicitado")),
                total_aprovado=_money(item.get("total_aprovado")),
                diferenca_removida=_money(item.get("diferenca_removida")),
                itens_rejeitados=item.get("itens_rejeitados") or 0,
                motivo_viagem=item.get("motivo_viagem")
                or cliente.get("motivo_viagem")
                or "",
                status_financeiro=item.get("status_financeiro") or "Sem itens",
                tem_divergencia=bool(item.get("tem_divergencia")),
            )
        )
    return linhas


def _despesas_snapshot(payload):
    linhas = []
    for despesa in payload.get("despesas") or []:
        rateios = despesa.get("rateios") or []
        rejeitado = _item_rejeitado(_ns(
            rejeitado=despesa.get("rejeitado"),
            status_financeiro=despesa.get("status_financeiro"),
        ))
        solicitado = _money(despesa.get("valor_solicitado"))
        aprovado = Decimal("0.00") if rejeitado else (
            sum((_money(rateio.get("valor_final")) for rateio in rateios), Decimal("0.00"))
            if rateios
            else _money(despesa.get("valor_final"))
        )
        status, badge = _item_status(rejeitado, solicitado, aprovado)
        linhas.append(
            _ns(
                item_id=despesa.get("id"),
                data=_date(despesa.get("data")),
                tipo=despesa.get("tipo_label") or despesa.get("tipo") or "-",
                tipo_codigo=despesa.get("tipo") or "",
                descricao=despesa.get("descricao") or "-",
                quem_pagou=despesa.get("quem_pagou") or "tecnico",
                quem_pagou_label=despesa.get("quem_pagou_label") or "",
                numero_documento=despesa.get("numero_documento_comprovante") or "-",
                valor_politica=_money(despesa.get("valor_politica"))
                if despesa.get("valor_politica") is not None
                else None,
                politica_descricao=despesa.get("politica_descricao")
                or despesa.get("politica_localidade_label")
                or "",
                excesso_politica=_money(despesa.get("excesso_politica")),
                acima_politica=bool(despesa.get("acima_politica")),
                clientes_rateio=_texto_clientes_rateio(rateios) if rateios else ", ".join(
                    cliente.get("nome") for cliente in despesa.get("clientes") or [] if cliente.get("nome")
                ) or "-",
                rateios=[
                    _ns(
                        cliente=rateio.get("cliente_nome") or "-",
                        valor_original=_money(rateio.get("valor_original")),
                        valor_final=_money(rateio.get("valor_final")),
                        status=rateio.get("status_label") or rateio.get("status") or "-",
                        motivo=rateio.get("motivo_ajuste") or "",
                    )
                    for rateio in rateios
                ],
                solicitado=solicitado,
                aprovado=_money(aprovado),
                status=status,
                badge=badge,
                rejeitado=rejeitado,
                motivo=despesa.get("motivo_rejeicao") or despesa.get("motivo_recusa") or "-",
            )
        )
    return linhas


def _trechos_snapshot(payload):
    linhas = []
    for trecho in payload.get("trechos_km") or []:
        rejeitado = _item_rejeitado(_ns(
            rejeitado=trecho.get("rejeitado"),
            status_financeiro=trecho.get("status_financeiro"),
        ))
        motivo = trecho.get("motivo_rejeicao") or trecho.get("motivo_recusa") or "-"
        rateios = trecho.get("rateios") or []
        solicitado = _money(_first_present(trecho, "valor_cobranca_calculado", "valor_calculado", default=0))
        aprovado = Decimal("0.00") if rejeitado else _money(_first_present(trecho, "valor_cobranca_cliente", "valor_final", default=0))
        status, badge = _item_status(rejeitado, solicitado, aprovado)
        linhas.append(
            _ns(
                item_id=trecho.get("id"),
                data=_date(trecho.get("data")),
                origem=trecho.get("origem") or "-",
                destino=trecho.get("destino") or "-",
                km=_money(trecho.get("km")),
                km_calculado_api=_money(trecho.get("km_calculado_api")),
                solicitado=solicitado,
                valor_km_reembolso_tecnico_unitario=(
                    _money(trecho.get("valor_km_reembolso_tecnico"))
                    if trecho.get("valor_km_reembolso_tecnico") is not None else None
                ),
                valor_reembolso_tecnico=_money(trecho.get("valor_reembolso_tecnico")),
                excesso_reducao=_money(_first_present(trecho, "diferenca", "excesso_reducao", default=0)),
                total_final=_money(aprovado),
                status=status,
                badge=badge,
                rejeitado=rejeitado,
                motivo=motivo,
                rateios=[
                    _ns(
                        cliente=rateio.get("cliente_nome") or "-",
                        km=_money(_first_present(rateio, "km_cliente", "km_final", default=0)),
                        valor_km=Decimal(str(_first_present(rateio, "valor_km_cliente_contratual", "valor_km", default="0.00"))),
                        valor_km_control_sul=(
                            _money(_first_present(rateio, "valor_km_control_sul", default=trecho.get("valor_km_reembolso_tecnico")))
                            if _first_present(rateio, "valor_km_control_sul", default=trecho.get("valor_km_reembolso_tecnico")) is not None else None
                        ),
                        valor_reembolso_tecnico=_money(rateio.get("valor_reembolso_tecnico")),
                        valor_original=_money(_first_present(rateio, "valor_cobranca_calculado", "valor_calculado", default=0)),
                        valor_final=_money(_first_present(rateio, "valor_cobranca_cliente", "valor_final", default=0)),
                        status=rateio.get("status_label") or rateio.get("status") or "-",
                        motivo=rateio.get("motivo_ajuste") or "",
                    )
                    for rateio in rateios
                ],
            )
        )
    return linhas


def _km_excedente_snapshot(payload):
    dados = payload.get("km_excedente") or {}
    rateios = []
    for rateio in dados.get("rateios") or []:
        rateios.append(
            _ns(
                cliente=rateio.get("cliente_nome") or (rateio.get("cliente") or {}).get("nome") or "-",
                km=_money(rateio.get("km")),
                valor_km=Decimal(str(_first_present(rateio, "valor_km_cliente_contratual", "valor_km", default=0))),
                valor_km_control_sul=(
                    _money(_first_present(rateio, "valor_km_control_sul", "valor_km_reembolso_tecnico"))
                    if _first_present(rateio, "valor_km_control_sul", "valor_km_reembolso_tecnico") is not None else None
                ),
                valor_reembolso_tecnico=_money(rateio.get("valor_reembolso_tecnico")),
                valor_calculado=_money(_first_present(rateio, "valor_cobranca_calculado", "valor_calculado", default=0)),
                valor_final=_money(_first_present(rateio, "valor_cobranca_cliente", "valor_final", default=0)),
                excesso_reducao=_money(_first_present(rateio, "excesso_reducao", "diferenca", default=0)),
            )
        )
    return _ns(
        km_total=_money(dados.get("km_total")),
        observacao=dados.get("observacao") or "",
        rateios=rateios,
        total_reembolso_tecnico=sum((r.valor_reembolso_tecnico for r in rateios), Decimal("0.00")),
        total_cliente=sum((r.valor_final for r in rateios), Decimal("0.00")),
        total_excesso_reducao=sum((r.excesso_reducao for r in rateios), Decimal("0.00")),
    )


def _justificativa(titulo, texto, chave=None):
    return _ns(titulo=titulo, texto=texto, chave=chave, autor=None, data_hora=None, acao=None)


def _justificativas_com_eventos(justificativas, eventos):
    por_chave = {}
    for evento in eventos:
        dados = evento.get("dados_json")
        if not isinstance(dados, dict) or not isinstance(dados.get("motivo"), str):
            continue
        motivo = dados["motivo"].strip()
        tipo = evento.get("tipo_evento")
        if not motivo:
            continue
        if tipo in {TipoEventoHistorico.AJUSTE_SOLICITADO, TipoEventoHistorico.REJEITADO}:
            chave, titulo = ("relatorio",), "Justificativa financeira"
        elif tipo == TipoEventoHistorico.ITEM_REJEITADO:
            tipo_item, item_id = dados.get("tipo_item"), dados.get("item_id")
            if tipo_item not in ("despesa", "trecho") or not str(item_id).isdecimal():
                continue
            chave = (tipo_item, str(item_id))
            titulo = f"{'Despesa' if tipo_item == 'despesa' else 'Trecho KM'} {item_id}"
        else:
            continue
        nota = _justificativa(titulo, motivo, chave)
        usuario = evento.get("usuario") or {}
        nota.autor = usuario.get("nome") or usuario.get("username")
        nota.data_hora = _datetime(evento.get("data_hora"))
        nota.acao = evento.get("tipo_evento_label") or TipoEventoHistorico(tipo).label
        por_chave.setdefault((chave, motivo), []).append(nota)

    resultado = []
    for nota in justificativas:
        correspondencias = por_chave.pop((nota.chave, nota.texto.strip()), [])
        if correspondencias:
            # Repeated reasons are separate recorded events, not a guess at the latest author.
            for evento in correspondencias:
                evento.titulo = nota.titulo
                evento.texto = nota.texto
            resultado.extend(correspondencias)
        else:
            resultado.append(nota)
    resultado.extend(evento for grupo in por_chave.values() for evento in grupo)
    return resultado


def _justificativas_snapshot(payload):
    justificativas = []
    titulos_itens = {
        f"{prefixo} {item['id']}": (tipo, str(item["id"]))
        for chave, tipo, prefixo in (
            ("despesas", "despesa", "Despesa"), ("trechos_km", "trecho", "Trecho KM")
        )
        for item in payload.get(chave) or []
        if item.get("id") is not None
    }
    for obs in payload.get("observacoes") or []:
        texto = obs.get("texto")
        if texto:
            titulo = obs.get("titulo") or "Observação"
            chave = ("relatorio",) if titulo == "Justificativa financeira" else titulos_itens.get(titulo)
            justificativas.append(_justificativa(titulo, texto, chave))
    for despesa in payload.get("despesas") or []:
        for rateio in despesa.get("rateios") or []:
            if rateio.get("motivo_ajuste"):
                justificativas.append(
                    _justificativa(
                        titulo=f"Rateio despesa: {despesa.get('descricao') or despesa.get('id')}",
                        texto=rateio.get("motivo_ajuste"),
                    )
                )
    for trecho in payload.get("trechos_km") or []:
        for rateio in trecho.get("rateios") or []:
            if rateio.get("motivo_ajuste"):
                justificativas.append(
                    _justificativa(
                        titulo=f"Rateio KM: {trecho.get('descricao') or trecho.get('id')}",
                        texto=rateio.get("motivo_ajuste"),
                    )
                )
    return _justificativas_com_eventos(justificativas, payload.get("historico") or [])


def _historico_snapshot(payload):
    historicos = []
    for historico in (payload.get("historico") or [])[:12]:
        usuario = historico.get("usuario") or {}
        historicos.append(
            _ns(
                data_hora=_datetime(historico.get("data_hora")),
                usuario=usuario.get("nome") or usuario.get("username") or "Sistema",
                acao=historico.get("acao") or historico.get("tipo_evento_label") or "-",
            )
        )
    return historicos


def _anexos_snapshot(payload):
    return [
        _ns(
            data=None,
            descricao=anexo.get("descricao") or "-",
            arquivo=anexo.get("nome") or anexo.get("path") or "-",
        )
        for anexo in payload.get("anexos") or []
    ]


def _avisos_snapshot(payload):
    avisos = []
    distribuicao = payload.get("distribuicao_clientes") or {}
    avisos.extend(distribuicao.get("erros") or [])
    for cliente in distribuicao.get("clientes") or []:
        if cliente.get("tem_divergencia"):
            nome = (cliente.get("cliente") or {}).get("nome") or "Cliente"
            avisos.append(f"{nome}: possui diferença financeira ou itens rejeitados.")
    for despesa in payload.get("despesas") or []:
        if not despesa.get("comprovante"):
            avisos.append(f"Despesa sem comprovante: {despesa.get('descricao') or despesa.get('id')}.")
        if despesa.get("rejeitado"):
            avisos.append(f"Despesa rejeitada: {despesa.get('descricao') or despesa.get('id')}.")
        if despesa.get("acima_politica"):
            avisos.append(
                f"Despesa acima da politica: {despesa.get('descricao') or despesa.get('id')}."
            )
        if any(rateio.get("status") == "adjusted" for rateio in despesa.get("rateios") or []):
            avisos.append(f"Rateio ajustado em despesa: {despesa.get('descricao') or despesa.get('id')}.")
    for trecho in payload.get("trechos_km") or []:
        if trecho.get("rejeitado"):
            avisos.append(f"Trecho KM rejeitado: {trecho.get('descricao') or trecho.get('id')}.")
        if any(rateio.get("status") == "adjusted" for rateio in trecho.get("rateios") or []):
            avisos.append(f"Rateio/valor KM ajustado: {trecho.get('descricao') or trecho.get('id')}.")
    return list(dict.fromkeys(avisos))


def _payload_snapshot(relatorio, snapshot_payload=None):
    if snapshot_payload is not None:
        try:
            validar_snapshot_payload(snapshot_payload)
        except SnapshotError as exc:
            logger.error("Snapshot financeiro invalido recebido pelo PDF interno do relatorio %s: %s", relatorio.pk, exc)
            raise
        return snapshot_payload
    try:
        snapshot = relatorio.snapshot_financeiro
    except ObjectDoesNotExist:
        return None
    try:
        validar_snapshot_payload(snapshot.payload or {})
    except SnapshotError as exc:
        logger.error(
            "Snapshot financeiro invalido no PDF interno do relatorio %s. Usando fallback legado. Erros: %s",
            relatorio.pk,
            exc,
        )
        return None
    return snapshot.payload or {}


def _relatorio_vivo(relatorio):
    clientes = [_ns(nome=cliente.nome) for cliente in relatorio.clientes_exibicao()]
    tecnicos = [_ns(nome=tecnico.nome) for tecnico in relatorio.tecnicos_exibicao()]
    cidades = [
        _ns(
            nome=str(cidade),
            cidade=cidade.cidade,
            uf=cidade.uf,
            tipo_localidade=getattr(cidade, "tipo_localidade", ""),
            tipo_localidade_label=getattr(cidade, "tipo_localidade_label", ""),
        )
        for cidade in relatorio.cidades_exibicao()
    ]
    return _ns(
        identificador=relatorio.identificador,
        numero=relatorio.numero or relatorio.identificador,
        status=relatorio.status,
        status_label=relatorio.get_status_display(),
        tipo_relatorio=relatorio.tipo_relatorio,
        tipo_relatorio_label=relatorio.get_tipo_relatorio_display(),
        tipo_reembolso=relatorio.tipo_reembolso,
        tipo_reembolso_label=relatorio.get_tipo_reembolso_display(),
        empresa_grupo=relatorio.empresa_grupo,
        empresa_grupo_label=relatorio.get_empresa_grupo_display() if relatorio.empresa_grupo else "",
        tecnico_reembolso_nome=(
            relatorio.tecnico_reembolso.nome
            if relatorio.tecnico_reembolso_id
            else tecnicos[0].nome if len(tecnicos) == 1 else "Não informado"
        ),
        tecnico_reembolso_fallback_historico=not relatorio.tecnico_reembolso_id and len(tecnicos) == 1,
        data_inicio=relatorio.data_inicio,
        data_fim=relatorio.data_fim,
        aprovado_em=relatorio.aprovado_em,
        aprovado_por=(relatorio.aprovado_por.get_full_name() or relatorio.aprovado_por.username) if relatorio.aprovado_por else "",
        cidade_atendimento=relatorio.cidade_atendimento,
        uf_atendimento=relatorio.uf_atendimento,
        cidades=cidades,
        cidade_principal=cidades[0].nome if cidades else "Não informado",
        cidade_extra_count=max(len(cidades) - 1, 0),
        clientes=clientes,
        tecnicos=tecnicos,
        cliente_principal=clientes[0].nome if clientes else "Não informado",
        cliente_extra_count=max(len(clientes) - 1, 0),
        tecnico_principal=tecnicos[0].nome if tecnicos else "Não informado",
        tecnico_extra_count=max(len(tecnicos) - 1, 0),
    )


def _totais_vivos(relatorio):
    return _ns(
        total_despesas_tecnico=relatorio.total_despesas_reembolsaveis,
        total_despesas_empresa=relatorio.total_despesas_empresa,
        km_total_cobrar_cliente=relatorio.valor_km_cobrar_cliente,
        km_reembolso_tecnico=relatorio.total_km_reembolso_tecnico,
        km_percorrido=relatorio.total_km_percorrido,
        km_reembolso_solicitado=relatorio.total_km_reembolso_tecnico_solicitado,
        total_a_reembolsar=relatorio.total_a_reembolsar,
        total_solicitado=relatorio.total_solicitado,
        total_aprovado=relatorio.total_aprovado,
        diferenca_removida=relatorio.diferenca_removida,
        valor_removido_reembolso=relatorio.valor_removido_reembolso,
        valor_adiantamento=relatorio.valor_adiantamento,
        saldo_aprovado=relatorio.total_a_reembolsar,
    )


def _distribuicao_viva(relatorio):
    return [
        _ns(
            cliente=resumo.cliente.nome,
            km_total=resumo.km_total,
            valor_km_reembolso_tecnico=resumo.valor_km_reembolso_tecnico,
            excesso_reducao_km=resumo.excesso_reducao_km,
            despesas_solicitadas=resumo.despesas_solicitadas,
            total_solicitado=resumo.total_solicitado,
            total_aprovado=resumo.total_aprovado,
            diferenca_removida=resumo.diferenca_removida,
            itens_rejeitados=resumo.itens_rejeitados,
            motivo_viagem=getattr(resumo, "motivo_viagem", "") or "",
            status_financeiro=resumo.status_financeiro,
            tem_divergencia=resumo.tem_divergencia,
        )
        for resumo in resumo_financeiro_por_cliente(relatorio)["clientes"]
    ]


def _despesas_vivas(relatorio):
    linhas = []
    for despesa in relatorio.despesas.all():
        rateios = list(despesa.rateios.all())
        rejeitado = _item_rejeitado(despesa)
        aprovado = Decimal("0.00") if rejeitado else (
            sum((rateio.valor_final for rateio in rateios), Decimal("0.00"))
            if rateios
            else despesa.valor_final
        )
        status, badge = _item_status(rejeitado, despesa.valor, aprovado)
        linhas.append(
            _ns(
                item_id=despesa.pk,
                data=despesa.data,
                tipo=despesa.get_tipo_display(),
                tipo_codigo=despesa.tipo,
                descricao=despesa.descricao,
                quem_pagou=despesa.quem_pagou,
                quem_pagou_label=despesa.get_quem_pagou_display(),
                numero_documento=despesa.numero_documento_comprovante or "-",
                valor_politica=_money(despesa.valor_politica)
                if despesa.valor_politica is not None
                else None,
                politica_descricao=despesa.politica_localidade_label,
                excesso_politica=_money(despesa.excesso_politica),
                acima_politica=bool(despesa.acima_politica),
                clientes_rateio="; ".join(
                    f"{rateio.cliente.nome}: R$ {rateio.valor_final:.2f}".replace(".", ",")
                    for rateio in rateios
                ) or ", ".join(v.cliente.nome for v in despesa.clientes_vinculados.all()) or "-",
                rateios=[
                    _ns(
                        cliente=rateio.cliente.nome,
                        valor_original=_money(rateio.valor_original),
                        valor_final=_money(rateio.valor_final),
                        status=rateio.get_status_display(),
                        motivo=rateio.motivo_ajuste or "",
                    )
                    for rateio in rateios
                ],
                solicitado=despesa.valor,
                aprovado=_money(aprovado),
                status=status,
                badge=badge,
                rejeitado=rejeitado,
                motivo=despesa.motivo_rejeicao or despesa.motivo_recusa or "-",
            )
        )
    return linhas


def _trechos_vivos(relatorio):
    linhas = []
    for trecho in relatorio.trechos.all():
        rejeitado = _item_rejeitado(trecho)
        motivo = trecho.motivo_rejeicao or trecho.motivo_recusa or "-"
        rateios = rateios_efetivos_trecho(trecho)
        solicitado = _money(trecho.valor_calculado_clientes)
        aprovado = Decimal("0.00") if rejeitado else _money(trecho.valor_final_clientes)
        status, badge = _item_status(rejeitado, solicitado, aprovado)
        linhas.append(
            _ns(
                item_id=trecho.pk,
                data=trecho.data,
                origem=trecho.origem,
                destino=trecho.destino,
                km=trecho.km,
                km_calculado_api=trecho.km_calculado_api or Decimal("0.00"),
                solicitado=solicitado,
                valor_km_reembolso_tecnico_unitario=trecho.valor_km_control_sul,
                valor_reembolso_tecnico=_money(trecho.valor_reembolso_tecnico),
                excesso_reducao=_money(trecho.excesso_reducao_km),
                total_final=_money(aprovado),
                status=status,
                badge=badge,
                rejeitado=rejeitado,
                motivo=motivo,
                rateios=[
                    _ns(
                        cliente=rateio["cliente"].nome,
                        km=_money(rateio["km_cliente"]),
                        valor_km=rateio["valor_km"],
                        valor_km_control_sul=trecho.valor_km_control_sul,
                        valor_reembolso_tecnico=_money(rateio["valor_reembolso_tecnico"]),
                        valor_original=_money(rateio["valor_calculado"]),
                        valor_final=_money(rateio["valor_final"]),
                        status=rateio["status"],
                        motivo=rateio["motivo_ajuste"] or "",
                    )
                    for rateio in rateios
                ],
            )
        )
    return linhas


def _km_excedente_vivo(relatorio):
    rateios = [
        _ns(
            cliente=linha["cliente"].nome,
            km=_money(linha["km"]),
            valor_km=Decimal(str(linha["valor_km"] or 0)),
            valor_km_control_sul=_money(linha["valor_km_control_sul"]),
            valor_reembolso_tecnico=_money(linha["valor_reembolso_tecnico"]),
            valor_calculado=_money(linha["valor_calculado"]),
            valor_final=_money(linha["valor_calculado"]),
            excesso_reducao=_money(linha["excesso_reducao"]),
        )
        for linha in relatorio.rateio_km_excedente_clientes()
    ]
    return _ns(
        km_total=_money(relatorio.km_excedente_interno),
        observacao=relatorio.observacao_km_excedente or "",
        rateios=rateios,
        total_reembolso_tecnico=sum((r.valor_reembolso_tecnico for r in rateios), Decimal("0.00")),
        total_cliente=sum((r.valor_final for r in rateios), Decimal("0.00")),
        total_excesso_reducao=sum((r.excesso_reducao for r in rateios), Decimal("0.00")),
    )


def _justificativas_vivas(relatorio, historicos):
    justificativas = []
    if relatorio.motivo_rejeicao:
        justificativas.append(_justificativa("Justificativa do relatório", relatorio.motivo_rejeicao, ("relatorio",)))
    for despesa in relatorio.despesas.all():
        motivo = despesa.motivo_rejeicao or despesa.motivo_recusa
        if motivo:
            justificativas.append(_justificativa(f"Despesa: {despesa.descricao}", motivo, ("despesa", str(despesa.pk))))
        for rateio in despesa.rateios.all():
            if rateio.motivo_ajuste:
                justificativas.append(_justificativa(f"Rateio despesa: {despesa.descricao}", rateio.motivo_ajuste))
    for trecho in relatorio.trechos.all():
        motivo = trecho.motivo_rejeicao or trecho.motivo_recusa
        if motivo:
            justificativas.append(_justificativa(
                f"Trecho KM: {trecho.origem} -> {trecho.destino}", motivo, ("trecho", str(trecho.pk))
            ))
        for rateio in trecho.rateios.all():
            if rateio.motivo_ajuste:
                justificativas.append(_justificativa(f"Rateio KM: {trecho.origem} -> {trecho.destino}", rateio.motivo_ajuste))
    return _justificativas_com_eventos(justificativas, (
        {
            "tipo_evento": h.tipo_evento,
            "data_hora": h.data_hora,
            "dados_json": h.dados_json,
            "usuario": {"nome": h.usuario.get_full_name() or h.usuario.username} if h.usuario else None,
        }
        for h in historicos
    ))


def _categoria_contabil(tipo):
    mapa = {
        "alimentacao": "Alimentação",
        "hospedagem": "Hotel",
        "transporte": "Taxi/Uber/Passagem",
        "pedagio": "Pedagio",
        "combustivel": "Veiculos",
        "estacionamento": "Veiculos",
    }
    return mapa.get(tipo, "Outros")


def _aplicar_visao_contabil(pdf):
    despesas = list(pdf.despesas or [])
    pdf.despesas_tecnico = [
        despesa for despesa in despesas if getattr(despesa, "quem_pagou", "tecnico") == "tecnico"
    ]
    pdf.despesas_empresa = [
        despesa for despesa in despesas if getattr(despesa, "quem_pagou", "tecnico") == "empresa"
    ]

    categorias = {}

    def linha_categoria(nome):
        if nome not in categorias:
            categorias[nome] = {"categoria": nome, "tecnico": Decimal("0.00"), "empresa": Decimal("0.00")}
        return categorias[nome]

    for despesa in despesas:
        linha = linha_categoria(_categoria_contabil(getattr(despesa, "tipo_codigo", "") or ""))
        destino = "empresa" if getattr(despesa, "quem_pagou", "tecnico") == "empresa" else "tecnico"
        linha[destino] += _money(getattr(despesa, "aprovado", Decimal("0.00")))

    km_interno = _money(getattr(pdf.km_excedente, "km_total", 0))
    km_rota = sum((_money(getattr(t, "km", 0)) for t in pdf.trechos), Decimal("0.00"))
    km_rota_ressarcivel = sum(
        (_money(getattr(t, "km", 0)) for t in pdf.trechos if not getattr(t, "rejeitado", False)),
        Decimal("0.00"),
    )
    km_total_percorrido = pdf.totais.km_percorrido
    if km_total_percorrido is None:
        km_total_percorrido = km_rota + km_interno
    km_ressarcivel = km_rota_ressarcivel + km_interno

    km_tecnico = pdf.totais.km_reembolso_tecnico
    if km_tecnico is None:
        km_tecnico = sum(
            (_money(getattr(t, "valor_reembolso_tecnico", 0)) for t in pdf.trechos),
            Decimal("0.00"),
        ) + sum(
            (_money(getattr(r, "valor_reembolso_tecnico", 0)) for r in pdf.km_excedente.rateios),
            Decimal("0.00"),
        )
    km_cliente_calculado = pdf.totais.km_total_cobrar_cliente
    km_cliente_final = sum(
        (_money(getattr(t, "total_final", 0)) for t in pdf.trechos),
        Decimal("0.00"),
    ) + sum(
        (_money(getattr(r, "valor_final", 0)) for r in pdf.km_excedente.rateios),
        Decimal("0.00"),
    )
    if km_cliente_calculado is None:
        km_cliente_calculado = km_cliente_final
    km_cliente_final = _money(km_cliente_final)
    km_cliente_calculado = _money(km_cliente_calculado)
    tem_detalhe_km = bool(pdf.trechos or pdf.km_excedente.rateios)
    km_cliente = km_cliente_final if tem_detalhe_km else km_cliente_calculado
    km_tecnico = _money(km_tecnico)
    km_cliente = _money(km_cliente)
    km_interno_total_excesso = _money(
        getattr(pdf.km_excedente, "total_excesso_reducao", 0)
    )
    if km_tecnico or km_cliente:
        linha = linha_categoria("Quilometragem")
        linha["tecnico"] += km_tecnico
        linha["empresa"] += Decimal("0.00")
    pdf.total_km_cobrar_cliente = _money(km_cliente)
    pdf.total_km_cobrar_cliente_calculado = km_cliente_calculado
    pdf.km_cliente_divergencia_aprovacao = km_cliente_calculado != pdf.total_km_cobrar_cliente
    pdf.km_rota_percorrido = _money(km_rota)
    pdf.km_interno_percorrido = km_interno
    pdf.km_total_percorrido = _money(km_total_percorrido)
    pdf.km_ressarcivel = _money(km_ressarcivel)
    pdf.km_divergencia_ressarcivel = pdf.km_total_percorrido != pdf.km_ressarcivel
    pdf.total_excesso_reducao_km = _money(
        sum((_money(getattr(t, "excesso_reducao", 0)) for t in pdf.trechos), Decimal("0.00"))
        + km_interno_total_excesso
    )
    pdf.total_despesas_tecnico_aprovadas = _money(
        pdf.totais.total_despesas_tecnico
        if pdf.totais.total_despesas_tecnico is not None
        else sum((_money(d.aprovado) for d in pdf.despesas_tecnico), Decimal("0.00"))
    )
    pdf.total_despesas_empresa_aprovadas = _money(
        sum((_money(d.aprovado) for d in pdf.despesas_empresa), Decimal("0.00"))
    )
    pdf.total_despesas_alocadas = _money(
        sum((_money(d.aprovado) for d in despesas), Decimal("0.00"))
    )

    pdf.total_pago_tecnico = sum((_money(d.aprovado) for d in pdf.despesas_tecnico), Decimal("0.00"))
    pdf.total_pago_empresa = sum((_money(d.aprovado) for d in pdf.despesas_empresa), Decimal("0.00"))
    pdf.km_total_reembolso = _money(km_total_percorrido)
    pdf.total_km_reembolso_tecnico = _money(km_tecnico)
    tarifa_reembolso = {
        _money(t.valor_km_reembolso_tecnico_unitario)
        for t in pdf.trechos
        if not getattr(t, "rejeitado", False)
        and getattr(t, "valor_km_reembolso_tecnico_unitario", None) is not None
    }
    tarifa_reembolso.update(
        _money(r.valor_km_control_sul)
        for r in pdf.km_excedente.rateios
        if getattr(r, "valor_km_control_sul", None) is not None
    )
    pdf.tarifa_km_uniforme = (
        next(iter(tarifa_reembolso)) if len(tarifa_reembolso) == 1 else None
    )
    pdf.valor_km_reembolso_tecnico_unitario = pdf.tarifa_km_uniforme
    total_reembolso = pdf.totais.total_a_reembolsar
    if total_reembolso is None:
        total_reembolso = (
            pdf.total_despesas_tecnico_aprovadas
            + pdf.total_km_reembolso_tecnico
            - _money(pdf.totais.valor_adiantamento)
        )
    pdf.total_reembolso_tecnico = _money(total_reembolso)
    if pdf.relatorio.status == StatusRelatorio.REJEITADO:
        pdf.status_valor_beneficiario = "Relatório rejeitado — valor não liberado para pagamento"
    elif pdf.relatorio.status == StatusRelatorio.APROVADO and pdf.total_reembolso_tecnico < 0:
        pdf.status_valor_beneficiario = "Saldo a devolver à empresa"
    elif pdf.relatorio.status == StatusRelatorio.APROVADO and pdf.total_reembolso_tecnico == 0:
        pdf.status_valor_beneficiario = "Sem valor líquido a pagar"
    elif pdf.relatorio.status == StatusRelatorio.APROVADO:
        pdf.status_valor_beneficiario = "Valor aprovado para pagamento"
    else:
        pdf.status_valor_beneficiario = "Valor sujeito à conferência financeira"
    pdf.exibe_cobranca_cliente = pdf.relatorio.tipo_reembolso != "nao_reembolsavel"
    pdf.exibe_composicao_tarifa = (
        pdf.tarifa_km_uniforme is not None
        and pdf.km_divergencia_ressarcivel is False
        and pdf.km_total_percorrido == pdf.km_ressarcivel
        and _money(km_tecnico) == _money(pdf.km_ressarcivel * pdf.tarifa_km_uniforme)
    )
    pdf.km_composicao = (
        f"{pdf.km_ressarcivel:.2f} km × R$ {pdf.tarifa_km_uniforme:.2f}/km = R$ {pdf.total_km_reembolso_tecnico:.2f}"
        if pdf.exibe_composicao_tarifa else ""
    )
    pdf.lancamentos_contabeis = [
        _ns(
            categoria=item["categoria"],
            tecnico=_money(item["tecnico"]),
            empresa=_money(item["empresa"]),
            total=_money(item["tecnico"] + item["empresa"]),
        )
        for item in categorias.values()
        if item["tecnico"] or item["empresa"]
    ]
    return pdf


def montar_contexto_pdf_interno(
    relatorio,
    emitido_em,
    usuario_gerador=None,
    avisos_financeiro=None,
    snapshot_payload=None,
):
    payload = _payload_snapshot(relatorio, snapshot_payload=snapshot_payload)
    if payload:
        pdf = _ns(
            usa_snapshot=True,
            relatorio=_relatorio_snapshot(payload),
            totais=_totais_snapshot(payload),
            distribuicao_clientes=_distribuicao_snapshot(payload),
            despesas=_despesas_snapshot(payload),
            trechos=_trechos_snapshot(payload),
            km_excedente=_km_excedente_snapshot(payload),
            avisos=_avisos_snapshot(payload),
            justificativas=_justificativas_snapshot(payload),
            historicos=_historico_snapshot(payload),
            anexos=_anexos_snapshot(payload),
        )
    else:
        if relatorio.status in {StatusRelatorio.APROVADO, StatusRelatorio.REJEITADO}:
            logger.warning(
                "PDF interno do relatorio finalizado %s gerado com dados vivos por ausencia de snapshot.",
                relatorio.pk,
            )
        historicos = list(relatorio.historicos.all())
        pdf = _ns(
            usa_snapshot=False,
            relatorio=_relatorio_vivo(relatorio),
            totais=_totais_vivos(relatorio),
            distribuicao_clientes=_distribuicao_viva(relatorio),
            despesas=_despesas_vivas(relatorio),
            trechos=_trechos_vivos(relatorio),
            km_excedente=_km_excedente_vivo(relatorio),
            avisos=[aviso.get("mensagem") for aviso in (avisos_financeiro or [])],
            justificativas=_justificativas_vivas(relatorio, historicos),
            historicos=[
                _ns(
                    data_hora=historico.data_hora,
                    usuario=(historico.usuario.get_full_name() or historico.usuario.username) if historico.usuario else "Sistema",
                    acao=historico.acao,
                )
                for historico in historicos[:12]
            ],
            anexos=[
                _ns(data=despesa.data, descricao=despesa.descricao, arquivo=despesa.comprovante.name)
                for despesa in relatorio.despesas.all()
                if despesa.comprovante
            ],
        )

    pdf.emitido_em = emitido_em
    pdf.usuario_gerador = usuario_gerador
    _aplicar_visao_contabil(pdf)
    pdf.logo_src = logo_controlsul_uri()
    pdf.tabelas = montar_tabelas_pdf_interno(pdf)
    return pdf

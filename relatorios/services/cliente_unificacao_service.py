"""Sugestões e unificação assistida de clientes, sem recalcular dados financeiros."""

from collections import Counter, defaultdict
from difflib import SequenceMatcher
import re
import unicodedata

from django.apps import apps
from django.core.exceptions import ValidationError
from django.core.serializers.json import DjangoJSONEncoder
from django.db import IntegrityError, transaction
from django.db.models import Count
from django.forms.models import model_to_dict
from django.utils import timezone
import json

from relatorios.models import Cliente, ClienteUnificacao


_SUFIXOS = {
    "ltda", "limitada", "eireli", "me", "epp", "sa", "s", "a", "cia",
    "companhia", "do", "da", "de", "dos", "das", "e", "the",
}
_CAMPOS_API = (
    "nome", "razao_social", "nome_fantasia", "cidade", "cep", "uf",
    "logradouro", "numero", "bairro", "complemento", "telefone",
    "api_created_at", "api_updated_at", "origem_api", "hash_dados_api",
)
_CAMPOS_AUDITORIA = (
    "nome", "razao_social", "nome_fantasia", "cnpj_cpf", "cidade", "cep",
    "uf", "logradouro", "numero", "bairro", "complemento", "contato",
    "telefone", "email", "ativo", "valor_km", "valor_km_atualizado_em",
    "valor_km_atualizado_por", "valor_km_observacao", "valor_km_pendente_api_novo",
    "api_created_at", "api_updated_at", "sincronizado_em", "origem_api",
    "hash_dados_api",
)


def documento_normalizado(valor):
    return re.sub(r"\D", "", valor or "") or None


def _normalizar_texto(valor):
    texto = unicodedata.normalize("NFKD", valor or "").encode("ascii", "ignore").decode().lower()
    return " ".join(re.findall(r"[a-z0-9]+", texto))


def _tokens(valor):
    return {parte for parte in _normalizar_texto(valor).split() if parte not in _SUFIXOS and len(parte) > 1}


def _nomes(cliente):
    return {
        campo: _normalizar_texto(getattr(cliente, campo, ""))
        for campo in ("nome", "razao_social", "nome_fantasia")
        if getattr(cliente, campo, "")
    }


def _similaridade(a, b):
    nomes_a, nomes_b = _nomes(a), _nomes(b)
    if not nomes_a or not nomes_b:
        return 0.0
    iguais = set(nomes_a.values()) & set(nomes_b.values())
    if iguais:
        return 1.0
    scores = [SequenceMatcher(None, x, y).ratio() for x in nomes_a.values() for y in nomes_b.values()]
    tokens_a = set().union(*(_tokens(x) for x in nomes_a.values()))
    tokens_b = set().union(*(_tokens(x) for x in nomes_b.values()))
    jaccard = len(tokens_a & tokens_b) / max(1, len(tokens_a | tokens_b))
    return max(scores + [jaccard])


def _referencias_por_cliente(ids=None):
    contagens = defaultdict(Counter)
    for model in apps.get_models():
        if model is ClienteUnificacao:
            continue
        for field in model._meta.fields:
            if getattr(getattr(field, "remote_field", None), "model", None) is not Cliente:
                continue
            if model is Cliente and field.name == "unificado_com":
                continue
            queryset = model._default_manager.all()
            if ids is not None:
                queryset = queryset.filter(**{f"{field.attname}__in": ids})
            try:
                values = queryset.values_list(field.attname, flat=True)
                for cliente_id, count in Counter(values).items():
                    if cliente_id:
                        contagens[cliente_id][f"{model._meta.label}.{field.name}"] = count
            except Exception:
                continue
    alias_counts = Cliente.objects.filter(unificado_com_id__isnull=False)
    if ids is not None:
        alias_counts = alias_counts.filter(unificado_com_id__in=ids)
    for row in alias_counts.values("unificado_com_id").annotate(total=Count("pk")):
        contagens[row["unificado_com_id"]]["relatorios.Cliente.aliases_unificados"] = row["total"]
    return contagens


def _referencias_de(cliente, cache=None):
    cache = cache if cache is not None else _referencias_por_cliente([cliente.pk])
    return {nome: qtd for nome, qtd in cache.get(cliente.pk, {}).items() if qtd}


def _payload_cliente(cliente, cache=None):
    return {
        "id": cliente.pk,
        "nome": cliente.nome_exibicao,
        "razao_social": cliente.razao_social,
        "nome_fantasia": cliente.nome_fantasia,
        "documento": cliente.cnpj_cpf,
        "cidade": cliente.cidade,
        "uf": cliente.uf,
        "logradouro": cliente.logradouro,
        "telefone": cliente.telefone,
        "contato": cliente.contato,
        "email": cliente.email,
        "ativo": cliente.ativo,
        "origem_api": cliente.origem_api,
        "valor_km": str(cliente.valor_km) if cliente.valor_km is not None else None,
        "valor_km_observacao": cliente.valor_km_observacao,
        "referencias": _referencias_de(cliente, cache),
    }


def sugerir_unificacoes(limite=None):
    clientes = list(Cliente.objects.filter(unificado_com__isnull=True).order_by("pk"))
    api = [cliente for cliente in clientes if cliente.origem_api]
    locais = [cliente for cliente in clientes if not cliente.origem_api]
    canonicos_auditados = set(ClienteUnificacao.objects.values_list("cliente_canonico_id", flat=True))
    consolidados_api = [cliente for cliente in api if cliente.pk in canonicos_auditados]
    referencias = _referencias_por_cliente([cliente.pk for cliente in clientes])
    candidatos = []
    pares = [(cliente_api, cliente_local) for cliente_api in api for cliente_local in locais]
    pares.extend(
        (cliente_api, cliente_canonico)
        for cliente_api in api
        for cliente_canonico in consolidados_api
        if cliente_api.pk != cliente_canonico.pk
    )
    for cliente_api, cliente_local in pares:
            doc_api = documento_normalizado(cliente_api.cnpj_cpf)
            doc_local = documento_normalizado(cliente_local.cnpj_cpf)
            doc_igual = bool(doc_api and doc_local and doc_api == doc_local)
            similaridade = _similaridade(cliente_api, cliente_local)
            api_tokens = set().union(*(_tokens(valor) for valor in _nomes(cliente_api).values()))
            local_tokens = set().union(*(_tokens(valor) for valor in _nomes(cliente_local).values()))
            cnpj_divergente = bool(doc_api and doc_local and not doc_igual)
            cidade_igual = bool(
                _normalizar_texto(cliente_api.cidade)
                and _normalizar_texto(cliente_api.cidade) == _normalizar_texto(cliente_local.cidade)
                and (not cliente_api.uf or not cliente_local.uf or cliente_api.uf == cliente_local.uf)
            )
            endereco_igual = bool(
                _normalizar_texto(cliente_api.logradouro)
                and _normalizar_texto(cliente_api.logradouro) == _normalizar_texto(cliente_local.logradouro)
            )
            telefone_igual = bool(
                documento_normalizado(cliente_api.telefone)
                and documento_normalizado(cliente_api.telefone) == documento_normalizado(cliente_local.telefone)
            )
            nome_exato = bool(set(_nomes(cliente_api).values()) & set(_nomes(cliente_local).values()))
            if not (doc_igual or nome_exato or similaridade >= 0.86):
                continue
            tarifa_diverge = (
                cliente_api.valor_km is not None
                and cliente_local.valor_km is not None
                and cliente_api.valor_km != cliente_local.valor_km
            )
            evidencias = {
                "documento_igual": doc_igual,
                "documento_divergente": cnpj_divergente,
                "nome_normalizado_exato": nome_exato,
                "similaridade_nome": round(similaridade, 3),
                "cidade_uf_iguais": cidade_igual,
                "logradouro_igual": endereco_igual,
                "telefone_igual": telefone_igual,
                "tarifas_km_divergentes": tarifa_diverge,
            }
            score_refs_api = sum(referencias.get(cliente_api.pk, {}).values())
            score_refs_local = sum(referencias.get(cliente_local.pk, {}).values())
            if tarifa_diverge or cnpj_divergente:
                classificacao = "conflitante"
            elif doc_igual:
                classificacao = "confirmada"
            elif similaridade >= 0.86 and (cidade_igual or endereco_igual or telefone_igual):
                classificacao = "provavel"
            elif nome_exato and not cnpj_divergente:
                classificacao = "provavel"
            else:
                classificacao = "ambigua"
            prioridade = 1.0 if doc_igual else similaridade
            candidatos.append({
                "api": _payload_cliente(cliente_api, referencias),
                "local": _payload_cliente(cliente_local, referencias),
                "classificacao": classificacao,
                "evidencias": evidencias,
                "preferir_id": cliente_api.pk if score_refs_api > score_refs_local else cliente_local.pk,
                "prioridade": prioridade,
            })
    candidatos.sort(key=lambda linha: (linha["classificacao"] != "confirmada", -linha["prioridade"], -sum(linha["local"]["referencias"].values())))
    api_ocorrencias = Counter(linha["api"]["id"] for linha in candidatos)
    local_ocorrencias = Counter(linha["local"]["id"] for linha in candidatos)
    for linha in candidatos:
        if (
            linha["classificacao"] not in {"confirmada", "conflitante"}
            and (api_ocorrencias[linha["api"]["id"]] > 1 or local_ocorrencias[linha["local"]["id"]] > 1)
        ):
            linha["classificacao"] = "ambigua"
    return candidatos if limite is None else candidatos[:max(0, limite)]


def _colisoes_referencia(origem, canonico):
    colisoes = []
    for model in apps.get_models():
        if model is ClienteUnificacao:
            continue
        for field in model._meta.fields:
            if getattr(getattr(field, "remote_field", None), "model", None) is not Cliente:
                continue
            if model is Cliente and field.name == "unificado_com":
                continue
            constraints = []
            for constraint in model._meta.constraints:
                if getattr(constraint, "fields", None) and field.name in constraint.fields and constraint.__class__.__name__ == "UniqueConstraint":
                    constraints.append(tuple(constraint.fields))
            for group in model._meta.unique_together:
                if field.name in group:
                    constraints.append(tuple(group))
            if field.unique:
                constraints.append((field.name,))
            source_rows = model._default_manager.filter(**{field.attname: origem.pk})
            for source_obj in source_rows:
                row_pk = source_obj.pk
                for unique_fields in constraints:
                    if field.name not in unique_fields:
                        continue
                    lookup = {}
                    for field_name in unique_fields:
                        other = model._meta.get_field(field_name)
                        if field_name == field.name:
                            lookup[other.attname] = canonico.pk
                        else:
                            lookup[other.attname] = getattr(source_obj, other.attname)
                    other_pk = model._default_manager.filter(**lookup).exclude(pk=row_pk).values_list("pk", flat=True).first()
                    if other_pk:
                        colisoes.append({"modelo": model._meta.label, "origem_pk": row_pk, "canonic_pk": other_pk, "restricao": list(unique_fields)})
    return colisoes


def _snapshot(cliente):
    snapshot = model_to_dict(cliente, fields=_CAMPOS_AUDITORIA)
    snapshot["id"] = cliente.pk
    return json.loads(json.dumps(snapshot, cls=DjangoJSONEncoder))


def visualizar_unificacao(origem_id, canonico_id):
    origem = Cliente.objects.get(pk=origem_id)
    canonico = Cliente.objects.get(pk=canonico_id)
    if origem.pk == canonico.pk:
        raise ValidationError("Escolha dois cadastros diferentes.")
    if origem.unificado_com_id:
        raise ValidationError("O cadastro de origem já foi unificado.")
    if canonico.unificado_com_id:
        raise ValidationError("O cadastro canônico precisa ser um cadastro ativo, não um alias.")
    api_secundaria_do_canonico = (
        origem.origem_api
        and canonico.origem_api
        and ClienteUnificacao.objects.filter(cliente_canonico=canonico).exists()
        and (
            documento_normalizado(origem.cnpj_cpf)
            == documento_normalizado(canonico.cnpj_cpf)
            or _similaridade(origem, canonico) == 1.0
        )
    )
    if origem.origem_api == canonico.origem_api and not api_secundaria_do_canonico:
        raise ValidationError("A unificação assistida exige um cadastro originado da API e um cadastro local.")
    documento_origem = documento_normalizado(origem.cnpj_cpf)
    documento_canonico = documento_normalizado(canonico.cnpj_cpf)
    conflitos = []
    if documento_origem and documento_canonico and documento_origem != documento_canonico:
        conflitos.append("Os documentos normalizados são diferentes.")
    if origem.valor_km is not None and canonico.valor_km is not None and origem.valor_km != canonico.valor_km:
        conflitos.append("As tarifas contratuais de KM divergem; decisão financeira explícita necessária.")
    documento_api = documento_origem if origem.origem_api else documento_canonico if canonico.origem_api else None
    if documento_api and ClienteUnificacao.objects.filter(
        documento_api_normalizado=documento_api,
    ).exclude(cliente_canonico=canonico).exists():
        conflitos.append("O documento já está associado a outra unificação auditada.")
    colisoes = _colisoes_referencia(origem, canonico)
    if colisoes:
        conflitos.append("Há referências com chave única já vinculadas aos dois cadastros; resolva a colisão antes da unificação.")
    refs_origem = _referencias_de(origem)
    refs_canonico = _referencias_de(canonico)
    return {
        "origem": _payload_cliente(origem),
        "canonico": _payload_cliente(canonico),
        "referencias_origem": refs_origem,
        "referencias_canonico": refs_canonico,
        "colisoes": colisoes,
        "conflitos": conflitos,
        "can_apply": not conflitos,
    }


def unificar_cliente(*, origem_id, canonico_id, operador, justificativa):
    justificativa = (justificativa or "").strip()
    if len(justificativa) < 10:
        raise ValidationError("Registre uma justificativa com pelo menos 10 caracteres.")
    try:
        with transaction.atomic():
            ids = sorted({int(origem_id), int(canonico_id)})
            travados = {cliente.pk: cliente for cliente in Cliente.objects.select_for_update().filter(pk__in=ids)}
            origem = travados.get(int(origem_id))
            canonico = travados.get(int(canonico_id))
            if origem is None or canonico is None:
                raise ValidationError("Um dos cadastros não existe mais.")
            previa = visualizar_unificacao(origem.pk, canonico.pk)
            if not previa["can_apply"]:
                raise ValidationError(previa["conflitos"])

            api = origem if origem.origem_api else canonico
            local = canonico if origem.origem_api else origem
            if origem.origem_api and canonico.origem_api:
                api = max(
                    (origem, canonico),
                    key=lambda cliente: (
                        bool(documento_normalizado(cliente.cnpj_cpf)),
                        sum(bool(getattr(cliente, campo)) for campo in _CAMPOS_API),
                    ),
                )
                local = canonico
            documento_api_cadastral = api.cnpj_cpf
            documento = documento_normalizado(api.cnpj_cpf)
            mapeamento_documento = ClienteUnificacao.objects.filter(
                documento_api_normalizado=documento,
            ).exclude(cliente_origem=origem).first() if documento else None
            if mapeamento_documento and mapeamento_documento.cliente_canonico_id != canonico.pk:
                raise ValidationError("O documento API já está associado a outra unificação auditada.")
            documento_auditoria = None if mapeamento_documento else documento
            refs_antes = {str(origem.pk): previa["referencias_origem"], str(canonico.pk): previa["referencias_canonico"]}
            auditoria = ClienteUnificacao.objects.create(
                cliente_origem=origem,
                cliente_canonico=canonico,
                documento_api_normalizado=documento_auditoria,
                operador=operador,
                justificativa=justificativa,
                dados_origem_antes=_snapshot(origem),
                dados_canonico_antes=_snapshot(canonico),
                referencias_antes=refs_antes,
            )
            transferidas = {}
            for model in apps.get_models():
                if model is ClienteUnificacao:
                    continue
                for field in model._meta.fields:
                    if getattr(getattr(field, "remote_field", None), "model", None) is not Cliente:
                        continue
                    if model is Cliente and field.name == "unificado_com":
                        continue
                    queryset = model._default_manager.filter(**{field.attname: origem.pk})
                    count = queryset.count()
                    if count:
                        queryset.update(**{field.attname: canonico.pk})
                        transferidas[f"{model._meta.label}.{field.name}"] = count

            updates = []
            # Cadastro vem da API, qualquer que seja o ID escolhido como canônico.
            for campo in _CAMPOS_API:
                setattr(canonico, campo, getattr(api, campo))
                updates.append(campo)
            if not canonico.contato and local.contato:
                canonico.contato = local.contato
                updates.append("contato")
            if not canonico.email and local.email:
                canonico.email = local.email
                updates.append("email")
            if local.valor_km is not None:
                for campo in (
                    "valor_km", "valor_km_atualizado_em", "valor_km_observacao",
                    "valor_km_pendente_api_novo",
                ):
                    setattr(canonico, campo, getattr(local, campo))
                    updates.append(campo)
                canonico.valor_km_atualizado_por_id = local.valor_km_atualizado_por_id
                updates.append("valor_km_atualizado_por")

            # O documento da API fica no registro canônico. Limpar o alias evita
            # colisão no unique e a identidade anterior permanece no snapshot auditado.
            if origem.cnpj_cpf and documento_normalizado(origem.cnpj_cpf) == documento:
                origem.cnpj_cpf = None
                origem.save(update_fields=["cnpj_cpf"])
            canonico.cnpj_cpf = documento_api_cadastral
            updates.append("cnpj_cpf")
            canonico.ativo = api.ativo
            updates.append("ativo")
            canonico.sincronizado_em = timezone.now()
            updates.append("sincronizado_em")
            canonico.save(update_fields=list(dict.fromkeys(updates)))

            origem.unificado_com = canonico
            origem.ativo = False
            origem.save(update_fields=["unificado_com", "ativo", "cnpj_cpf"])
            aliases_transferidos = Cliente.objects.filter(unificado_com_id=origem.pk).update(
                unificado_com_id=canonico.pk
            )
            if aliases_transferidos:
                transferidas["relatorios.Cliente.unificado_com"] = aliases_transferidos
            auditoria.referencias_transferidas = transferidas
            auditoria.save(update_fields=["referencias_transferidas"])
            return auditoria
    except IntegrityError as exc:
        raise ValidationError("Os vínculos ou documentos mudaram durante a confirmação. Gere uma nova prévia antes de tentar novamente.") from exc


def resolver_cliente_api(cnpj_cpf):
    documento = documento_normalizado(cnpj_cpf)
    if not documento:
        return None, False
    unificacao = ClienteUnificacao.objects.select_related("cliente_canonico").filter(
        documento_api_normalizado=documento
    ).first()
    if unificacao:
        cliente = unificacao.cliente_canonico
        while cliente.unificado_com_id:
            cliente = cliente.unificado_com
        return cliente, True
    cliente = Cliente.objects.filter(cnpj_cpf=cnpj_cpf).select_related("unificado_com").first()
    if cliente is None:
        # Existing CNPJ formatting can differ; compare normalized forms only in
        # the small client directory, never by name.
        candidatos = Cliente.objects.exclude(cnpj_cpf__isnull=True).exclude(cnpj_cpf="").only("id", "cnpj_cpf", "unificado_com")
        cliente = next((item for item in candidatos if documento_normalizado(item.cnpj_cpf) == documento), None)
    if cliente is None:
        return None, False
    consolidado = bool(cliente.unificado_com_id)
    while cliente.unificado_com_id:
        cliente = cliente.unificado_com
    return cliente, consolidado

import hashlib
from datetime import date, datetime
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP

from django.core.exceptions import ValidationError
from django.db import transaction
from django.utils import timezone

from relatorios.models import (
    CategoriaDespesaCorporativa,
    ItemSolicitacaoCorporativa,
    HistoricoSolicitacaoCorporativa,
    ModalidadeSolicitacaoCorporativa,
    OrigemSolicitacaoCorporativa,
    PagadorSolicitacaoCorporativa,
    StatusSolicitacaoCorporativa,
    SolicitacaoCorporativa,
    SequenciaSolicitacaoCorporativa,
    PREFIXO_MODALIDADE_SOLICITACAO,
    Tecnico,
)
from relatorios.services.km_financeiro_service import (
    km_decimal,
    money,
    valor_km_reembolso_tecnico,
)
from relatorios.services.politica_valor_service import resolver_politica_corporativa


MONEY_CENT = Decimal("0.01")
CATEGORY_BY_LABEL = {label.casefold(): code for code, label in CategoriaDespesaCorporativa.choices}
CATEGORY_ALIASES = {
    "quilometragem": CategoriaDespesaCorporativa.QUILOMETRAGEM,
    "hotel": CategoriaDespesaCorporativa.HOTEL,
    "hospedagem": CategoriaDespesaCorporativa.HOTEL,
    "uber": CategoriaDespesaCorporativa.UBER,
}
PAYER_BY_LABEL = {label.casefold(): code for code, label in PagadorSolicitacaoCorporativa.choices}
DOCUMENT_TYPES = {"": "", "nota fiscal": "nota_fiscal", "recibo": "recibo", "outro": "outro"}


class SolicitacaoCorporativaError(ValueError):
    def __init__(self, message, *, field=""):
        super().__init__(message)
        self.field = field


def _string(value, *, max_length=2000):
    if value is None:
        return ""
    if not isinstance(value, (str, int)):
        raise SolicitacaoCorporativaError("Valor de texto inválido.")
    result = str(value).strip()
    if len(result) > max_length:
        raise SolicitacaoCorporativaError("O texto excede o tamanho permitido.")
    return result


def _decimal(value, field, *, optional=False):
    if value in (None, "") and optional:
        return None
    try:
        number = Decimal(str(value).replace(",", "."))
    except (InvalidOperation, TypeError, ValueError):
        raise SolicitacaoCorporativaError("Informe um valor numérico válido.", field=field) from None
    if not number.is_finite():
        raise SolicitacaoCorporativaError("Informe um valor numérico válido.", field=field)
    return number


def _date(value, field, *, optional=True):
    if value in (None, "") and optional:
        return None
    try:
        return date.fromisoformat(str(value))
    except (TypeError, ValueError):
        raise SolicitacaoCorporativaError("Informe uma data válida.", field=field) from None


def _resolve_technician(value, field, *, required=False):
    raw = _string(value, max_length=180)
    if not raw:
        if required:
            raise SolicitacaoCorporativaError("Selecione o beneficiário do relatório.", field=field)
        return None
    qs = Tecnico.objects.filter(ativo=True)
    if raw.isdecimal():
        qs = qs.filter(pk=raw)
    else:
        qs = qs.filter(nome__iexact=raw)
    results = list(qs.order_by("pk")[:2])
    if len(results) != 1:
        raise SolicitacaoCorporativaError(
            "O técnico selecionado não corresponde a um cadastro ativo único.", field=field
        )
    return results[0]


def _company_code(value, *, required=False):
    from relatorios.models import EmpresaGrupo

    raw = _string(value, max_length=60).casefold()
    if not raw:
        if required:
            raise SolicitacaoCorporativaError("Selecione a empresa responsável.", field="company")
        return ""
    for code, label in EmpresaGrupo.choices:
        if raw in {code.casefold(), label.casefold()}:
            return code
    raise SolicitacaoCorporativaError("Selecione uma empresa válida.", field="company")


def limpar_campos_horario(value):
    if isinstance(value, dict):
        return {key: limpar_campos_horario(item) for key, item in value.items()
                if key not in {"from", "to", "hora_inicio", "hora_fim"}}
    if isinstance(value, list):
        return [limpar_campos_horario(item) for item in value]
    return value


def persistir_itens_rascunho(solicitacao, payload):
    """Persiste uma fotografia operacional do rascunho sem exigir completude financeira."""
    rows = _lines_from_payload(payload, solicitacao.origem, solicitacao.modalidade)
    present = []
    for index, (line, category) in enumerate(rows):
        if not isinstance(line, dict):
            continue
        key = _string(line.get("id") or line.get("key") or f"item-{index + 1}", max_length=80)
        if not key or key in present:
            continue
        present.append(key)
        try:
            amount = _decimal(line.get("amount"), "amount", optional=True) or Decimal("0.00")
        except SolicitacaoCorporativaError:
            amount = Decimal("0.00")
        try:
            initial = _decimal(line.get("initial"), "initial", optional=True)
            final = _decimal(line.get("final"), "final", optional=True)
        except SolicitacaoCorporativaError:
            initial = final = None
        is_km = category == CategoriaDespesaCorporativa.QUILOMETRAGEM
        distance = km_decimal(final - initial) if is_km and initial is not None and final is not None and final > initial else None
        tariff = valor_km_reembolso_tecnico() if is_km else None
        if distance is not None:
            amount = money(distance * tariff)
        try:
            item_date = _date(line.get("date"), "date")
            checkin = _date(line.get("checkin"), "checkin")
            checkout = _date(line.get("checkout"), "checkout")
        except SolicitacaoCorporativaError:
            item_date = checkin = checkout = None
        payer_raw = _string(line.get("payer") or PagadorSolicitacaoCorporativa.COLABORADOR, max_length=30).casefold()
        payer = PAYER_BY_LABEL.get(payer_raw, payer_raw)
        if solicitacao.origem == OrigemSolicitacaoCorporativa.DESPESAS_AVULSAS:
            payer = PagadorSolicitacaoCorporativa.COLABORADOR
        if payer not in PagadorSolicitacaoCorporativa.values:
            payer = PagadorSolicitacaoCorporativa.COLABORADOR
        ItemSolicitacaoCorporativa.objects.update_or_create(
            solicitacao=solicitacao, chave_formulario=key,
            defaults={
                "ordem": index, "categoria": category, "data": item_date,
                "local": _string(line.get("place"), max_length=255),
                "origem": _string(line.get("origin"), max_length=255),
                "destino": _string(line.get("destination"), max_length=255),
                "descricao": _string(line.get("why"), max_length=255),
                "valor_solicitado": amount.quantize(MONEY_CENT, rounding=ROUND_HALF_UP),
                "hodometro_inicial": initial, "hodometro_final": final,
                "km_percorrido": distance, "tarifa_km_snapshot": tariff,
                "entrada_hospedagem": checkin, "saida_hospedagem": checkout,
                "condutor": _string(line.get("driver"), max_length=180), "pagador": payer,
                "tipo_documento": _string(line.get("docType"), max_length=20),
                "numero_documento": _string(line.get("docNumber"), max_length=80),
                "observacoes": _string(line.get("observation"), max_length=4000),
            },
        )
    solicitacao.itens.exclude(chave_formulario__in=present).delete()
    data = payload if isinstance(payload, dict) else {}
    try:
        beneficiary = _resolve_technician(data.get("ownerId") or data.get("owner"), "owner")
    except SolicitacaoCorporativaError:
        beneficiary = None
    try:
        company = _company_code(data.get("company"))
    except SolicitacaoCorporativaError:
        company = ""
    try:
        start = _date(data.get("start"), "start")
        end = _date(data.get("end"), "end")
        advance = _decimal(data.get("advance"), "advance", optional=True)
    except SolicitacaoCorporativaError:
        start = end = advance = None
    solicitacao.beneficiario = beneficiary
    solicitacao.empresa_grupo = company
    solicitacao.cliente_nome = _string(data.get("client"), max_length=180)
    solicitacao.cidade = _string(data.get("city"), max_length=160)
    solicitacao.periodo_inicio = start
    solicitacao.periodo_fim = end
    solicitacao.finalidade = _string(data.get("purpose"), max_length=4000)
    solicitacao.adiantamento_informado = advance
    solicitacao.veiculo = _string(data.get("car"), max_length=120)
    solicitacao.placa = _string(data.get("plate"), max_length=12).upper()
    solicitacao.save(update_fields=[
        "beneficiario", "empresa_grupo", "cliente_nome", "cidade", "periodo_inicio", "periodo_fim",
        "finalidade", "adiantamento_informado", "veiculo", "placa", "atualizado_em",
    ])
    participants = []
    for raw in data.get("team", []) if isinstance(data.get("team", []), list) else []:
        try:
            person = _resolve_technician(raw, "team")
        except SolicitacaoCorporativaError:
            continue
        if person and (not beneficiary or person.pk != beneficiary.pk) and person.pk not in {p.pk for p in participants}:
            participants.append(person)
    solicitacao.participantes.set(participants)


def _lines_from_payload(payload, origem, modalidade):
    if origem == OrigemSolicitacaoCorporativa.DESPESAS_AVULSAS:
        categories = payload.get("categories") or {}
        category_code = modalidade
        label = dict(CategoriaDespesaCorporativa.choices).get(category_code)
        if not label or category_code in {"clientes_parceiros"}:
            raise SolicitacaoCorporativaError("Modalidade de despesa inválida.", field="modalidade")
        selected_key = next((key for key in categories if str(key).casefold() in {
            category_code, label.casefold(), *(alias for alias, code in CATEGORY_ALIASES.items() if code == category_code),
        }), None) if isinstance(categories, dict) else None
        if selected_key is None:
            if isinstance(categories, dict) and categories:
                raise SolicitacaoCorporativaError("A categoria não corresponde à modalidade selecionada.", field="category")
            # New clients send the modality's lines directly; this preserves the existing draft envelope.
            lines = payload.get("lines") or []
            for line in lines if isinstance(lines, list) else []:
                if not isinstance(line, dict) or not line.get("category"):
                    continue
                candidate = str(line.get("category")).casefold()
                candidate_code = CATEGORY_ALIASES.get(candidate) or CATEGORY_BY_LABEL.get(candidate)
                if candidate_code and candidate_code != category_code:
                    raise SolicitacaoCorporativaError("Uma solicitação de despesas avulsas não pode misturar modalidades.", field="category")
            categories = {category_code: lines}
            selected_key = category_code
        rows = []
        for category, lines in categories.items():
            code = CATEGORY_ALIASES.get(str(category).casefold()) or CATEGORY_BY_LABEL.get(str(category).casefold()) or str(category)
            if code != category_code:
                raise SolicitacaoCorporativaError("Uma solicitação de despesas avulsas não pode misturar modalidades.", field="category")
            if not isinstance(lines, list):
                raise SolicitacaoCorporativaError("Lista de lançamentos inválida.")
            rows.extend((line, code) for line in lines)
        return rows
    lines = payload.get("lines") or []
    if not isinstance(lines, list):
        raise SolicitacaoCorporativaError("Lista de despesas inválida.")
    rows = []
    for line in lines:
        if not isinstance(line, dict):
            raise SolicitacaoCorporativaError("Lançamento inválido.")
        category = _string(line.get("category"), max_length=40).casefold()
        code = CATEGORY_ALIASES.get(category) or CATEGORY_BY_LABEL.get(category)
        if not code:
            raise SolicitacaoCorporativaError("A categoria selecionada não é válida.", field="category")
        if origem == OrigemSolicitacaoCorporativa.DESPESAS_AVULSAS and code != modalidade:
            raise SolicitacaoCorporativaError("Uma solicitação de despesas avulsas não pode misturar modalidades.", field="category")
        rows.append((line, code))
    return rows


def validar_e_normalizar(envio, origem, modalidade):
    if not isinstance(envio, dict):
        raise SolicitacaoCorporativaError("Dados do relatório inválidos.")
    owner = _resolve_technician(envio.get("ownerId") or envio.get("owner"), "owner", required=True)
    company = _company_code(envio.get("company"), required=True)
    rows = _lines_from_payload(envio, origem, modalidade)
    if not rows:
        raise SolicitacaoCorporativaError("Inclua ao menos uma despesa antes de enviar.", field="lines")

    starts = _date(envio.get("start"), "start")
    ends = _date(envio.get("end"), "end")
    if starts and ends and ends < starts:
        raise SolicitacaoCorporativaError("O fim do período antecede o início.", field="end")

    if origem == OrigemSolicitacaoCorporativa.CLIENTES_PARCEIROS:
        if not _string(envio.get("client"), max_length=180):
            raise SolicitacaoCorporativaError("Informe o cliente ou parceiro.", field="client")
        if not _string(envio.get("city"), max_length=160):
            raise SolicitacaoCorporativaError("Informe a cidade do atendimento.", field="city")
        if starts is None or ends is None:
            raise SolicitacaoCorporativaError("Informe o período do atendimento.", field="start")

    raw_participants = envio.get("team", []) or []
    if not isinstance(raw_participants, list):
        raise SolicitacaoCorporativaError("A lista de participantes é inválida.", field="team")
    participants = []
    for raw in raw_participants:
        technician = _resolve_technician(raw, "team")
        if technician and technician.pk != owner.pk and technician.pk not in {item.pk for item in participants}:
            participants.append(technician)

    normalized = []
    today = timezone.localdate()
    for index, (line, category) in enumerate(rows):
        if not isinstance(line, dict):
            raise SolicitacaoCorporativaError("Lançamento inválido.")
        field_prefix = f"items.{index}"
        item_date = _date(line.get("date"), f"{field_prefix}.date", optional=False)
        if item_date > today:
            raise SolicitacaoCorporativaError("A data da despesa não pode ser futura.", field=f"{field_prefix}.date")
        description = _string(line.get("why"), max_length=255)
        local = _string(line.get("place"), max_length=255)
        origin = _string(line.get("origin"), max_length=255)
        destination = _string(line.get("destination"), max_length=255)
        is_km = category == CategoriaDespesaCorporativa.QUILOMETRAGEM
        if is_km:
            initial = _decimal(line.get("initial"), f"{field_prefix}.initial")
            final = _decimal(line.get("final"), f"{field_prefix}.final")
            if final <= initial:
                raise SolicitacaoCorporativaError("O hodômetro final deve ser maior que o inicial.", field=f"{field_prefix}.final")
            if not origin or not destination:
                raise SolicitacaoCorporativaError("Informe origem e destino do trecho.", field=f"{field_prefix}.origin")
            distance = km_decimal(final - initial)
            tariff = valor_km_reembolso_tecnico()
            amount = money(distance * tariff)
        else:
            initial = final = distance = tariff = None
            if not local:
                raise SolicitacaoCorporativaError("Informe o local ou estabelecimento.", field=f"{field_prefix}.place")
            amount = _decimal(line.get("amount"), f"{field_prefix}.amount")
            if amount <= 0:
                raise SolicitacaoCorporativaError("O valor da despesa deve ser maior que zero.", field=f"{field_prefix}.amount")

        checkin = _date(line.get("checkin"), f"{field_prefix}.checkin")
        checkout = _date(line.get("checkout"), f"{field_prefix}.checkout")
        if category == CategoriaDespesaCorporativa.HOTEL:
            if not checkin or not checkout or checkout <= checkin:
                raise SolicitacaoCorporativaError("Informe entrada e saída válidas da hospedagem.", field=f"{field_prefix}.checkin")
        if checkin and checkout and checkout <= checkin:
            raise SolicitacaoCorporativaError("A saída da hospedagem deve ser posterior à entrada.", field=f"{field_prefix}.checkout")

        document_label = _string(line.get("docType"), max_length=30).casefold()
        document = DOCUMENT_TYPES.get(document_label)
        if document is None:
            raise SolicitacaoCorporativaError("Tipo de documento inválido.", field=f"{field_prefix}.docType")
        document_number = _string(line.get("docNumber"), max_length=80).upper()
        if document == "nota_fiscal" and not document_number:
            raise SolicitacaoCorporativaError("Informe o número da Nota Fiscal.", field=f"{field_prefix}.docNumber")

        payer_raw = _string(line.get("payer") or PagadorSolicitacaoCorporativa.COLABORADOR, max_length=30).casefold()
        payer = PAYER_BY_LABEL.get(payer_raw, payer_raw)
        if origem == OrigemSolicitacaoCorporativa.DESPESAS_AVULSAS:
            payer = PagadorSolicitacaoCorporativa.COLABORADOR
        if payer not in PagadorSolicitacaoCorporativa.values:
            raise SolicitacaoCorporativaError("Selecione um pagador válido.", field=f"{field_prefix}.payer")

        key = _string(line.get("id") or line.get("key") or f"item-{index + 1}", max_length=80)
        policy_snapshot = resolver_politica_corporativa(
            modalidade=modalidade,
            data=item_date or starts or timezone.localdate(),
            empresa_grupo=company,
        )
        if is_km and policy_snapshot.get("valor_km") is not None:
            tariff = Decimal(policy_snapshot["valor_km"])
            amount = money(distance * tariff)
        normalized.append({
            "chave_formulario": key,
            "ordem": index,
            "categoria": category,
            "data": item_date,
            "local": local,
            "origem": origin,
            "destino": destination,
            "descricao": description,
            "valor_solicitado": amount.quantize(MONEY_CENT, rounding=ROUND_HALF_UP),
            "hodometro_inicial": initial,
            "hodometro_final": final,
            "km_percorrido": distance,
            "tarifa_km_snapshot": tariff,
            "entrada_hospedagem": checkin,
            "saida_hospedagem": checkout,
            "condutor": _string(line.get("driver"), max_length=180),
            "pagador": payer,
            "tipo_documento": document,
            "numero_documento": document_number,
            "observacoes": _string(line.get("observation"), max_length=4000),
            "politica_snapshot": policy_snapshot,
        })
    keys = [item["chave_formulario"] for item in normalized]
    if len(keys) != len(set(keys)):
        raise SolicitacaoCorporativaError("Há lançamentos com identificadores duplicados.")
    return owner, company, starts, ends, participants, normalized


@transaction.atomic
def criar_solicitacao_corporativa(*, origem, modalidade, criado_por, dados_formulario):
    if (origem == OrigemSolicitacaoCorporativa.CLIENTES_PARCEIROS) != (modalidade == ModalidadeSolicitacaoCorporativa.CLIENTES_PARCEIROS):
        raise SolicitacaoCorporativaError("A modalidade não corresponde ao fluxo selecionado.", field="modalidade")
    sequencia, _ = SequenciaSolicitacaoCorporativa.objects.get_or_create(modalidade=modalidade)
    sequencia = SequenciaSolicitacaoCorporativa.objects.select_for_update().get(pk=sequencia.pk)
    numero = sequencia.proximo_numero
    sequencia.proximo_numero = numero + 1
    sequencia.save(update_fields=["proximo_numero"])
    identificador = f"{PREFIXO_MODALIDADE_SOLICITACAO[modalidade]}-{numero:04d}"
    solicitacao = SolicitacaoCorporativa.objects.create(
        origem=origem,
        modalidade=modalidade,
        identificador=identificador,
        criado_por=criado_por,
        dados_formulario=limpar_campos_horario(dados_formulario),
    )
    persistir_itens_rascunho(solicitacao, solicitacao.dados_formulario)
    HistoricoSolicitacaoCorporativa.objects.create(
        solicitacao=solicitacao, ator=criado_por, evento="criada",
        detalhes={"status": solicitacao.status, "modalidade": modalidade},
    )
    return solicitacao


@transaction.atomic
def atualizar_rascunho(solicitacao, payload, *, ator):
    locked = SolicitacaoCorporativa.objects.select_for_update().get(pk=solicitacao.pk)
    if locked.status not in (StatusSolicitacaoCorporativa.RASCUNHO, StatusSolicitacaoCorporativa.AJUSTE):
        raise SolicitacaoCorporativaError("A solicitação não está em estado editável.")
    cleaned = limpar_campos_horario(payload)
    before = locked.dados_formulario if isinstance(locked.dados_formulario, dict) else {}
    changed_fields = sorted(key for key in set(before) | set(cleaned) if before.get(key) != cleaned.get(key))
    locked.dados_formulario = cleaned
    locked.save(update_fields=["dados_formulario", "atualizado_em"])
    persistir_itens_rascunho(locked, locked.dados_formulario)
    HistoricoSolicitacaoCorporativa.objects.create(
        solicitacao=locked, ator=ator, evento="rascunho_atualizado",
        detalhes={"itens": locked.itens.count(), "status": locked.status, "campos_alterados": changed_fields},
    )
    return locked


@transaction.atomic
def enviar_para_conferencia(solicitacao, *, ator=None):
    locked = SolicitacaoCorporativa.objects.select_for_update().get(pk=solicitacao.pk)
    if locked.status not in (StatusSolicitacaoCorporativa.RASCUNHO, StatusSolicitacaoCorporativa.AJUSTE):
        raise SolicitacaoCorporativaError("A solicitação não está em estado editável.")
    data = locked.dados_formulario
    owner, company, starts, ends, participants, items = validar_e_normalizar(data, locked.origem, locked.modalidade)
    locked.beneficiario = owner
    locked.empresa_grupo = company
    locked.cliente_nome = _string(data.get("client"), max_length=180)
    locked.cidade = _string(data.get("city"), max_length=160)
    locked.periodo_inicio = starts
    locked.periodo_fim = ends
    locked.finalidade = _string(data.get("purpose"), max_length=4000)
    advance = _decimal(data.get("advance"), "advance", optional=True)
    if advance is not None and advance < 0:
        raise SolicitacaoCorporativaError("O adiantamento não pode ser negativo.", field="advance")
    locked.adiantamento_informado = advance
    locked.veiculo = _string(data.get("car"), max_length=120)
    locked.placa = _string(data.get("plate"), max_length=12).upper()
    locked.full_clean(exclude=["participantes"], validate_unique=False)
    locked.save()
    locked.participantes.set(participants)
    # Rebuilding draft lines must not cascade-delete their receipts.
    if locked.anexos.exclude(chave_formulario__in=[i["chave_formulario"] for i in items]).exists():
        raise SolicitacaoCorporativaError("Há comprovantes sem lançamento. Revise os anexos.")
    locked.anexos.update(item=None)
    locked.itens.all().delete()
    pending_items = [ItemSolicitacaoCorporativa(solicitacao=locked, **item) for item in items]
    for item in pending_items:
        item.full_clean(validate_unique=False)
        policy = item.politica_snapshot or {}
        if policy.get("limite_diarias") and item.entrada_hospedagem and item.saida_hospedagem:
            nights = (item.saida_hospedagem - item.entrada_hospedagem).days
            if nights > int(policy["limite_diarias"]):
                raise SolicitacaoCorporativaError(
                    f"O período excede o limite de {policy['limite_diarias']} diária(s) da política vigente.",
                    field="lines",
                )
        if policy.get("exigir_comprovante") and not any(
            attachment.chave_formulario == item.chave_formulario
            for attachment in locked.anexos.all()
        ):
            raise SolicitacaoCorporativaError(
                "Anexe o comprovante exigido pela política vigente.", field="lines"
            )
        if policy.get("exigir_documento_fiscal") and not item.numero_documento:
            raise SolicitacaoCorporativaError(
                "Informe o número do documento fiscal exigido pela política vigente.",
                field="lines",
            )
    persisted_items = ItemSolicitacaoCorporativa.objects.bulk_create(pending_items)
    items_by_key = {item.chave_formulario: item for item in persisted_items}
    for attachment in locked.anexos.all():
        attachment.item = items_by_key.get(attachment.chave_formulario)
        attachment.save(update_fields=["item"])
    previous = locked.status
    locked.status = StatusSolicitacaoCorporativa.CONFERENCIA
    locked.enviado_em = timezone.now()
    locked.save(update_fields=["status", "enviado_em", "atualizado_em"])
    HistoricoSolicitacaoCorporativa.objects.create(
        solicitacao=locked, ator=ator, evento="enviada_para_conferencia",
        detalhes={"status_anterior": previous, "status_novo": locked.status,
                  "itens": len(persisted_items), "valor_solicitado": str(sum((item.valor_solicitado for item in persisted_items), Decimal("0.00")))},
    )
    return locked


def sha256_arquivo(arquivo):
    arquivo.seek(0)
    digest = hashlib.sha256()
    for chunk in arquivo.chunks():
        digest.update(chunk)
    arquivo.seek(0)
    return digest.hexdigest()

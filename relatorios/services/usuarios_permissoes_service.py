from dataclasses import dataclass
import hashlib
import json

from django.contrib.auth import get_user_model
from django.core import signing
from django.db import transaction
from django.db.models import Count, Max, Q

from relatorios.models import (
    EstadoHistoricoPermissao,
    EstadoPermissaoUsuario,
    HistoricoPermissaoUsuario,
    PermissaoUsuarioOverride,
)
from relatorios.services.permissoes_service import (
    CategoriaPermissao,
    CodigoPermissao,
    EscopoPermissao,
    SensibilidadePermissao,
    definir_override_permissao,
    listar_permissoes,
    motor_central_ativo_para,
    obter_permissao,
    permissao_eh_leitura,
    permissao_eh_mutacao,
    usuario_pode_acessar_central_permissoes,
    usuario_tem_full_access_erp,
    usuario_tem_permissao_legada,
)


CODIGOS_CENTRAL_USUARIOS_V1 = (
    CodigoPermissao.ERP_ACESSAR,
    CodigoPermissao.ERP_SOMENTE_LEITURA_GLOBAL,
    CodigoPermissao.DASHBOARD_GLOBAL,
    CodigoPermissao.RELATORIOS_CRIAR,
    CodigoPermissao.RELATORIOS_CRIAR_DESPESAS_AVULSAS,
    CodigoPermissao.RELATORIOS_CRIAR_CLIENTES_PARCEIROS,
    CodigoPermissao.RELATORIOS_VISUALIZAR,
    CodigoPermissao.RELATORIOS_VISUALIZAR_ALHEIOS,
    CodigoPermissao.RELATORIOS_EDITAR,
    CodigoPermissao.RELATORIOS_EDITAR_ALHEIOS,
    CodigoPermissao.RELATORIOS_ENVIAR,
    CodigoPermissao.RELATORIOS_DUPLICAR,
    CodigoPermissao.RELATORIOS_EXCLUIR_RASCUNHO,
    CodigoPermissao.RELATORIOS_PDF_CLIENTE,
    CodigoPermissao.FINANCEIRO_ACESSAR,
    CodigoPermissao.RELATORIOS_APROVAR,
    CodigoPermissao.RELATORIOS_REJEITAR,
    CodigoPermissao.RELATORIOS_DEVOLVER_AJUSTE,
    CodigoPermissao.RELATORIOS_MUDAR_STATUS_FINANCEIRO,
    CodigoPermissao.RELATORIOS_ALTERAR_STATUS_ADMIN,
    CodigoPermissao.FINANCEIRO_ALTERAR_VALORES,
    CodigoPermissao.FINANCEIRO_ALTERAR_ITENS,
    CodigoPermissao.FINANCEIRO_ALTERAR_RATEIOS,
    CodigoPermissao.RELATORIOS_PDF_INTERNO,
    CodigoPermissao.RELATORIOS_REABRIR,
    CodigoPermissao.USUARIOS_GERENCIAR,
    CodigoPermissao.MANUTENCAO_ACESSAR,
    CodigoPermissao.MANUTENCAO_POLITICAS,
    CodigoPermissao.MANUTENCAO_EMAILS,
    CodigoPermissao.CADASTROS_CLIENTES_GERENCIAR,
    CodigoPermissao.CADASTROS_TECNICOS_GERENCIAR,
    CodigoPermissao.CADASTROS_ADIANTAMENTOS_GERENCIAR,
    CodigoPermissao.CLIENTES_CONFIGURAR_VALOR_KM,
    CodigoPermissao.AJUDA_EDITAR,
    CodigoPermissao.PERMISSOES_GERENCIAR,
)

CATEGORIAS_UI = (
    (CategoriaPermissao.SISTEMA, "Sistema"),
    (CategoriaPermissao.RELATORIOS, "Relatorios"),
    (CategoriaPermissao.FINANCEIRO, "Financeiro"),
    (CategoriaPermissao.ADMINISTRACAO, "Administracao"),
    (CategoriaPermissao.CADASTROS, "Cadastros"),
    (CategoriaPermissao.MANUTENCAO, "Manutencao"),
    (CategoriaPermissao.AJUDA, "Ajuda"),
)

ESTADOS_VALIDOS = {
    EstadoHistoricoPermissao.HERDAR,
    EstadoPermissaoUsuario.PERMITIR,
    EstadoPermissaoUsuario.NEGAR,
}

CODIGOS_DERIVADOS = {
    CodigoPermissao.RELATORIOS_VISUALIZAR,
    CodigoPermissao.RELATORIOS_EDITAR,
    CodigoPermissao.RELATORIOS_ENVIAR,
}

# Gates amplos podem ativar outros grants previamente dormentes.
DELEGACAO_EXCLUSIVA_FULL = CODIGOS_DERIVADOS | {
    CodigoPermissao.ERP_ACESSAR,
    CodigoPermissao.ERP_SOMENTE_LEITURA_GLOBAL,
    CodigoPermissao.PERMISSOES_GERENCIAR,
    CodigoPermissao.USUARIOS_GERENCIAR,
    CodigoPermissao.RELATORIOS_VISUALIZAR_ALHEIOS,
    CodigoPermissao.RELATORIOS_EDITAR_ALHEIOS,
    CodigoPermissao.FINANCEIRO_ACESSAR,
    CodigoPermissao.MANUTENCAO_ACESSAR,
}
PREVIEW_SALT = "relatorios.central.replicacao.v1"
PREVIEW_MAX_AGE = 900

DEPENDENCIAS_PERMISSOES = {
    CodigoPermissao.RELATORIOS_EDITAR_ALHEIOS: (
        CodigoPermissao.RELATORIOS_VISUALIZAR_ALHEIOS,
    ),
    CodigoPermissao.RELATORIOS_APROVAR: (
        CodigoPermissao.FINANCEIRO_ACESSAR,
    ),
    CodigoPermissao.RELATORIOS_REJEITAR: (
        CodigoPermissao.FINANCEIRO_ACESSAR,
    ),
    CodigoPermissao.RELATORIOS_DEVOLVER_AJUSTE: (
        CodigoPermissao.FINANCEIRO_ACESSAR,
    ),
    CodigoPermissao.FINANCEIRO_ALTERAR_VALORES: (
        CodigoPermissao.FINANCEIRO_ACESSAR,
    ),
    CodigoPermissao.FINANCEIRO_ALTERAR_ITENS: (
        CodigoPermissao.FINANCEIRO_ACESSAR,
    ),
    CodigoPermissao.FINANCEIRO_ALTERAR_RATEIOS: (
        CodigoPermissao.FINANCEIRO_ACESSAR,
    ),
    CodigoPermissao.RELATORIOS_MUDAR_STATUS_FINANCEIRO: (
        CodigoPermissao.FINANCEIRO_ACESSAR,
    ),
    CodigoPermissao.RELATORIOS_PDF_INTERNO: (
        CodigoPermissao.FINANCEIRO_ACESSAR,
    ),
    CodigoPermissao.MANUTENCAO_POLITICAS: (CodigoPermissao.MANUTENCAO_ACESSAR,),
    CodigoPermissao.MANUTENCAO_EMAILS: (CodigoPermissao.MANUTENCAO_ACESSAR,),
}


class PermissaoCentralError(ValueError):
    pass


@dataclass(frozen=True)
class EstadoPermissaoApresentacao:
    permissao: object
    override: str
    estado_central: str
    estado_aplicado: str
    origem: str
    readonly: bool
    dependencias_nomes: tuple[str, ...]
    dependencias_pendentes_nomes: tuple[str, ...]


@dataclass(frozen=True)
class UsuarioReplicacaoLinha:
    usuario: object
    nome: str
    grupos: tuple[str, ...]


@dataclass(frozen=True)
class ReplicacaoAlteracaoPreview:
    usuario: object
    codigo: str
    nome: str
    estado_anterior: str
    estado_novo: str
    sensibilidade: str


@dataclass(frozen=True)
class ReplicacaoDestinoPreview:
    usuario: object
    alteracoes: tuple[ReplicacaoAlteracaoPreview, ...]
    iguais: int
    mantidas: tuple[str, ...]
    erros: tuple[str, ...]


@dataclass(frozen=True)
class ReplicacaoPermissoesPreview:
    fonte: object
    modo: str
    destinos: tuple[ReplicacaoDestinoPreview, ...]
    codigos: tuple[str, ...]
    total_destinos: int
    total_alteracoes: int
    total_iguais: int
    criados: int
    alterados: int
    removidos: int
    criticas: int
    erros: tuple[str, ...]
    assinatura_estado: str

    @property
    def token(self):
        return signing.dumps(self.assinatura_estado, salt=PREVIEW_SALT)


def queryset_usuarios_central(params):
    User = get_user_model()
    qs = (
        User.objects.all()
        .prefetch_related("groups", "permissoes_overrides")
        .annotate(overrides_count=Count("permissoes_overrides", distinct=True))
        .order_by("first_name", "username")
    )
    termo = (params.get("q") or "").strip()
    if termo:
        qs = qs.filter(
            Q(username__icontains=termo)
            | Q(first_name__icontains=termo)
            | Q(last_name__icontains=termo)
            | Q(email__icontains=termo)
        )
    ativo = params.get("ativo")
    if ativo == "1":
        qs = qs.filter(is_active=True)
    elif ativo == "0":
        qs = qs.filter(is_active=False)
    grupo = (params.get("grupo") or "").strip()
    if grupo:
        qs = qs.filter(groups__name=grupo).distinct()
    if params.get("overrides") == "1":
        qs = qs.filter(permissoes_overrides__isnull=False).distinct()
    return qs


def opcoes_grupos_usuarios():
    User = get_user_model()
    return (
        User.objects.filter(groups__isnull=False)
        .values_list("groups__name", flat=True)
        .distinct()
        .order_by("groups__name")
    )


def grupos_usuario(usuario):
    return [grupo.name for grupo in usuario.groups.all()]


def usuario_origem_label(usuario):
    if grupos_usuario(usuario):
        return "Active Directory / Grupos Django"
    return "Usuario Django"


def motor_atual_label(usuario):
    return "Central" if motor_central_ativo_para(usuario) else "Legado"


def _overrides_map(usuario):
    return {override.codigo: override.estado for override in usuario.permissoes_overrides.all()}


def _estado_efetivo_basico(usuario, codigo, overrides):
    if codigo == CodigoPermissao.RELATORIOS_ALTERAR_STATUS_ADMIN:
        return False, "Capacidade administrativa desativada"
    if usuario_tem_full_access_erp(usuario):
        return codigo != CodigoPermissao.ERP_SOMENTE_LEITURA_GLOBAL, "Full Access protegido"
    permissao = obter_permissao(codigo)
    if permissao and permissao.exclusiva_full_access:
        return False, "Exclusiva de Full Access protegido"
    estado = overrides.get(codigo)
    if codigo == CodigoPermissao.ERP_SOMENTE_LEITURA_GLOBAL:
        return estado == EstadoPermissaoUsuario.PERMITIR, "Restricao global somente leitura"
    if overrides.get(CodigoPermissao.ERP_SOMENTE_LEITURA_GLOBAL) == EstadoPermissaoUsuario.PERMITIR:
        if permissao_eh_mutacao(codigo):
            return False, "Perfil global somente leitura"
        if estado == EstadoPermissaoUsuario.NEGAR:
            return False, "Negacao individual"
        if permissao_eh_leitura(codigo):
            return True, "Perfil global somente leitura"
    if estado == EstadoPermissaoUsuario.PERMITIR:
        return True, "Override individual"
    if estado == EstadoPermissaoUsuario.NEGAR:
        return False, "Negacao individual"
    if codigo in {
        CodigoPermissao.RELATORIOS_CRIAR_DESPESAS_AVULSAS,
        CodigoPermissao.RELATORIOS_CRIAR_CLIENTES_PARCEIROS,
    }:
        permitido, _origem = _estado_efetivo_basico(
            usuario, CodigoPermissao.RELATORIOS_CRIAR, overrides
        )
        return permitido, "Herdado de Criar relatório"
    if codigo == CodigoPermissao.ERP_ACESSAR:
        return False, "Sem concessao central de entrada no ERP"
    return False, "Sem concessao central"


def permissoes_usuario_para_ui(usuario, administrador):
    overrides = _overrides_map(usuario)
    overrides_admin = _overrides_map(administrador)
    central_ativa = motor_central_ativo_para(usuario)
    linhas = []
    codigos_protegidos = tuple(p.codigo for p in listar_permissoes() if p.exclusiva_full_access)
    for codigo in (*CODIGOS_CENTRAL_USUARIOS_V1, *codigos_protegidos):
        permissao = obter_permissao(codigo)
        if not permissao:
            continue
        dependencias = DEPENDENCIAS_PERMISSOES.get(codigo, ())
        dependencias_pendentes = []
        dependencias_pendentes_nomes = []
        for dependencia in dependencias:
            permitido, _origem = _estado_efetivo_basico(usuario, dependencia, overrides)
            if not permitido:
                dependencias_pendentes.append(dependencia)
                permissao_dependencia = obter_permissao(dependencia)
                dependencias_pendentes_nomes.append(
                    permissao_dependencia.nome if permissao_dependencia else dependencia
                )
        permitido, origem = _estado_efetivo_basico(usuario, codigo, overrides)
        if not usuario.is_active:
            estado_central, origem = "Negado", "Conta inativa"
        elif (
            permissao.escopo != EscopoPermissao.GLOBAL
            and (permitido or codigo in CODIGOS_DERIVADOS)
            and (
                usuario_tem_full_access_erp(usuario)
                or (
                    overrides.get(codigo) != EstadoPermissaoUsuario.NEGAR
                    and not (
                        overrides.get(CodigoPermissao.ERP_SOMENTE_LEITURA_GLOBAL)
                        == EstadoPermissaoUsuario.PERMITIR and permissao_eh_mutacao(codigo)
                    )
                )
            )
            and not dependencias_pendentes
        ):
            estado_central = "Depende do relatorio"
            if codigo in CODIGOS_DERIVADOS and not usuario_tem_full_access_erp(usuario):
                origem = "Regra de visibilidade, propriedade ou workflow"
        elif dependencias_pendentes and permitido:
            estado_central = "Bloqueado por dependencia"
        else:
            estado_central = "Permitido" if permitido else "Negado"
        if not usuario.is_active:
            estado_aplicado = "Negado (conta inativa)"
        elif central_ativa:
            estado_aplicado = estado_central
        elif permissao.escopo != EscopoPermissao.GLOBAL:
            estado_aplicado = "Depende do relatorio (Legado)"
        else:
            legado = usuario_tem_permissao_legada(usuario, codigo)
            estado_aplicado = "Permitido (Legado)" if legado else "Negado (Legado)"
        linhas.append(
            EstadoPermissaoApresentacao(
                permissao=permissao,
                override=overrides.get(codigo, EstadoHistoricoPermissao.HERDAR),
                estado_central=estado_central,
                estado_aplicado=estado_aplicado,
                origem=origem,
                readonly=bool(_erros_delegacao(administrador, usuario, overrides, (codigo,), overrides_admin)),
                dependencias_nomes=tuple(obter_permissao(dep).nome for dep in dependencias),
                dependencias_pendentes_nomes=tuple(dependencias_pendentes_nomes),
            )
        )
    return linhas


def permissoes_agrupadas_usuario(usuario, administrador):
    linhas = permissoes_usuario_para_ui(usuario, administrador)
    grupos = []
    for categoria, label in CATEGORIAS_UI:
        itens = [linha for linha in linhas if linha.permissao.categoria == categoria]
        if itens:
            grupos.append({"codigo": categoria, "label": label, "itens": itens})
    return grupos


def usuarios_disponiveis_replicacao(usuario_fonte, administrador):
    User = get_user_model()
    usuarios = (
        User.objects.exclude(pk__in=(usuario_fonte.pk, administrador.pk))
        .prefetch_related("groups", "permissoes_overrides")
        .order_by("first_name", "username")
    )
    linhas = []
    for usuario in usuarios:
        if _erros_delegacao(administrador, usuario, _overrides_map(usuario), ()):
            continue
        linhas.append(
            UsuarioReplicacaoLinha(
                usuario=usuario,
                nome=usuario.get_full_name() or usuario.username,
                grupos=tuple(grupos_usuario(usuario)),
            )
        )
    return linhas


def permissoes_replicacao_agrupadas(administrador):
    grupos = []
    overrides = _overrides_map(administrador)
    permissoes = [
        permissao for permissao in listar_permissoes()
        if permissao.codigo in CODIGOS_CENTRAL_USUARIOS_V1
        and (
            usuario_tem_full_access_erp(administrador)
            or (
                permissao.codigo not in DELEGACAO_EXCLUSIVA_FULL
                and _estado_efetivo_basico(administrador, permissao.codigo, overrides)[0]
            )
        )
    ]
    for categoria, label in CATEGORIAS_UI:
        itens = [permissao for permissao in permissoes if permissao.categoria == categoria]
        if itens:
            grupos.append({"codigo": categoria, "label": label, "itens": itens})
    return grupos


def resumo_usuarios_linha(usuario):
    grupos = grupos_usuario(usuario)
    return {
        "usuario": usuario,
        "nome": usuario.get_full_name() or usuario.username,
        "grupos": grupos,
        "full_access": usuario_tem_full_access_erp(usuario),
        "overrides_count": getattr(usuario, "overrides_count", 0),
        "origem": usuario_origem_label(usuario),
        "motor": motor_atual_label(usuario),
    }


def historico_permissoes_usuario(usuario, limite=80):
    historicos = (
        HistoricoPermissaoUsuario.objects.filter(usuario_afetado=usuario)
        .select_related("alterado_por")
        .order_by("-criado_em", "-id")[:limite]
    )
    permissoes = {permissao.codigo: permissao for permissao in listar_permissoes()}
    linhas = []
    for item in historicos:
        permissao = permissoes.get(item.codigo)
        linhas.append(
            {
                "historico": item,
                "nome": permissao.nome if permissao else item.codigo,
                "codigo": item.codigo,
            }
        )
    return linhas


def _exigir_administrador(administrador):
    if not administrador.is_active or not usuario_pode_acessar_central_permissoes(administrador):
        raise PermissaoCentralError("Usuario sem permissao para gerenciar permissoes.")
    if not usuario_tem_full_access_erp(administrador):
        if not _estado_efetivo_basico(administrador, CodigoPermissao.ERP_ACESSAR, _overrides_map(administrador))[0]:
            raise PermissaoCentralError("Administrador sem acesso ao ERP.")


def _erros_delegacao(administrador, alvo, overrides_alvo, codigos, overrides_admin=None):
    if any(obter_permissao(codigo).exclusiva_full_access for codigo in codigos):
        return ["Permissao exclusiva de Full Access protegido nao aceita overrides."]
    if usuario_tem_full_access_erp(alvo):
        return ["Full Access protegido nao pode receber overrides."]
    if administrador.pk == alvo.pk:
        return ["Nao e permitido alterar as proprias permissoes."]
    if usuario_tem_full_access_erp(administrador):
        return []
    if overrides_alvo.get(CodigoPermissao.PERMISSOES_GERENCIAR) == EstadoPermissaoUsuario.PERMITIR:
        return ["Somente Full Access protegido pode alterar outro administrador de permissoes."]
    if overrides_admin is None:
        overrides_admin = _overrides_map(administrador)
    erros = []
    for codigo in codigos:
        restricoes = (codigo, *DEPENDENCIAS_PERMISSOES.get(codigo, ()))
        if obter_permissao(codigo).escopo != EscopoPermissao.GLOBAL:
            if overrides_admin.get(CodigoPermissao.RELATORIOS_VISUALIZAR) == EstadoPermissaoUsuario.NEGAR:
                erros.append(f"Sem autoridade para delegar {codigo}.")
                continue
            universal = CodigoPermissao.RELATORIOS_VISUALIZAR_ALHEIOS
            if _estado_efetivo_basico(alvo, universal, overrides_alvo)[0]:
                restricoes += (universal,)
            if (
                codigo == CodigoPermissao.RELATORIOS_EXCLUIR_RASCUNHO
                and _estado_efetivo_basico(alvo, CodigoPermissao.RELATORIOS_EDITAR_ALHEIOS, overrides_alvo)[0]
            ):
                restricoes += (CodigoPermissao.RELATORIOS_EDITAR_ALHEIOS,)
        if codigo in DELEGACAO_EXCLUSIVA_FULL or not all(
            _estado_efetivo_basico(administrador, item, overrides_admin)[0] for item in restricoes
        ):
            erros.append(f"Sem autoridade para delegar {codigo}.")
    return erros


def _usuarios_bloqueados(ids):
    # Todos os escritores adquirem os locks dos usuarios antes dos overrides.
    qs = get_user_model().objects.select_for_update().filter(pk__in=ids).order_by("pk")
    return {usuario.pk: usuario for usuario in qs}


def validar_alteracao_override(*, administrador, usuario_alvo, codigo, estado):
    _exigir_administrador(administrador)
    permissao = obter_permissao(codigo)
    if permissao and permissao.exclusiva_full_access:
        raise PermissaoCentralError("Permissao exclusiva de Full Access protegido nao aceita overrides.")
    if not permissao or codigo not in CODIGOS_CENTRAL_USUARIOS_V1:
        raise PermissaoCentralError("Codigo de permissao invalido para esta Central.")
    if estado not in ESTADOS_VALIDOS:
        raise PermissaoCentralError("Estado de permissao invalido.")
    if codigo == CodigoPermissao.RELATORIOS_ALTERAR_STATUS_ADMIN and estado == EstadoPermissaoUsuario.PERMITIR:
        raise PermissaoCentralError("A permissao administrativa de status permanece desativada.")
    overrides = _overrides_map(usuario_alvo)
    erros = _erros_delegacao(administrador, usuario_alvo, overrides, (codigo,))
    finais = dict(overrides)
    if estado == EstadoHistoricoPermissao.HERDAR:
        finais.pop(codigo, None)
    else:
        finais[codigo] = estado
    erros.extend(_validar_dependencias_estado_final(usuario_alvo, overrides, finais, {codigo}))
    if erros:
        raise PermissaoCentralError(" ".join(erros))
    return permissao


@transaction.atomic
def salvar_override_central(*, administrador, usuario_alvo, codigo, estado):
    usuarios = _usuarios_bloqueados({administrador.pk, usuario_alvo.pk})
    if administrador.pk not in usuarios or usuario_alvo.pk not in usuarios:
        raise PermissaoCentralError("Administrador ou destinatario nao esta mais disponivel.")
    administrador, usuario_alvo = usuarios[administrador.pk], usuarios[usuario_alvo.pk]
    validar_alteracao_override(
        administrador=administrador,
        usuario_alvo=usuario_alvo,
        codigo=codigo,
        estado=estado,
    )
    if _estado_tecnico(_overrides_map(usuario_alvo), codigo) != estado:
        definir_override_permissao(usuario_alvo, codigo, estado, alterado_por=administrador)


def _normalizar_ids_destino(ids):
    normalizados = []
    for valor in ids:
        try:
            destino_id = int(valor)
            if not 0 < destino_id <= 2**63 - 1:
                raise ValueError
            normalizados.append(destino_id)
        except (TypeError, ValueError):
            raise PermissaoCentralError("Usuario de destino invalido.") from None
    return tuple(sorted(set(normalizados)))


def _normalizar_codigos_replicacao(codigos):
    permitidos = set(CODIGOS_CENTRAL_USUARIOS_V1)
    normalizados = []
    for codigo in codigos:
        codigo = (codigo or "").strip()
        if codigo not in permitidos:
            raise PermissaoCentralError("Codigo de permissao invalido para replicacao.")
        if codigo not in normalizados:
            normalizados.append(codigo)
    return tuple(sorted(normalizados))


def _estado_label(estado):
    if estado == EstadoPermissaoUsuario.PERMITIR:
        return "PERMITIR"
    if estado == EstadoPermissaoUsuario.NEGAR:
        return "NEGAR"
    return "HERDAR"


def _estado_tecnico(overrides, codigo):
    return overrides.get(codigo, EstadoHistoricoPermissao.HERDAR)


def _carregar_usuarios_destino(ids):
    User = get_user_model()
    usuarios = (
        User.objects.filter(pk__in=ids)
        .prefetch_related("groups", "permissoes_overrides")
        .order_by("first_name", "username")
    )
    por_id = {usuario.pk: usuario for usuario in usuarios}
    return [por_id[pk] for pk in ids if pk in por_id]


def _validar_dependencias_estado_final(usuario, anteriores, finais, alterados):
    def faltantes(codigo, overrides):
        if overrides.get(codigo) != EstadoPermissaoUsuario.PERMITIR:
            return set()
        if not _estado_efetivo_basico(usuario, codigo, overrides)[0]:
            return set()
        return {
            dep for dep in DEPENDENCIAS_PERMISSOES[codigo]
            if not _estado_efetivo_basico(usuario, dep, overrides)[0]
        }

    erros = []
    for codigo in DEPENDENCIAS_PERMISSOES:
        pendentes = faltantes(codigo, finais)
        if codigo not in alterados:
            pendentes -= faltantes(codigo, anteriores)
        if pendentes:
            nomes = ", ".join(obter_permissao(dep).nome for dep in sorted(pendentes))
            erros.append(f"{obter_permissao(codigo).nome} requer {nomes}.")
    return erros


def preparar_preview_replicacao_permissoes(
    *,
    administrador,
    usuario_fonte,
    destino_ids,
    codigos,
    modo,
):
    _exigir_administrador(administrador)
    if modo not in {"overrides", "exato"}:
        raise PermissaoCentralError("Modo de replicacao invalido.")

    destino_ids = _normalizar_ids_destino(destino_ids)
    codigos = _normalizar_codigos_replicacao(codigos)
    if not destino_ids:
        raise PermissaoCentralError("Selecione ao menos um usuario de destino.")
    if not codigos:
        raise PermissaoCentralError("Selecione ao menos uma permissao.")

    usuario_fonte = (
        get_user_model()
        .objects.prefetch_related("permissoes_overrides")
        .filter(pk=usuario_fonte.pk).first()
    )
    if usuario_fonte is None:
        raise PermissaoCentralError("Usuario fonte nao esta mais disponivel.")
    if usuario_tem_full_access_erp(usuario_fonte):
        raise PermissaoCentralError("Full Access protegido nao pode ser fonte de replicacao.")
    source_overrides = _overrides_map(usuario_fonte)
    admin_overrides = _overrides_map(administrador)
    destinos = _carregar_usuarios_destino(destino_ids)
    if len(destinos) != len(destino_ids):
        raise PermissaoCentralError("Um ou mais destinatarios nao estao mais disponiveis.")

    previews = []
    total_alteracoes = 0
    total_iguais = 0
    criados = 0
    total_substituidos = 0
    removidos = 0
    criticas = 0
    erros_gerais = []
    estados = [(administrador, admin_overrides), (usuario_fonte, source_overrides)]

    for destino in destinos:
        erros = []
        if destino.pk == usuario_fonte.pk:
            erros.append("O usuario fonte nao pode ser destino.")
        destino_overrides = _overrides_map(destino)
        estados.append((destino, destino_overrides))
        overrides_finais = dict(destino_overrides)
        alteracoes = []
        mantidas = []

        for codigo in codigos:
            estado_fonte = _estado_tecnico(source_overrides, codigo)
            if modo == "overrides" and estado_fonte == EstadoHistoricoPermissao.HERDAR:
                mantidas.append(obter_permissao(codigo).nome)
                continue
            estado_atual = _estado_tecnico(destino_overrides, codigo)
            estado_novo = estado_fonte
            if estado_novo == EstadoHistoricoPermissao.HERDAR:
                overrides_finais.pop(codigo, None)
            else:
                overrides_finais[codigo] = estado_novo

            if estado_atual == estado_novo:
                mantidas.append(obter_permissao(codigo).nome)
                continue

            permissao = obter_permissao(codigo)
            alteracoes.append(
                ReplicacaoAlteracaoPreview(
                    usuario=destino,
                    codigo=codigo,
                    nome=permissao.nome if permissao else codigo,
                    estado_anterior=_estado_label(estado_atual),
                    estado_novo=_estado_label(estado_novo),
                    sensibilidade=getattr(permissao, "sensibilidade", ""),
                )
            )
            if estado_atual == EstadoHistoricoPermissao.HERDAR and estado_novo != EstadoHistoricoPermissao.HERDAR:
                criados += 1
            elif estado_atual != EstadoHistoricoPermissao.HERDAR and estado_novo == EstadoHistoricoPermissao.HERDAR:
                removidos += 1
            else:
                total_substituidos += 1
            if getattr(permissao, "sensibilidade", "") == SensibilidadePermissao.CRITICA:
                criticas += 1

        codigos_alterados = {alteracao.codigo for alteracao in alteracoes}
        if overrides_finais.get(CodigoPermissao.RELATORIOS_ALTERAR_STATUS_ADMIN) == EstadoPermissaoUsuario.PERMITIR:
            erros.append("A permissao administrativa de status permanece desativada.")
        erros.extend(_erros_delegacao(administrador, destino, overrides_finais, codigos_alterados, admin_overrides))
        erros.extend(_validar_dependencias_estado_final(destino, destino_overrides, overrides_finais, codigos_alterados))
        total_alteracoes += len(alteracoes)
        total_iguais += len(mantidas)
        previews.append(
            ReplicacaoDestinoPreview(
                usuario=destino,
                alteracoes=tuple(alteracoes),
                iguais=len(mantidas),
                mantidas=tuple(mantidas),
                erros=tuple(erros),
            )
        )
        erros_gerais.extend([f"{destino.username}: {erro}" for erro in erros])

    return ReplicacaoPermissoesPreview(
        fonte=usuario_fonte,
        modo=modo,
        destinos=tuple(previews),
        codigos=codigos,
        total_destinos=len(destinos),
        total_alteracoes=total_alteracoes,
        total_iguais=total_iguais,
        criados=criados,
        alterados=total_substituidos,
        removidos=removidos,
        criticas=criticas,
        erros=tuple(erros_gerais),
        assinatura_estado=_assinatura_preview(estados, modo, codigos),
    )


def _assinatura_preview(estados, modo, codigos):
    revisoes = dict(
        HistoricoPermissaoUsuario.objects.filter(usuario_afetado_id__in=[u.pk for u, _ in estados])
        .values("usuario_afetado_id").annotate(revisao=Max("pk"))
        .values_list("usuario_afetado_id", "revisao")
    )
    dados = [
        [
            usuario.pk, usuario.get_username(), usuario.is_active, motor_central_ativo_para(usuario),
            usuario_tem_full_access_erp(usuario), sorted(overrides.items()), revisoes.get(usuario.pk),
        ]
        for usuario, overrides in estados
    ]
    return hashlib.sha256(json.dumps([modo, codigos, dados]).encode()).hexdigest()


@transaction.atomic
def aplicar_replicacao_permissoes(*, token, administrador, usuario_fonte, destino_ids, codigos, modo):
    try:
        assinatura = signing.loads(token, salt=PREVIEW_SALT, max_age=PREVIEW_MAX_AGE) if token else None
    except signing.BadSignature:
        assinatura = None
    if not assinatura:
        raise PermissaoCentralError("Gere e confirme um preview valido antes de aplicar.")

    ids = {*_normalizar_ids_destino(destino_ids), administrador.pk, usuario_fonte.pk}
    usuarios = _usuarios_bloqueados(ids)
    if set(usuarios) != ids:
        raise PermissaoCentralError("A selecao mudou. Gere um novo preview.")
    administrador = usuarios[administrador.pk]
    preview = preparar_preview_replicacao_permissoes(
        administrador=administrador,
        usuario_fonte=usuarios[usuario_fonte.pk],
        destino_ids=destino_ids,
        codigos=codigos,
        modo=modo,
    )
    if assinatura != preview.assinatura_estado:
        raise PermissaoCentralError("As permissoes ou a selecao mudaram. Gere um novo preview.")
    if preview.erros:
        raise PermissaoCentralError("Corrija os conflitos do preview antes de aplicar.")
    for destino in preview.destinos:
        for alteracao in destino.alteracoes:
            definir_override_permissao(
                destino.usuario,
                alteracao.codigo,
                alteracao.estado_novo.lower(),
                alterado_por=administrador,
            )
    return preview

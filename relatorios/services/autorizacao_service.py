import logging
from functools import wraps

from django.conf import settings
from django.contrib.auth import get_user_model
from django.contrib import messages
from django.core.exceptions import PermissionDenied
from django.shortcuts import redirect

from relatorios.models import RelatorioLegado, StatusRelatorio, Tecnico, normalizar_nome_pessoa


logger = logging.getLogger(__name__)
_EXTRA_ADMIN_LOGADOS = set()


GRUPO_FINANCEIRO = "Financeiro"
GRUPO_TECNICO = "Tecnico"
GRUPO_GESTOR = "Gestor"
GRUPO_ADMIN_ERP = "Administrador ERP"
GRUPO_DOMAIN_ADMINS = "Domain Admins"
USUARIO_REABRIR_RELATORIO = "gabriel.oliveira"

GRUPOS_ERP = [
    GRUPO_FINANCEIRO,
    GRUPO_TECNICO,
    GRUPO_GESTOR,
    GRUPO_ADMIN_ERP,
    GRUPO_DOMAIN_ADMINS,
]


def status_permite_edicao_relatorio_proprio(status):
    return status in {StatusRelatorio.RASCUNHO, StatusRelatorio.AJUSTE}


def status_permite_edicao_relatorio_alheio_autorizado(status):
    return status in {
        StatusRelatorio.RASCUNHO,
        StatusRelatorio.AJUSTE,
    }


def status_permite_envio_relatorio(status):
    return status in {StatusRelatorio.RASCUNHO, StatusRelatorio.AJUSTE}


def _normalizar_login_usuario(valor):
    login = str(valor or "").strip().lower()
    if "\\" in login:
        login = login.rsplit("\\", 1)[-1]
    if "@" in login:
        login = login.split("@", 1)[0]
    return login


def _extra_admin_users():
    valor = getattr(settings, "EXTRA_ADMIN_USERS", "")
    if isinstance(valor, (list, tuple, set)):
        bruto = valor
    else:
        bruto = str(valor or "").split(",")
    return {
        _normalizar_login_usuario(item)
        for item in bruto
        if _normalizar_login_usuario(item)
    }


def usuario_eh_admin_extra(user):
    if not getattr(user, "is_authenticated", False):
        return False
    candidatos = {
        _normalizar_login_usuario(getattr(user, "username", "")),
        _normalizar_login_usuario(user.get_username() if hasattr(user, "get_username") else ""),
    }
    extras = _extra_admin_users()
    concedido = bool(extras.intersection(candidatos))
    if concedido:
        login = next(iter(extras.intersection(candidatos)))
        if login not in _EXTRA_ADMIN_LOGADOS:
            logger.info(
                "Permissao administrativa concedida por EXTRA_ADMIN_USERS para usuario=%s id=%s.",
                login,
                getattr(user, "pk", None),
            )
            _EXTRA_ADMIN_LOGADOS.add(login)
    return concedido


def usuario_tem_grupo(user, nome_grupo):
    return bool(
        getattr(user, "is_authenticated", False)
        and (
            usuario_eh_superadmin(user)
            or user.groups.filter(name=nome_grupo).exists()
        )
    )


def usuario_eh_superadmin(user):
    return bool(
        getattr(user, "is_authenticated", False)
        and getattr(user, "is_superuser", False)
    )


def usuario_eh_domain_admin(user):
    return bool(
        getattr(user, "is_authenticated", False)
        and (
            usuario_eh_admin_extra(user)
            or user.groups.filter(name=GRUPO_DOMAIN_ADMINS).exists()
        )
    )


def usuario_tem_acesso_total(user):
    return usuario_eh_superadmin(user) or usuario_eh_domain_admin(user) or usuario_eh_admin_extra(user)


def _usuario_tem_algum_grupo(user, grupos):
    return bool(
        getattr(user, "is_authenticated", False)
        and (
            usuario_tem_acesso_total(user)
            or user.groups.filter(name__in=grupos).exists()
        )
    )


def usuario_eh_financeiro(user):
    return usuario_tem_grupo(user, GRUPO_FINANCEIRO)


def usuario_eh_tecnico(user):
    return usuario_tem_grupo(user, GRUPO_TECNICO)


def usuario_eh_gestor(user):
    return usuario_tem_grupo(user, GRUPO_GESTOR)


def usuario_eh_admin_erp(user):
    return usuario_tem_grupo(user, GRUPO_ADMIN_ERP)


def usuario_eh_administrativo(user):
    return usuario_tem_acesso_total(user) or _usuario_tem_algum_grupo(
        user, [GRUPO_FINANCEIRO, GRUPO_GESTOR, GRUPO_ADMIN_ERP]
    )


def usuario_pode_acessar_manutencao_legado(user):
    return usuario_tem_acesso_total(user) or usuario_eh_admin_erp(user)


def usuario_pode_acessar_manutencao(user):
    from relatorios.services.permissoes_service import (
        CodigoPermissao,
        avaliar_permissao_cutover,
    )

    return avaliar_permissao_cutover(
        user,
        CodigoPermissao.MANUTENCAO_ACESSAR,
        lambda: usuario_pode_acessar_manutencao_legado(user),
    )


def usuario_pode_gerenciar_politicas_manutencao(user):
    from relatorios.services.permissoes_service import (
        CodigoPermissao,
        avaliar_permissao_cutover,
    )

    return avaliar_permissao_cutover(
        user,
        CodigoPermissao.MANUTENCAO_POLITICAS,
        lambda: usuario_pode_acessar_manutencao_legado(user),
    )


def usuario_pode_gerenciar_emails_manutencao(user):
    from relatorios.services.permissoes_service import (
        CodigoPermissao,
        avaliar_permissao_cutover,
    )

    return avaliar_permissao_cutover(
        user,
        CodigoPermissao.MANUTENCAO_EMAILS,
        lambda: usuario_pode_acessar_manutencao_legado(user),
    )


def usuario_pode_ver_dashboard_global(user):
    from relatorios.services.permissoes_service import (
        CodigoPermissao,
        avaliar_permissao_cutover,
    )

    return avaliar_permissao_cutover(
        user,
        CodigoPermissao.DASHBOARD_GLOBAL,
        lambda: usuario_eh_administrativo(user),
    )


def _usuario_pode_editar_ajuda(user):
    from relatorios.services.help_center_service import usuario_pode_editar_ajuda

    return usuario_pode_editar_ajuda(user)


def usuario_pode_acessar_erp_legado(user):
    return _usuario_tem_algum_grupo(user, GRUPOS_ERP)


def usuario_pode_acessar_erp(user):
    if not getattr(user, "is_authenticated", False) or not getattr(user, "is_active", True):
        return False
    from relatorios.services.permissoes_service import (
        CodigoPermissao,
        avaliar_permissao_cutover,
    )

    return avaliar_permissao_cutover(
        user,
        CodigoPermissao.ERP_ACESSAR,
        lambda: usuario_pode_acessar_erp_legado(user),
    )


def usuario_pode_atuar_como_financeiro(user):
    return usuario_eh_administrativo(user)


def usuario_pode_acessar_financeiro_legado(user):
    return usuario_pode_atuar_como_financeiro(user)


def usuario_pode_acessar_financeiro(user):
    from relatorios.services.permissoes_service import (
        CodigoPermissao,
        avaliar_permissao_cutover,
    )

    return avaliar_permissao_cutover(
        user,
        CodigoPermissao.FINANCEIRO_ACESSAR,
        lambda: usuario_pode_acessar_financeiro_legado(user),
    )


def usuario_pode_ver_dados_financeiros_relatorio(user, relatorio):
    """Permite leitura financeira no proprio relatorio sem abrir o modulo financeiro."""
    if not getattr(user, "is_authenticated", False) or not getattr(user, "is_active", True):
        return False
    from relatorios.services.permissoes_service import (
        motor_central_ativo_para,
        tecnico_canonico_id_usuario,
    )

    if not motor_central_ativo_para(user):
        return True
    if usuario_pode_acessar_financeiro(user):
        return True
    if getattr(relatorio, "criado_por_id", None) == getattr(user, "pk", None):
        return True
    tecnico_id = tecnico_canonico_id_usuario(user)
    return bool(
        tecnico_id is not None
        and getattr(relatorio, "tecnico_reembolso_id", None) == tecnico_id
    )


def _usuario_pode_capacidade_financeira(user, relatorio, codigo):
    from relatorios.services.permissoes_service import avaliar_permissao_cutover

    return avaliar_permissao_cutover(
        user,
        codigo,
        lambda: usuario_pode_atuar_como_financeiro(user),
        objeto=relatorio,
    )


def usuario_pode_alterar_valores_financeiros(user, relatorio):
    from relatorios.services.permissoes_service import CodigoPermissao

    return _usuario_pode_capacidade_financeira(
        user, relatorio, CodigoPermissao.FINANCEIRO_ALTERAR_VALORES
    )


def usuario_pode_alterar_itens_financeiros(user, relatorio):
    from relatorios.services.permissoes_service import CodigoPermissao

    return _usuario_pode_capacidade_financeira(
        user, relatorio, CodigoPermissao.FINANCEIRO_ALTERAR_ITENS
    )


def usuario_pode_alterar_rateios_financeiros(user, relatorio):
    from relatorios.services.permissoes_service import CodigoPermissao

    return _usuario_pode_capacidade_financeira(
        user, relatorio, CodigoPermissao.FINANCEIRO_ALTERAR_RATEIOS
    )


def usuario_pode_mudar_status_financeiro(user, relatorio):
    from relatorios.services.permissoes_service import CodigoPermissao

    return _usuario_pode_capacidade_financeira(
        user, relatorio, CodigoPermissao.RELATORIOS_MUDAR_STATUS_FINANCEIRO
    )


def usuario_pode_gerar_pdf_interno(user, relatorio):
    from relatorios.services.permissoes_service import CodigoPermissao
    from relatorios.services.permissoes_service import avaliar_permissao_cutover
    from relatorios.services.reabertura_relatorio_service import STATUS_REABRIVEIS

    return avaliar_permissao_cutover(
        user,
        CodigoPermissao.RELATORIOS_PDF_INTERNO,
        lambda: bool(
            usuario_pode_atuar_como_financeiro(user)
            and getattr(relatorio, "status", None) in STATUS_REABRIVEIS
        ),
        objeto=relatorio,
    )


def _status_permite_workflow_financeiro(relatorio):
    return getattr(relatorio, "status", None) == StatusRelatorio.CONFERENCIA


def _usuario_pode_acao_financeira_workflow_legado(user, relatorio):
    return bool(
        _status_permite_workflow_financeiro(relatorio)
        and usuario_pode_atuar_como_financeiro(user)
    )


def usuario_pode_aprovar_relatorio_legado(user, relatorio):
    return _usuario_pode_acao_financeira_workflow_legado(user, relatorio)


def usuario_pode_rejeitar_relatorio_legado(user, relatorio):
    return _usuario_pode_acao_financeira_workflow_legado(user, relatorio)


def usuario_pode_devolver_relatorio_ajuste_legado(user, relatorio):
    return _usuario_pode_acao_financeira_workflow_legado(user, relatorio)


def usuario_pode_aprovar_relatorio(user, relatorio):
    from relatorios.services.permissoes_service import (
        CodigoPermissao,
        avaliar_permissao_cutover,
    )

    return avaliar_permissao_cutover(
        user,
        CodigoPermissao.RELATORIOS_APROVAR,
        lambda: usuario_pode_aprovar_relatorio_legado(user, relatorio),
        objeto=relatorio,
    )


def usuario_pode_rejeitar_relatorio(user, relatorio):
    from relatorios.services.permissoes_service import (
        CodigoPermissao,
        avaliar_permissao_cutover,
    )

    return avaliar_permissao_cutover(
        user,
        CodigoPermissao.RELATORIOS_REJEITAR,
        lambda: usuario_pode_rejeitar_relatorio_legado(user, relatorio),
        objeto=relatorio,
    )


def usuario_pode_devolver_relatorio_ajuste(user, relatorio):
    from relatorios.services.permissoes_service import (
        CodigoPermissao,
        avaliar_permissao_cutover,
    )

    return avaliar_permissao_cutover(
        user,
        CodigoPermissao.RELATORIOS_DEVOLVER_AJUSTE,
        lambda: usuario_pode_devolver_relatorio_ajuste_legado(user, relatorio),
        objeto=relatorio,
    )


def usuario_pode_reabrir_relatorio_legado(user, relatorio=None):
    if not getattr(user, "is_authenticated", False):
        return False
    if relatorio is not None:
        from relatorios.services.reabertura_relatorio_service import STATUS_REABRIVEIS

        if getattr(relatorio, "status", None) not in STATUS_REABRIVEIS:
            return False
    candidatos = {
        _normalizar_login_usuario(getattr(user, "username", "")),
        _normalizar_login_usuario(user.get_username() if hasattr(user, "get_username") else ""),
    }
    return USUARIO_REABRIR_RELATORIO in candidatos


def usuario_pode_reabrir_relatorio(user, relatorio=None):
    from relatorios.services.permissoes_service import (
        CodigoPermissao,
        avaliar_permissao_cutover,
    )

    return avaliar_permissao_cutover(
        user,
        CodigoPermissao.RELATORIOS_REABRIR,
        lambda: usuario_pode_reabrir_relatorio_legado(user, relatorio),
        objeto=relatorio,
    )


def usuario_pode_gerenciar_cadastros(user):
    from relatorios.services.permissoes_service import (
        CodigoPermissao,
        avaliar_permissao_cutover,
    )

    return avaliar_permissao_cutover(
        user,
        CodigoPermissao.CADASTROS_GERENCIAR,
        lambda: _usuario_tem_algum_grupo(user, [GRUPO_GESTOR, GRUPO_ADMIN_ERP]),
    )


def usuario_pode_gerenciar_clientes(user):
    from relatorios.services.permissoes_service import (
        CodigoPermissao,
        avaliar_permissao_cutover,
    )

    return avaliar_permissao_cutover(
        user,
        CodigoPermissao.CADASTROS_CLIENTES_GERENCIAR,
        lambda: usuario_eh_administrativo(user),
    )


def usuario_pode_gerenciar_tecnicos(user):
    from relatorios.services.permissoes_service import (
        CodigoPermissao,
        avaliar_permissao_cutover,
    )

    return avaliar_permissao_cutover(
        user,
        CodigoPermissao.CADASTROS_TECNICOS_GERENCIAR,
        lambda: usuario_eh_administrativo(user),
    )


def usuario_pode_gerenciar_adiantamentos(user):
    from relatorios.services.permissoes_service import (
        CodigoPermissao,
        avaliar_permissao_cutover,
    )

    return avaliar_permissao_cutover(
        user,
        CodigoPermissao.CADASTROS_ADIANTAMENTOS_GERENCIAR,
        lambda: usuario_eh_administrativo(user),
    )


def usuario_pode_editar_relatorio_em_conferencia(user):
    return usuario_eh_financeiro(user) or usuario_tem_acesso_total(user)


def _usuario_log_context(user):
    return {
        "id": getattr(user, "pk", None),
        "username": getattr(user, "username", ""),
        "email": getattr(user, "email", ""),
        "autenticado": bool(getattr(user, "is_authenticated", False)),
        "superuser": bool(getattr(user, "is_superuser", False)),
    }


def _tecnico_log_context(tecnico):
    if not tecnico:
        return None
    return {
        "id": getattr(tecnico, "pk", None),
        "nome": getattr(tecnico, "nome", ""),
        "email": getattr(tecnico, "email", ""),
    }


def _relatorio_autorizacao_log_context(relatorio):
    criado_por = getattr(relatorio, "criado_por", None)
    return {
        "id": getattr(relatorio, "pk", None),
        "numero": getattr(relatorio, "numero", None),
        "status": getattr(relatorio, "status", None),
        "criado_por": _usuario_log_context(criado_por) if criado_por else {
            "id": getattr(relatorio, "criado_por_id", None),
            "username": None,
            "email": None,
            "autenticado": None,
            "superuser": None,
        },
        "tecnico_responsavel": _tecnico_log_context(
            getattr(relatorio, "tecnico_responsavel", None)
        ),
        "tecnico_reembolso": _tecnico_log_context(
            getattr(relatorio, "tecnico_reembolso", None)
        ),
    }


def _log_autorizacao_relatorio(acao, user, relatorio, validacoes, resultado):
    marcador = {
        "enviar_relatorio": "ENVIO_RELATORIO_DEBUG",
        "editar_relatorio": "EDITAR_RELATORIO_DEBUG",
        "dono_relatorio": "DONO_RELATORIO_DEBUG",
        "responsavel_relatorio": "RESPONSAVEL_RELATORIO_DEBUG",
    }.get(acao, "AUTORIZACAO_RELATORIO_DEBUG")
    contexto = {
        "acao": acao,
        "usuario_logado": _usuario_log_context(user),
        "relatorio": _relatorio_autorizacao_log_context(relatorio),
        "usuario": getattr(user, "username", ""),
        "username": getattr(user, "username", ""),
        "email": getattr(user, "email", ""),
        "user_id": getattr(user, "pk", None),
        "relatorio_id": getattr(relatorio, "pk", None),
        "status": getattr(relatorio, "status", None),
        "criado_por_id": getattr(relatorio, "criado_por_id", None),
        "criado_por_username": getattr(getattr(relatorio, "criado_por", None), "username", None),
        "tecnico_responsavel": getattr(
            getattr(relatorio, "tecnico_responsavel", None), "nome", None
        ),
        "tecnico_responsavel_email": getattr(
            getattr(relatorio, "tecnico_responsavel", None), "email", None
        ),
        "validacoes": validacoes,
        "resultado": resultado,
        "condicoes_false": [
            nome for nome, valor in validacoes.items() if valor is False
        ],
    }
    mensagem = "%s resultado=%s contexto=%s" % (
        marcador,
        resultado,
        contexto,
    )
    if resultado:
        logger.info(mensagem)
    else:
        logger.warning(mensagem)


def usuario_pode_editar_relatorio_legado(user, relatorio):
    acesso_total = usuario_tem_acesso_total(user)
    administrativo = usuario_eh_administrativo(user)
    status_finalizado = relatorio.status in {
        StatusRelatorio.APROVADO,
        StatusRelatorio.REJEITADO,
    }
    status_em_conferencia = relatorio.status == StatusRelatorio.CONFERENCIA
    status_editavel_por_tecnico = status_permite_edicao_relatorio_proprio(
        relatorio.status
    )
    eh_dono = usuario_eh_dono_relatorio(user, relatorio)
    eh_responsavel = usuario_eh_responsavel_relatorio(user, relatorio)
    validacoes = {
        "usuario_tem_acesso_total": acesso_total,
        "usuario_eh_administrativo": administrativo,
        "status_nao_finalizado": not status_finalizado,
        "status_em_conferencia": status_em_conferencia,
        "status_editavel_por_tecnico": status_editavel_por_tecnico,
        "usuario_eh_dono_relatorio": eh_dono,
        "usuario_eh_responsavel_relatorio": eh_responsavel,
    }
    if status_finalizado:
        _log_autorizacao_relatorio("editar_relatorio", user, relatorio, validacoes, False)
        return False
    if status_em_conferencia:
        resultado = False
    else:
        resultado = bool(
            status_editavel_por_tecnico
            and (acesso_total or administrativo or eh_dono or eh_responsavel)
        )
    _log_autorizacao_relatorio(
        "editar_relatorio",
        user,
        relatorio,
        validacoes,
        resultado,
    )
    return resultado


def usuario_pode_editar_relatorio(user, relatorio):
    from relatorios.services.permissoes_service import (
        CodigoPermissao,
        avaliar_permissao_cutover,
    )

    return avaliar_permissao_cutover(
        user,
        CodigoPermissao.RELATORIOS_EDITAR,
        lambda: usuario_pode_editar_relatorio_legado(user, relatorio),
        objeto=relatorio,
    )


def usuario_eh_dono_relatorio(user, relatorio):
    autenticado = bool(getattr(user, "is_authenticated", False))
    criado_por_igual_usuario = bool(
        getattr(relatorio, "criado_por_id", None) == getattr(user, "pk", None)
    )
    resultado = bool(autenticado and criado_por_igual_usuario)
    _log_autorizacao_relatorio(
        "dono_relatorio",
        user,
        relatorio,
        {
            "usuario_autenticado": autenticado,
            "criado_por_id_igual_usuario_id": criado_por_igual_usuario,
        },
        resultado,
    )
    return resultado


def usuario_eh_responsavel_relatorio(user, relatorio):
    autenticado = bool(getattr(user, "is_authenticated", False))
    tecnico = getattr(relatorio, "tecnico_responsavel", None)
    email_usuario = (getattr(user, "email", "") or "").strip().lower()
    email_tecnico = (getattr(tecnico, "email", "") or "").strip().lower()
    emails_iguais = bool(email_usuario and email_tecnico and email_usuario == email_tecnico)
    resultado = bool(autenticado and emails_iguais)
    _log_autorizacao_relatorio(
        "responsavel_relatorio",
        user,
        relatorio,
        {
            "usuario_autenticado": autenticado,
            "tecnico_responsavel_existe": bool(tecnico),
            "email_usuario_preenchido": bool(email_usuario),
            "email_tecnico_responsavel_preenchido": bool(email_tecnico),
            "email_usuario_igual_email_tecnico_responsavel": emails_iguais,
        },
        resultado,
    )
    return resultado


def usuario_pode_visualizar_relatorio_legado(user, relatorio):
    if usuario_tem_acesso_total(user) or usuario_eh_administrativo(user):
        return True
    return usuario_eh_dono_relatorio(user, relatorio)


def _tecnico_legado_vinculado_ao_usuario(user, relatorio):
    if not isinstance(relatorio, RelatorioLegado) or not relatorio.tecnico_vinculado_id:
        return False
    login_tecnico = (relatorio.tecnico_vinculado.ad_username or "").strip()
    login_usuario = (getattr(user, "username", "") or "").strip()
    if not login_tecnico or not login_usuario or login_tecnico.casefold() != login_usuario.casefold():
        return False
    correspondencias_tecnico = list(
        Tecnico.objects.filter(ad_username__iexact=login_tecnico)
        .values_list("pk", flat=True)[:2]
    )
    if len(correspondencias_tecnico) != 1 or correspondencias_tecnico[0] != relatorio.tecnico_vinculado_id:
        return False
    correspondencias = list(
        get_user_model().objects.filter(username__iexact=login_tecnico)
        .values_list("pk", flat=True)[:2]
    )
    return len(correspondencias) == 1 and correspondencias[0] == user.pk


def queryset_relatorios_legados_visiveis(user, queryset):
    from relatorios.services.permissoes_service import (
        CodigoPermissao,
        avaliar_permissao_cutover,
        motor_central_ativo_para,
        usuario_tem_full_access_erp,
        usuario_tem_negacao_central,
        usuario_tem_permissao_central,
    )

    if not getattr(user, "is_authenticated", False) or not getattr(user, "is_active", True):
        return queryset.none()

    if not motor_central_ativo_para(user):
        avaliar_permissao_cutover(
            user,
            CodigoPermissao.RELATORIOS_VISUALIZAR_ALHEIOS,
            lambda: usuario_tem_acesso_total(user) or usuario_eh_administrativo(user),
        )
        if usuario_pode_atuar_como_financeiro(user) or usuario_eh_administrativo(user):
            return queryset
        nome_usuario = normalizar_nome_pessoa(user.get_full_name() or user.username)
        return queryset.filter(tecnico_nome_normalizado=nome_usuario) if nome_usuario else queryset.none()

    if usuario_tem_negacao_central(user, CodigoPermissao.RELATORIOS_VISUALIZAR):
        return queryset.none()

    if usuario_tem_full_access_erp(user) or usuario_tem_permissao_central(
        user,
        CodigoPermissao.RELATORIOS_VISUALIZAR_ALHEIOS,
    ):
        return queryset

    login_usuario = (getattr(user, "username", "") or "").strip()
    if not login_usuario:
        return queryset.none()
    tecnicos = list(
        Tecnico.objects.filter(ad_username__iexact=login_usuario)
        .values_list("pk", flat=True)[:2]
    )
    if len(tecnicos) != 1:
        return queryset.none()
    correspondencias_usuario = list(
        get_user_model().objects.filter(username__iexact=login_usuario)
        .values_list("pk", flat=True)[:2]
    )
    if len(correspondencias_usuario) != 1 or correspondencias_usuario[0] != user.pk:
        return queryset.none()
    return queryset.filter(tecnico_vinculado_id=tecnicos[0])


def usuario_pode_visualizar_relatorio(user, relatorio):
    from relatorios.services.permissoes_service import (
        CodigoPermissao,
        avaliar_permissao_cutover,
    )

    return avaliar_permissao_cutover(
        user,
        CodigoPermissao.RELATORIOS_VISUALIZAR,
        lambda: usuario_pode_visualizar_relatorio_legado(user, relatorio),
        objeto=relatorio,
    )


def usuario_pode_criar_relatorio_legado(user):
    return usuario_pode_acessar_erp_legado(user)


def usuario_pode_criar_relatorio(user):
    from relatorios.services.permissoes_service import (
        CodigoPermissao,
        avaliar_permissao_cutover,
    )

    return avaliar_permissao_cutover(
        user,
        CodigoPermissao.RELATORIOS_CRIAR,
        lambda: usuario_pode_criar_relatorio_legado(user),
    )


def usuario_pode_duplicar_relatorio_legado(user, relatorio):
    return usuario_pode_visualizar_relatorio_legado(user, relatorio)


def usuario_pode_duplicar_relatorio(user, relatorio):
    from relatorios.services.permissoes_service import (
        CodigoPermissao,
        avaliar_permissao_cutover,
    )

    return avaliar_permissao_cutover(
        user,
        CodigoPermissao.RELATORIOS_DUPLICAR,
        lambda: usuario_pode_duplicar_relatorio_legado(user, relatorio),
        objeto=relatorio,
    )


def usuario_pode_excluir_rascunho_legado(user, relatorio):
    if relatorio.status != StatusRelatorio.RASCUNHO:
        return False
    if usuario_eh_administrativo(user) or usuario_eh_superadmin(user):
        return True
    return usuario_pode_editar_relatorio_legado(user, relatorio)


def usuario_pode_excluir_rascunho(user, relatorio):
    from relatorios.services.permissoes_service import (
        CodigoPermissao,
        avaliar_permissao_cutover,
    )

    return avaliar_permissao_cutover(
        user,
        CodigoPermissao.RELATORIOS_EXCLUIR_RASCUNHO,
        lambda: usuario_pode_excluir_rascunho_legado(user, relatorio),
        objeto=relatorio,
    )


def usuario_pode_gerar_pdf_cliente_legado(user, relatorio):
    return bool(
        relatorio.status == StatusRelatorio.APROVADO
        and usuario_pode_visualizar_relatorio_legado(user, relatorio)
    )


def usuario_pode_gerar_pdf_cliente(user, relatorio):
    from relatorios.services.permissoes_service import (
        CodigoPermissao,
        avaliar_permissao_cutover,
    )

    return avaliar_permissao_cutover(
        user,
        CodigoPermissao.RELATORIOS_PDF_CLIENTE,
        lambda: usuario_pode_gerar_pdf_cliente_legado(user, relatorio),
        objeto=relatorio,
    )

def usuario_pode_enviar_relatorio_legado(user, relatorio):
    acesso_total = usuario_tem_acesso_total(user)
    administrativo = usuario_eh_administrativo(user)
    status_permitido = status_permite_envio_relatorio(relatorio.status)
    status_finalizado = relatorio.status in {
        StatusRelatorio.APROVADO,
        StatusRelatorio.REJEITADO,
    }
    eh_dono = usuario_eh_dono_relatorio(user, relatorio)
    eh_responsavel = usuario_eh_responsavel_relatorio(user, relatorio)
    pode_editar = status_permitido and (
        acesso_total or administrativo or eh_dono or eh_responsavel
    )
    validacoes = {
        "usuario_tem_acesso_total": acesso_total,
        "usuario_eh_administrativo": administrativo,
        "status_permitido_para_envio": status_permitido,
        "usuario_eh_dono_relatorio": eh_dono,
        "usuario_eh_responsavel_relatorio": eh_responsavel,
        "usuario_pode_editar_relatorio": pode_editar,
    }
    if not status_permitido:
        resultado = False
    else:
        resultado = pode_editar
    _log_autorizacao_relatorio(
        "enviar_relatorio",
        user,
        relatorio,
        validacoes,
        resultado,
    )
    return resultado


def usuario_pode_enviar_relatorio(user, relatorio):
    from relatorios.services.permissoes_service import (
        CodigoPermissao,
        avaliar_permissao_cutover,
    )

    return avaliar_permissao_cutover(
        user,
        CodigoPermissao.RELATORIOS_ENVIAR,
        lambda: usuario_pode_enviar_relatorio_legado(user, relatorio),
        objeto=relatorio,
    )


def queryset_relatorios_visiveis_legado(user, queryset):
    if usuario_tem_acesso_total(user) or usuario_eh_administrativo(user):
        return queryset
    if not getattr(user, "is_authenticated", False):
        return queryset.none()
    return queryset.filter(criado_por=user)


def queryset_relatorios_visiveis(user, queryset):
    from django.db.models import Q

    from relatorios.services.permissoes_service import (
        CodigoPermissao,
        avaliar_permissao_cutover,
        motor_central_ativo_para,
        tecnico_canonico_id_usuario,
        usuario_tem_full_access_erp,
        usuario_tem_negacao_central,
        usuario_tem_permissao_central,
    )

    queryset_legado = lambda: queryset_relatorios_visiveis_legado(user, queryset)
    if not motor_central_ativo_para(user):
        avaliar_permissao_cutover(
            user,
            CodigoPermissao.RELATORIOS_VISUALIZAR_ALHEIOS,
            lambda: usuario_tem_acesso_total(user) or usuario_eh_administrativo(user),
        )
        return queryset_legado()
    if not getattr(user, "is_authenticated", False):
        return queryset.none()
    if usuario_tem_negacao_central(user, CodigoPermissao.RELATORIOS_VISUALIZAR):
        return queryset.none()
    if usuario_tem_full_access_erp(user) or usuario_tem_permissao_central(
        user,
        CodigoPermissao.RELATORIOS_VISUALIZAR_ALHEIOS,
    ):
        return queryset
    tecnico_id = tecnico_canonico_id_usuario(user)
    escopo = Q(criado_por=user)
    if tecnico_id is not None:
        escopo |= (
            Q(tecnico_responsavel_id=tecnico_id)
            | Q(tecnico_reembolso_id=tecnico_id)
            | Q(equipe__tecnico_id=tecnico_id)
            | Q(despesas__tecnicos_vinculados__tecnico_id=tecnico_id)
        )
    return queryset.filter(escopo).distinct()


def permissoes_usuario(user):
    try:
        from relatorios.services.permissoes_service import (
            CodigoPermissao,
            motor_central_ativo_para,
            usuario_pode_acessar_diretorio_usuarios,
            usuario_tem_perfil_somente_leitura_global,
            usuario_tem_permissao,
        )
    except Exception:
        usuario_pode_acessar_central = False
        central_ativa = False
        visualiza_clientes = usuario_eh_administrativo(user)
        somente_leitura_global = False
    else:
        usuario_pode_acessar_central = usuario_pode_acessar_diretorio_usuarios(user)
        central_ativa = motor_central_ativo_para(user)
        somente_leitura_global = (
            central_ativa and usuario_tem_perfil_somente_leitura_global(user)
        )
        visualiza_clientes = usuario_tem_permissao(
            user,
            CodigoPermissao.CADASTROS_CLIENTES_GERENCIAR,
        )
    administrativo = usuario_eh_administrativo(user)
    tecnico = usuario_eh_tecnico(user)
    admin_erp = usuario_eh_admin_erp(user)
    superadmin = usuario_eh_superadmin(user)
    domain_admin = usuario_eh_domain_admin(user)
    acesso_total = usuario_tem_acesso_total(user)
    dashboard_global = usuario_pode_ver_dashboard_global(user)
    visualiza_cadastros_legado = administrativo or acesso_total
    if central_ativa:
        visualiza_tecnicos = usuario_tem_permissao(
            user,
            CodigoPermissao.CADASTROS_TECNICOS_GERENCIAR,
        )
        visualiza_adiantamentos = usuario_tem_permissao(
            user,
            CodigoPermissao.CADASTROS_ADIANTAMENTOS_GERENCIAR,
        )
    else:
        visualiza_tecnicos = visualiza_cadastros_legado
        visualiza_adiantamentos = visualiza_cadastros_legado
    visualiza_cadastros = (
        visualiza_cadastros_legado
        if not central_ativa
        else bool(visualiza_clientes or visualiza_tecnicos)
    )
    return {
        "acessa_erp": usuario_pode_acessar_erp(user),
        "administrativo": administrativo or acesso_total,
        "financeiro": usuario_pode_atuar_como_financeiro(user),
        "tecnico": tecnico,
        "gestor": usuario_eh_gestor(user),
        "admin_erp": admin_erp,
        "superadmin": superadmin,
        "domain_admin": domain_admin,
        "dashboard_global": dashboard_global,
        "dashboard_individual": not dashboard_global,
        "visualiza_dados_globais": dashboard_global,
        "visualiza_cadastros": visualiza_cadastros,
        "visualiza_clientes": visualiza_clientes if central_ativa else visualiza_cadastros_legado,
        "visualiza_tecnicos": visualiza_tecnicos,
        "visualiza_adiantamentos": visualiza_adiantamentos,
        "aprova_relatorios": administrativo or acesso_total,
        "manutencao": usuario_pode_acessar_manutencao(user),
        "manutencao_politicas": usuario_pode_gerenciar_politicas_manutencao(user),
        "manutencao_emails": usuario_pode_gerenciar_emails_manutencao(user),
        "ajuda_editar": _usuario_pode_editar_ajuda(user),
        "usuarios_gerenciar": usuario_pode_acessar_central,
        "somente_leitura_global": somente_leitura_global,
    }


def exigir_acesso_erp(view_func):
    @wraps(view_func)
    def wrapper(request, *args, **kwargs):
        if not usuario_pode_acessar_erp(request.user):
            messages.error(request, "Seu usuário não possui perfil de acesso ao ERP.")
            logger.warning("Acesso ERP negado para usuario id=%s.", getattr(request.user, "pk", None))
            raise PermissionDenied("Usuário sem grupo ERP.")
        return view_func(request, *args, **kwargs)

    return wrapper


def exigir_administrativo(view_func):
    @wraps(view_func)
    def wrapper(request, *args, **kwargs):
        if not usuario_eh_administrativo(request.user):
            messages.error(request, "Você não tem permissão para acessar esta área.")
            logger.warning("Acesso administrativo negado para usuario id=%s.", getattr(request.user, "pk", None))
            return redirect("relatorios:dashboard")
        return view_func(request, *args, **kwargs)

    return wrapper


def _exigir_capacidade_cadastro(helper, descricao):
    def decorator(view_func):
        @wraps(view_func)
        def wrapper(request, *args, **kwargs):
            if not helper(request.user):
                messages.error(request, "Você não tem permissão para acessar esta área.")
                logger.warning(
                    "Acesso a cadastro negado area=%s usuario_id=%s",
                    descricao,
                    getattr(request.user, "pk", None),
                )
                return redirect("relatorios:dashboard")
            return view_func(request, *args, **kwargs)

        return wrapper

    return decorator


exigir_gerenciar_tecnicos = _exigir_capacidade_cadastro(
    usuario_pode_gerenciar_tecnicos,
    "tecnicos",
)
exigir_gerenciar_adiantamentos = _exigir_capacidade_cadastro(
    usuario_pode_gerenciar_adiantamentos,
    "adiantamentos",
)


def exigir_financeiro(view_func):
    @wraps(view_func)
    def wrapper(request, *args, **kwargs):
        if not usuario_pode_atuar_como_financeiro(request.user):
            messages.error(request, "Você não tem permissão para executar esta ação financeira.")
            logger.warning("Acao financeira negada para usuario id=%s.", getattr(request.user, "pk", None))
            pk = kwargs.get("pk")
            if pk:
                return redirect("relatorios:relatorio_detail", pk=pk)
            return redirect("relatorios:dashboard")
        return view_func(request, *args, **kwargs)

    return wrapper


def exigir_financeiro_apenas_no_legado(view_func):
    view_legada = exigir_financeiro(view_func)

    @wraps(view_func)
    def wrapper(request, *args, **kwargs):
        from relatorios.services.permissoes_service import motor_central_ativo_para

        if motor_central_ativo_para(request.user):
            return view_func(request, *args, **kwargs)
        return view_legada(request, *args, **kwargs)

    return wrapper

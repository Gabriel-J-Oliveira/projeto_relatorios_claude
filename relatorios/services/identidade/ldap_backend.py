import logging
from dataclasses import replace

from django.conf import settings
from django.contrib.auth import get_user_model
from django.contrib.auth.backends import ModelBackend
from django.core.exceptions import PermissionDenied
from django.test import override_settings

from relatorios.services.identidade.auditoria_identidade_service import (
    registrar_evento_identidade,
)
from relatorios.services.identidade.cache_service import (
    gravar_usuario_existe_ad,
    obter_usuario_existe_ad,
)
from relatorios.services.identidade.grupo_mapping_service import (
    mapear_grupos_ad_para_django,
)
from relatorios.services.identidade.ldap_utils import (
    construir_snapshot_ldap,
    extrair_grupos_ad,
    normalizar_username_ad,
    status_conta_ad,
)
from relatorios.services.identidade.sincronizacao_service import (
    sincronizar_usuario_externo,
)


logger = logging.getLogger(__name__)


def _ldap_exception_classes():
    try:
        import ldap
    except ImportError:
        return None
    return ldap


def _ldap_server_uris():
    return list(getattr(settings, "LDAP_SERVER_URIS", None) or [settings.AUTH_LDAP_SERVER_URI])


class ActiveDirectoryBackend:
    """
    Backend incremental para AD.

    Quando LDAP_AUTH_ENABLED=False, não importa django-auth-ldap e deixa o
    ModelBackend autenticar usuários locais normalmente.
    """

    def authenticate(self, request, username=None, password=None, **kwargs):
        if not getattr(settings, "LDAP_AUTH_ENABLED", False):
            return None

        if request is not None:
            request._erp_ldap_unavailable = False
            request._erp_contingency_identity_absent = False

        if not username or not password:
            return None

        username_ldap = (
            normalizar_username_ad(username)
            if getattr(settings, "LDAP_NORMALIZE_USERNAME", True)
            else username
        )
        user = self._autenticar_em_dcs(request, username, username_ldap, password, **kwargs)

        if user is None:
            contingencia = self._login_contingencia_configurado(username_ldap)
            usuario_existe_no_ad = self._usuario_existe_no_ad(
                username_ldap,
                force_directory_check=contingencia,
            )
            logger.info("Autenticacao LDAP recusada para usuario %s.", username)
            registrar_evento_identidade(
                "ldap_login_falha",
                dados={
                    "username": username_ldap,
                    "motivo": "recusado",
                    "usuario_existe_no_ad": usuario_existe_no_ad,
                },
            )
            if usuario_existe_no_ad is True:
                if (
                    request is not None
                    and getattr(request, "_erp_ldap_unavailable", False)
                    and self._login_contingencia_configurado(username_ldap)
                ):
                    return None
                logger.warning(
                    "Fallback local bloqueado para %s porque o usuario existe no AD.",
                    username_ldap,
                )
                raise PermissionDenied("Usuario AD deve autenticar pelo Active Directory.")
            if (
                usuario_existe_no_ad is False
                and contingencia
                and request is not None
            ):
                request._erp_contingency_identity_absent = True
            return None

        try:
            sincronizado = self._sincronizar_usuario_ldap(user, username)
            if not sincronizado:
                return None
            user.refresh_from_db()
            logger.info("Autenticacao LDAP concluida para usuario %s.", user.username)
            registrar_evento_identidade(
                "ldap_login_sucesso",
                user,
                {"username": user.username},
            )
        except Exception:
            logger.exception("Falha ao sincronizar usuario LDAP %s.", username)
            registrar_evento_identidade(
                "ldap_sincronizacao_falha",
                dados={"username": username_ldap},
            )
            return None

        return user

    def _autenticar_em_dcs(self, request, username_original, username_ldap, password, **kwargs):
        try:
            import django_auth_ldap  # noqa: F401
        except ImportError:
            logger.exception("django-auth-ldap/python-ldap nao esta instalado. Login LDAP ignorado.")
            return None

        ultimo_erro = None
        servidor_respondeu = False
        for uri in _ldap_server_uris():
            try:
                backend = self._criar_backend_ldap()
                logger.info("Tentando autenticacao LDAP de %s em %s.", username_ldap, uri)
                with override_settings(AUTH_LDAP_SERVER_URI=uri):
                    user = backend.authenticate(
                        request,
                        username=username_ldap,
                        password=password,
                        **kwargs,
                    )
                servidor_respondeu = True
                if user is not None:
                    logger.info("Bind/autenticacao LDAP OK para %s em %s.", username_ldap, uri)
                    return user
            except Exception as exc:
                ultimo_erro = exc
                if self._erro_permite_failover(exc):
                    self._registrar_falha_dc(username_original, uri, exc)
                    continue
                self._registrar_falha_dc(username_original, uri, exc)
                return None

        if ultimo_erro is not None and not servidor_respondeu:
            logger.warning("Todos os DCs LDAP falharam para usuario %s.", username_original)
            if request is not None:
                request._erp_ldap_unavailable = True
        return None

    @staticmethod
    def _login_contingencia_configurado(username):
        configurados = getattr(settings, "ERP_LOCAL_CONTINGENCY_USERS", []) or []
        if isinstance(configurados, str):
            configurados = configurados.split(",")
        login = str(username or "").strip().casefold()
        return bool(login and login in {str(item).strip().casefold() for item in configurados})

    def _usuario_existe_no_ad(self, username_ldap, force_directory_check=False):
        usuario_em_cache = None if force_directory_check else obter_usuario_existe_ad(username_ldap)
        if usuario_em_cache is not None:
            logger.info(
                "Busca preventiva AD para usuario %s atendida por cache: %s.",
                username_ldap,
                "encontrado" if usuario_em_cache else "nao_encontrado",
            )
            return usuario_em_cache

        try:
            import ldap
            from ldap.filter import escape_filter_chars
        except ImportError:
            return None

        filtro = getattr(settings, "LDAP_USER_SEARCH_FILTER", "(sAMAccountName=%(user)s)") % {
            "user": escape_filter_chars(username_ldap)
        }
        atributos = ["sAMAccountName"]
        ultimo_erro = None
        servidor_respondeu = False
        algum_erro = False

        for uri in _ldap_server_uris():
            try:
                for opcao, valor in getattr(settings, "AUTH_LDAP_GLOBAL_OPTIONS", {}).items():
                    ldap.set_option(opcao, valor)
                conexao = ldap.initialize(uri)
                for opcao, valor in getattr(settings, "AUTH_LDAP_CONNECTION_OPTIONS", {}).items():
                    conexao.set_option(opcao, valor)
                if getattr(settings, "AUTH_LDAP_START_TLS", False):
                    conexao.start_tls_s()
                conexao.simple_bind_s(
                    getattr(settings, "AUTH_LDAP_BIND_DN", ""),
                    getattr(settings, "AUTH_LDAP_BIND_PASSWORD", ""),
                )
                resultados = conexao.search_s(
                    getattr(settings, "LDAP_USER_SEARCH_BASE_DN", ""),
                    ldap.SCOPE_SUBTREE,
                    filtro,
                    atributos,
                )
                existe = any(dn and isinstance(attrs, dict) for dn, attrs in resultados)
                servidor_respondeu = True
                logger.info(
                    "Busca preventiva AD para usuario %s em %s: %s.",
                    username_ldap,
                    uri,
                    "encontrado" if existe else "nao_encontrado",
                )
                if existe:
                    gravar_usuario_existe_ad(username_ldap, True)
                    return True
            except (ldap.TIMEOUT, ldap.SERVER_DOWN, ldap.CONNECT_ERROR) as exc:
                ultimo_erro = exc
                algum_erro = True
                logger.warning(
                    "Falha temporaria na busca preventiva AD de %s em %s: %s.",
                    username_ldap,
                    uri,
                    exc.__class__.__name__,
                )
                continue
            except ldap.INVALID_CREDENTIALS:
                logger.error("Credenciais do bind de servico LDAP invalidas na busca preventiva.")
                return None
            except ldap.LDAPError as exc:
                ultimo_erro = exc
                algum_erro = True
                logger.warning(
                    "Falha LDAP na busca preventiva AD de %s em %s: %s.",
                    username_ldap,
                    uri,
                    exc.__class__.__name__,
                )
                continue

        if servidor_respondeu and not algum_erro:
            gravar_usuario_existe_ad(username_ldap, False)
            return False

        logger.warning(
            "Nao foi possivel confirmar existencia AD de %s; fallback local sera preservado. ultimo_erro=%s",
            username_ldap,
            ultimo_erro.__class__.__name__ if ultimo_erro else "-",
        )
        return None

    def _erro_permite_failover(self, exc):
        ldap = _ldap_exception_classes()
        if not ldap:
            return False
        return isinstance(exc, (ldap.TIMEOUT, ldap.SERVER_DOWN, ldap.CONNECT_ERROR))

    def _registrar_falha_dc(self, username, uri, exc):
        ldap = _ldap_exception_classes()
        if ldap and isinstance(exc, getattr(ldap, "TIMEOUT", ())):
            logger.warning("Timeout LDAP em %s ao autenticar usuario %s.", uri, username)
            evento = "ldap_timeout"
        elif ldap and isinstance(exc, getattr(ldap, "SERVER_DOWN", ())):
            logger.warning("DC LDAP indisponivel em %s ao autenticar usuario %s.", uri, username)
            evento = "ldap_dc_indisponivel"
        elif ldap and isinstance(exc, getattr(ldap, "INVALID_CREDENTIALS", ())):
            logger.info("Credenciais LDAP recusadas para usuario %s.", username)
            evento = "ldap_credenciais_invalidas"
        else:
            logger.exception("Falha LDAP em %s ao autenticar usuario %s.", uri, username)
            evento = "ldap_falha_autenticacao"
        registrar_evento_identidade(
            evento,
            dados={"username": username, "dc": uri, "erro": exc.__class__.__name__},
        )

    def get_user(self, user_id):
        User = get_user_model()
        try:
            return User.objects.get(pk=user_id)
        except User.DoesNotExist:
            return None

    def _criar_backend_ldap(self):
        from django_auth_ldap.backend import LDAPBackend

        class ERPLDAPBackend(LDAPBackend):
            def ldap_to_django_username(self, username):
                return normalizar_username_ad(username)

            def user_can_authenticate(self, user):
                return True

        return ERPLDAPBackend()

    def _sincronizar_usuario_ldap(self, user, username_digitado):
        ldap_user = getattr(user, "ldap_user", None)
        attrs = getattr(ldap_user, "attrs", {}) or {}
        grupos_ad = extrair_grupos_ad(ldap_user=ldap_user, attrs=attrs)
        grupos_django = mapear_grupos_ad_para_django(grupos_ad)
        snapshot = construir_snapshot_ldap(
            username_digitado,
            attrs,
            grupos_ad=grupos_ad,
        )
        if not snapshot.is_active:
            status = status_conta_ad(attrs)
            logger.warning(
                "Usuario LDAP %s bloqueado para login por status AD: %s.",
                snapshot.username,
                ", ".join(status) if status else "inativo",
            )
            registrar_evento_identidade(
                "ldap_usuario_inativo",
                user,
                {"username": snapshot.username, "status": status},
            )
            self._bloquear_usuario_ldap(user, snapshot, "status_ad_invalido")
            return False
        if not grupos_ad:
            logger.warning("Usuario LDAP %s autenticado sem grupos AD encontrados.", snapshot.username)
        logger.info(
            "Usuario LDAP %s possui %s grupo(s) AD e %s grupo(s) ERP mapeado(s): %s.",
            snapshot.username,
            len(grupos_ad),
            len(grupos_django),
            ", ".join(grupos_django) if grupos_django else "-",
        )

        if (
            getattr(settings, "LDAP_BLOCK_USERS_WITHOUT_ERP_GROUP", True)
            and not grupos_django
            and not self._usuario_tem_acesso_central_sem_grupo(user)
        ):
            logger.warning(
                "Usuario LDAP %s bloqueado porque nao possui grupo ERP mapeado.",
                snapshot.username,
            )
            registrar_evento_identidade(
                "ldap_usuario_sem_grupo_erp",
                user,
                {"username": snapshot.username, "grupos_ad": grupos_ad},
            )
            self._bloquear_usuario_ldap(user, snapshot, "sem_grupo_erp")
            return False

        resultado = sincronizar_usuario_externo(
            snapshot,
            criar_usuario=True,
            atualizar_dados=True,
            atualizar_grupos=True,
            marcar_senha_inutilizavel=True,
        )
        registrar_evento_identidade(
            "ldap_sincronizacao_grupos",
            user,
            resultado.__dict__,
        )
        return True

    @staticmethod
    def _usuario_tem_acesso_central_sem_grupo(user):
        from copy import copy

        from relatorios.services.permissoes_service import (
            CodigoPermissao,
            motor_central_ativo_para,
            usuario_tem_permissao_central,
        )

        usuario_ad_ativo = copy(user)
        usuario_ad_ativo.is_active = True
        if not motor_central_ativo_para(usuario_ad_ativo):
            return False
        return usuario_tem_permissao_central(
            usuario_ad_ativo,
            CodigoPermissao.ERP_ACESSAR,
        )

    def _bloquear_usuario_ldap(self, user, snapshot, motivo):
        snapshot_bloqueado = replace(snapshot, is_active=False, grupos_ad=())
        resultado = sincronizar_usuario_externo(
            snapshot_bloqueado,
            criar_usuario=True,
            atualizar_dados=True,
            atualizar_grupos=True,
            marcar_senha_inutilizavel=True,
        )
        registrar_evento_identidade(
            "ldap_usuario_bloqueado",
            user,
            {
                "username": snapshot.username,
                "motivo": motivo,
                "grupos_removidos": resultado.grupos_removidos,
            },
        )


class LocalContingencyBackend(ModelBackend):
    """Model login fallback, restricted to an allowlisted identity during AD outage."""

    def authenticate(self, request, username=None, password=None, **kwargs):
        if not getattr(settings, "LDAP_AUTH_ENABLED", False):
            return super().authenticate(request, username=username, password=password, **kwargs)

        if (
            request is None
            or not (
                getattr(request, "_erp_ldap_unavailable", False)
                or getattr(request, "_erp_contingency_identity_absent", False)
            )
            or not ActiveDirectoryBackend._login_contingencia_configurado(username)
            or not username
            or not password
        ):
            return None

        User = get_user_model()
        matches = list(User.objects.filter(username__iexact=username).order_by("pk")[:2])
        if len(matches) != 1:
            return None
        user = matches[0]
        if not self.user_can_authenticate(user) or not user.check_password(password):
            return None
        return user

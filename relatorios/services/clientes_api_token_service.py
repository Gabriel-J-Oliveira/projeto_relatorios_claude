import base64
import json
import logging
import os
import tempfile
import time
from contextlib import contextmanager
from pathlib import Path

import requests
from django.conf import settings


logger = logging.getLogger(__name__)


class ClientesApiTokenError(Exception):
    """Falha segura ao autenticar ou reutilizar o token da API de clientes."""


class ClientesApiAuthenticationError(ClientesApiTokenError):
    """Credenciais recusadas ou token ausente na resposta de login."""


class ClientesApiTokenServiceError(ClientesApiTokenError):
    """Indisponibilidade, timeout ou falha local do cache de token."""


def _cache_path():
    return Path(
        getattr(
            settings,
            "CLIENTES_API_TOKEN_CACHE_FILE",
            "/var/lib/app_relatorios/clientes_api_token.json",
        )
    )


@contextmanager
def _exclusive_lock(path):
    path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    # On Windows, chmod(0700) sets the directory read-only instead of applying
    # POSIX permission bits. Keep the private-directory hardening on POSIX only.
    if os.name != "nt":
        os.chmod(path.parent, 0o700)
    lock_path = path.with_name(path.name + ".lock")
    fd = os.open(lock_path, os.O_CREAT | os.O_RDWR, 0o600)
    locked = False
    try:
        if os.name == "nt":
            import msvcrt

            # chmod on Windows maps missing POSIX bits to the read-only flag.
            if os.fstat(fd).st_size == 0:
                os.write(fd, b"0")
            os.lseek(fd, 0, os.SEEK_SET)
            msvcrt.locking(fd, msvcrt.LK_LOCK, 1)
        else:
            import fcntl

            os.chmod(lock_path, 0o600)
            fcntl.flock(fd, fcntl.LOCK_EX)
        locked = True
        yield
    finally:
        if locked:
            if os.name == "nt":
                import msvcrt

                os.lseek(fd, 0, os.SEEK_SET)
                msvcrt.locking(fd, msvcrt.LK_UNLCK, 1)
            else:
                import fcntl

                fcntl.flock(fd, fcntl.LOCK_UN)
        os.close(fd)


def _read_cache(path):
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except FileNotFoundError:
        return None
    except (OSError, ValueError):
        logger.warning("Cache privado do token da API de clientes inválido; será renovado.")
        return None
    if not isinstance(data, dict) or not isinstance(data.get("token"), str):
        return None
    return data


def _write_cache(path, data):
    path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    os.chmod(path.parent, 0o700)
    fd, temporary = tempfile.mkstemp(prefix=path.name + ".", dir=path.parent)
    try:
        if hasattr(os, "fchmod"):
            os.fchmod(fd, 0o600)
        with os.fdopen(fd, "w", encoding="utf-8") as stream:
            json.dump(data, stream, separators=(",", ":"))
            stream.flush()
            os.fsync(stream.fileno())
        os.replace(temporary, path)
        os.chmod(path, 0o600)
    except Exception:
        try:
            os.unlink(temporary)
        except OSError:
            pass
        raise


def _jwt_expiration(token):
    parts = token.split(".")
    if len(parts) != 3:
        return None
    try:
        payload = parts[1] + "=" * (-len(parts[1]) % 4)
        claims = json.loads(base64.urlsafe_b64decode(payload.encode("ascii")))
        expiration = claims.get("exp") if isinstance(claims, dict) else None
        return float(expiration) if expiration is not None else None
    except (ValueError, TypeError, UnicodeError):
        return None


def _needs_refresh(data, now):
    if not data or not data.get("token"):
        return True
    try:
        issued_at = float(data["issued_at"])
    except (KeyError, TypeError, ValueError):
        return True
    renewal_days = max(1, int(getattr(settings, "CLIENTES_API_TOKEN_RENEWAL_DAYS", 7)))
    if now - issued_at >= renewal_days * 86400:
        return True
    expiration = data.get("expires_at") or _jwt_expiration(data["token"])
    return expiration is not None and expiration <= now + 300


def _authenticate(now):
    url = getattr(settings, "CLIENTES_API_AUTH_URL", "")
    username = getattr(settings, "CLIENTES_API_USERNAME", "")
    password = getattr(settings, "CLIENTES_API_PASSWORD", "")
    timeout = getattr(settings, "CLIENTES_API_TIMEOUT", 30)
    if not url or not username or not password:
        logger.error("Autenticação automática da API de clientes sem configuração completa.")
        raise ClientesApiAuthenticationError(
            "Configure a URL de login e as credenciais da API de clientes no ambiente."
        )
    try:
        response = requests.post(
            url,
            json={"email": username, "password": password},
            headers={"Accept": "application/json"},
            timeout=timeout,
        )
    except requests.Timeout as exc:
        logger.warning("Timeout na autenticação da API de clientes.")
        raise ClientesApiTokenServiceError("A autenticação da API de clientes expirou por timeout.") from exc
    except requests.RequestException as exc:
        logger.warning("Falha de conexão na autenticação da API de clientes.")
        raise ClientesApiTokenServiceError("A autenticação da API de clientes está indisponível.") from exc

    if response.status_code in {401, 403}:
        logger.error("Credenciais recusadas pela autenticação da API de clientes: status=%s", response.status_code)
        raise ClientesApiAuthenticationError("A API recusou as credenciais de autenticação.")
    if response.status_code == 429 or response.status_code >= 500:
        logger.warning("Autenticação da API de clientes indisponível: status=%s", response.status_code)
        raise ClientesApiTokenServiceError("A autenticação da API de clientes está temporariamente indisponível.")
    if response.status_code != 200:
        logger.error("Resposta inesperada na autenticação da API de clientes: status=%s", response.status_code)
        raise ClientesApiAuthenticationError("A API não aceitou a solicitação de autenticação.")
    try:
        payload = response.json()
    except ValueError as exc:
        logger.error("A autenticação da API de clientes retornou JSON inválido.")
        raise ClientesApiTokenServiceError("A resposta de autenticação da API é inválida.") from exc
    token = payload.get("token") if isinstance(payload, dict) else None
    if not isinstance(token, str) or not token.strip():
        logger.error("A resposta de autenticação da API de clientes não contém token.")
        raise ClientesApiAuthenticationError("A resposta de autenticação não contém um token válido.")
    token = token.strip()
    data = {"token": token, "issued_at": now, "expires_at": _jwt_expiration(token)}
    logger.info("Autenticação da API de clientes concluída; token atualizado.")
    return data


def obter_token_api(*, token_rejeitado=None):
    """Obtém token cacheado ou autentica uma vez, serializando processos via lock."""
    if not getattr(settings, "CLIENTES_API_AUTO_AUTH_ENABLED", False):
        token = getattr(settings, "CLIENTES_API_TOKEN", "")
        if not token:
            raise ClientesApiAuthenticationError("CLIENTES_API_TOKEN não configurado.")
        return token

    path = _cache_path()
    try:
        with _exclusive_lock(path):
            now = time.time()
            if path.exists():
                os.chmod(path, 0o600)
            cached = _read_cache(path)
            if cached and token_rejeitado and cached.get("token") != token_rejeitado:
                return cached["token"]
            if not _needs_refresh(cached, now):
                return cached["token"]
            reason = "após HTTP 401" if token_rejeitado else (
                "preventivamente" if cached else "sem token cacheado"
            )
            updated = _authenticate(now)
            _write_cache(path, updated)
            logger.info("Renovação do token da API de clientes realizada (%s).", reason)
            return updated["token"]
    except ClientesApiTokenError:
        raise
    except OSError as exc:
        logger.exception("Não foi possível acessar o cache protegido do token da API de clientes.")
        raise ClientesApiTokenServiceError("Não foi possível acessar o cache seguro de autenticação.") from exc


def invalidar_token_api(token_rejeitado):
    """Remove apenas o token recusado, sem apagar uma renovação concorrente."""
    if not getattr(settings, "CLIENTES_API_AUTO_AUTH_ENABLED", False):
        return
    path = _cache_path()
    try:
        with _exclusive_lock(path):
            cached = _read_cache(path)
            if cached and cached.get("token") == token_rejeitado:
                path.unlink(missing_ok=True)
    except OSError as exc:
        logger.exception("Não foi possível invalidar o token recusado da API de clientes.")
        raise ClientesApiTokenServiceError("Não foi possível atualizar o cache seguro de autenticação.") from exc

"""Isolated HTTPS-only settings for the authenticated RV-v2 homol instance."""

import os
from pathlib import Path
from urllib.parse import unquote, urlparse

from decouple import config
from django.core.exceptions import ImproperlyConfigured

from .base import *  # noqa: F403


DEBUG = False
SECRET_KEY = config("SECRET_KEY", default="")
if not SECRET_KEY or SECRET_KEY.startswith("django-insecure-"):
    raise ImproperlyConfigured("RV-v2 requires a dedicated strong SECRET_KEY.")

DATABASE_URL = config("DATABASE_URL", default="")
if not DATABASE_URL:
    raise ImproperlyConfigured("RV-v2 requires its isolated DATABASE_URL.")
parsed_database = urlparse(DATABASE_URL)
if parsed_database.scheme not in {"postgres", "postgresql"}:
    raise ImproperlyConfigured("RV-v2 DATABASE_URL must use PostgreSQL.")
DATABASES = {
    "default": {
        "ENGINE": "django.db.backends.postgresql",
        "NAME": unquote((parsed_database.path or "").lstrip("/")),
        "USER": unquote(parsed_database.username or ""),
        "PASSWORD": unquote(parsed_database.password or ""),
        "HOST": parsed_database.hostname or "127.0.0.1",
        "PORT": str(parsed_database.port or 5432),
        "CONN_MAX_AGE": 0,
    }
}

FORCE_SCRIPT_NAME = os.environ.get("FORCE_SCRIPT_NAME", "/rv-v2").rstrip("/") or "/rv-v2"
if not FORCE_SCRIPT_NAME.startswith("/"):
    raise ImproperlyConfigured("FORCE_SCRIPT_NAME must be an absolute URL path.")

ALLOWED_HOSTS = ["relatorios.control.local"]
CSRF_TRUSTED_ORIGINS = ["https://relatorios.control.local"]
SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")
USE_X_FORWARDED_HOST = True
STATIC_URL = f"{FORCE_SCRIPT_NAME}/static/"
STATIC_ROOT = Path(os.environ.get("RV_V2_STATIC_ROOT", "/opt/rv-v2/staticfiles"))
STATICFILES_DIRS = [BASE_DIR / "analytics_lab" / "assets", BASE_DIR / "static"]
MEDIA_URL = f"{FORCE_SCRIPT_NAME}/media/"
MEDIA_ROOT = Path(os.environ.get("RV_V2_MEDIA_ROOT", "/var/lib/rv-v2/media"))
ANEXOS_URL = f"{FORCE_SCRIPT_NAME}/anexos/"
ANEXOS_ROOT = Path(os.environ.get("RV_V2_ATTACHMENTS_ROOT", "/var/lib/rv-v2/attachments"))
HELP_IMAGES_ROOT = Path(os.environ.get("RV_V2_HELP_IMAGES_ROOT", "/var/lib/rv-v2/help-images"))
LOG_DIR = Path(os.environ.get("RV_V2_LOG_ROOT", "/var/log/rv-v2"))

LOGIN_URL = f"{FORCE_SCRIPT_NAME}/login/"
LOGIN_REDIRECT_URL = f"{FORCE_SCRIPT_NAME}/analytics-lab/#overview"
LOGOUT_REDIRECT_URL = LOGIN_URL

SESSION_COOKIE_NAME = "rv_v2_session"
CSRF_COOKIE_NAME = "rv_v2_csrf"
SESSION_COOKIE_PATH = f"{FORCE_SCRIPT_NAME}/"
CSRF_COOKIE_PATH = f"{FORCE_SCRIPT_NAME}/"
SESSION_COOKIE_SECURE = True
CSRF_COOKIE_SECURE = True
SESSION_COOKIE_HTTPONLY = True
SESSION_COOKIE_SAMESITE = "Lax"
CSRF_COOKIE_SAMESITE = "Lax"
SESSION_COOKIE_AGE = 3600
SECURE_SSL_REDIRECT = False  # TLS is terminated by the existing HTTPS proxy.

PERMISSOES_CENTRAL_ENABLED = True
ERP_FULL_ACCESS_USERS = config(
    "ERP_FULL_ACCESS_USERS",
    default="rv-v2.tester",
    cast=lambda value: [item.strip() for item in str(value or "").split(",") if item.strip()],
)
EXTRA_ADMIN_USERS = []
CLIENTES_API_ENABLED = config("CLIENTES_API_ENABLED", default=False, cast=bool)
CLIENTES_API_AUTO_AUTH_ENABLED = config(
    "CLIENTES_API_AUTO_AUTH_ENABLED", default=False, cast=bool
)
CLIENTES_API_TOKEN_CACHE_FILE = config(
    "CLIENTES_API_TOKEN_CACHE_FILE",
    default="/var/lib/rv-v2/clientes_api_token.json",
)
EMAIL_BACKEND = "django.core.mail.backends.locmem.EmailBackend"
AUTHENTICATION_BACKENDS = ["django.contrib.auth.backends.ModelBackend"]
LDAP_AUTH_ENABLED = False
MIDDLEWARE = [*MIDDLEWARE, "analytics_lab.integrated.rv_v2_page_aliases"]
MIDDLEWARE.insert(0, "django.middleware.gzip.GZipMiddleware")
MAPS_REDIS_URL = config("MAPS_REDIS_URL", default="")
GEOAPIFY_API_KEY = os.environ.get("RV_V2_GEOAPIFY_API_KEY", "")
AD_SYNC_ENABLED = False
CACHES = {
    "default": {
        "BACKEND": "django.core.cache.backends.locmem.LocMemCache",
        "LOCATION": "rv-v2-isolated-cache",
    },
}
if MAPS_REDIS_URL:
    CACHES["geocoding"] = {
        "BACKEND": "django.core.cache.backends.redis.RedisCache",
        "LOCATION": MAPS_REDIS_URL,
        "TIMEOUT": 86400,
    }

for _directory in (STATIC_ROOT, MEDIA_ROOT, ANEXOS_ROOT, HELP_IMAGES_ROOT, LOG_DIR):
    _directory.mkdir(parents=True, exist_ok=True)

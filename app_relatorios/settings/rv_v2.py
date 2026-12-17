"""Isolated HTTPS-only settings for the authenticated RV-v2 homol instance."""

import os
from pathlib import Path

from django.core.exceptions import ImproperlyConfigured

from .prod import *  # noqa: F403


DEBUG = False
FORCE_SCRIPT_NAME = os.environ.get("FORCE_SCRIPT_NAME", "/rv-v2").rstrip("/") or "/rv-v2"
if not FORCE_SCRIPT_NAME.startswith("/"):
    raise ImproperlyConfigured("FORCE_SCRIPT_NAME must be an absolute URL path.")

ALLOWED_HOSTS = ["relatorios.control.local"]
CSRF_TRUSTED_ORIGINS = ["https://relatorios.control.local"]
STATIC_URL = f"{FORCE_SCRIPT_NAME}/static/"
LOGIN_URL = f"{FORCE_SCRIPT_NAME}/login/"
LOGIN_REDIRECT_URL = f"{FORCE_SCRIPT_NAME}/analytics-lab/#overview"
LOGOUT_REDIRECT_URL = LOGIN_URL
STATIC_ROOT = Path(os.environ.get("RV_V2_STATIC_ROOT", "/opt/rv-v2/staticfiles"))
MEDIA_URL = f"{FORCE_SCRIPT_NAME}/media/"
MEDIA_ROOT = Path(os.environ.get("RV_V2_MEDIA_ROOT", "/var/lib/rv-v2/media"))
ANEXOS_URL = f"{FORCE_SCRIPT_NAME}/anexos/"
ANEXOS_ROOT = Path(os.environ.get("RV_V2_ATTACHMENTS_ROOT", "/var/lib/rv-v2/attachments"))
HELP_IMAGES_ROOT = Path(os.environ.get("RV_V2_HELP_IMAGES_ROOT", "/var/lib/rv-v2/help-images"))
LOG_DIR = Path(os.environ.get("RV_V2_LOG_ROOT", "/var/log/rv-v2"))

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

AUTHENTICATION_BACKENDS = ["django.contrib.auth.backends.ModelBackend"]
LDAP_AUTH_ENABLED = False
PERMISSOES_CENTRAL_ENABLED = True
ERP_FULL_ACCESS_USERS = ["rv-v2.tester"]
EXTRA_ADMIN_USERS = []
CLIENTES_API_ENABLED = False
CLIENTES_API_AUTO_AUTH_ENABLED = False
EMAIL_BACKEND = "django.core.mail.backends.locmem.EmailBackend"
CACHES = {
    "default": {
        "BACKEND": "django.core.cache.backends.locmem.LocMemCache",
        "LOCATION": "rv-v2-isolated-cache",
    },
}

for _directory in (STATIC_ROOT, MEDIA_ROOT, ANEXOS_ROOT, HELP_IMAGES_ROOT, LOG_DIR):
    _directory.mkdir(parents=True, exist_ok=True)

"""Isolated local settings for automated tests. Never uses production services."""

import os
import tempfile
from pathlib import Path

from .base import *  # noqa: F403

DEBUG = False
SECRET_KEY = "erp-local-test-only"
ALLOWED_HOSTS = ["testserver", "localhost", "127.0.0.1"]
DATABASES = {
    "default": {
        "ENGINE": "django.db.backends.sqlite3",
        "NAME": os.path.join(tempfile.gettempdir(), "erp-integracao-tests.sqlite3"),
        "OPTIONS": {"timeout": 30},
    }
}
LDAP_AUTH_ENABLED = False
CLIENTES_API_ENABLED = False
CLIENTES_API_AUTO_AUTH_ENABLED = False
EMAIL_BACKEND = "django.core.mail.backends.locmem.EmailBackend"
ANEXOS_ROOT = Path(tempfile.gettempdir()) / "erp-integracao-tests" / "anexos"
HELP_IMAGES_ROOT = Path(tempfile.gettempdir()) / "erp-integracao-tests" / "help_images"
MIGRATION_MODULES = {"relatorios": None}

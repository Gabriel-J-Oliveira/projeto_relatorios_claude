"""Isolated PostgreSQL settings for CI migration and contract tests."""

import os
from pathlib import Path

from .base import *  # noqa: F403

SECRET_KEY = os.environ.get("SECRET_KEY", "di03-ci-only-not-for-deployment")
DEBUG = True
ALLOWED_HOSTS = ["testserver", "localhost", "127.0.0.1"]
ANEXOS_ROOT = Path(os.environ.get("ANEXOS_ROOT", "/tmp/controlsul-di03-anexos"))
ANEXOS_ROOT.mkdir(parents=True, exist_ok=True)
DATABASES = {
    "default": {
        "ENGINE": "django.db.backends.postgresql",
        "NAME": os.environ.get("PGDATABASE", "controlsul_test"),
        "USER": os.environ.get("PGUSER", "postgres"),
        "PASSWORD": os.environ.get("PGPASSWORD", "postgres"),
        "HOST": os.environ.get("PGHOST", "127.0.0.1"),
        "PORT": os.environ.get("PGPORT", "5432"),
        "CONN_MAX_AGE": 0,
    }
}
AUTHENTICATION_BACKENDS = ["django.contrib.auth.backends.ModelBackend"]
LDAP_AUTH_ENABLED = False
EMAIL_BACKEND = "django.core.mail.backends.locmem.EmailBackend"
LOG_FILES_ENABLED = False
PERMISSOES_CENTRAL_ENABLED = False
ERP_FULL_ACCESS_USERS = ["di03-tester"]
EXTRA_ADMIN_USERS = []

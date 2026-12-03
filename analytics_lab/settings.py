import os
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent
SECRET_KEY = os.environ.get("ANALYTICS_LAB_SECRET", "analytics-lab-local-development-only")
ALLOWED_HOSTS = os.environ.get("ANALYTICS_LAB_HOSTS", "localhost,127.0.0.1").split(",")
ROOT_URLCONF = "analytics_lab.urls"
WSGI_APPLICATION = "analytics_lab.wsgi.application"
DATABASES = {"default": {"ENGINE": "django.db.backends.dummy"}}
INSTALLED_APPS = []
MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "whitenoise.middleware.WhiteNoiseMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]
STATIC_URL = "/analytics-lab/lab-static/"
STATIC_ROOT = BASE_DIR / "assets" / "lab-static"
WHITENOISE_AUTOREFRESH = os.environ.get("ANALYTICS_LAB_DEV") == "1"
WHITENOISE_MAX_AGE = 0 if WHITENOISE_AUTOREFRESH else 600
WHITENOISE_ALLOW_ALL_ORIGINS = False
SECURE_REFERRER_POLICY = "same-origin"
SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")
LANGUAGE_CODE = "pt-br"

import logging
from urllib.parse import urlencode

from django.conf import settings
from django.contrib.auth.views import LoginView
from django.shortcuts import redirect
from django.urls import reverse
from django.utils.http import url_has_allowed_host_and_scheme
from django.views.csrf import csrf_failure as django_csrf_failure


logger = logging.getLogger("django.security.csrf")
LOGIN_REFRESH_MESSAGE = "A página de acesso foi atualizada por segurança. Tente entrar novamente."
_LOGIN_REFRESH_REASONS = (
    "CSRF token from POST",
    "CSRF cookie not set.",
)


class LoginViewSeguro(LoginView):
    template_name = "registration/login.html"
    redirect_authenticated_user = True

    def get_context_data(self, **kwargs):
        context = super().get_context_data(**kwargs)
        context["csrf_cookie_name"] = settings.CSRF_COOKIE_NAME
        context["csrf_refresh_message"] = (
            LOGIN_REFRESH_MESSAGE if self.request.GET.get("csrf_refresh") == "1" else ""
        )
        return context


def _next_seguro(request):
    destino = request.POST.get("next") or request.GET.get("next") or ""
    if destino and url_has_allowed_host_and_scheme(
        destino,
        allowed_hosts={request.get_host()},
        require_https=request.is_secure(),
    ):
        return destino
    return ""


def csrf_failure(request, reason=""):
    # Django logs every rejection before invoking this view. Keep a sanitized,
    # low-cardinality event here to measure only the login recovery flow.
    categoria = "token_post" if reason.startswith("CSRF token from POST") else (
        "cookie_ausente" if reason == "CSRF cookie not set." else "outra"
    )
    if request.path == reverse("login") and request.method == "POST" and any(
        reason.startswith(prefix) for prefix in _LOGIN_REFRESH_REASONS
    ):
        destino = _next_seguro(request)
        query = {"csrf_refresh": "1"}
        if destino:
            query["next"] = destino
        logger.info("csrf_login_recovery category=%s", categoria)
        return redirect(f"{reverse('login')}?{urlencode(query)}")

    return django_csrf_failure(request, reason=reason)

from django.http import HttpResponse
from django.urls import path
from django.views.decorators.http import require_safe

from .settings import BASE_DIR


@require_safe
def index(request):
    response = HttpResponse((BASE_DIR / "index.html").read_text(encoding="utf-8"))
    response["Cache-Control"] = "no-store"
    response["Content-Security-Policy"] = (
        "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; "
        "img-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'"
    )
    return response


urlpatterns = [path("analytics-lab/", index)]

"""Authenticated adapters for the RV-v2 administrative workspaces."""

from django.contrib.auth import get_user_model
from django.contrib.auth.decorators import login_required
from django.core.exceptions import PermissionDenied
from django.core.paginator import Paginator
from django.http import JsonResponse
from django.shortcuts import get_object_or_404
from django.views.decorators.cache import never_cache
from django.views.decorators.http import require_GET, require_http_methods

from relatorios import views
from relatorios.services.autorizacao_service import exigir_acesso_erp
from relatorios.services.help_center_service import contexto_central_ajuda, obter_artigo, obter_categoria


def _person(user):
    return {"id": user.pk, "name": user.get_full_name() or user.username}


@never_cache
@login_required
@exigir_acesso_erp
@require_http_methods(["GET", "POST"])
def users(request, pk=None):
    actor = request.user
    can_manage = views.usuario_pode_acessar_central_permissoes(actor)
    if pk is None and request.method == "GET":
        if not views.usuario_pode_acessar_diretorio_usuarios(actor) and not can_manage:
            raise PermissionDenied
        filters = request.GET.copy()
        if not can_manage:
            filters.pop("overrides", None)
        page = Paginator(views.queryset_usuarios_central(filters), 50).get_page(filters.get("page"))
        rows = [views.resumo_usuarios_linha(user) for user in page]
        return JsonResponse({
            "items": [{**_person(row["usuario"]), "group": ", ".join(row["grupos"]),
                       "active": row["usuario"].is_active, "origin": row["origem"],
                       **({"full": row["full_access"]} if can_manage else {})} for row in rows],
            "manage": can_manage, "page": page.number, "pages": page.paginator.num_pages,
            "count": page.paginator.count,
        })
    if not can_manage:
        raise PermissionDenied
    target = get_object_or_404(get_user_model().objects.prefetch_related("groups", "permissoes_overrides"), pk=pk)
    if request.method == "POST":
        action = request.POST.get("action")
        try:
            if action == "override":
                views.salvar_override_central(
                    administrador=actor, usuario_alvo=target,
                    codigo=request.POST.get("codigo", ""), estado=request.POST.get("estado", ""),
                )
                return JsonResponse({"ok": True})
            params = {
                "administrador": actor, "usuario_fonte": target, "destino_ids": request.POST.getlist("destinos"),
                "codigos": request.POST.getlist("codigos"), "modo": request.POST.get("modo", "overrides"),
            }
            if action == "apply":
                result = views.aplicar_replicacao_permissoes(token=request.POST.get("token"), **params)
                return JsonResponse({"ok": True, "count": result.total_alteracoes})
            if action == "preview":
                preview = views.preparar_preview_replicacao_permissoes(**params)
                return JsonResponse({
                    "token": preview.token, "count": preview.total_alteracoes, "errors": preview.erros,
                    "targets": [{**_person(row.usuario), "errors": row.erros, "changes": [
                        {"name": change.nome, "before": change.estado_anterior, "after": change.estado_novo}
                        for change in row.alteracoes
                    ]} for row in preview.destinos],
                })
        except views.PermissaoCentralError as exc:
            return JsonResponse({"error": str(exc)}, status=400)
        return JsonResponse({"error": "Operação inválida."}, status=400)
    context = views._contexto_usuario_permissoes(target, administrador=actor)
    return JsonResponse({
        "person": {**_person(target), "group": ", ".join(context["grupos_usuario"]),
                   "full": context["full_access_alvo"], "active": target.is_active},
        "groups": [{"label": group["label"], "code": group["codigo"], "items": [{
            "code": row.permissao.codigo, "title": row.permissao.nome, "override": row.override,
            "effective": row.estado_aplicado, "origin": row.origem, "readOnly": row.readonly,
        } for row in group["itens"]]} for group in context["permissoes_grupos"]],
        "history": [{"name": row["nome"], "date": row["historico"].criado_em,
                     "before": row["historico"].get_estado_anterior_display(),
                     "after": row["historico"].get_estado_novo_display()}
                    for row in context["historico_permissoes"]],
        "targets": [_person(row.usuario) for row in context["usuarios_replicacao"]],
        "replication": [{"code": item.codigo, "title": item.nome}
                        for group in context["permissoes_replicacao_grupos"] for item in group["itens"]],
    })


@never_cache
@login_required
@exigir_acesso_erp
@require_GET
def help_center(request, slug=None):
    def article(item):
        return {"slug": item.slug, "title": item.title, "summary": item.summary}

    term = request.GET.get("q", "").strip()
    if slug is not None:
        context = obter_artigo(request.user, slug)
        if context is None:
            return JsonResponse({"error": "Artigo não encontrado."}, status=404)
        return JsonResponse({"article": article(context["article"]), "html": context["html"],
                             "related": [article(item) for item in context["related"]]})
    category = request.GET.get("category")
    context = obter_categoria(request.user, category, term) if category else contexto_central_ajuda(request.user, term)
    if context is None:
        return JsonResponse({"error": "Categoria não encontrada."}, status=404)
    return JsonResponse({
        "categories": [{"slug": row["slug"], "title": row["title"], "count": row["count"]}
                       for row in context["categories"]],
        "items": [article(item) for item in context.get("articles", context.get("results", []))],
        "canEdit": context["can_edit_help"],
    })

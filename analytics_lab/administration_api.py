"""Authenticated adapters for the RV-v2 administrative workspaces."""

from django.conf import settings
from django.contrib.auth import get_user_model
from django.contrib.auth.decorators import login_required
from django.core.exceptions import PermissionDenied
from django.core.paginator import Paginator
from django.db import transaction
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
                             "related": [article(item) for item in context["related"]],
                             "canEdit": context["can_edit_help"]})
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


@never_cache
@login_required
@exigir_acesso_erp
@require_http_methods(["GET", "POST"])
@transaction.atomic
def help_editor(request, mode, slug):
    if not views.usuario_pode_editar_ajuda(request.user):
        raise PermissionDenied
    creating = mode == "create"
    if creating:
        category = get_object_or_404(views.CategoriaAjuda, slug=slug, ativo=True)
        article = views.ArtigoAjuda(categoria=category, conteudo="")
    else:
        context = obter_artigo(request.user, slug)
        if not context:
            return JsonResponse({"error": "Artigo não encontrado."}, status=404)
        article = views.ArtigoAjuda.objects.filter(slug=slug, ativo=True).first()
        if article is None and request.method == "POST":
            article = views.materializar_artigo_arquivo(slug, request.user)
        if article is None:
            category = get_object_or_404(views.CategoriaAjuda, slug=context["article"].category, ativo=True)
            source = context["article"]
            article = views.ArtigoAjuda(categoria=category, titulo=source.title, resumo=source.summary,
                                      conteudo=context["content"], formato=source.formato,
                                      importante=source.important, link_rapido=source.quick_link,
                                      tour_url=source.tour_url, ativo=True)
    initial = {"categoria": article.categoria_id}
    if not article.pk and not creating:
        initial.update(formato=article.formato, tags_texto=", ".join(source.tags), publico_para=source.profile)
    form = views.ArtigoAjudaForm(request.POST if request.method == "POST" else None, instance=article, initial=initial)
    if request.method == "POST":
        if not creating and request.POST.get("action") == "delete":
            response = views.ajuda_artigo_excluir_view(request, slug)
            return JsonResponse({"ok": True}) if response.status_code == 302 else response
        if not form.is_valid():
            return JsonResponse({"errors": form.errors.get_json_data()}, status=400)
        article = form.save(commit=False)
        article.conteudo = views.sanitizar_html(article.conteudo)
        article.atualizado_por = request.user
        if creating:
            article.criado_por = request.user
        article.save()
        form.save_m2m()
        return JsonResponse({"slug": article.slug})
    return JsonResponse({"fields": [
        {"name": field.name, "label": field.label, "value": field.value(), "required": field.field.required,
         "type": field.field.widget.__class__.__name__, "multiple": getattr(field.field.widget, "allow_multiple_selected", False),
         "choices": [{"value": str(value), "label": str(label)} for value, label in getattr(field.field, "choices", [])]}
        for field in form
    ], "uploadUrl": views.reverse("relatorios:ajuda_imagem_upload")})


@never_cache
@login_required
@exigir_acesso_erp
@require_http_methods(["GET", "POST"])
def maintenance(request, tab, pk=None):
    views._exigir_manutencao(request)
    filters = request.GET
    if tab == "policies":
        views._exigir_manutencao_politicas(request)
        policy = get_object_or_404(views.PoliticaValor.objects.prefetch_related("empresas_grupo"), pk=pk) if pk else None
        if request.method == "POST":
            if policy and request.POST.get("action") == "end":
                views.encerrar_politica(policy)
                return JsonResponse({"ok": True})
            form = views.PoliticaValorManutencaoForm(request.POST, instance=policy)
            if not form.is_valid():
                return JsonResponse({"errors": form.errors.get_json_data()}, status=400)
            return JsonResponse({"id": views.salvar_politica_manutencao(form).pk})
        if pk or filters.get("form"):
            duplicate = policy and filters.get("duplicate") == "1"
            form = views.PoliticaValorManutencaoForm(
                instance=None if duplicate else policy,
                initial=views.dados_iniciais_duplicacao(policy) if duplicate else None,
            )
            return JsonResponse({"fields": [
                {"name": bound.name, "label": bound.label, "value": bound.value(),
                 "required": bound.field.required, "type": getattr(bound.field.widget, "input_type", ""),
                 "choices": [{"value": v, "label": str(label)} for v, label in getattr(bound.field, "choices", [])]}
                for bound in form
            ]})
        page = Paginator(views.filtrar_politicas(filters), 50).get_page(filters.get("page"))
        return JsonResponse({"items": [
            {"id": row.politica.pk, "name": row.politica.descricao, "status": row.status.label,
             "detail": row.escopo_label, "value": row.valor_label, "location": row.localidade_label}
            for row in views.preparar_linhas_politicas(page.object_list)
        ], "page": page.number, "pages": page.paginator.num_pages})
    if tab == "emails":
        views._exigir_manutencao_emails(request)
        if settings.EMAIL_BACKEND != "django.core.mail.backends.locmem.EmailBackend":
            raise PermissionDenied
        if request.method == "POST":
            return _maintenance_email(request)
        return JsonResponse({"items": [
            {"id": email.pk, "name": email.assunto, "status": email.get_status_display(),
             "detail": ", ".join(email.destinatarios or []), "date": email.criado_em,
             "retry": email.status in {views.StatusEmailLog.PENDENTE, views.StatusEmailLog.FALHA}}
            for email in views.filtrar_emails(filters)[:100]
        ]})
    if tab == "logs" and request.method == "GET":
        logs = views.buscar_logs(data_inicio=filters.get("from"), data_fim=filters.get("until"),
                                 nivel=filters.get("status"), termo=filters.get("q"))
        return JsonResponse({"items": [
            {"name": row["mensagem"], "status": row["nivel"], "detail": row["logger"], "date": row["data_hora"]}
            for row in logs["linhas"]
        ], "policies": views.usuario_pode_gerenciar_politicas_manutencao(request.user),
           "emails": views.usuario_pode_gerenciar_emails_manutencao(request.user)})
    return JsonResponse({"error": "Operação inválida."}, status=400)


def _maintenance_email(request):
    from django.core.exceptions import ValidationError
    from django.core.validators import validate_email
    from relatorios.services.manutencao_service import reenviar_email_log

    if request.POST.get("action") == "test":
        address = request.POST.get("recipient", "")
        try:
            validate_email(address)
            views.enviar_email_teste(address, usuario=request.user)
        except (ValidationError, ValueError):
            return JsonResponse({"error": "Destinatário inválido."}, status=400)
        return JsonResponse({"ok": True})
    ids = request.POST.getlist("ids")
    if not 1 <= len(ids) <= 20 or not all(value.isdecimal() and len(value) <= 18 for value in ids):
        return JsonResponse({"error": "Selecione de 1 a 20 mensagens."}, status=400)
    emails = views.EmailLog.objects.filter(pk__in=ids, status__in=(views.StatusEmailLog.PENDENTE, views.StatusEmailLog.FALHA))
    sent, failed = 0, 0
    for email in emails:
        try:
            reenviar_email_log(email, usuario=request.user)
            sent += 1
        except (ValueError, OSError):
            failed += 1
    return JsonResponse({"sent": sent, "failed": failed})

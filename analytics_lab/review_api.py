"""RV-v2 workflow and authorized read model, backed by ERP services."""

from django.contrib.auth.decorators import login_required
from django.core.exceptions import PermissionDenied
from django.http import JsonResponse
from django.shortcuts import get_object_or_404
from django.urls import reverse
from django.views.decorators.cache import never_cache
from django.views.decorators.http import require_http_methods

from relatorios import views
from relatorios.models import StatusRelatorio
from relatorios.services.autorizacao_service import exigir_acesso_erp
from relatorios.services.financeiro_detail_service import carregar_relatorio_financeiro, montar_payload_financeiro
from relatorios.services.reabertura_relatorio_service import ReabrirRelatorioError, reabrir_relatorio_finalizado
from .travel_reports import _expensed_files, reports_for, serialize_report


@never_cache
@login_required
@exigir_acesso_erp
@require_http_methods(["GET", "POST"])
def review(request, pk):
    user = request.user
    report = get_object_or_404(reports_for(user), pk=pk)
    if not views.usuario_pode_ver_dados_financeiros_relatorio(user, report):
        raise PermissionDenied
    actions = {
        "approve": views.usuario_pode_aprovar_relatorio(user, report),
        "reject": views.usuario_pode_rejeitar_relatorio(user, report),
        "adjust": views.usuario_pode_devolver_relatorio_ajuste(user, report),
        "reopen": views.usuario_pode_reabrir_relatorio(user, report),
        "values": views.usuario_pode_alterar_valores_financeiros(user, report),
        "items": views.usuario_pode_alterar_itens_financeiros(user, report),
        "allocate": views.usuario_pode_alterar_rateios_financeiros(user, report),
    }
    if request.method == "POST":
        action = request.POST.get("action")
        if action not in {"approve", "reject", "adjust", "reopen"} or not actions[action]:
            raise PermissionDenied
        reason = request.POST.get("reason", "").strip()
        try:
            if action == "approve":
                report = views.aprovar_relatorio(pk, user, {})
            elif action == "reject":
                report = views.rejeitar_relatorio(pk, user, reason)
            elif action == "adjust":
                report = views.solicitar_ajuste(pk, user, reason)
            else:
                report = reabrir_relatorio_finalizado(pk, user)
        except (views.WorkflowError, views.RateioError, ReabrirRelatorioError) as exc:
            return JsonResponse({"error": str(exc)}, status=400)
        return JsonResponse({"status": report.get_status_display()})
    if report.status not in {StatusRelatorio.CONFERENCIA, StatusRelatorio.AJUSTE}:
        return JsonResponse({"error": "O relatório não está em conferência."}, status=409)
    report = carregar_relatorio_financeiro(pk)
    finance = montar_payload_financeiro(report)
    expenses = {item.pk: item for item in report.despesas.all()}
    routes = {item.pk: item for item in report.trechos.all()}
    record = serialize_report(report, user)
    record["purpose"] = report.motivo
    for item in finance["despesas"]:
        expense = expenses[item["id"]]
        item.update(date=expense.data, category=expense.get_tipo_display(), description=expense.descricao,
                    payer=expense.get_quem_pagou_display(), document=expense.numero_documento_comprovante,
                    reason=expense.motivo_rejeicao, observation=expense.observacoes,
                    decision=expense.valor_aprovado, files=_expensed_files(expense))
    for item in finance["trechos"]:
        route = routes[item["id"]]
        item.update(date=route.data, origin=route.origem, destination=route.destino, km=route.km,
                    rate=route.valor_km_control_sul, reason=route.motivo_rejeicao, observation=route.observacao)
    return JsonResponse({
        "record": record, "finance": finance, "actions": actions,
        "map": views._mapa_trechos_relatorio(report),
        "history": [{"date": row.data_hora.date(), "time": row.data_hora.strftime("%H:%M"),
                     "author": (row.usuario.get_full_name() or row.usuario.username) if row.usuario else "",
                     "title": row.acao, "description": row.descricao}
                    for row in report.historicos.select_related("usuario").order_by("-data_hora")],
        "urls": {"values": reverse("relatorios:relatorio_valores_financeiros", args=[pk])},
    })

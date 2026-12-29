import logging
from datetime import date
from decimal import Decimal, InvalidOperation
from urllib.parse import urljoin

from django.conf import settings
from django.core.exceptions import ValidationError
from django.core.mail import EmailMultiAlternatives
from django.core.validators import validate_email
from django.template.exceptions import TemplateDoesNotExist
from django.template.loader import render_to_string
from django.urls import reverse
from django.utils.html import strip_tags
from django.utils import timezone

from relatorios.models import EmailLog, StatusEmailLog, TipoEventoHistorico
from relatorios.services.historico_service import registrar_evento
from relatorios.services.pdf_cliente_service import gerar_zip_pdfs_clientes
from relatorios.services.pdf_interno_service import montar_contexto_pdf_interno


logger = logging.getLogger(__name__)


class EmailNotificacaoError(Exception):
    def __init__(self, message, *, delivery_uncertain=False):
        super().__init__(message)
        self.delivery_uncertain = delivery_uncertain


def _parse_snapshot_date(value):
    if not value:
        return None
    try:
        return date.fromisoformat(str(value)[:10])
    except ValueError:
        return None


def _email_valido(email):
    email = (email or "").strip()
    if not email:
        return ""
    try:
        validate_email(email)
    except ValidationError:
        return ""
    return email.lower()


def _unicos(emails):
    resultado = []
    vistos = set()
    for email in emails:
        normalizado = _email_valido(email)
        if normalizado and normalizado not in vistos:
            vistos.add(normalizado)
            resultado.append(normalizado)
    return resultado


def _formatar_moeda(valor):
    try:
        valor = Decimal(str(valor or "0"))
    except (InvalidOperation, TypeError, ValueError) as exc:
        raise EmailNotificacaoError("Valor financeiro invalido no snapshot da notificacao.") from exc
    return f"R$ {valor:,.2f}".replace(",", "X").replace(".", ",").replace("X", ".")


def _formatar_data(data):
    return data.strftime("%d/%m/%Y") if data else "Não informado"


def _clientes_texto(relatorio):
    clientes = [cliente.nome for cliente in relatorio.clientes_exibicao()]
    if not clientes and relatorio.cliente:
        clientes = [relatorio.cliente.nome]
    return ", ".join(clientes) or "Não informado"


def _tecnicos_texto(relatorio):
    tecnicos = [tecnico.nome for tecnico in relatorio.tecnicos_exibicao()]
    if not tecnicos and relatorio.tecnico_responsavel:
        tecnicos = [relatorio.tecnico_responsavel.nome]
    return ", ".join(tecnicos) or "Não informado"


def _link_relatorio(relatorio):
    caminho = reverse("relatorios:relatorio_consulta", kwargs={"pk": relatorio.pk})
    base_url = (
        getattr(settings, "SITE_URL", "")
        or getattr(settings, "APP_BASE_URL", "")
        or ""
    ).strip()
    if not base_url:
        return caminho
    return urljoin(base_url.rstrip("/") + "/", caminho.lstrip("/"))


def get_destinatarios_financeiro():
    return get_financeiro_recipients()


def get_financeiro_recipients():
    return _unicos([getattr(settings, "FINANCEIRO_EMAIL", "financeiro@controlsul.com.br")])


def get_destinatarios_tecnicos(relatorio):
    emails = []
    for tecnico in relatorio.tecnicos_exibicao():
        if getattr(tecnico, "ativo", True):
            emails.append(tecnico.email)
    if relatorio.criado_por and relatorio.criado_por.is_active:
        emails.append(relatorio.criado_por.email)
    return _unicos(emails)


def get_destinatarios_internos_finalizacao(relatorio):
    return _unicos(
        get_destinatarios_financeiro()
        + get_destinatarios_tecnicos(relatorio)
        + list(getattr(settings, "EMAIL_DESTINATARIOS_FINALIZACAO_EXTRA", []) or [])
    )


def _registrar_email(relatorio, tipo_email, destinatarios, anexos=None, erro=None):
    if not relatorio:
        return None
    sucesso = erro is None
    tipo_evento = (
        TipoEventoHistorico.EMAIL_ENVIADO
        if sucesso
        else TipoEventoHistorico.EMAIL_FALHA
    )
    descricao = (
        f"Email interno enviado ({tipo_email}) para {len(destinatarios)} destinatário(s)."
        if sucesso
        else f"Falha no envio de email interno ({tipo_email}): {erro}"
    )
    return registrar_evento(
        relatorio,
        None,
        tipo_evento,
        descricao,
        {
            "tipo_email": tipo_email,
            "destinatarios": list(destinatarios),
            "anexos": list(anexos or []),
            "erro": str(erro or ""),
        },
    )


def _meta_anexos(anexos):
    metadados = []
    for nome, conteudo, mimetype in anexos:
        try:
            tamanho = len(conteudo)
        except TypeError:
            tamanho = None
        metadados.append(
            {
                "nome": str(nome or "anexo"),
                "tamanho_bytes": tamanho,
                "mime_type": str(mimetype or ""),
            }
        )
    return metadados


def registrar_email_log_pendente(assunto, corpo, destinatarios, *, relatorio=None, tipo_email="notificacao"):
    try:
        return EmailLog.objects.create(
            tipo=tipo_email,
            relatorio=relatorio,
            destinatarios=list(destinatarios or []),
            assunto=str(assunto or "")[:255],
            corpo=corpo or "",
            status=StatusEmailLog.PENDENTE,
        )
    except Exception:
        logger.exception(
            "Falha ao registrar EmailLog pendente tipo=%s relatorio=%s.",
            tipo_email,
            getattr(relatorio, "pk", None),
        )
        return None


def atualizar_email_log(email_log, *, status, erro=""):
    if not email_log:
        return
    try:
        email_log.status = status
        email_log.tentativas = (email_log.tentativas or 0) + 1
        email_log.ultimo_erro = str(erro or "")[:4000]
        if status == StatusEmailLog.ENVIADO:
            email_log.enviado_em = timezone.now()
        email_log.save(
            update_fields=[
                "status",
                "tentativas",
                "ultimo_erro",
                "enviado_em",
                "atualizado_em",
            ]
        )
    except Exception:
        logger.exception("Falha ao atualizar EmailLog id=%s.", getattr(email_log, "pk", None))


def enviar_email_base(
    assunto,
    corpo,
    destinatarios,
    *,
    relatorio=None,
    tipo_email="notificacao",
    anexos=None,
    html_corpo=None,
    headers=None,
):
    destinatarios = _unicos(destinatarios)
    anexos = list(anexos or [])
    nomes_anexos = [anexo[0] for anexo in anexos]
    anexos_meta = _meta_anexos(anexos)
    email_log = registrar_email_log_pendente(
        assunto,
        corpo,
        destinatarios,
        relatorio=relatorio,
        tipo_email=tipo_email,
    )

    if not destinatarios:
        erro = "Nenhum destinatário interno válido encontrado."
        logger.warning(
            "Email interno %s do relatorio %s sem destinatarios validos.",
            tipo_email,
            getattr(relatorio, "pk", None),
        )
        atualizar_email_log(email_log, status=StatusEmailLog.FALHA, erro=erro)
        _registrar_email(relatorio, tipo_email, destinatarios, nomes_anexos, erro=erro)
        raise EmailNotificacaoError(erro)

    transport_attempted = False
    try:
        logger.info(
            "email_envio_inicio tipo=%s relatorio=%s destinatarios=%s assunto=%s anexos=%s",
            tipo_email,
            getattr(relatorio, "pk", None),
            destinatarios,
            assunto,
            anexos_meta,
        )
        email = EmailMultiAlternatives(
            subject=assunto,
            body=corpo,
            from_email=getattr(settings, "DEFAULT_FROM_EMAIL", None),
            to=destinatarios,
            headers=headers or {},
        )
        if html_corpo:
            email.attach_alternative(html_corpo, "text/html")
        for nome, conteudo, mimetype in anexos:
            email.attach(nome, conteudo, mimetype)
        transport_attempted = True
        enviados = email.send(fail_silently=False)
    except Exception as exc:
        logger.exception(
            "email_envio_falha tipo=%s relatorio=%s destinatarios=%s assunto=%s anexos=%s erro=%s",
            tipo_email,
            getattr(relatorio, "pk", None),
            destinatarios,
            assunto,
            anexos_meta,
            exc,
        )
        atualizar_email_log(email_log, status=StatusEmailLog.FALHA, erro=exc)
        _registrar_email(relatorio, tipo_email, destinatarios, nomes_anexos, erro=exc)
        raise EmailNotificacaoError(
            str(exc),
            delivery_uncertain=transport_attempted,
        ) from exc

    logger.info(
        "email_envio_sucesso tipo=%s relatorio=%s destinatarios=%s assunto=%s anexos=%s enviados=%s",
        tipo_email,
        getattr(relatorio, "pk", None),
        destinatarios,
        assunto,
        anexos_meta,
        enviados,
    )
    atualizar_email_log(email_log, status=StatusEmailLog.ENVIADO)
    _registrar_email(relatorio, tipo_email, destinatarios, nomes_anexos)
    return enviados


def _limpar_assunto_email(valor):
    return " ".join(str(valor or "").replace("\r", " ").replace("\n", " ").split())


def enviar_report_suporte(usuario, tipo, assunto, descricao, pagina_atual="", request=None):
    tipo_label = {"problema": "Problema", "sugestao": "Sugestão"}.get(tipo, tipo)
    assunto_limpo = _limpar_assunto_email(assunto)[:150]
    user_agent = request.META.get("HTTP_USER_AGENT", "")[:500] if request else ""
    ip = ""
    if request:
        forwarded = request.META.get("HTTP_X_FORWARDED_FOR", "")
        ip = (forwarded.split(",")[0] if forwarded else request.META.get("REMOTE_ADDR", ""))[:80]

    corpo = "\n".join(
        [
            "Olá.",
            "",
            "Um usuário enviou um reporte pelo sistema de reembolsos.",
            "",
            f"Tipo: {tipo_label}",
            f"Assunto: {assunto_limpo}",
            f"Usuário: {(usuario.get_full_name() or usuario.username) if usuario else 'Não informado'}",
            f"Username: {getattr(usuario, 'username', '')}",
            f"E-mail: {getattr(usuario, 'email', '') or 'Não informado'}",
            f"User ID: {getattr(usuario, 'pk', '')}",
            f"Página: {pagina_atual or 'Não informada'}",
            f"Data/hora: {timezone.localtime(timezone.now()).strftime('%d/%m/%Y %H:%M:%S')}",
            "",
            "Descrição:",
            str(descricao or "").strip(),
            "",
            "Informações técnicas:",
            f"Path: {request.path if request else ''}",
            f"IP: {ip}",
            f"User agent: {user_agent}",
            "",
            "Mensagem automática do sistema de relatórios.",
        ]
    )
    logger.info(
        "Enviando report de suporte tipo=%s usuario=%s assunto=%s pagina=%s",
        tipo,
        getattr(usuario, "pk", None),
        assunto_limpo,
        pagina_atual,
    )
    enviados = enviar_email_base(
        f"[Sistema de Reembolso] [{tipo_label}] {assunto_limpo}",
        corpo,
        ["infrati@controlsul.com.br"],
        tipo_email="suporte_report",
    )
    logger.info(
        "Report de suporte enviado tipo=%s usuario=%s assunto=%s",
        tipo,
        getattr(usuario, "pk", None),
        assunto_limpo,
    )
    return enviados


def _corpo_base(relatorio, mensagem):
    return "\n".join(
        [
            "Olá.",
            "",
            mensagem,
            "",
            f"Relatório: #{relatorio.identificador}",
            f"Cliente(s): {_clientes_texto(relatorio)}",
            f"Técnico(s): {_tecnicos_texto(relatorio)}",
            f"Período: {_formatar_data(relatorio.data_inicio)} a {_formatar_data(relatorio.data_fim)}",
            f"Status: {relatorio.get_status_display()}",
            "",
            f"Abrir relatório: {_link_relatorio(relatorio)}",
            "",
            "Mensagem automática do sistema de relatórios.",
        ]
    )


def _resumo_relatorio_linhas(relatorio, *, incluir_aprovado=False):
    linhas = [
        {"label": "Nº do relatório", "value": f"#{relatorio.identificador}"},
        {"label": "Técnico responsável", "value": _tecnicos_texto(relatorio)},
        {"label": "Período", "value": f"{_formatar_data(relatorio.data_inicio)} a {_formatar_data(relatorio.data_fim)}"},
        {"label": "Cliente(s)", "value": _clientes_texto(relatorio)},
        {"label": "Tipo de reembolso", "value": getattr(relatorio, "get_tipo_reembolso_display", lambda: "Não informado")()},
        {"label": "Status", "value": relatorio.get_status_display()},
        {"label": "Valor solicitado", "value": _formatar_moeda(getattr(relatorio, "total_solicitado", 0))},
    ]
    if incluir_aprovado:
        linhas.append({"label": "Valor aprovado", "value": _formatar_moeda(getattr(relatorio, "total_aprovado", 0))})
    linhas.append({"label": "Data/hora", "value": timezone.localtime(timezone.now()).strftime("%d/%m/%Y %H:%M")})
    return linhas


def _contexto_email_relatorio(
    relatorio,
    *,
    titulo,
    mensagem,
    status_label,
    status_cor,
    status_bg,
    action_label,
    motivo="",
    incluir_aprovado=False,
    anexos_linhas=None,
):
    return {
        "email_title": titulo,
        "preheader": mensagem,
        "titulo": titulo,
        "mensagem": mensagem,
        "status_label": status_label,
        "status_cor": status_cor,
        "status_bg": status_bg,
        "resumo_linhas": _resumo_relatorio_linhas(relatorio, incluir_aprovado=incluir_aprovado),
        "action_url": _link_relatorio(relatorio),
        "action_label": action_label,
        "motivo": motivo,
        "anexos_linhas": list(anexos_linhas or []),
        "ano_atual": timezone.localtime(timezone.now()).year,
    }


def render_email_template(template_name, context, text_template_name=None):
    html_template = template_name if template_name.endswith(".html") else f"{template_name}.html"
    html = render_to_string(html_template, context)
    text = ""
    if text_template_name:
        try:
            text = render_to_string(text_template_name, context)
        except TemplateDoesNotExist:
            text = ""
    if not text:
        candidato = html_template.replace("emails/", "emails/text/").replace(".html", ".txt")
        try:
            text = render_to_string(candidato, context)
        except TemplateDoesNotExist:
            text = strip_tags(html)
    return text.strip(), html


def send_templated_email(
    subject,
    to,
    template_html,
    template_text,
    context,
    *,
    attachments=None,
    relatorio=None,
    tipo_email="notificacao",
    headers=None,
):
    corpo_texto, corpo_html = render_email_template(template_html, context, template_text)
    logger.info(
        "email_template_renderizado tipo=%s relatorio=%s template=%s destinatarios=%s assunto=%s",
        tipo_email,
        getattr(relatorio, "pk", None),
        template_html,
        _unicos(to),
        subject,
    )
    return enviar_email_base(
        subject,
        corpo_texto,
        to,
        relatorio=relatorio,
        tipo_email=tipo_email,
        anexos=attachments,
        html_corpo=corpo_html,
        headers=headers,
    )


def notificar_relatorio_enviado(relatorio):
    return enviar_email_base(
        f"Relatório enviado para conferência — #{relatorio.identificador}",
        _corpo_base(relatorio, "Um relatório foi enviado para conferência financeira."),
        get_destinatarios_financeiro(),
        relatorio=relatorio,
        tipo_email="relatorio_enviado",
    )


def notificar_relatorio_reenviado(relatorio):
    return enviar_email_base(
        f"Relatório reenviado para conferência — #{relatorio.identificador}",
        _corpo_base(relatorio, "Um relatório em ajuste foi reenviado para conferência financeira."),
        get_destinatarios_financeiro(),
        relatorio=relatorio,
        tipo_email="relatorio_reenviado",
    )


def reenviar_relatorio_financeiro_manual(relatorio):
    return enviar_email_base(
        f"Reenvio financeiro manual - relatorio #{relatorio.identificador}",
        _corpo_base(
            relatorio,
            "Reenvio manual para a caixa central do financeiro. Verifique este relatorio conforme o fluxo operacional.",
        ),
        get_financeiro_recipients(),
        relatorio=relatorio,
        tipo_email="reenvio_financeiro_manual",
    )


def notificar_ajuste_solicitado(relatorio):
    motivo = (relatorio.motivo_rejeicao or "").strip()
    corpo = _corpo_base(
        relatorio,
        "O financeiro solicitou ajustes neste relatório."
        + (f"\n\nJustificativa: {motivo}" if motivo else ""),
    )
    return enviar_email_base(
        f"Ajuste solicitado no relatório — #{relatorio.identificador}",
        corpo,
        get_destinatarios_tecnicos(relatorio),
        relatorio=relatorio,
        tipo_email="ajuste_solicitado",
    )


def notificar_relatorio_rejeitado(relatorio):
    motivo = (relatorio.motivo_rejeicao or "").strip()
    corpo = _corpo_base(
        relatorio,
        "O relatório foi rejeitado definitivamente."
        + (f"\n\nJustificativa: {motivo}" if motivo else ""),
    )
    return enviar_email_base(
        f"Relatório rejeitado — #{relatorio.identificador}",
        corpo,
        get_destinatarios_tecnicos(relatorio),
        relatorio=relatorio,
        tipo_email="relatorio_rejeitado",
    )


def _gerar_pdf_interno(relatorio, snapshot_payload=None):
    logger.info("Gerando PDF interno para envio por email do relatorio %s.", relatorio.pk)
    try:
        from weasyprint import CSS, HTML
    except Exception as exc:
        logger.exception("WeasyPrint indisponivel ao gerar PDF interno do relatorio %s.", relatorio.pk)
        raise EmailNotificacaoError("WeasyPrint indisponível para gerar PDF interno.") from exc

    emitido_em = timezone.localtime(timezone.now())
    contexto = montar_contexto_pdf_interno(
        relatorio,
        emitido_em,
        usuario_gerador=None,
        avisos_financeiro=[],
        snapshot_payload=snapshot_payload,
    )
    html = render_to_string(
        "relatorios/pdf/interno.html",
        {
            "pdf": contexto,
            "empresa": "CONTROLSUL GESTÃO EMPRESARIAL",
            "emitido_em": emitido_em,
            "usuario_gerador": None,
        },
    )
    css_path = settings.BASE_DIR / "static" / "css" / "pdf-relatorio.css"
    base_url = getattr(settings, "APP_BASE_URL", "") or str(settings.BASE_DIR)
    return HTML(string=html, encoding="utf-8", base_url=base_url).write_pdf(
        stylesheets=[CSS(filename=str(css_path))]
    )


def enviar_documentos_relatorio_finalizado(relatorio):
    logger.info("Gerando anexos de finalizacao do relatorio %s.", relatorio.pk)
    pdf_interno = _gerar_pdf_interno(relatorio)
    zip_clientes, gerados, ignorados = gerar_zip_pdfs_clientes(relatorio)
    anexos = [
        (
            f"relatorio-interno-{relatorio.numero}.pdf",
            pdf_interno,
            "application/pdf",
        ),
        (
            f"relatorio-{relatorio.numero}-clientes.zip",
            zip_clientes,
            "application/zip",
        ),
    ]

    corpo = "\n".join(
        [
            "Olá.",
            "",
            "O relatório foi finalizado e os documentos oficiais foram gerados.",
            "",
            f"Relatório: #{relatorio.identificador}",
            f"Cliente(s): {_clientes_texto(relatorio)}",
            f"Técnico responsável: {relatorio.tecnico_principal_exibicao() or 'Não informado'}",
            f"Período: {_formatar_data(relatorio.data_inicio)} a {_formatar_data(relatorio.data_fim)}",
            "Status final: Aprovado",
            f"Total aprovado: {_formatar_moeda(relatorio.total_aprovado)}",
            "",
            "Arquivos anexados:",
            "- Relatório financeiro interno",
            "- Pacote ZIP com os PDFs individuais dos clientes",
            "",
            f"Abrir relatório: {_link_relatorio(relatorio)}",
            "",
            "Mensagem automática do sistema de relatórios.",
        ]
    )
    enviados = enviar_email_base(
        "Relatório finalizado — documentos gerados",
        corpo,
        get_destinatarios_internos_finalizacao(relatorio),
        relatorio=relatorio,
        tipo_email="relatorio_finalizado_documentos",
        anexos=anexos,
    )
    if ignorados:
        logger.info(
            "PDFs de clientes ignorados no email do relatorio %s: %s",
            relatorio.pk,
            ignorados,
        )
    logger.info(
        "Email de finalizacao do relatorio %s anexou %s PDF(s) de cliente no ZIP.",
        relatorio.pk,
        len(gerados),
    )
    return enviados


def notificar_relatorio_aprovado(relatorio):
    return enviar_documentos_relatorio_finalizado(relatorio)


def notificar_relatorio_aprovado_snapshot(
    relatorio, payload, pdf_interno, zip_clientes, idempotency_key, snapshot_version
):
    """Send the approval documents and summary frozen for one finalization."""
    dados = payload.get("relatorio") or {}
    totais = payload.get("totais") or {}
    clientes = [item.get("nome") for item in payload.get("clientes") or [] if item.get("nome")]
    tecnicos = [item for item in payload.get("tecnicos") or [] if item.get("nome")]
    periodo = " a ".join(
        _formatar_data(_parse_snapshot_date(dados.get(campo)))
        for campo in ("data_inicio", "data_fim")
    )
    report = {
        "Nº do relatório": f"#{dados.get('identificador') or dados.get('numero') or relatorio.identificador}",
        "Técnico responsável": ", ".join(tecnico["nome"] for tecnico in tecnicos) or "Não informado",
        "Período": periodo,
        "Cliente(s)": ", ".join(clientes) or "Não informado",
        "Tipo de reembolso": dados.get("tipo_reembolso_label") or "Não informado",
        "Status": "Aprovado",
        "Valor solicitado": _formatar_moeda(totais.get("total_solicitado") or 0),
        "Valor aprovado": _formatar_moeda(totais.get("total_aprovado") or 0),
        "Data/hora": _formatar_data(timezone.localtime(timezone.now())),
    }
    contexto = {
        "email_title": "Relatório aprovado",
        "preheader": "O relatório foi aprovado e os documentos oficiais foram gerados.",
        "titulo": "Relatório aprovado",
        "mensagem": "O relatório foi aprovado e os documentos oficiais desta revisão foram gerados.",
        "status_label": "Aprovado",
        "status_cor": "#17663a",
        "status_bg": "#e7f7ee",
        "resumo_linhas": [{"label": label, "value": value} for label, value in report.items()],
        "action_url": _link_relatorio(relatorio),
        "action_label": "Consultar relatório",
        "motivo": "",
        "anexos_linhas": ["Relatório financeiro interno", "Pacote ZIP com PDFs individuais dos clientes"],
        "ano_atual": timezone.localtime(timezone.now()).year,
    }
    destinatarios = get_financeiro_recipients()
    destinatarios += [tecnico.get("email") for tecnico in tecnicos]
    destinatarios += [(dados.get("criado_por") or {}).get("email")]
    destinatarios += list(getattr(settings, "EMAIL_DESTINATARIOS_FINALIZACAO_EXTRA", []) or [])
    return send_templated_email(
        f"Relatório finalizado — documentos gerados #{dados.get('identificador') or relatorio.identificador}",
        _unicos(destinatarios),
        "emails/relatorio_finalizado_financeiro.html",
        "emails/text/relatorio_aprovado_tecnico.txt",
        contexto,
        relatorio=relatorio,
        tipo_email=f"relatorio_finalizado_v{snapshot_version}",
        attachments=[
            (f"relatorio-interno-{dados.get('numero') or relatorio.numero}.pdf", pdf_interno, "application/pdf"),
            (f"relatorio-{dados.get('numero') or relatorio.numero}-clientes.zip", zip_clientes, "application/zip"),
        ],
        headers={"Message-ID": f"<rv-v2-finalizacao-{idempotency_key}@controlsul.local>"},
    )


def enviar_report_suporte(usuario, tipo, assunto, descricao, pagina_atual="", request=None):
    tipo_label = {"problema": "Problema", "sugestao": "Sugestão"}.get(tipo, tipo)
    assunto_limpo = _limpar_assunto_email(assunto)[:150]
    user_agent = request.META.get("HTTP_USER_AGENT", "")[:500] if request else ""
    ip = ""
    if request:
        forwarded = request.META.get("HTTP_X_FORWARDED_FOR", "")
        ip = (forwarded.split(",")[0] if forwarded else request.META.get("REMOTE_ADDR", ""))[:80]
    usuario_nome = (usuario.get_full_name() or usuario.username) if usuario else "Não informado"
    agora = timezone.localtime(timezone.now()).strftime("%d/%m/%Y %H:%M:%S")
    contexto = {
        "email_title": f"Reporte de suporte - {tipo_label}",
        "preheader": "Um usuário enviou um reporte pelo sistema.",
        "titulo": f"Reporte de suporte - {tipo_label}",
        "mensagem": "Um usuário enviou um problema ou sugestão pelo sistema de relatórios.",
        "status_label": tipo_label,
        "status_cor": "#1f5fbf",
        "status_bg": "#e8f0ff",
        "action_url": pagina_atual or "",
        "action_label": "Abrir página informada",
        "motivo": str(descricao or "").strip(),
        "ano_atual": timezone.localtime(timezone.now()).year,
        "resumo_linhas": [
            {"label": "Tipo", "value": tipo_label},
            {"label": "Assunto", "value": assunto_limpo},
            {"label": "Usuário", "value": usuario_nome},
            {"label": "Username", "value": getattr(usuario, "username", "") or "Não informado"},
            {"label": "E-mail", "value": getattr(usuario, "email", "") or "Não informado"},
            {"label": "User ID", "value": getattr(usuario, "pk", "") or "Não informado"},
            {"label": "Página", "value": pagina_atual or "Não informada"},
            {"label": "Data/hora", "value": agora},
            {"label": "Path", "value": request.path if request else "Não informado"},
            {"label": "IP", "value": ip or "Não informado"},
            {"label": "User agent", "value": user_agent or "Não informado"},
        ],
    }
    logger.info(
        "Enviando report de suporte tipo=%s usuario=%s assunto=%s pagina=%s",
        tipo,
        getattr(usuario, "pk", None),
        assunto_limpo,
        pagina_atual,
    )
    enviados = send_templated_email(
        f"[Sistema de Reembolso] [{tipo_label}] {assunto_limpo}",
        ["infrati@controlsul.com.br"],
        "emails/teste_email.html",
        None,
        contexto,
        tipo_email="suporte_report",
    )
    logger.info(
        "Report de suporte enviado tipo=%s usuario=%s assunto=%s",
        tipo,
        getattr(usuario, "pk", None),
        assunto_limpo,
    )
    return enviados


# Versoes HTML finais. Mantidas ao fim do modulo para substituir os envios
# legados sem alterar regras de destinatario ou workflow.
def notificar_relatorio_enviado(relatorio):
    contexto = _contexto_email_relatorio(
        relatorio,
        titulo="Novo relatório enviado para conferência",
        mensagem="Há um relatório aguardando análise financeira.",
        status_label="Conferência pendente",
        status_cor="#1f5fbf",
        status_bg="#e8f0ff",
        action_label="Abrir conferência",
    )
    return send_templated_email(
        f"Relatório enviado para conferência — #{relatorio.identificador}",
        get_destinatarios_financeiro(),
        "emails/relatorio_enviado_financeiro.html",
        "emails/text/relatorio_enviado_financeiro.txt",
        contexto,
        relatorio=relatorio,
        tipo_email="relatorio_enviado",
    )


def notificar_relatorio_reenviado(relatorio):
    contexto = _contexto_email_relatorio(
        relatorio,
        titulo="Relatório reenviado para conferência",
        mensagem="Um relatório em ajuste foi reenviado para análise financeira.",
        status_label="Conferência pendente",
        status_cor="#1f5fbf",
        status_bg="#e8f0ff",
        action_label="Abrir conferência",
    )
    return send_templated_email(
        f"Relatório reenviado para conferência — #{relatorio.identificador}",
        get_destinatarios_financeiro(),
        "emails/relatorio_enviado_financeiro.html",
        "emails/text/relatorio_enviado_financeiro.txt",
        contexto,
        relatorio=relatorio,
        tipo_email="relatorio_reenviado",
    )


def reenviar_relatorio_financeiro_manual(relatorio):
    contexto = _contexto_email_relatorio(
        relatorio,
        titulo="Reenvio financeiro manual",
        mensagem="Reenvio manual para a caixa central do financeiro. Verifique este relatório conforme o fluxo operacional.",
        status_label="Reenvio manual",
        status_cor="#1f5fbf",
        status_bg="#e8f0ff",
        action_label="Abrir conferência",
    )
    return send_templated_email(
        f"Reenvio financeiro manual - relatorio #{relatorio.identificador}",
        get_financeiro_recipients(),
        "emails/relatorio_enviado_financeiro.html",
        "emails/text/relatorio_enviado_financeiro.txt",
        contexto,
        relatorio=relatorio,
        tipo_email="reenvio_financeiro_manual",
    )


def notificar_ajuste_solicitado(relatorio):
    motivo = (relatorio.motivo_rejeicao or "").strip()
    contexto = _contexto_email_relatorio(
        relatorio,
        titulo="Relatório devolvido para ajuste",
        mensagem="O financeiro solicitou correções antes de concluir a análise.",
        status_label="Ajuste pendente",
        status_cor="#9a5b00",
        status_bg="#fff4db",
        action_label="Corrigir relatório",
        motivo=motivo,
    )
    return send_templated_email(
        f"Ajuste solicitado no relatório — #{relatorio.identificador}",
        get_destinatarios_tecnicos(relatorio),
        "emails/relatorio_ajuste_tecnico.html",
        "emails/text/relatorio_ajuste_tecnico.txt",
        contexto,
        relatorio=relatorio,
        tipo_email="ajuste_solicitado",
    )


def notificar_relatorio_rejeitado(relatorio):
    motivo = (relatorio.motivo_rejeicao or "").strip()
    contexto = _contexto_email_relatorio(
        relatorio,
        titulo="Relatório rejeitado",
        mensagem="O relatório foi rejeitado definitivamente após a conferência.",
        status_label="Rejeitado",
        status_cor="#a61b1b",
        status_bg="#ffe8e8",
        action_label="Consultar relatório",
        motivo=motivo,
        incluir_aprovado=True,
    )
    return send_templated_email(
        f"Relatório rejeitado — #{relatorio.identificador}",
        get_destinatarios_tecnicos(relatorio),
        "emails/relatorio_rejeitado_tecnico.html",
        "emails/text/relatorio_rejeitado_tecnico.txt",
        contexto,
        relatorio=relatorio,
        tipo_email="relatorio_rejeitado",
    )


def enviar_documentos_relatorio_finalizado(relatorio):
    logger.info("Gerando anexos de finalizacao do relatorio %s.", relatorio.pk)
    pdf_interno = _gerar_pdf_interno(relatorio)
    zip_clientes, gerados, ignorados = gerar_zip_pdfs_clientes(relatorio)
    anexos = [
        (f"relatorio-interno-{relatorio.numero}.pdf", pdf_interno, "application/pdf"),
        (f"relatorio-{relatorio.numero}-clientes.zip", zip_clientes, "application/zip"),
    ]
    contexto = _contexto_email_relatorio(
        relatorio,
        titulo="Relatório aprovado",
        mensagem="O relatório foi aprovado e os documentos oficiais foram gerados.",
        status_label="Aprovado",
        status_cor="#17663a",
        status_bg="#e7f7ee",
        action_label="Consultar relatório",
        incluir_aprovado=True,
        anexos_linhas=[
            "Relatório financeiro interno",
            "Pacote ZIP com PDFs individuais dos clientes",
        ],
    )
    enviados = send_templated_email(
        f"Relatório finalizado — documentos gerados #{relatorio.identificador}",
        get_destinatarios_internos_finalizacao(relatorio),
        "emails/relatorio_finalizado_financeiro.html",
        "emails/text/relatorio_aprovado_tecnico.txt",
        contexto,
        relatorio=relatorio,
        tipo_email="relatorio_finalizado_documentos",
        attachments=anexos,
    )
    if ignorados:
        logger.info("PDFs de clientes ignorados no email do relatorio %s: %s", relatorio.pk, ignorados)
    logger.info("Email de finalizacao do relatorio %s anexou %s PDF(s) de cliente no ZIP.", relatorio.pk, len(gerados))
    return enviados


def notificar_relatorio_aprovado(relatorio):
    return enviar_documentos_relatorio_finalizado(relatorio)

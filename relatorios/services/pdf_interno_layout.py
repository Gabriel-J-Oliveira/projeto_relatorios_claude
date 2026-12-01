"""Presentation rows for the internal PDF; amounts come from its view model."""

from pathlib import Path

from django.conf import settings
from django.template.defaultfilters import date, floatformat

from relatorios.services.pdf_table_layout import (
    PX_PER_MM, Column, Line, Row, criar_medidor_texto, dimensionar_tabela,
)


# A4 minus two 10 mm margins, then the section's 12 px padding and 1 px border.
TABLE_WIDTH = 190 * PX_PER_MM - 26

EXPENSES = (
    Column("ID", "id"), Column("Data", "date"), Column("Documento", "long", 64, maximum=98, priority=2),
    Column("Descrição", minimum=75, preferred=185, priority=1),
    Column("Tipo", minimum=42, preferred=85, maximum=100, priority=2),
    Column("Solicitado", "money"), Column("Política", minimum=58, preferred=110, priority=1),
    Column("Aprovado", "money"), Column("Status", "status"),
)
MILEAGE = (
    Column("Data", "date"), Column("Trecho", minimum=90, preferred=325, priority=1),
    Column("KM", "number"), Column("Pagar técnico", "money"), Column("Cobrar cliente", "money"),
    Column("Excesso/redução", "money"), Column("Status", "status"),
)
CATEGORIES = (
    Column("Categoria", preferred=160, priority=1),
    Column("Pago técnico", "money"), Column("Pago empresa", "money"), Column("Total", "money"),
)


def logo_controlsul_uri():
    logo = Path(settings.MEDIA_ROOT) / "Png" / "NovaMarca_Controlsul_AFazulescuro.png"
    return logo.resolve().as_uri() if logo.is_file() else ""


def _decimal(value):
    return str(floatformat(value, 2))


def _currency(value):
    return f"R$ {_decimal(value)}"


def _line(text, style=""):
    return (Line(str(text), style),)


def _row_class(item):
    return "row-rejected" if item.rejeitado else "row-adjusted" if item.badge == "warning" else ""


def _expense_rows(despesas):
    for item in despesas:
        description = _line(item.descricao)
        if item.clientes_rateio and item.clientes_rateio != "-":
            description += _line(f"Rateio: {item.clientes_rateio}", "small")
        policy = _line("-")
        if item.valor_politica:
            policy = _line(item.politica_descricao) + _line(_currency(item.valor_politica), "money")
        yield Row((
            _line(f"#{item.item_id}"), _line(date(item.data, "d/m/Y") or "-"),
            _line(item.numero_documento), description, _line(item.tipo),
            _line(_currency(item.solicitado)), policy, _line(_currency(item.aprovado)),
            _line(item.status, f"badge-{item.badge}"),
        ), _row_class(item))


def _rateios(rateios):
    return "; ".join(
        f"{rateio.cliente}: {_decimal(rateio.km)} km, ressarcimento "
        f"{_currency(rateio.valor_reembolso_tecnico)}, cobrança calculada {_currency(rateio.valor_final)}"
        for rateio in rateios
    )


def _mileage_rows(pdf):
    for item in pdf.trechos:
        yield Row((
            _line(date(item.data, "d/m/Y") or "-"), _line(f"{item.origem} -> {item.destino}"),
            _line(_decimal(item.km)), _line(_currency(item.valor_reembolso_tecnico)),
            _line(_currency(item.total_final)), _line(_currency(item.excesso_reducao)),
            _line(item.status, f"badge-{item.badge}"),
        ), _row_class(item), _rateios(item.rateios))

    interno = pdf.km_excedente
    if interno.km_total > 0:
        yield Row((
            _line("-"), _line("Deslocamento interno", "strong") + _line(
                interno.observacao or "Deslocamento interno", "small"
            ),
            _line(_decimal(interno.km_total)), _line(_currency(interno.total_reembolso_tecnico)),
            _line(_currency(interno.total_cliente)), _line(_currency(interno.total_excesso_reducao)),
            _line("REGISTRADO", "badge-info"),
        ), "internal-km-row", _rateios(interno.rateios))

    yield Row((
        _line(""), _line("Totais"), _line(f"{_decimal(pdf.km_total_percorrido)} km"),
        _line(_currency(pdf.total_km_reembolso_tecnico)), _line(_currency(pdf.total_km_cobrar_cliente)),
        _line(_currency(pdf.total_excesso_reducao_km)), _line(""),
    ), "table-total")


def _category_rows(categories):
    for item in categories:
        yield Row(tuple(_line(value) for value in (
            item.categoria, _currency(item.tecnico), _currency(item.empresa), _currency(item.total),
        )))


def montar_tabelas_pdf_interno(pdf, measure=None):
    measure = measure or criar_medidor_texto()

    def montar(columns, rows):
        return dimensionar_tabela(columns, tuple(rows), TABLE_WIDTH, measure)

    return {
        "tecnico": montar(EXPENSES, _expense_rows(pdf.despesas_tecnico)),
        "empresa": montar(EXPENSES, _expense_rows(pdf.despesas_empresa)),
        "km": montar(MILEAGE, _mileage_rows(pdf)),
        "categorias": montar(CATEGORIES, _category_rows(pdf.lancamentos_contabeis)),
    }

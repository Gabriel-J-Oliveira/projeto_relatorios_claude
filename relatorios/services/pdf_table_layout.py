"""Content-based column sizing for printed tables (CSS pixels)."""

import re
import unicodedata
from dataclasses import dataclass
from functools import lru_cache
from math import floor


PX_PER_MM = 96 / 25.4
FONT_FAMILY = b"DejaVu Sans, Arial, Helvetica, sans-serif"


@dataclass(frozen=True)
class Column:
    label: str
    kind: str = "text"
    minimum: int = 24
    preferred: int | None = None
    maximum: int | None = None
    priority: int = 0


@dataclass(frozen=True)
class Line:
    text: str
    style: str = ""


@dataclass(frozen=True)
class Row:
    cells: tuple
    css_class: str = ""
    note: str = ""


@dataclass(frozen=True)
class Table:
    columns: tuple
    rows: tuple
    widths: tuple
    density: str = ""

    @property
    def records(self):
        return ((row, zip(self.columns, row.cells)) for row in self.rows)


@lru_cache(maxsize=1)
def _pango_modules():
    try:
        from weasyprint.text.ffi import FROM_UNITS, TO_UNITS, ffi, gobject, pango
        from weasyprint.text.fonts import FontConfiguration
    except (ImportError, OSError):
        return None
    return FROM_UNITS, TO_UNITS, ffi, gobject, pango, FontConfiguration


def criar_medidor_texto():
    """Use the same Pango/Fontconfig stack as the pinned PDF renderer."""
    modules = _pango_modules()
    if modules is None:
        return _estimar_largura

    from_units, to_units, ffi, gobject, pango, font_configuration = modules
    fonts = font_configuration()
    context = ffi.gc(pango.pango_font_map_create_context(fonts.font_map), gobject.g_object_unref)
    pango.pango_context_set_round_glyph_positions(context, False)
    layout = ffi.gc(pango.pango_layout_new(context), gobject.g_object_unref)
    desc = ffi.gc(pango.pango_font_description_new(), pango.pango_font_description_free)
    rect = ffi.new("PangoRectangle *")
    pango.pango_font_description_set_family(desc, FONT_FAMILY)

    @lru_cache(maxsize=1024)
    def medir(text, size, bold, _fonts=fonts):
        # Keep Fontconfig alive for as long as the Pango layout uses its font map.
        pango.pango_font_description_set_absolute_size(desc, size * to_units)
        pango.pango_font_description_set_weight(desc, 700 if bold else 400)
        pango.pango_layout_set_font_description(layout, desc)
        data = text.encode("utf-8")
        pango.pango_layout_set_text(layout, data, len(data))
        line = pango.pango_layout_get_line_readonly(layout, 0)
        if line == ffi.NULL:
            return 0
        pango.pango_layout_line_get_extents(line, ffi.NULL, rect)
        return rect.width * from_units

    return medir


def _estimar_largura(text, size, bold):
    # Conservative fallback for HTML-only rendering without native Pango.
    units = sum(
        1.2 if unicodedata.east_asian_width(c) in {"W", "F"}
        else 1.0 if c in "mMwW@%"
        else 0.42 if c in " ilI:.,|"
        else 0.78 if c.isupper()
        else 0.67
        for c in text
    )
    return units * size * (1.12 if bold else 1)


def _line_metrics(line, body_size, bold):
    if line.style.startswith("badge-"):
        return min(body_size, 7), True, 12
    if line.style == "small":
        return min(body_size, 7.5), bold, 0
    return body_size, bold or line.style == "strong", 0


def _column_widths(columns, rows, measure, body_size, padding):
    minimums, targets = [], []
    for index, column in enumerate(columns):
        label = column.label.upper()
        header_words = label.split() if column.kind not in {"id", "date"} else [label]
        minimum = max(column.minimum, max(measure(word, 8, True) for word in header_words))
        target = measure(label, 8, True)
        for row in rows:
            for line in row.cells[index]:
                size, bold, extra = _line_metrics(line, body_size, row.css_class in {"internal-km-row", "table-total"})
                text = " ".join(line.text.split())
                if line.style.startswith("badge-"):
                    text = text.upper()
                width = measure(text, size, bold) + extra
                target = max(target, width)
                if column.kind in {"id", "date", "money", "status", "number"} or line.style == "money":
                    minimum = max(minimum, width)
                elif column.kind != "long":
                    words = re.findall(r"[^\s\u200b\-–—/]+", text)
                    word_width = max((measure(word, size, bold) for word in words), default=0)
                    # Unusually long tokens may wrap only when normal break points run out.
                    minimum = max(minimum, min(word_width, column.preferred or 100))
        chrome = 2 * padding + 2  # borders and glyph overhang/rounding
        minimums.append(minimum + chrome)
        target = max(target, column.preferred or 0) if column.priority else target
        targets.append(max(minimum, min(target, column.maximum or target)) + chrome)
    return minimums, targets


def _has_tall_cell(rows, widths, measure, size, padding):
    for row in rows:
        for cell, width in zip(row.cells, widths):
            lines = 0
            for line in cell:
                bold = row.css_class in {"internal-km-row", "table-total"}
                font_size, bold, extra = _line_metrics(line, size, bold)
                text = " ".join(line.text.split())
                lines += max(1, (measure(text, font_size, bold) + extra) / (width - 2 * padding))
            if lines > 28:
                return True
    return False


def dimensionar_tabela(columns, rows, available, measure):
    """Fit one shared set of column widths; empty widths signal stacked records."""
    for density, size, padding in (("", 10, 3), ("tight", 10, 2), ("small-type", 9, 2)):
        widths, targets = _column_widths(columns, rows, measure, size, padding)
        # Quantize the available width before allocating so colgroup cannot overshoot.
        available = floor(available * 100) / 100
        if sum(widths) > available:
            continue
        remaining = available - sum(widths)
        for priority in sorted({column.priority for column in columns}):
            group = [i for i, column in enumerate(columns) if column.priority == priority]
            need = sum(targets[i] - widths[i] for i in group)
            if need:
                ratio = min(1, remaining / need)
                for i in group:
                    widths[i] += (targets[i] - widths[i]) * ratio
                remaining = max(0, remaining - need)
        flexible = [i for i, column in enumerate(columns) if column.priority and column.maximum is None]
        # Use any surplus on wrapping text, not on bounded document/type fields.
        for i in flexible or [len(columns) - 1]:
            widths[i] += remaining / (len(flexible) or 1)
        if _has_tall_cell(rows, widths, measure, size, padding):
            # A very tall record must be free to split between pages.
            return Table(columns, rows, ())
        result = tuple(f"{floor(width * 100) / 100:.2f}px" for width in widths)
        return Table(columns, rows, result, density)
    return Table(columns, rows, ())

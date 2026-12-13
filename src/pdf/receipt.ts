// The printed receipt drawn with pdf-lib. A pure function of the document,
// the signature's hash and the fonts, so the same receipt prints the same
// bytes. The QR holds SUNAT's content (see ../qr.ts).

import fontkit from "@cantoo/fontkit";
import { PDFDocument, rgb } from "@cantoo/pdf-lib";
import type { PDFFont, PDFPage } from "@cantoo/pdf-lib";

import { DETRACTION_LEGEND } from "../draft";
import { amount, limaParts } from "../format";
import { buyerDocLabel } from "../labels";
import type { StoredDocument } from "../totals";
import { drawQr } from "./qr-draw";

const TITLES = {
  "01": "FACTURA ELECTRÓNICA",
  "03": "BOLETA DE VENTA ELECTRÓNICA",
  "07": "NOTA DE CRÉDITO ELECTRÓNICA",
} as const;

const PRINTED_AS = {
  "01": "la factura electrónica",
  "03": "la boleta de venta electrónica",
  "07": "la nota de crédito electrónica",
} as const;

const CURRENCY_SYMBOL: Record<string, string> = { PEN: "S/", USD: "US$" };

const MM = 72 / 25.4;
const PAGE = { width: 210 * MM, height: 297 * MM };
const MARGIN = 15 * MM;
const CONTENT_WIDTH = PAGE.width - 2 * MARGIN;
const BODY_SIZE = 9.5;
const LEADING = 1.35;
const BLACK = rgb(0, 0, 0);
const MUTED = rgb(0x52 / 255, 0x52 / 255, 0x52 / 255);
// A fixed date keeps the output byte-identical between renders.
const FIXED_DATE = new Date("2000-01-01T00:00:00Z");

/** Table columns in mm; the description takes what is left. */
const COLUMNS = [14, 14, 0, 28, 28].map((mm) => mm * MM);
COLUMNS[2] = CONTENT_WIDTH - COLUMNS.reduce((sum, width) => sum + width, 0);
const CELL_X = 1.5 * MM;
const CELL_Y = 2 * MM;
const FOOTER_HEIGHT = 2 * MM + 26 * MM;

interface Style {
  font: PDFFont;
  size: number;
  color?: ReturnType<typeof rgb>;
}

function displayNumber(series: string, number: number): string {
  return `${series}-${String(number).padStart(8, "0")}`;
}

function displayDate(instant: string): string {
  const [year, month, day] = limaParts(new Date(instant)).date.split("-");
  return `${day}/${month}/${year}`;
}

/** Splits text into lines no wider than `width`, breaking a word only when it alone is too wide. */
function wrap(text: string, style: Style, width: number): string[] {
  const fits = (value: string) =>
    style.font.widthOfTextAtSize(value, style.size) <= width;
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const candidate = line ? `${line} ${word}` : word;
    if (fits(candidate)) {
      line = candidate;
      continue;
    }
    if (line) lines.push(line);
    let rest = word;
    while (!fits(rest)) {
      let cut = rest.length - 1;
      while (cut > 1 && !fits(rest.slice(0, cut))) cut--;
      lines.push(rest.slice(0, cut));
      rest = rest.slice(cut);
    }
    line = rest;
  }
  if (line || lines.length === 0) lines.push(line);
  return lines;
}

const lineHeight = (style: Style) => style.size * LEADING;

/**
 * Lays out text top-down on A4 pages. `top` is the distance from the page's
 * top edge; pdf-lib measures from the bottom, so each draw converts.
 */
class Sheet {
  page: PDFPage;
  top = MARGIN;

  constructor(private readonly doc: PDFDocument) {
    this.page = doc.addPage([PAGE.width, PAGE.height]);
  }

  newPage() {
    this.page = this.doc.addPage([PAGE.width, PAGE.height]);
    this.top = MARGIN;
  }

  /** Room left above the bottom margin, less what must stay below. */
  room(reserve = 0) {
    return PAGE.height - MARGIN - reserve - this.top;
  }

  /** Draws wrapped text whose first line's top sits at `top`; returns the height used. */
  text(
    value: string,
    style: Style,
    x: number,
    top: number,
    width: number,
    align: "left" | "right" | "center" = "left",
  ): number {
    const lines = wrap(value, style, width);
    const ascent = style.font.heightAtSize(style.size, { descender: false });
    lines.forEach((line, index) => {
      const lineWidth = style.font.widthOfTextAtSize(line, style.size);
      const offset =
        align === "right"
          ? width - lineWidth
          : align === "center"
            ? (width - lineWidth) / 2
            : 0;
      this.page.drawText(line, {
        x: x + offset,
        y: PAGE.height - top - index * lineHeight(style) - ascent,
        size: style.size,
        font: style.font,
        color: style.color ?? BLACK,
      });
    });
    return lines.length * lineHeight(style);
  }

  rule(
    top: number,
    thickness: number,
    color = BLACK,
    x = MARGIN,
    width = CONTENT_WIDTH,
  ) {
    this.page.drawLine({
      start: { x, y: PAGE.height - top },
      end: { x: x + width, y: PAGE.height - top },
      thickness,
      color,
    });
  }
}

/** TrueType or OpenType bytes. The issuer picks its own faces; the package ships none. */
export interface ReceiptFonts {
  regular: Uint8Array;
  bold: Uint8Array;
}

export async function renderReceipt(
  doc: StoredDocument,
  hash: string,
  fonts: ReceiptFonts,
): Promise<Uint8Array> {
  const pdf = await PDFDocument.create({ updateMetadata: false });
  pdf.registerFontkit(fontkit);
  pdf.setCreationDate(FIXED_DATE);
  pdf.setModificationDate(FIXED_DATE);
  const regular = await pdf.embedFont(fonts.regular, { subset: true });
  const bold = await pdf.embedFont(fonts.bold, { subset: true });
  const body: Style = { font: regular, size: BODY_SIZE };
  const strong: Style = { font: bold, size: BODY_SIZE };
  const muted: Style = { font: regular, size: BODY_SIZE, color: MUTED };

  const { draft, totals } = doc;
  const symbol = CURRENCY_SYMBOL[draft.currency] ?? draft.currency;
  const money = (value: number) => `${symbol} ${amount(value)}`;
  const sheet = new Sheet(pdf);

  // Issuer on the left, the RUC box on the right.
  const boxWidth = 62 * MM;
  const issuerWidth = CONTENT_WIDTH - boxWidth - 8 * MM;
  const issuerAddress = [
    draft.issuer.address.line,
    draft.issuer.address.district,
    draft.issuer.address.province,
    draft.issuer.address.department,
  ]
    .filter((part) => part && part !== "-")
    .join(" - ");
  let issuerHeight = sheet.text(
    draft.issuer.legalName,
    { font: bold, size: 15 },
    MARGIN,
    sheet.top,
    issuerWidth,
  );
  issuerHeight += sheet.text(
    issuerAddress,
    body,
    MARGIN,
    sheet.top + issuerHeight,
    issuerWidth,
  );

  const boxX = MARGIN + CONTENT_WIDTH - boxWidth;
  const inset = 4 * MM;
  const boxStyle: Style = { font: bold, size: 11 };
  let boxTextHeight = 0;
  for (const line of [
    `RUC ${draft.issuer.ruc}`,
    TITLES[draft.docType],
    displayNumber(doc.series, doc.number),
  ]) {
    boxTextHeight += sheet.text(
      line,
      boxStyle,
      boxX + inset,
      sheet.top + inset + boxTextHeight,
      boxWidth - 2 * inset,
      "center",
    );
  }
  const boxHeight = boxTextHeight + 2 * inset;
  sheet.page.drawRectangle({
    x: boxX,
    y: PAGE.height - sheet.top - boxHeight,
    width: boxWidth,
    height: boxHeight,
    borderColor: BLACK,
    borderWidth: 0.8,
  });
  sheet.top += Math.max(issuerHeight, boxHeight) + 5 * MM;

  // Buyer and document details.
  const labelWidth = 28 * MM;
  const details: Array<[string, string]> = [
    ["Fecha de emisión", displayDate(draft.issuedAt)],
    ["Cliente", draft.buyer.name],
    [buyerDocLabel(draft.buyer.docType), draft.buyer.docNumber],
  ];
  if (draft.buyer.address?.line)
    details.push(["Dirección", draft.buyer.address.line]);
  details.push([
    "Moneda",
    draft.currency === "PEN" ? "Soles" : "Dólares americanos",
  ]);
  for (const [label, value] of details) {
    sheet.text(label, muted, MARGIN, sheet.top, labelWidth);
    sheet.top +=
      sheet.text(
        value,
        body,
        MARGIN + labelWidth,
        sheet.top,
        CONTENT_WIDTH - labelWidth,
      ) +
      1.6 * MM;
  }

  if (draft.creditNote) {
    sheet.top += 2 * MM;
    for (const [label, value] of [
      [
        "Documento que modifica:",
        displayNumber(
          draft.creditNote.affected.series,
          draft.creditNote.affected.number,
        ),
      ],
      ["Motivo:", draft.creditNote.reason],
    ] as const) {
      const labelSpan = bold.widthOfTextAtSize(label, BODY_SIZE) + 1.5 * MM;
      sheet.text(label, strong, MARGIN, sheet.top, labelSpan);
      sheet.top += sheet.text(
        value,
        body,
        MARGIN + labelSpan,
        sheet.top,
        CONTENT_WIDTH - labelSpan,
      );
    }
  }
  sheet.top += 5 * MM;

  // Lines, with the header repeated on every page the table reaches.
  const header = ["Cant.", "Unidad", "Descripción", "P. unitario", "Importe"];
  const aligns = ["left", "left", "left", "right", "right"] as const;
  function drawRow(cells: string[], style: Style, measureOnly = false): number {
    const heights = cells.map(
      (cell, index) =>
        wrap(cell, style, COLUMNS[index]! - 2 * CELL_X).length *
        lineHeight(style),
    );
    const height = Math.max(...heights) + 2 * CELL_Y;
    if (measureOnly) return height;
    let x = MARGIN;
    cells.forEach((cell, index) => {
      sheet.text(
        cell,
        style,
        x + CELL_X,
        sheet.top + CELL_Y,
        COLUMNS[index]! - 2 * CELL_X,
        aligns[index],
      );
      x += COLUMNS[index]!;
    });
    sheet.top += height;
    return height;
  }
  function drawHeader() {
    sheet.rule(sheet.top, 0.8);
    drawRow(header, strong);
    sheet.rule(sheet.top, 0.8);
  }
  drawHeader();
  for (const computed of doc.lines) {
    const cells = [
      String(computed.line.quantity),
      computed.line.unit,
      computed.line.description,
      amount(computed.unitPrice),
      amount(computed.total),
    ];
    if (drawRow(cells, body, true) > sheet.room()) {
      sheet.newPage();
      drawHeader();
    }
    drawRow(cells, body);
  }
  sheet.rule(sheet.top, 0.8);
  sheet.top += 3 * MM;

  // Totals, right-aligned.
  const totalRows: Array<[string, string, Style]> = [];
  if (totals.gravadas > 0)
    totalRows.push(["Op. gravadas", money(totals.gravadas), body]);
  if (totals.exoneradas > 0)
    totalRows.push(["Op. exoneradas", money(totals.exoneradas), body]);
  if (totals.inafectas > 0)
    totalRows.push(["Op. inafectas", money(totals.inafectas), body]);
  if (totals.exportacion > 0)
    totalRows.push(["Exportación", money(totals.exportacion), body]);
  totalRows.push(
    ["IGV 18%", money(totals.igv), body],
    ["Importe total", money(totals.total), strong],
  );
  const totalsWidth = 78 * MM;
  const totalsX = MARGIN + CONTENT_WIDTH - totalsWidth;
  const totalsHeight = totalRows.length * (lineHeight(body) + 1.6 * MM);
  if (totalsHeight > sheet.room()) sheet.newPage();
  for (const [label, value, style] of totalRows) {
    sheet.text(label, style, totalsX, sheet.top, totalsWidth / 2);
    sheet.top +=
      sheet.text(
        value,
        style,
        totalsX + totalsWidth / 2,
        sheet.top,
        totalsWidth / 2,
        "right",
      ) +
      1.6 * MM;
  }

  sheet.top += 4 * MM;
  if (lineHeight(strong) > sheet.room()) sheet.newPage();
  sheet.top += sheet.text(doc.legend, strong, MARGIN, sheet.top, CONTENT_WIDTH);

  if (doc.detraction) {
    const terms = doc.detraction;
    const rows = [
      [
        "Bien o servicio:",
        `${terms.goodsCode} - Demás servicios gravados con el IGV`,
      ],
      ["Medio de pago:", `${terms.meansCode} - Depósito en cuenta`],
      ["Cta. Banco de la Nación:", terms.account],
      [`Detracción (${terms.percent}%):`, `S/ ${amount(terms.amount)}`],
    ] as const;
    const blockHeight = (rows.length + 1) * lineHeight(body) + 3 * MM;
    if (blockHeight > sheet.room()) sheet.newPage();
    sheet.top += 3 * MM;
    sheet.top += sheet.text(
      DETRACTION_LEGEND,
      strong,
      MARGIN,
      sheet.top,
      CONTENT_WIDTH,
    );
    for (const [label, value] of rows) {
      const labelSpan = bold.widthOfTextAtSize(label, BODY_SIZE) + 1.5 * MM;
      sheet.text(label, strong, MARGIN, sheet.top, labelSpan);
      sheet.top += sheet.text(
        value,
        body,
        MARGIN + labelSpan,
        sheet.top,
        CONTENT_WIDTH - labelSpan,
      );
    }
  }

  // SUNAT's QR and the signature hash, at the foot of the last page.
  if (sheet.room(FOOTER_HEIGHT + 4 * MM) < 0) sheet.newPage();
  const footerTop = PAGE.height - MARGIN - FOOTER_HEIGHT;
  sheet.rule(footerTop, 0.4, MUTED);
  const qrSize = 26 * MM;
  const qrTop = footerTop + 2 * MM;
  drawQr(sheet.page, doc.qr, MARGIN, PAGE.height - qrTop - qrSize, qrSize);
  const note: Style = { font: regular, size: 8.5, color: MUTED };
  const noteX = MARGIN + qrSize + 5 * MM;
  const noteWidth = CONTENT_WIDTH - qrSize - 5 * MM;
  const printedHeight = sheet.text(
    `Representación impresa de ${PRINTED_AS[draft.docType]}.`,
    note,
    noteX,
    qrTop,
    noteWidth,
  );
  sheet.text(
    `Resumen (hash): ${hash}`,
    note,
    noteX,
    qrTop + printedHeight,
    noteWidth,
  );

  return pdf.save();
}

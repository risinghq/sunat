import {
  DETRACTION,
  type DocType,
  type DraftLine,
  type IgvAffectation,
  type ReceiptDraft,
} from "./draft";
import { amountInWords, round10, round2 } from "./money";

export const IGV_PERCENT = 18;

interface Treatment {
  taxed: boolean;
  bucket: "gravadas" | "exoneradas" | "inafectas" | "exportacion";
}

export const TREATMENTS: Record<IgvAffectation, Treatment> = {
  10: { taxed: true, bucket: "gravadas" },
  20: { taxed: false, bucket: "exoneradas" },
  30: { taxed: false, bucket: "inafectas" },
  40: { taxed: false, bucket: "exportacion" },
};

export interface ComputedLine {
  line: DraftLine;
  igvPercent: number;
  /** Price per unit, tax included: what the buyer pays. */
  unitPrice: number;
  /** Price per unit before tax. */
  unitValue: number;
  /** Line amount before tax. */
  value: number;
  igv: number;
  /** Line amount the buyer pays. */
  total: number;
}

export interface Totals {
  gravadas: number;
  exoneradas: number;
  inafectas: number;
  exportacion: number;
  igv: number;
  /** Sum of line values before tax. */
  valorVenta: number;
  /** Amount the buyer pays. */
  total: number;
}

export interface Detraction {
  goodsCode: string;
  meansCode: string;
  percent: number;
  account: string;
  /** Soles to deposit, rounded to a whole sol as the Banco de la Nación takes it. */
  amount: number;
}

export interface ReceiptDocument {
  draft: ReceiptDraft;
  series: string;
  number: number;
  lines: ComputedLine[];
  totals: Totals;
  legend: string;
  detraction?: Detraction;
}

/** A document as stored with the receipt: the composed figures plus SUNAT's QR content. */
export interface StoredDocument extends ReceiptDocument {
  qr: string;
}

export function computeLine(line: DraftLine): ComputedLine {
  const treatment = TREATMENTS[line.igvAffectation];
  const total = round2(line.quantity * line.unitPrice);
  if (!treatment.taxed) {
    return {
      line,
      igvPercent: 0,
      unitPrice: line.unitPrice,
      unitValue: line.unitPrice,
      value: total,
      igv: 0,
      total,
    };
  }
  const divisor = 1 + IGV_PERCENT / 100;
  const value = round2(total / divisor);
  return {
    line,
    igvPercent: IGV_PERCENT,
    unitPrice: line.unitPrice,
    unitValue: round10(line.unitPrice / divisor),
    value,
    igv: round2(total - value),
    total,
  };
}

export function sumLineTotals(lines: DraftLine[]): number {
  return round2(lines.reduce((sum, line) => sum + computeLine(line).total, 0));
}

export function computeTotals(lines: ComputedLine[]): Totals {
  const totals: Totals = {
    gravadas: 0,
    exoneradas: 0,
    inafectas: 0,
    exportacion: 0,
    igv: 0,
    valorVenta: 0,
    total: 0,
  };
  for (const computed of lines) {
    totals[TREATMENTS[computed.line.igvAffectation].bucket] += computed.value;
    totals.igv += computed.igv;
  }
  for (const key of [
    "gravadas",
    "exoneradas",
    "inafectas",
    "exportacion",
    "igv",
  ] as const)
    totals[key] = round2(totals[key]);
  totals.valorVenta = round2(
    totals.gravadas + totals.exoneradas + totals.inafectas + totals.exportacion,
  );
  totals.total = round2(totals.valorVenta + totals.igv);
  return totals;
}

/** B001 and F001 for boletas and facturas, BC01 and FC01 for the credit notes that correct them. */
export function seriesFor(
  docType: DocType,
  affectedDocType?: "01" | "03",
): string {
  if (docType === "03") return "B001";
  if (docType === "01") return "F001";
  return affectedDocType === "03" ? "BC01" : "FC01";
}

export function composeDocument(
  draft: ReceiptDraft,
  series: string,
  number: number,
): ReceiptDocument {
  const lines = draft.lines.map(computeLine);
  const totals = computeTotals(lines);
  const document: ReceiptDocument = {
    draft,
    series,
    number,
    lines,
    totals,
    legend: amountInWords(totals.total, draft.currency),
  };
  if (draft.detraction) {
    const { goodsCode, meansCode, percent } = DETRACTION;
    const amount = Math.round(round2((totals.total * percent) / 100));
    document.detraction = {
      goodsCode,
      meansCode,
      percent,
      account: draft.detraction.account,
      amount,
    };
  }
  return document;
}

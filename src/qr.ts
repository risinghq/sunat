import { amount, limaParts } from "./format";
import type { ReceiptDocument } from "./totals";

/**
 * The text SUNAT asks the printed receipt's QR to hold:
 * `RUC|type|series|number|IGV|total|issue date|buyer doc type|buyer doc number|`,
 * the same fields Greenter's QrRender writes.
 */
export function sunatQrContent(doc: ReceiptDocument): string {
  const { draft } = doc;
  return (
    [
      draft.issuer.ruc,
      draft.docType,
      doc.series,
      doc.number,
      amount(doc.totals.igv),
      amount(doc.totals.total),
      limaParts(new Date(draft.issuedAt)).date,
      draft.buyer.docType,
      draft.buyer.docNumber,
    ].join("|") + "|"
  );
}

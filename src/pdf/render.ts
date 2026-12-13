import { digestValueOf } from "../sign";
import type { StoredDocument } from "../totals";
import { renderReceipt } from "./receipt";
import type { ReceiptFonts } from "./receipt";

/**
 * Renders the printed receipt from the document stored at issue and the
 * signed XML. Every figure and the QR content come from the stored document,
 * so the page shows what was signed even if the composer changes later.
 */
export function renderReceiptPdf(
  doc: StoredDocument,
  signedXml: string,
  fonts: ReceiptFonts,
): Promise<Uint8Array> {
  return renderReceipt(doc, digestValueOf(signedXml), fonts);
}

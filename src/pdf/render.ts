import { digestValueOf } from "../sign";
import type { StoredDocument } from "../totals";
import { renderReceipt } from "./receipt";
import type { ReceiptFonts } from "./receipt";

/**
 * Renders the printed receipt from the document stored at issue and the
 * signed XML. Every figure and the QR content come from the stored document,
 * so the page shows what was signed even if the composer changes later.
 */
export async function renderReceiptPdf(
  doc: StoredDocument,
  signedXml: string,
  fonts: ReceiptFonts,
): Promise<Uint8Array<ArrayBuffer>> {
  // pdf-lib types its bytes as ArrayBufferLike, which a Worker's Response and
  // Blob refuse; the copy is a plain ArrayBuffer.
  const bytes = await renderReceipt(doc, digestValueOf(signedXml), fonts);
  return new Uint8Array(bytes);
}

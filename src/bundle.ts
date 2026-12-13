import { signXml } from "./sign";
import type { SigningCredentials } from "./sign";
import type { ReceiptDocument } from "./totals";
import { buildUbl } from "./ubl";
import { receiptFileName, zipXml } from "./zip";

export interface SignedReceipt {
  fileName: string;
  /** The signed UBL. Stored with the receipt and sent as it is on every attempt. */
  xml: string;
  zip: Uint8Array;
}

function fileNameOf(doc: ReceiptDocument): string {
  return receiptFileName(
    doc.draft.issuer.ruc,
    doc.draft.docType,
    doc.series,
    doc.number,
  );
}

export function signReceipt(
  doc: ReceiptDocument,
  credentials: SigningCredentials,
): SignedReceipt {
  const fileName = fileNameOf(doc);
  const xml = signXml(buildUbl(doc), credentials);
  return { fileName, xml, zip: zipXml(fileName, xml) };
}

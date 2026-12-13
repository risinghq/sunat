import { DOMParser, type Element } from "@xmldom/xmldom";

import { unzipTexts } from "./zip";

const CAC =
  "urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2";
const CBC =
  "urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2";

export interface Cdr {
  /** Accepted: code 0, or an observation code from 4000, which SUNAT accepts with notes. */
  status: "accepted" | "rejected";
  code: string;
  description: string;
  notes: string[];
  /** The receipt the CDR answers, `SERIES-NUMBER`. */
  referenceId: string;
}

function firstText(parent: Element, namespace: string, name: string): string {
  return (
    parent.getElementsByTagNameNS(namespace, name)[0]?.textContent?.trim() ?? ""
  );
}

/** Reads SUNAT's ApplicationResponse (the CDR) out of the ZIP sendBill returns. */
export function readCdr(zip: Uint8Array): Cdr {
  const files = unzipTexts(zip);
  const name = Object.keys(files).find((entry) =>
    /(^|\/)R-[^/]+\.xml$/.test(entry),
  );
  if (!name) throw new Error("The CDR ZIP has no R-*.xml entry");

  const doc = new DOMParser().parseFromString(files[name]!, "text/xml");
  const response = doc.getElementsByTagNameNS(CAC, "DocumentResponse")[0];
  const result = response?.getElementsByTagNameNS(CAC, "Response")[0];
  if (!response || !result) throw new Error("The CDR has no DocumentResponse");

  const code = firstText(result, CBC, "ResponseCode");
  if (code === "") throw new Error("The CDR has no ResponseCode");
  const numeric = Number(code);

  const root = doc.documentElement;
  if (!root) throw new Error("The CDR has no root element");
  const notes: string[] = [];
  for (let node = root.firstChild; node; node = node.nextSibling) {
    const element = node as Element;
    if (
      node.nodeType === 1 &&
      element.localName === "Note" &&
      element.namespaceURI === CBC
    ) {
      notes.push(node.textContent?.trim() ?? "");
    }
  }

  return {
    status: numeric === 0 || numeric >= 4000 ? "accepted" : "rejected",
    code,
    description: firstText(result, CBC, "Description"),
    notes,
    referenceId: firstText(result, CBC, "ReferenceID"),
  };
}

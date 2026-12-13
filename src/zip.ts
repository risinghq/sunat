import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";

import type { DocType } from "./draft";

/** SUNAT file name without extension: `RUC-TT-SERIE-NUMBER`, the number with no padding. */
export function receiptFileName(
  ruc: string,
  docType: DocType,
  series: string,
  number: number,
): string {
  return `${ruc}-${docType}-${series}-${number}`;
}

// A fixed modification time keeps the archive bytes identical for the same XML.
// DOS time is read from local getters, so the date is built in local time.
const FIXED_MTIME = new Date(1980, 0, 1);

/** The ZIP SUNAT's sendBill takes: one `<name>.xml` entry at the root, nothing else. */
export function zipXml(fileName: string, xml: string): Uint8Array {
  return zipSync({
    [`${fileName}.xml`]: [strToU8(xml), { level: 9, mtime: FIXED_MTIME }],
  });
}

/** Text of every file in a ZIP, by entry name. Directory entries are skipped. */
export function unzipTexts(zip: Uint8Array): Record<string, string> {
  const entries = unzipSync(zip);
  return Object.fromEntries(
    Object.entries(entries)
      .filter(([name]) => !name.endsWith("/"))
      .map(([name, bytes]) => [name, strFromU8(bytes)]),
  );
}

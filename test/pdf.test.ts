import { describe, expect, it } from "vitest";

import { renderReceiptPdf } from "../src/pdf/render";
import { sunatQrContent } from "../src/qr";
import { signXml } from "../src/sign";
import { buildUbl } from "../src/ubl";
import {
  boletaDraft,
  creditNoteDraft,
  documentOf,
  facturaDraft,
  testCredentials,
  testFonts,
} from "./support";

describe("SUNAT QR content", () => {
  it.each([
    {
      name: "a boleta",
      draft: boletaDraft,
      content: "20000000001|03|B001|7|18.00|118.00|2026-11-14|1|46012345|",
    },
    {
      name: "a factura",
      draft: facturaDraft,
      content: "20000000001|01|F001|7|18.00|168.00|2026-11-14|6|20123456789|",
    },
    {
      name: "a credit note",
      draft: creditNoteDraft,
      content: "20000000001|07|BC01|7|18.00|118.00|2026-11-15|1|46012345|",
    },
  ])("writes $name as Greenter does", ({ draft, content }) => {
    expect(sunatQrContent(documentOf(draft, 7))).toBe(content);
  });

  it("dates the receipt by Lima time, not UTC", () => {
    const lateEvening = {
      ...boletaDraft,
      issuedAt: "2026-11-14T23:30:00-05:00",
    };
    expect(sunatQrContent(documentOf(lateEvening))).toContain("|2026-11-14|");
  });
});

describe("receipt PDF", () => {
  it("renders a PDF, the same one every time", async () => {
    const composed = documentOf(facturaDraft);
    const doc = { ...composed, qr: sunatQrContent(composed) };
    const signed = signXml(buildUbl(doc), testCredentials);
    const first = await renderReceiptPdf(doc, signed, testFonts);
    expect(new TextDecoder().decode(first.subarray(0, 5))).toBe("%PDF-");
    expect(await renderReceiptPdf(doc, signed, testFonts)).toEqual(first);
  });
});

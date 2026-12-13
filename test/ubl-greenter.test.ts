import { DOMParser } from "@xmldom/xmldom";
import { describe, expect, it } from "vitest";
import { C14nCanonicalization } from "xml-crypto";

import { signXml, verifyXml } from "../src/sign";
import { buildUbl, SIGNATURE_ID } from "../src/ubl";
import {
  boletaDraft,
  creditNoteDraft,
  documentOf,
  facturaDetraccionDraft,
  facturaDraft,
  greenterFixture,
  testCredentials,
} from "./support";

// The fixtures are Greenter 5.4.0's own output for the same receipts, written
// with literal totals. Both sides are canonicalised (C14N 1.0), so attribute
// order and whitespace do not count. The one token that differs on purpose is
// the signature id.
function canonical(xml: string): string {
  const doc = new DOMParser().parseFromString(xml, "text/xml");
  return new C14nCanonicalization().process(doc.documentElement, {});
}

const GREENTER_SIGNATURE_URI = "#GREENTER-SIGN";

const cases = [
  {
    name: "boleta",
    draft: boletaDraft,
    number: 1,
    fixture: "boleta-B001-1.xml",
  },
  {
    name: "factura with a gravado and an exonerado line",
    draft: facturaDraft,
    number: 1,
    fixture: "factura-F001-1.xml",
  },
  {
    name: "credit note on a boleta",
    draft: creditNoteDraft,
    number: 1,
    fixture: "nota-credito-BC01-1.xml",
  },
  {
    name: "factura subject to the detraction",
    draft: facturaDetraccionDraft,
    number: 2,
    fixture: "factura-detraccion-F001-2.xml",
  },
];

describe("UBL XML against Greenter", () => {
  it.each(cases)(
    "$name is equivalent to Greenter output",
    ({ draft, number, fixture }) => {
      const ours = canonical(buildUbl(documentOf(draft, number)));
      const theirs = canonical(
        greenterFixture(fixture).replaceAll(
          GREENTER_SIGNATURE_URI,
          `#${SIGNATURE_ID}`,
        ),
      );
      expect(ours).toBe(theirs);
    },
  );

  it("gives the same bytes for the same receipt", () => {
    expect(buildUbl(documentOf(facturaDraft))).toBe(
      buildUbl(documentOf(facturaDraft)),
    );
  });
});

describe("signature", () => {
  it.each(cases)(
    "$name verifies with the test certificate",
    ({ draft, number }) => {
      const signed = signXml(
        buildUbl(documentOf(draft, number)),
        testCredentials,
      );
      expect(verifyXml(signed, testCredentials.certificatePem)).toBe(true);
    },
  );

  it("does not verify once the document changes", () => {
    const signed = signXml(buildUbl(documentOf(boletaDraft)), testCredentials);
    expect(
      verifyXml(
        signed.replace("CURSO DE PRUEBA", "CURSO DE OTRO"),
        testCredentials.certificatePem,
      ),
    ).toBe(false);
  });

  it("gives the same bytes for the same input", () => {
    const xml = buildUbl(documentOf(boletaDraft));
    expect(signXml(xml, testCredentials)).toBe(signXml(xml, testCredentials));
  });
});

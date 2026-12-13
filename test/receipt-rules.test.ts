import { describe, expect, it } from "vitest";

import { receiptDraftSchema } from "../src/draft";
import { amountInWords } from "../src/money";
import { composeDocument, seriesFor } from "../src/totals";
import {
  boletaDraft,
  creditNoteDraft,
  documentOf,
  facturaDetraccionDraft,
  facturaDraft,
} from "./support";

describe("totals", () => {
  it("splits a price that includes IGV, as Greenter takes it for the fixtures", () => {
    const { totals } = documentOf(facturaDraft);
    expect(totals).toMatchObject({
      gravadas: 100,
      exoneradas: 50,
      igv: 18,
      valorVenta: 150,
      total: 168,
    });
  });

  it.each([
    {
      name: "one cent",
      unitPrice: 0.01,
      quantity: 1,
      gravadas: 0.01,
      igv: 0,
      total: 0.01,
    },
    {
      name: "a price with no exact base",
      unitPrice: 99.99,
      quantity: 3,
      gravadas: 254.21,
      igv: 45.76,
      total: 299.97,
    },
    {
      name: "a large quantity",
      unitPrice: 0.5,
      quantity: 1000,
      gravadas: 423.73,
      igv: 76.27,
      total: 500,
    },
  ])(
    "keeps base plus IGV equal to the total for $name",
    ({ unitPrice, quantity, gravadas, igv, total }) => {
      const { totals } = documentOf({
        ...boletaDraft,
        lines: [{ description: "X", quantity, unitPrice }],
      });
      expect(totals).toMatchObject({ gravadas, igv, total });
      expect(Math.round((totals.gravadas + totals.igv) * 100)).toBe(
        Math.round(totals.total * 100),
      );
    },
  );

  it("charges no IGV on exonerado, inafecto and exportacion lines", () => {
    const { totals } = documentOf({
      ...facturaDraft,
      lines: [
        { description: "A", quantity: 1, unitPrice: 10, igvAffectation: "20" },
        { description: "B", quantity: 1, unitPrice: 20, igvAffectation: "30" },
        { description: "C", quantity: 1, unitPrice: 30, igvAffectation: "40" },
      ],
    });
    expect(totals).toMatchObject({
      exoneradas: 10,
      inafectas: 20,
      exportacion: 30,
      igv: 0,
      gravadas: 0,
      total: 60,
    });
  });
});

describe("series", () => {
  it.each([
    { docType: "03", affected: undefined, series: "B001" },
    { docType: "01", affected: undefined, series: "F001" },
    { docType: "07", affected: "03", series: "BC01" },
    { docType: "07", affected: "01", series: "FC01" },
  ] as const)(
    "puts type $docType (affecting $affected) in $series",
    ({ docType, affected, series }) => {
      expect(seriesFor(docType, affected)).toBe(series);
    },
  );
});

describe("amount in words", () => {
  it.each([
    {
      amount: 118,
      currency: "PEN",
      words: "SON CIENTO DIECIOCHO CON 00/100 SOLES",
    },
    {
      amount: 168,
      currency: "PEN",
      words: "SON CIENTO SESENTA Y OCHO CON 00/100 SOLES",
    },
    { amount: 1, currency: "PEN", words: "SON UNO CON 00/100 SOLES" },
    { amount: 21.5, currency: "PEN", words: "SON VEINTIUNO CON 50/100 SOLES" },
    { amount: 1000, currency: "PEN", words: "SON MIL CON 00/100 SOLES" },
    {
      amount: 1001000,
      currency: "USD",
      words: "SON UN MILLON MIL CON 00/100 DOLARES AMERICANOS",
    },
  ])("writes $amount $currency", ({ amount, currency, words }) => {
    expect(amountInWords(amount, currency)).toBe(words);
  });
});

describe("draft validation", () => {
  const rejected = (input: unknown) =>
    receiptDraftSchema
      .safeParse(input)
      .error?.issues.map((issue) => issue.path.join(".")) ?? [];

  it.each([
    {
      name: "a factura to a DNI",
      input: {
        ...facturaDraft,
        buyer: { docType: "1", docNumber: "46012345", name: "ANA" },
      },
      path: "buyer.docType",
    },
    {
      name: "a RUC that does not start with 10 or 20",
      input: {
        ...facturaDraft,
        buyer: { ...facturaDraft.buyer, docNumber: "30123456789" },
      },
      path: "buyer.docNumber",
    },
    {
      name: "a DNI of 7 digits",
      input: {
        ...boletaDraft,
        buyer: { docType: "1", docNumber: "4601234", name: "ANA" },
      },
      path: "buyer.docNumber",
    },
    {
      name: "a boleta with no buyer document above S/ 700",
      input: {
        ...boletaDraft,
        buyer: { docType: "0", docNumber: "-", name: "VARIOS" },
        lines: [{ description: "X", quantity: 1, unitPrice: 700.01 }],
      },
      path: "buyer.docType",
    },
    {
      name: "a credit note with no reference",
      input: { ...creditNoteDraft, creditNote: undefined },
      path: "creditNote",
    },
    {
      name: "a boleta that names an affected receipt",
      input: { ...boletaDraft, creditNote: creditNoteDraft.creditNote },
      path: "creditNote",
    },
    {
      name: "a credit note on a factura sent to a DNI",
      input: {
        ...creditNoteDraft,
        creditNote: {
          ...creditNoteDraft.creditNote!,
          affected: { docType: "01", series: "F001", number: 1 },
        },
      },
      path: "buyer.docType",
    },
    { name: "no lines", input: { ...boletaDraft, lines: [] }, path: "lines" },
    {
      name: "a factura above S/ 700 without the detraction",
      input: { ...facturaDetraccionDraft, detraction: undefined },
      path: "detraction",
    },
    {
      name: "a factura of S/ 700 with the detraction",
      input: {
        ...facturaDetraccionDraft,
        lines: [{ description: "X", quantity: 1, unitPrice: 700 }],
      },
      path: "detraction",
    },
    {
      name: "a boleta above S/ 700 with the detraction",
      input: {
        ...boletaDraft,
        lines: facturaDetraccionDraft.lines,
        detraction: facturaDetraccionDraft.detraction,
      },
      path: "detraction",
    },
    {
      name: "a factura for a taxed service in dollars",
      input: { ...facturaDraft, currency: "USD" },
      path: "currency",
    },
    {
      name: "a detraction account that is not a number",
      input: {
        ...facturaDetraccionDraft,
        detraction: { account: "BN cuenta" },
      },
      path: "detraction.account",
    },
  ])("rejects $name", ({ input, path }) => {
    expect(rejected(input)).toContain(path);
  });

  it("composes the detraction at 12% of the total, in whole soles", () => {
    const doc = composeDocument(
      receiptDraftSchema.parse({
        ...facturaDetraccionDraft,
        lines: [{ description: "X", quantity: 1, unitPrice: 1234.56 }],
      }),
      "F001",
      1,
    );
    expect(doc.detraction).toEqual({
      goodsCode: "037",
      meansCode: "001",
      percent: 12,
      account: "00-000-000000",
      amount: 148,
    });
  });

  it("accepts a boleta with no buyer document at exactly S/ 700", () => {
    const input = {
      ...boletaDraft,
      buyer: { docType: "0", docNumber: "-", name: "VARIOS" },
      lines: [{ description: "X", quantity: 1, unitPrice: 700 }],
    };
    expect(rejected(input)).toEqual([]);
  });
});

import { z } from "zod";

import { sumLineTotals } from "./totals";

/** SUNAT catalog 01: 01 factura, 03 boleta, 07 credit note. */
export const DOC_TYPES = ["01", "03", "07"] as const;
export type DocType = (typeof DOC_TYPES)[number];

/** SUNAT catalog 06: 0 no document, 1 DNI, 4 carnet de extranjeria, 6 RUC, 7 passport, A diplomatic id. */
export const BUYER_DOC_TYPES = ["0", "1", "4", "6", "7", "A"] as const;

/** SUNAT catalog 07 subset: gravado, exonerado, inafecto, exportacion. Free-of-charge codes are not supported. */
export const IGV_AFFECTATIONS = ["10", "20", "30", "40"] as const;
export type IgvAffectation = (typeof IGV_AFFECTATIONS)[number];

/** SUNAT catalog 09 reasons for a credit note. */
export const CREDIT_NOTE_REASONS = [
  "01",
  "02",
  "03",
  "04",
  "05",
  "06",
  "07",
  "08",
  "09",
  "10",
  "13",
] as const;

export const NO_DOCUMENT_BOLETA_LIMIT_PEN = 700;

/**
 * The SPOT (detracciones) terms for a service taxed with IGV: Anexo 3 item 10
 * of RS 183-2004/SUNAT, "demás servicios gravados con el IGV" (catalog 54
 * code 037), at 12% of a total above S/ 700, deposited into the provider's
 * Banco de la Nación account (catalog 59 code 001).
 */
export const DETRACTION = {
  goodsCode: "037",
  meansCode: "001",
  percent: 12,
  thresholdPen: 700,
} as const;

/**
 * When the buyer pays the provider the full amount, the provider deposits the
 * detraction itself within the 5 business days after it is paid (RS
 * 183-2004/SUNAT, article 9). CICAT is paid before it issues, so the count
 * starts at issue.
 */
export const DETRACTION_DEPOSIT_BUSINESS_DAYS = 5;

/** Catalog 52 legend 2006, which the XML and the printed factura carry. */
export const DETRACTION_LEGEND =
  "Operación sujeta al Sistema de Pago de Obligaciones Tributarias";

/**
 * Whether a factura in soles must carry the detraction: it bills a service
 * taxed with IGV and its total is above the threshold. A factura in dollars
 * would need the day's exchange rate to tell, so the draft rules refuse one.
 */
export function detractionApplies(draft: {
  docType: DocType;
  currency: "PEN" | "USD";
  lines: DraftLine[];
}): boolean {
  return (
    draft.docType === "01" &&
    draft.currency === "PEN" &&
    draft.lines.some((line) => line.igvAffectation === "10") &&
    sumLineTotals(draft.lines) > DETRACTION.thresholdPen
  );
}

const money = z.number().finite().nonnegative();
const text = z.string().trim().min(1);

export const addressSchema = z.object({
  line: text,
  ubigeo: z
    .string()
    .regex(/^\d{6}$/)
    .optional(),
  department: z.string().trim().min(1).optional(),
  province: z.string().trim().min(1).optional(),
  district: z.string().trim().min(1).optional(),
  urbanization: z.string().trim().min(1).optional(),
  localCode: z
    .string()
    .regex(/^\d{4}$/)
    .optional(),
  country: z.string().length(2).default("PE"),
});

export const issuerSchema = z.object({
  ruc: z.string().regex(/^\d{11}$/),
  legalName: text,
  tradeName: z.string().trim().min(1).optional(),
  address: addressSchema.extend({
    ubigeo: z.string().regex(/^\d{6}$/),
    department: text,
    province: text,
    district: text,
    localCode: z
      .string()
      .regex(/^\d{4}$/)
      .default("0000"),
  }),
});

export const buyerSchema = z.object({
  docType: z.enum(BUYER_DOC_TYPES),
  docNumber: text,
  name: text,
  address: addressSchema.optional(),
  email: z.email().optional(),
});

export const lineSchema = z.object({
  code: z.string().trim().min(1).optional(),
  sunatProductCode: z
    .string()
    .regex(/^\d{8}$/)
    .optional(),
  description: text,
  quantity: z.number().positive().finite(),
  unit: z.string().trim().min(1).default("ZZ"),
  unitPrice: money,
  igvAffectation: z.enum(IGV_AFFECTATIONS).default("10"),
});

export const creditNoteSchema = z.object({
  affected: z.object({
    docType: z.enum(["01", "03"]),
    series: z.string().regex(/^[BF][A-Z0-9]{3}$/),
    number: z.number().int().positive(),
  }),
  reasonCode: z.enum(CREDIT_NOTE_REASONS),
  reason: text,
});

/** The issuer's Banco de la Nación account, where the detraction is deposited. */
export const detractionSchema = z.object({
  account: z.string().regex(/^\d[\d-]{6,18}\d$/),
});

export const receiptDraftSchema = z
  .object({
    docType: z.enum(DOC_TYPES),
    issuer: issuerSchema,
    buyer: buyerSchema,
    lines: z.array(lineSchema).min(1),
    currency: z.enum(["PEN", "USD"]),
    issuedAt: z.iso.datetime({ offset: true }),
    creditNote: creditNoteSchema.optional(),
    detraction: detractionSchema.optional(),
  })
  .superRefine((draft, ctx) => {
    const issue = (path: (string | number)[], message: string) =>
      ctx.addIssue({ code: "custom", path, message });

    if (draft.docType === "07" && !draft.creditNote)
      issue(["creditNote"], "A credit note names the receipt it corrects");
    if (draft.docType !== "07" && draft.creditNote)
      issue(["creditNote"], "Only a credit note carries creditNote");

    const buyerMustHaveRuc =
      draft.docType === "01" ||
      (draft.docType === "07" && draft.creditNote?.affected.docType === "01");
    const { docType, docNumber } = draft.buyer;
    if (buyerMustHaveRuc) {
      if (docType !== "6")
        issue(["buyer", "docType"], "A factura needs the buyer RUC");
    }
    if (docType === "6" && !/^(10|15|16|17|20)\d{9}$/.test(docNumber))
      issue(
        ["buyer", "docNumber"],
        "A RUC has 11 digits and starts with 10, 15, 16, 17 or 20",
      );
    if (docType === "1" && !/^\d{8}$/.test(docNumber))
      issue(["buyer", "docNumber"], "A DNI has 8 digits");
    if (docType === "0" && docNumber !== "-")
      issue(
        ["buyer", "docNumber"],
        'A buyer with no document uses "-" as its number',
      );

    if (detractionApplies(draft) && !draft.detraction) {
      issue(
        ["detraction"],
        `A factura above S/ ${DETRACTION.thresholdPen} for a service taxed with IGV carries the detraction`,
      );
    }
    if (!detractionApplies(draft) && draft.detraction)
      issue(
        ["detraction"],
        "Only a factura subject to the detraction carries detraction",
      );
    if (
      draft.docType === "01" &&
      draft.currency === "USD" &&
      draft.lines.some((line) => line.igvAffectation === "10")
    ) {
      issue(
        ["currency"],
        "A factura for a service taxed with IGV is issued in PEN, so the detraction threshold can be checked",
      );
    }

    if (docType === "0") {
      const total = sumLineTotals(draft.lines);
      if (draft.currency !== "PEN" || total > NO_DOCUMENT_BOLETA_LIMIT_PEN) {
        issue(
          ["buyer", "docType"],
          `A receipt with no buyer document must be in PEN and not above S/ ${NO_DOCUMENT_BOLETA_LIMIT_PEN}`,
        );
      }
    }
  });

export type ReceiptDraft = z.infer<typeof receiptDraftSchema>;
export type ReceiptDraftInput = z.input<typeof receiptDraftSchema>;
export type DraftLine = ReceiptDraft["lines"][number];
export type Address = z.infer<typeof addressSchema>;
export type Issuer = ReceiptDraft["issuer"];
export type Buyer = ReceiptDraft["buyer"];
export type CreditNoteRef = NonNullable<ReceiptDraft["creditNote"]>;

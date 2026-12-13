import type { Buyer, DocType, IgvAffectation, Issuer } from "./draft";
import { DETRACTION_LEGEND } from "./draft";
import { amount, amountLimit, limaParts } from "./format";
import type { ComputedLine, Detraction, ReceiptDocument } from "./totals";
import { TREATMENTS } from "./totals";
import { cdata, el, text } from "./xml";
import type { Child } from "./xml";

export const SIGNATURE_ID = "SignatureSP";

const NS = {
  cac: "urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2",
  cbc: "urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2",
  ds: "http://www.w3.org/2000/09/xmldsig#",
  ext: "urn:oasis:names:specification:ubl:schema:xsd:CommonExtensionComponents-2",
};

interface TaxScheme {
  id: string;
  name: string;
  code: string;
}

const IGV: TaxScheme = { id: "1000", name: "IGV", code: "VAT" };

const SCHEME_BY_AFFECTATION: Record<IgvAffectation, TaxScheme> = {
  10: IGV,
  20: { id: "9997", name: "EXO", code: "VAT" },
  30: { id: "9998", name: "INA", code: "FRE" },
  40: { id: "9995", name: "EXP", code: "FRE" },
};

function taxScheme(scheme: TaxScheme): string {
  return el(
    "cac:TaxScheme",
    null,
    text("cbc:ID", scheme.id),
    text("cbc:Name", scheme.name),
    text("cbc:TaxTypeCode", scheme.code),
  );
}

function currencyAmount(name: string, value: number, currency: string): string {
  return text(name, amount(value), { currencyID: currency });
}

function addressLine(value: string): string {
  return el("cac:AddressLine", null, el("cbc:Line", null, cdata(value)));
}

function country(code: string): string {
  return el("cac:Country", null, text("cbc:IdentificationCode", code));
}

function supplier(issuer: Issuer): string {
  const address = issuer.address;
  return el(
    "cac:AccountingSupplierParty",
    null,
    el(
      "cac:Party",
      null,
      el(
        "cac:PartyIdentification",
        null,
        text("cbc:ID", issuer.ruc, { schemeID: "6" }),
      ),
      issuer.tradeName &&
        el(
          "cac:PartyName",
          null,
          el("cbc:Name", null, cdata(issuer.tradeName)),
        ),
      el(
        "cac:PartyLegalEntity",
        null,
        el("cbc:RegistrationName", null, cdata(issuer.legalName)),
        el(
          "cac:RegistrationAddress",
          null,
          text("cbc:ID", address.ubigeo),
          text("cbc:AddressTypeCode", address.localCode),
          address.urbanization &&
            text("cbc:CitySubdivisionName", address.urbanization),
          text("cbc:CityName", address.province),
          text("cbc:CountrySubentity", address.department),
          text("cbc:District", address.district),
          addressLine(address.line),
          country(address.country),
        ),
      ),
    ),
  );
}

function customer(buyer: Buyer): string {
  const address = buyer.address;
  return el(
    "cac:AccountingCustomerParty",
    null,
    el(
      "cac:Party",
      null,
      el(
        "cac:PartyIdentification",
        null,
        text("cbc:ID", buyer.docNumber, { schemeID: buyer.docType }),
      ),
      el(
        "cac:PartyLegalEntity",
        null,
        el("cbc:RegistrationName", null, cdata(buyer.name)),
        address &&
          el(
            "cac:RegistrationAddress",
            null,
            address.ubigeo && text("cbc:ID", address.ubigeo),
            addressLine(address.line),
            country(address.country),
          ),
      ),
      buyer.email &&
        el("cac:Contact", null, text("cbc:ElectronicMail", buyer.email)),
    ),
  );
}

function signature(issuer: Issuer): string {
  return el(
    "cac:Signature",
    null,
    text("cbc:ID", `SIGN${issuer.ruc}`),
    el(
      "cac:SignatoryParty",
      null,
      el("cac:PartyIdentification", null, text("cbc:ID", issuer.ruc)),
      el("cac:PartyName", null, el("cbc:Name", null, cdata(issuer.legalName))),
    ),
    el(
      "cac:DigitalSignatureAttachment",
      null,
      el("cac:ExternalReference", null, text("cbc:URI", `#${SIGNATURE_ID}`)),
    ),
  );
}

function taxTotal(doc: ReceiptDocument): string {
  const { totals } = doc;
  const currency = doc.draft.currency;
  const present = (affectation: IgvAffectation) =>
    doc.lines.some((entry) => entry.line.igvAffectation === affectation);
  const bases: Record<IgvAffectation, number> = {
    10: totals.gravadas,
    20: totals.exoneradas,
    30: totals.inafectas,
    40: totals.exportacion,
  };
  const subtotals = (["10", "30", "20", "40"] as const)
    .filter(present)
    .map((affectation) =>
      el(
        "cac:TaxSubtotal",
        null,
        currencyAmount("cbc:TaxableAmount", bases[affectation], currency),
        currencyAmount(
          "cbc:TaxAmount",
          TREATMENTS[affectation].taxed ? totals.igv : 0,
          currency,
        ),
        el(
          "cac:TaxCategory",
          null,
          taxScheme(SCHEME_BY_AFFECTATION[affectation]),
        ),
      ),
    );
  return el(
    "cac:TaxTotal",
    null,
    currencyAmount("cbc:TaxAmount", totals.igv, currency),
    ...subtotals,
  );
}

function lineTax(computed: ComputedLine, currency: string): string {
  const affectation = computed.line.igvAffectation;
  return el(
    "cac:TaxTotal",
    null,
    currencyAmount("cbc:TaxAmount", computed.igv, currency),
    el(
      "cac:TaxSubtotal",
      null,
      currencyAmount("cbc:TaxableAmount", computed.value, currency),
      currencyAmount("cbc:TaxAmount", computed.igv, currency),
      el(
        "cac:TaxCategory",
        null,
        text("cbc:Percent", computed.igvPercent),
        text("cbc:TaxExemptionReasonCode", affectation),
        taxScheme(SCHEME_BY_AFFECTATION[affectation]),
      ),
    ),
  );
}

function line(
  doc: ReceiptDocument,
  computed: ComputedLine,
  index: number,
): string {
  const credit = doc.draft.docType === "07";
  const currency = doc.draft.currency;
  const { line: item } = computed;
  return el(
    credit ? "cac:CreditNoteLine" : "cac:InvoiceLine",
    null,
    text("cbc:ID", index + 1),
    text(
      credit ? "cbc:CreditedQuantity" : "cbc:InvoicedQuantity",
      item.quantity,
      { unitCode: item.unit },
    ),
    currencyAmount("cbc:LineExtensionAmount", computed.value, currency),
    el(
      "cac:PricingReference",
      null,
      el(
        "cac:AlternativeConditionPrice",
        null,
        text("cbc:PriceAmount", amountLimit(computed.unitPrice, 10), {
          currencyID: currency,
        }),
        text("cbc:PriceTypeCode", "01"),
      ),
    ),
    lineTax(computed, currency),
    el(
      "cac:Item",
      null,
      el("cbc:Description", null, cdata(item.description)),
      item.code &&
        el("cac:SellersItemIdentification", null, text("cbc:ID", item.code)),
      item.sunatProductCode &&
        el(
          "cac:CommodityClassification",
          null,
          text("cbc:ItemClassificationCode", item.sunatProductCode),
        ),
    ),
    el(
      "cac:Price",
      null,
      text("cbc:PriceAmount", amountLimit(computed.unitValue, 10), {
        currencyID: currency,
      }),
    ),
  );
}

/** The deposit is always in soles, whatever the document currency. */
function detraction(terms: Detraction): string[] {
  return [
    el(
      "cac:PaymentMeans",
      null,
      text("cbc:ID", "Detraccion"),
      text("cbc:PaymentMeansCode", terms.meansCode),
      el("cac:PayeeFinancialAccount", null, text("cbc:ID", terms.account)),
    ),
    el(
      "cac:PaymentTerms",
      null,
      text("cbc:ID", "Detraccion"),
      text("cbc:PaymentMeansID", terms.goodsCode),
      text("cbc:PaymentPercent", terms.percent),
      currencyAmount("cbc:Amount", terms.amount, "PEN"),
    ),
  ];
}

function header(doc: ReceiptDocument, type: DocType): Child[] {
  const { date, time } = limaParts(new Date(doc.draft.issuedAt));
  return [
    el(
      "ext:UBLExtensions",
      null,
      el("ext:UBLExtension", null, el("ext:ExtensionContent", null)),
    ),
    text("cbc:UBLVersionID", "2.1"),
    text("cbc:CustomizationID", "2.0"),
    text("cbc:ID", `${doc.series}-${doc.number}`),
    text("cbc:IssueDate", date),
    text("cbc:IssueTime", time),
    // Catalog 51: 0101 is a plain sale, 1001 a sale subject to the detraction.
    type !== "07" &&
      text("cbc:InvoiceTypeCode", type, {
        listID: doc.detraction ? "1001" : "0101",
      }),
    el("cbc:Note", { languageLocaleID: "1000" }, cdata(doc.legend)),
    doc.detraction &&
      el("cbc:Note", { languageLocaleID: "2006" }, cdata(DETRACTION_LEGEND)),
    text("cbc:DocumentCurrencyCode", doc.draft.currency),
  ];
}

/**
 * SUNAT UBL 2.1 for a boleta, a factura or a credit note, written to match
 * Greenter's `invoice2.1.xml.twig` and `notacr2.1.xml.twig`. The same document
 * always gives the same string. The signature slot, `ext:ExtensionContent`, is
 * left empty for `signXml`.
 */
export function buildUbl(doc: ReceiptDocument): string {
  const { draft, totals } = doc;
  const currency = draft.currency;
  const credit = draft.docType === "07";
  const root = credit ? "CreditNote" : "Invoice";
  const rootNamespace = `urn:oasis:names:specification:ubl:schema:xsd:${root}-2`;
  const note = draft.creditNote;
  const affectedId = note
    ? `${note.affected.series}-${note.affected.number}`
    : "";

  const body = [
    ...header(doc, draft.docType),
    credit &&
      note &&
      el(
        "cac:DiscrepancyResponse",
        null,
        text("cbc:ReferenceID", affectedId),
        text("cbc:ResponseCode", note.reasonCode),
        text("cbc:Description", note.reason),
      ),
    credit &&
      note &&
      el(
        "cac:BillingReference",
        null,
        el(
          "cac:InvoiceDocumentReference",
          null,
          text("cbc:ID", affectedId),
          text("cbc:DocumentTypeCode", note.affected.docType),
        ),
      ),
    signature(draft.issuer),
    supplier(draft.issuer),
    customer(draft.buyer),
    ...(doc.detraction ? detraction(doc.detraction) : []),
    draft.docType === "01" &&
      el(
        "cac:PaymentTerms",
        null,
        text("cbc:ID", "FormaPago"),
        text("cbc:PaymentMeansID", "Contado"),
      ),
    taxTotal(doc),
    el(
      "cac:LegalMonetaryTotal",
      null,
      !credit &&
        currencyAmount("cbc:LineExtensionAmount", totals.valorVenta, currency),
      !credit &&
        currencyAmount("cbc:TaxInclusiveAmount", totals.total, currency),
      currencyAmount("cbc:PayableAmount", totals.total, currency),
    ),
    ...doc.lines.map((computed, index) => line(doc, computed, index)),
  ];

  const attributes = {
    xmlns: rootNamespace,
    "xmlns:cac": NS.cac,
    "xmlns:cbc": NS.cbc,
    "xmlns:ds": NS.ds,
    "xmlns:ext": NS.ext,
  };
  return `<?xml version="1.0" encoding="utf-8"?>${el(root, attributes, ...body)}`;
}

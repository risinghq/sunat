import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { strToU8, zipSync } from "fflate";

import { receiptDraftSchema } from "../src/draft";
import type { ReceiptDraftInput } from "../src/draft";
import type { SigningCredentials } from "../src/sign";
import { composeDocument, seriesFor } from "../src/totals";
import { unzipTexts } from "../src/zip";

const root = resolve(import.meta.dirname, "..");

export const testCredentials: SigningCredentials = {
  privateKeyPem: readFileSync(
    resolve(root, "fixtures/test-issuer-NOT-FOR-PRODUCTION.key.pem"),
    "utf8",
  ),
  certificatePem: readFileSync(
    resolve(root, "fixtures/test-issuer-NOT-FOR-PRODUCTION.cert.pem"),
    "utf8",
  ),
};

// Oswald at 500 and 700 (Google Fonts, OFL).
export const testFonts = {
  regular: new Uint8Array(
    readFileSync(resolve(root, "test/fixtures/fonts/heading-medium.ttf")),
  ),
  bold: new Uint8Array(
    readFileSync(resolve(root, "test/fixtures/fonts/heading-bold.ttf")),
  ),
};

export function greenterFixture(name: string): string {
  return readFileSync(resolve(root, "test/fixtures/greenter", name), "utf8");
}

export const BETA_RUC = "20000000001";

const issuer = {
  ruc: BETA_RUC,
  legalName: "CICAT PRUEBAS S.A.C.",
  tradeName: "CICAT",
  address: {
    line: "AV. DE PRUEBA 123",
    ubigeo: "150101",
    department: "LIMA",
    province: "LIMA",
    district: "LIMA",
    urbanization: "-",
  },
};

const person = {
  docType: "1",
  docNumber: "46012345",
  name: "ANA PEREZ GOMEZ",
} as const;

export const boletaDraft: ReceiptDraftInput = {
  docType: "03",
  issuer,
  buyer: person,
  lines: [
    {
      code: "CUR-001",
      description: "CURSO DE PRUEBA",
      quantity: 1,
      unitPrice: 118,
    },
  ],
  currency: "PEN",
  issuedAt: "2026-11-14T10:30:00-05:00",
};

export const facturaDraft: ReceiptDraftInput = {
  docType: "01",
  issuer,
  buyer: {
    docType: "6",
    docNumber: "20123456789",
    name: "EMPRESA CLIENTE S.A.C.",
    address: { line: "JR. CLIENTE 456, LIMA" },
  },
  lines: [
    {
      code: "CUR-001",
      description: "CURSO DE PRUEBA",
      quantity: 2,
      unitPrice: 59,
    },
    {
      code: "CUR-002",
      description: "TALLER EXONERADO",
      quantity: 1,
      unitPrice: 50,
      igvAffectation: "20",
    },
  ],
  currency: "PEN",
  issuedAt: "2026-11-14T10:30:00-05:00",
};

export const facturaDetraccionDraft: ReceiptDraftInput = {
  docType: "01",
  issuer,
  buyer: facturaDraft.buyer,
  lines: [
    {
      code: "DIP-001",
      description: "DIPLOMADO DE PRUEBA",
      quantity: 1,
      unitPrice: 1200,
    },
  ],
  currency: "PEN",
  issuedAt: "2026-11-14T10:30:00-05:00",
  detraction: { account: "00-000-000000" },
};

export const creditNoteDraft: ReceiptDraftInput = {
  docType: "07",
  issuer,
  buyer: person,
  lines: [
    {
      code: "CUR-001",
      description: "CURSO DE PRUEBA",
      quantity: 1,
      unitPrice: 118,
    },
  ],
  currency: "PEN",
  issuedAt: "2026-11-15T09:00:00-05:00",
  creditNote: {
    affected: { docType: "03", series: "B001", number: 1 },
    reasonCode: "01",
    reason: "ANULACION DE LA OPERACION",
  },
};

export function documentOf(input: ReceiptDraftInput, number = 1) {
  const draft = receiptDraftSchema.parse(input);
  return composeDocument(
    draft,
    seriesFor(draft.docType, draft.creditNote?.affected.docType),
    number,
  );
}

// A real answer from SUNAT's beta service. It has a `dummy/` directory entry, as SUNAT's ZIPs do.
export const acceptedCdr = new Uint8Array(
  readFileSync(resolve(root, "test/fixtures/sunat-beta-cdr-accepted.zip")),
);
const acceptedXml = Object.values(unzipTexts(acceptedCdr))[0]!;

export function cdrZipWith(
  code: string,
  description: string,
  notes: string[] = [],
): Uint8Array {
  const xml = acceptedXml
    .replace(/(<cbc:ResponseCode[^>]*>)[^<]*/, `$1${code}`)
    .replace(/(<cbc:Description[^>]*>)[^<]*/, `$1${description}`)
    .replace(
      "<cbc:ResponseDate",
      `${notes.map((note) => `<cbc:Note>${note}</cbc:Note>`).join("")}<cbc:ResponseDate`,
    );
  return zipSync({ "R-20000000001-03-B001-1.xml": strToU8(xml) });
}

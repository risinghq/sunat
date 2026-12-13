import type { BUYER_DOC_TYPES, DocType } from "./draft";

export const DOC_TYPE_LABELS: Record<DocType, string> = {
  "01": "Factura",
  "03": "Boleta",
  "07": "Nota de crédito",
};

const BUYER_DOC_TYPE_LABELS: Record<(typeof BUYER_DOC_TYPES)[number], string> =
  {
    0: "Sin documento",
    1: "DNI",
    4: "Carnet de extranjería",
    6: "RUC",
    7: "Pasaporte",
    A: "Cédula diplomática",
  };

/** The name of a buyer's SUNAT identity document code, as a receipt prints it. */
export function buyerDocLabel(code: string): string {
  return (
    BUYER_DOC_TYPE_LABELS[code as keyof typeof BUYER_DOC_TYPE_LABELS] ??
    "Documento"
  );
}

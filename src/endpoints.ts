/** SUNAT's SOAP services. Beta takes the test RUC 20000000001 with SOL user MODDATOS and password moddatos, and has no consult service. */
export const SUNAT_ENDPOINTS = {
  beta: "https://e-beta.sunat.gob.pe/ol-ti-itcpfegem-beta/billService",
  production: "https://e-factura.sunat.gob.pe/ol-ti-itcpfegem/billService",
  consult:
    "https://e-factura.sunat.gob.pe/ol-it-wsconscpegem/billConsultService",
} as const;

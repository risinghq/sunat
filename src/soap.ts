import { DOMParser, type Element } from "@xmldom/xmldom";

import { escapeXml } from "./xml";

const SERVICE_NS = "http://service.sunat.gob.pe";
const WSSE_NS =
  "http://docs.oasis-open.org/wss/2004/01/oasis-200401-wss-wssecurity-secext-1.0.xsd";
const PASSWORD_TYPE =
  "http://docs.oasis-open.org/wss/2004/01/oasis-200401-wss-username-token-profile-1.0#PasswordText";
const SOAP_NS = "http://schemas.xmlsoap.org/soap/envelope/";

export interface SolCredentials {
  /** RUC followed by the SOL user, as SUNAT expects: `20000000001MODDATOS`. */
  username: string;
  password: string;
}

function envelope(
  credentials: SolCredentials,
  operation: string,
  fields: Record<string, string>,
): string {
  const params = Object.entries(fields)
    .map(([name, value]) => `<${name}>${escapeXml(value)}</${name}>`)
    .join("");
  return (
    `<?xml version="1.0" encoding="UTF-8"?>` +
    `<soapenv:Envelope xmlns:soapenv="${SOAP_NS}" xmlns:ser="${SERVICE_NS}">` +
    `<soapenv:Header><wsse:Security xmlns:wsse="${WSSE_NS}"><wsse:UsernameToken>` +
    `<wsse:Username>${escapeXml(credentials.username)}</wsse:Username>` +
    `<wsse:Password Type="${PASSWORD_TYPE}">${escapeXml(credentials.password)}</wsse:Password>` +
    `</wsse:UsernameToken></wsse:Security></soapenv:Header>` +
    `<soapenv:Body><ser:${operation}>${params}</ser:${operation}></soapenv:Body>` +
    `</soapenv:Envelope>`
  );
}

export function sendBillEnvelope(
  credentials: SolCredentials,
  zipFileName: string,
  zipBase64: string,
): string {
  return envelope(credentials, "sendBill", {
    fileName: zipFileName,
    contentFile: zipBase64,
  });
}

export function statusCdrEnvelope(
  credentials: SolCredentials,
  query: { ruc: string; docType: string; series: string; number: number },
): string {
  return envelope(credentials, "getStatusCdr", {
    rucComprobante: query.ruc,
    tipoComprobante: query.docType,
    serieComprobante: query.series,
    numeroComprobante: String(query.number),
  });
}

export type SoapOutcome =
  | { kind: "fault"; code: string | null; message: string }
  | { kind: "result"; fields: Record<string, string> };

/**
 * Reads the Body of a SOAP 1.1 response. A fault gives SUNAT's error code and
 * message. A result gives the text of each child of the response element,
 * such as `applicationResponse` or `statusCode`. Throws when the text is not
 * a SOAP envelope at all.
 */
export function parseSoapResponse(text: string): SoapOutcome {
  const doc = new DOMParser({ onError: () => {} }).parseFromString(
    text,
    "text/xml",
  );
  const body = doc.getElementsByTagNameNS(SOAP_NS, "Body")[0];
  if (!body) throw new Error("Not a SOAP envelope");

  const fault = body.getElementsByTagNameNS(SOAP_NS, "Fault")[0];
  if (fault) {
    const faultCode =
      fault.getElementsByTagName("faultcode")[0]?.textContent?.trim() ?? "";
    const faultString =
      fault.getElementsByTagName("faultstring")[0]?.textContent?.trim() ?? "";
    const digits =
      faultCode.match(/(\d{3,4})\s*$/)?.[1] ??
      faultString.match(/^\d{3,4}$/)?.[0];
    return {
      kind: "fault",
      code: digits ? digits.padStart(4, "0") : null,
      message: faultString,
    };
  }

  const response = Array.from(body.childNodes).find(
    (node): node is Element => node.nodeType === 1,
  );
  if (!response) throw new Error("SOAP body is empty");
  const fields: Record<string, string> = {};
  const collect = (parent: Element) => {
    for (const node of Array.from(parent.childNodes)) {
      if (node.nodeType !== 1) continue;
      const child = node as Element;
      const hasElements = Array.from(child.childNodes).some(
        (inner) => inner.nodeType === 1,
      );
      if (hasElements) collect(child);
      else
        fields[child.localName ?? child.nodeName] =
          child.textContent?.trim() ?? "";
    }
  };
  collect(response);
  return { kind: "result", fields };
}

import type { DocType } from "./draft";
import { parseSoapResponse, sendBillEnvelope, statusCdrEnvelope } from "./soap";
import type { SolCredentials } from "./soap";

export type SendBillResult =
  | { kind: "cdr"; cdrZip: Uint8Array }
  | { kind: "fault"; code: string | null; message: string };

export type StatusCdrResult =
  | { kind: "cdr"; cdrZip: Uint8Array }
  | { kind: "none"; code: string; message: string }
  | { kind: "fault"; code: string | null; message: string };

export interface ReceiptKey {
  ruc: string;
  docType: DocType;
  series: string;
  number: number;
}

/**
 * The one door to SUNAT. A fault is SUNAT's answer and comes back as a value.
 * A transport problem, such as a refused connection, a timeout or an HTTP body
 * that is not SOAP, throws `SunatTransportError`.
 */
export interface SunatAdapter {
  sendBill: (input: {
    fileName: string;
    zip: Uint8Array;
  }) => Promise<SendBillResult>;
  /** Only SUNAT's production consult service answers, and only for types 01 and 07. */
  getStatusCdr: (key: ReceiptKey) => Promise<StatusCdrResult>;
}

export class SunatTransportError extends Error {
  override name = "SunatTransportError";
}

export interface SunatAdapterConfig {
  /** billService URL. */
  endpoint: string;
  /** billConsultService URL. Unset when the environment has none, as the beta has not. */
  consultEndpoint?: string;
  credentials: SolCredentials;
  fetch?: typeof fetch;
  timeoutMs?: number;
}

const DEFAULT_TIMEOUT_MS = 60_000;

export function createSunatAdapter(config: SunatAdapterConfig): SunatAdapter {
  const doFetch = config.fetch ?? fetch;

  async function post(url: string, action: string, body: string) {
    let text: string;
    let status: number;
    try {
      const response = await doFetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "text/xml; charset=utf-8",
          SOAPAction: `urn:${action}`,
        },
        body,
        signal: AbortSignal.timeout(config.timeoutMs ?? DEFAULT_TIMEOUT_MS),
      });
      status = response.status;
      text = await response.text();
    } catch (error) {
      throw new SunatTransportError(
        `SUNAT ${action} request failed: ${(error as Error).message}`,
        { cause: error },
      );
    }
    try {
      return parseSoapResponse(text);
    } catch {
      throw new SunatTransportError(
        `SUNAT ${action} answered HTTP ${status} with a body that is not SOAP`,
      );
    }
  }

  return {
    async sendBill({ fileName, zip }) {
      const body = sendBillEnvelope(
        config.credentials,
        `${fileName}.zip`,
        Buffer.from(zip).toString("base64"),
      );
      const outcome = await post(config.endpoint, "sendBill", body);
      if (outcome.kind === "fault") return outcome;
      const content = outcome.fields.applicationResponse;
      if (!content)
        throw new SunatTransportError(
          "SUNAT sendBill answered with no applicationResponse",
        );
      return {
        kind: "cdr",
        cdrZip: new Uint8Array(Buffer.from(content, "base64")),
      };
    },

    async getStatusCdr(key) {
      if (!config.consultEndpoint)
        throw new Error("No consult endpoint is configured");
      const body = statusCdrEnvelope(config.credentials, key);
      const outcome = await post(config.consultEndpoint, "getStatusCdr", body);
      if (outcome.kind === "fault") return outcome;
      const content = outcome.fields.content;
      if (content)
        return {
          kind: "cdr",
          cdrZip: new Uint8Array(Buffer.from(content, "base64")),
        };
      return {
        kind: "none",
        code: outcome.fields.statusCode ?? "",
        message: outcome.fields.statusMessage ?? "",
      };
    },
  };
}

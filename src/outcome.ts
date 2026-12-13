import type { SendBillResult } from "./adapter";
import { readCdr } from "./cdr";
import type { Cdr } from "./cdr";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

/**
 * Wait after attempt n before attempt n + 1. The waits add up to 20 h 36 min,
 * inside the 3 calendar days SUNAT gives a factura, so a receipt that keeps
 * failing is flagged for staff while it can still be sent on time.
 */
export const BACKOFF_MS = [
  1 * MINUTE,
  5 * MINUTE,
  30 * MINUTE,
  2 * HOUR,
  6 * HOUR,
  12 * HOUR,
];

export const MAX_ATTEMPTS = BACKOFF_MS.length + 1;

/** A send left in `sending` this long was lost with its worker and is queued again. */
export const LEASE_MS = 10 * MINUTE;

export function retryDelayMs(attemptNo: number): number | null {
  return BACKOFF_MS[attemptNo - 1] ?? null;
}

/**
 * SUNAT fault codes, from the code list in the greenter/gr-xcodes repository.
 * - config: the credentials or the SOL user's profile are wrong. Retrying
 *   would lock the SOL user, so the receipt fails until staff fix the config.
 * - transient: SUNAT or its network is unavailable. Retry with backoff.
 * - registered: SUNAT already holds this file or number. An earlier attempt
 *   whose answer was lost reached SUNAT, so the receipt may be valid there.
 *   Resending the same bytes gets the same answer, and calling it a rejection
 *   would hide a receipt SUNAT accepted.
 * - rejected: SUNAT read the receipt and refused it. Resending the same bytes
 *   gets the same answer.
 */
type FaultClass = "config" | "transient" | "registered" | "rejected";

const CONFIG_CODES = new Set([
  "0101",
  "0102",
  "0103",
  "0104",
  "0105",
  "0106",
  "0111",
  "0112",
  "0113",
  "0154",
]);

/**
 * Faults that say the file or the number was already sent or registered, from
 * the code list in greenter/gr-xcodes. 1032, 2987, 4003 and 4035 are not here:
 * they say SUNAT holds the receipt as rejected or voided, which is final.
 */
const REGISTERED_CODES = new Set([
  "0402",
  "1033",
  "2109",
  "2223",
  "2282",
  "2403",
]);

function isTransientCode(code: number): boolean {
  return (
    code === 100 ||
    code === 109 ||
    code === 110 ||
    code === 307 ||
    (code >= 130 && code <= 138) ||
    code === 140 ||
    (code >= 200 && code <= 203) ||
    (code >= 250 && code <= 253)
  );
}

function classifyFault(code: string | null): FaultClass {
  if (code === null || !/^\d{4}$/.test(code)) return "transient";
  if (CONFIG_CODES.has(code)) return "config";
  if (REGISTERED_CODES.has(code)) return "registered";
  return isTransientCode(Number(code)) ? "transient" : "rejected";
}

export type Outcome =
  | { kind: "accepted"; cdrZip: Uint8Array; cdr: Cdr }
  | {
      kind: "rejected";
      code: string;
      message: string;
      cdrZip?: Uint8Array;
      cdr?: Cdr;
    }
  | { kind: "failed"; code: string; message: string }
  | { kind: "registered"; code: string; message: string }
  | { kind: "retry"; code: string | null; message: string };

/** An outcome the queue can record: `registered` is resolved before that. */
export type Settled = Exclude<Outcome, { kind: "registered" }>;

/** What the queue does with a CDR, whether sendBill or getStatusCdr returned it. */
export function decideCdr(cdrZip: Uint8Array): Settled {
  let cdr: Cdr;
  try {
    cdr = readCdr(cdrZip);
  } catch (error) {
    return {
      kind: "retry",
      code: null,
      message: `Unreadable CDR: ${(error as Error).message}`,
    };
  }
  if (cdr.status === "accepted") return { kind: "accepted", cdrZip, cdr };
  return {
    kind: "rejected",
    code: cdr.code,
    message: cdr.description,
    cdrZip,
    cdr,
  };
}

/** What the queue does with SUNAT's answer to a sendBill. */
export function decide(result: SendBillResult): Outcome {
  if (result.kind === "cdr") return decideCdr(result.cdrZip);
  const faultClass = classifyFault(result.code);
  if (faultClass === "rejected")
    return { kind: "rejected", code: result.code!, message: result.message };
  if (faultClass === "config")
    return { kind: "failed", code: result.code!, message: result.message };
  if (faultClass === "registered")
    return { kind: "registered", code: result.code!, message: result.message };
  return { kind: "retry", code: result.code, message: result.message };
}

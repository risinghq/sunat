import { SunatTransportError } from "./adapter";
import type { Address } from "./draft";

const LOOKUP_URL = "https://ww1.sunat.gob.pe/ol-ti-itfisdenreg/itfisdenreg.htm";
const DEFAULT_TIMEOUT_MS = 6000;

/** A taxpayer as SUNAT's registry names it. */
export interface Taxpayer {
  ruc: string;
  legalName: string;
  /** The fiscal address. Absent when SUNAT lists none. */
  address?: Address;
}

export interface RucLookupConfig {
  fetch?: typeof fetch;
  timeoutMs?: number;
}

/** The fields read from an entry. SUNAT pads every value with spaces. */
interface Entry {
  apenomdenunciado?: string;
  direstablecimiento?: string;
  desdepartamento?: string;
  desprovincia?: string;
  desdistrito?: string;
  iddepartamento?: string;
  idprovincia?: string;
  iddistrito?: string;
}

interface Answer {
  error?: string;
  lista?: Entry[];
}

/**
 * The taxpayer behind a RUC, or null when SUNAT has none. Throws
 * `SunatTransportError` when SUNAT gives no answer to read.
 */
export async function lookupRuc(
  ruc: string,
  config: RucLookupConfig = {},
): Promise<Taxpayer | null> {
  const answer = await ask(ruc, config);
  if (answer.error) return null;

  const entry = answer.lista?.[0];
  const legalName = squeeze(entry?.apenomdenunciado);
  if (!entry || !legalName)
    throw new SunatTransportError("SUNAT RUC lookup answered with no name");

  return { ruc, legalName, address: addressOf(entry) };
}

async function ask(ruc: string, config: RucLookupConfig): Promise<Answer> {
  const doFetch = config.fetch ?? fetch;
  const query = new URLSearchParams({ accion: "obtenerDatosRuc", nroRuc: ruc });

  let status: number;
  let text: string;
  try {
    const response = await doFetch(`${LOOKUP_URL}?${query.toString()}`, {
      signal: AbortSignal.timeout(config.timeoutMs ?? DEFAULT_TIMEOUT_MS),
    });
    status = response.status;
    text = await response.text();
  } catch (error) {
    throw new SunatTransportError(
      `SUNAT RUC lookup failed: ${(error as Error).message}`,
      { cause: error },
    );
  }

  const answer = status === 200 ? parseAnswer(text) : null;
  if (!answer)
    throw new SunatTransportError(
      `SUNAT RUC lookup answered HTTP ${status} with a body that is not its JSON`,
    );
  return answer;
}

/** Null for a body that is not a JSON object, such as the HTML page of an outage. */
function parseAnswer(text: string): Answer | null {
  try {
    const value: unknown = JSON.parse(text);
    return typeof value === "object" ? value : null;
  } catch {
    return null;
  }
}

function addressOf(entry: Entry): Address | undefined {
  const line = squeeze(entry.direstablecimiento);
  if (!line) return undefined;

  const ubigeo = [entry.iddepartamento, entry.idprovincia, entry.iddistrito]
    .map(squeeze)
    .join("");
  return {
    line,
    ubigeo: /^\d{6}$/.test(ubigeo) ? ubigeo : undefined,
    department: squeeze(entry.desdepartamento) || undefined,
    province: squeeze(entry.desprovincia) || undefined,
    district: squeeze(entry.desdistrito) || undefined,
    country: "PE",
  };
}

function squeeze(value: string | undefined): string {
  return (value ?? "").replaceAll(/\s+/g, " ").trim();
}

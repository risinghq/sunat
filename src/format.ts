import { round2 } from "./money";

/** Two decimals, as Greenter's `n_format`. */
export function amount(value: number): string {
  return round2(value).toFixed(2);
}

/**
 * Greenter's `n_format_limit`: the number as it is, unless it has more than
 * `decimals` decimals or an exponent, then rounded to `decimals`.
 */
export function amountLimit(value: number, decimals: number): string {
  const printed = String(value);
  const fraction = printed.includes(".") ? printed.split(".")[1]!.length : 0;
  return fraction > decimals || printed.includes("e")
    ? value.toFixed(decimals)
    : printed;
}

const LIMA = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Lima",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

/** SUNAT reads dates and times as Lima wall-clock values, whatever the server zone is. */
export function limaParts(instant: Date): { date: string; time: string } {
  const parts = Object.fromEntries(
    LIMA.formatToParts(instant).map((part) => [part.type, part.value]),
  );
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    time: `${parts.hour}:${parts.minute}:${parts.second}`,
  };
}

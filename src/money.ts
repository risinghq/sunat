export function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/** Drops binary float noise so `50.00000000000001` prints as `50`. */
export function round10(value: number): number {
  return Number(value.toFixed(10));
}

const UNITS = [
  "CERO",
  "UNO",
  "DOS",
  "TRES",
  "CUATRO",
  "CINCO",
  "SEIS",
  "SIETE",
  "OCHO",
  "NUEVE",
  "DIEZ",
  "ONCE",
  "DOCE",
  "TRECE",
  "CATORCE",
  "QUINCE",
  "DIECISEIS",
  "DIECISIETE",
  "DIECIOCHO",
  "DIECINUEVE",
  "VEINTE",
  "VEINTIUNO",
  "VEINTIDOS",
  "VEINTITRES",
  "VEINTICUATRO",
  "VEINTICINCO",
  "VEINTISEIS",
  "VEINTISIETE",
  "VEINTIOCHO",
  "VEINTINUEVE",
];
const TENS = [
  "",
  "",
  "",
  "TREINTA",
  "CUARENTA",
  "CINCUENTA",
  "SESENTA",
  "SETENTA",
  "OCHENTA",
  "NOVENTA",
];
const HUNDREDS = [
  "",
  "CIENTO",
  "DOSCIENTOS",
  "TRESCIENTOS",
  "CUATROCIENTOS",
  "QUINIENTOS",
  "SEISCIENTOS",
  "SETECIENTOS",
  "OCHOCIENTOS",
  "NOVECIENTOS",
];

function below100(n: number): string {
  if (n < 30) return UNITS[n]!;
  const unit = n % 10;
  return unit === 0
    ? TENS[n / 10]!
    : `${TENS[Math.floor(n / 10)]} Y ${UNITS[unit]}`;
}

function below1000(n: number): string {
  if (n === 100) return "CIEN";
  const rest = n % 100;
  const hundreds = HUNDREDS[Math.floor(n / 100)]!;
  if (rest === 0) return hundreds;
  return hundreds ? `${hundreds} ${below100(rest)}` : below100(rest);
}

function apocopate(words: string): string {
  return words.replace(/UNO$/, "UN");
}

function integerInWords(n: number): string {
  if (n === 0) return "CERO";
  const millions = Math.floor(n / 1_000_000);
  const thousands = Math.floor((n % 1_000_000) / 1000);
  const rest = n % 1000;
  const parts: string[] = [];
  if (millions === 1) parts.push("UN MILLON");
  else if (millions > 1)
    parts.push(`${apocopate(below1000(millions))} MILLONES`);
  if (thousands === 1) parts.push("MIL");
  else if (thousands > 1) parts.push(`${apocopate(below1000(thousands))} MIL`);
  if (rest > 0) parts.push(below1000(rest));
  return parts.join(" ");
}

const CURRENCY_NAMES: Record<string, string> = {
  PEN: "SOLES",
  USD: "DOLARES AMERICANOS",
};

/** The text of SUNAT legend 1000: `SON CIENTO DIECIOCHO CON 00/100 SOLES`. */
export function amountInWords(amount: number, currency: string): string {
  const cents = Math.round(amount * 100);
  const whole = Math.floor(cents / 100);
  const fraction = String(cents % 100).padStart(2, "0");
  const name = CURRENCY_NAMES[currency] ?? currency;
  return `SON ${integerInWords(whole)} CON ${fraction}/100 ${name}`;
}

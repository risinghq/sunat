import { beforeEach, describe, expect, it } from "vitest";

import { createSunatAdapter } from "../src/adapter";
import { signReceipt } from "../src/bundle";
import { readCdr } from "../src/cdr";
import { SUNAT_ENDPOINTS } from "../src/endpoints";
import { decide } from "../src/outcome";
import {
  boletaDraft,
  documentOf,
  facturaDraft,
  testCredentials,
} from "./support";

const run = process.env.SUNAT_BETA === "1";

// The beta keeps every file name it has accepted, so each run takes a number nobody used before.
const number = Math.floor(Date.now() / 1000) % 100_000_000;

describe.skipIf(!run)("SUNAT beta service (set SUNAT_BETA=1)", () => {
  const adapter = createSunatAdapter({
    endpoint: SUNAT_ENDPOINTS.beta,
    credentials: { username: "20000000001MODDATOS", password: "moddatos" },
  });

  // The beta gateway answers 401 to requests less than a second apart.
  beforeEach(() => new Promise((resolve) => setTimeout(resolve, 1100)));

  it.each([
    ["boleta", boletaDraft],
    ["factura", facturaDraft],
  ])(
    "accepts a signed %s and returns a CDR",
    async (_name, draft) => {
      const signed = signReceipt(documentOf(draft, number), testCredentials);
      const result = await adapter.sendBill({
        fileName: signed.fileName,
        zip: signed.zip,
      });
      expect(result.kind).toBe("cdr");
      if (result.kind !== "cdr") return;

      const cdr = readCdr(result.cdrZip);
      console.info(
        `beta ${signed.fileName}: status=${decide(result).kind} code=${cdr.code} description="${cdr.description}" notes=${JSON.stringify(cdr.notes)}`,
      );
      expect(decide(result).kind).toBe("accepted");
    },
    90_000,
  );
});

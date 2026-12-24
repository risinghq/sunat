import { describe, expect, it } from "vitest";

import { SunatTransportError } from "../src/adapter";
import { lookupRuc } from "../src/ruc";

/** SUNAT's answer for its own RUC, padded as it sends it. */
const FOUND = {
  message: "success",
  lista: [
    {
      idprovincia: "01",
      iddistrito: "01",
      apenomdenunciado:
        "SUPERINTENDENCIA NACIONAL DE ADUANAS Y DE ADMINISTRACION TRIBUTARIA - SUNAT      ",
      iddepartamento: "15",
      direstablecimiento: "AV. MARIO VARGAS LLOSA - Nro: 1472  - LIMA",
      desdistrito: "LIMA      ",
      desprovincia: "LIMA      ",
      desdepartamento: "LIMA      ",
    },
  ],
};
const UNKNOWN = { error: "No existen datos para los filtros seleccionados" };

const answering = (body: string, status = 200) => ({
  fetch: () => Promise.resolve(new Response(body, { status })),
});

describe("lookupRuc", () => {
  it("asks SUNAT for the RUC and returns its name and address unpadded", async () => {
    let asked = "";
    const taxpayer = await lookupRuc("20131312955", {
      fetch: (url) => {
        asked = url instanceof Request ? url.url : url.toString();
        return Promise.resolve(Response.json(FOUND));
      },
    });

    expect(new URL(asked).searchParams.get("nroRuc")).toBe("20131312955");
    expect(taxpayer).toEqual({
      ruc: "20131312955",
      legalName:
        "SUPERINTENDENCIA NACIONAL DE ADUANAS Y DE ADMINISTRACION TRIBUTARIA - SUNAT",
      address: {
        line: "AV. MARIO VARGAS LLOSA - Nro: 1472 - LIMA",
        ubigeo: "150101",
        department: "LIMA",
        province: "LIMA",
        district: "LIMA",
        country: "PE",
      },
    });
  });

  it("returns null for a RUC SUNAT does not have", async () => {
    expect(
      await lookupRuc("20999999999", answering(JSON.stringify(UNKNOWN))),
    ).toBeNull();
  });

  it("leaves the address out when SUNAT lists none", async () => {
    const lista = [
      { apenomdenunciado: "ROJAS ANA  ", direstablecimiento: " " },
    ];
    expect(
      await lookupRuc("10123456789", answering(JSON.stringify({ lista }))),
    ).toEqual({ ruc: "10123456789", legalName: "ROJAS ANA" });
  });

  it.each([
    { name: "an HTML page", config: answering("<html>mantenimiento</html>") },
    { name: "a server error", config: answering("{}", 503) },
    { name: "an entry with no name", config: answering('{"lista":[{}]}') },
    {
      name: "a refused connection",
      config: { fetch: () => Promise.reject(new TypeError("fetch failed")) },
    },
  ])("throws a transport error on $name", async ({ config }) => {
    await expect(lookupRuc("20131312955", config)).rejects.toBeInstanceOf(
      SunatTransportError,
    );
  });
});

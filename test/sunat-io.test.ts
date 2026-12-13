import { strToU8, zipSync } from "fflate";
import { describe, expect, it } from "vitest";

import { createSunatAdapter, SunatTransportError } from "../src/adapter";
import { readCdr } from "../src/cdr";
import { parseSoapResponse, sendBillEnvelope } from "../src/soap";
import { receiptFileName, unzipTexts, zipXml } from "../src/zip";
import { acceptedCdr, cdrZipWith } from "./support";

describe("readCdr", () => {
  it("reads an accepted CDR from SUNAT", () => {
    expect(readCdr(acceptedCdr)).toMatchObject({
      status: "accepted",
      code: "0",
      referenceId: expect.stringMatching(/^B001-\d+$/),
    });
  });

  it.each([
    { name: "a rejection code", code: "2017", status: "rejected" },
    {
      name: "an observation code, which SUNAT accepts",
      code: "4001",
      status: "accepted",
    },
  ])("treats $name as $status", ({ code, status }) => {
    expect(readCdr(cdrZipWith(code, "texto")).status).toBe(status);
  });

  it("collects the notes", () => {
    expect(
      readCdr(cdrZipWith("0", "ok", ["4001 - una observacion", "4002 - otra"]))
        .notes,
    ).toEqual(["4001 - una observacion", "4002 - otra"]);
  });

  it("throws on a ZIP with no response", () => {
    expect(() => readCdr(zipSync({ "other.xml": strToU8("<a/>") }))).toThrow(
      "R-*.xml",
    );
  });
});

describe("zip", () => {
  it("names the file as SUNAT expects", () => {
    expect(receiptFileName("20000000001", "03", "B001", 12)).toBe(
      "20000000001-03-B001-12",
    );
  });

  it("holds one XML entry at the root and gives the same bytes every time", () => {
    const first = zipXml("20000000001-03-B001-1", "<a>é</a>");
    expect(Object.keys(unzipTexts(first))).toEqual([
      "20000000001-03-B001-1.xml",
    ]);
    expect(unzipTexts(first)["20000000001-03-B001-1.xml"]).toBe("<a>é</a>");
    expect(zipXml("20000000001-03-B001-1", "<a>é</a>")).toEqual(first);
  });
});

describe("SOAP", () => {
  const credentials = {
    username: "20000000001MODDATOS",
    password: "mod<>datos",
  };

  it("builds a sendBill envelope with the SOL token, escaped", () => {
    const envelope = sendBillEnvelope(credentials, "f.zip", "QUJD");
    expect(envelope).toContain(
      "<wsse:Username>20000000001MODDATOS</wsse:Username>",
    );
    expect(envelope).toContain("mod&lt;&gt;datos");
    expect(envelope).toContain(
      "<ser:sendBill><fileName>f.zip</fileName><contentFile>QUJD</contentFile></ser:sendBill>",
    );
  });

  const fault = (code: string, message: string) =>
    `<soap-env:Envelope xmlns:soap-env="http://schemas.xmlsoap.org/soap/envelope/"><soap-env:Body><soap-env:Fault><faultcode>${code}</faultcode><faultstring>${message}</faultstring></soap-env:Fault></soap-env:Body></soap-env:Envelope>`;

  it.each([
    {
      name: "a prefixed code",
      text: fault("soap-env:Client.0111", "No tiene el perfil"),
      code: "0111",
    },
    {
      name: "a short code",
      text: fault("soap-env:Server.109", "Servicio no disponible"),
      code: "0109",
    },
    { name: "no code", text: fault("soap-env:Server", "boom"), code: null },
  ])("parses a fault with $name", ({ text, code }) => {
    expect(parseSoapResponse(text)).toMatchObject({ kind: "fault", code });
  });

  it("throws on a body that is not SOAP", () => {
    expect(() => parseSoapResponse("<html>502 Bad Gateway</html>")).toThrow(
      "Not a SOAP envelope",
    );
  });
});

describe("adapter", () => {
  const credentials = { username: "20000000001MODDATOS", password: "moddatos" };
  const input = {
    fileName: "20000000001-03-B001-1",
    zip: new Uint8Array([1, 2, 3]),
  };
  const soap = (inner: string) =>
    `<s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/"><s:Body>${inner}</s:Body></s:Envelope>`;

  function adapterReplying(
    reply: () => Response | Promise<Response>,
    seen: { url?: string; action?: string; body?: string } = {},
  ) {
    return createSunatAdapter({
      endpoint: "https://sunat.test/billService",
      consultEndpoint: "https://sunat.test/billConsultService",
      credentials,
      fetch: async (url, init) => {
        seen.url = url instanceof Request ? url.url : url.toString();
        seen.action = (
          init?.headers as Record<string, string> | undefined
        )?.SOAPAction;
        seen.body = init?.body as string;
        return reply();
      },
    });
  }

  it("posts the ZIP and returns the CDR bytes", async () => {
    const seen: { url?: string; action?: string; body?: string } = {};
    const cdrBase64 = Buffer.from(acceptedCdr).toString("base64");
    const adapter = adapterReplying(
      () =>
        new Response(
          soap(
            `<br:sendBillResponse xmlns:br="http://service.sunat.gob.pe"><applicationResponse>${cdrBase64}</applicationResponse></br:sendBillResponse>`,
          ),
        ),
      seen,
    );
    const result = await adapter.sendBill(input);
    expect(result).toEqual({ kind: "cdr", cdrZip: acceptedCdr });
    expect(seen).toMatchObject({
      url: "https://sunat.test/billService",
      action: "urn:sendBill",
    });
    expect(seen.body).toContain(
      "<fileName>20000000001-03-B001-1.zip</fileName><contentFile>AQID</contentFile>",
    );
  });

  it("returns a SUNAT fault as a value", async () => {
    const adapter = adapterReplying(
      () =>
        new Response(
          soap(
            "<s:Fault><faultcode>s:Client.1033</faultcode><faultstring>registrado previamente</faultstring></s:Fault>",
          ),
          { status: 500 },
        ),
    );
    expect(await adapter.sendBill(input)).toEqual({
      kind: "fault",
      code: "1033",
      message: "registrado previamente",
    });
  });

  it.each([
    {
      name: "a refused connection",
      reply: () => {
        throw new TypeError("fetch failed");
      },
    },
    {
      name: "an HTML error page",
      reply: () => new Response("<html>502</html>", { status: 502 }),
    },
    {
      name: "a response without a CDR",
      reply: () => new Response(soap('<r:sendBillResponse xmlns:r="x"/>')),
    },
  ])("throws a transport error on $name", async ({ reply }) => {
    await expect(adapterReplying(reply).sendBill(input)).rejects.toBeInstanceOf(
      SunatTransportError,
    );
  });

  it("queries the consult endpoint for a CDR", async () => {
    const seen: { url?: string; action?: string; body?: string } = {};
    const adapter = adapterReplying(
      () =>
        new Response(
          soap(
            '<r:getStatusCdrResponse xmlns:r="x"><statusCdr><statusCode>0127</statusCode><statusMessage>El ticket no existe</statusMessage></statusCdr></r:getStatusCdrResponse>',
          ),
        ),
      seen,
    );
    const result = await adapter.getStatusCdr({
      ruc: "20000000001",
      docType: "01",
      series: "F001",
      number: 1,
    });
    expect(result).toEqual({
      kind: "none",
      code: "0127",
      message: "El ticket no existe",
    });
    expect(seen).toMatchObject({
      url: "https://sunat.test/billConsultService",
      action: "urn:getStatusCdr",
    });
    expect(seen.body).toContain("<numeroComprobante>1</numeroComprobante>");
  });
});

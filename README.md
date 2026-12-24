# @risinghq/sunat

Peruvian electronic receipts sent straight to SUNAT: boletas (03), facturas (01)
and credit notes (07). It builds UBL 2.1 XML that matches Greenter's output,
signs it, zips it, sends it over SOAP, reads the CDR and renders the printed PDF
with its QR. It runs on Node, Bun and Cloudflare Workers.

## Use

```ts
import {
  composeDocument,
  createSunatAdapter,
  decide,
  readCdr,
  receiptDraftSchema,
  seriesFor,
  signReceipt,
  SUNAT_ENDPOINTS,
  sunatQrContent,
} from "@risinghq/sunat";

const draft = receiptDraftSchema.parse(input);
const composed = composeDocument(draft, seriesFor(draft.docType), number);
const doc = { ...composed, qr: sunatQrContent(composed) };
const signed = signReceipt(doc, { privateKeyPem, certificatePem });

const sunat = createSunatAdapter({
  endpoint: SUNAT_ENDPOINTS.production,
  consultEndpoint: SUNAT_ENDPOINTS.consult,
  credentials: { username: `${ruc}${solUser}`, password: solPassword },
});
const result = await sunat.sendBill({
  fileName: signed.fileName,
  zip: signed.zip,
});
const outcome = decide(result); // accepted, rejected, failed, registered or retry
```

`@risinghq/sunat/pdf` renders the printed receipt:

```ts
import { renderReceiptPdf } from "@risinghq/sunat/pdf";

const pdf = await renderReceiptPdf(doc, signed.xml, { regular, bold });
```

The package ships no fonts. Pass the bytes of a regular and a bold TrueType or
OpenType face.

`@risinghq/sunat/document` holds the draft schema, totals, amounts in words and
labels with no Node import, for code that also runs in a browser.

`lookupRuc` reads a buyer's registered name and fiscal address, so nobody types
them:

```ts
import { lookupRuc } from "@risinghq/sunat";

const taxpayer = await lookupRuc("20131312955"); // null when SUNAT has no such RUC
```

It throws `SunatTransportError` when SUNAT does not answer. It asks a public
form at `ww1.sunat.gob.pe` that needs no credentials. SUNAT publishes no
contract for it, so treat an outage as normal.

## Rules it applies

- A factura above S/700 for a service taxed with IGV carries detracción at 12%.
  The draft schema rejects one that names no deposit account.
- A boleta for a buyer with no document is allowed up to S/700.
- The issue date is Lima's date, not UTC.

## Runtime notes

- On Cloudflare Workers, set the `nodejs_compat` compatibility flag. Signing
  uses `node:crypto` through xml-crypto.
- SUNAT's beta service takes RUC `20000000001` with SOL user `MODDATOS` and
  password `moddatos`. It answers 401 to requests less than a second apart, and
  it has no consult service.

## Develop

```sh
bun install
bun run check
bun run build                                         # dist/: the JS and types the package exports
SUNAT_BETA=1 bunx vitest run test/sunat-beta.test.ts   # sends two receipts to SUNAT beta
```

The certificate under `fixtures/` is a self-signed test key. It is not valid for
production.

`test/ubl-greenter.test.ts` compares the XML with files that Greenter 5.4.0
produced for the same data, after canonicalisation. The one difference is the
signature id, which is `SignatureSP` here and `GREENTER-SIGN` there.

## Release

Bump `version` in `package.json`, merge it, then push an annotated tag:
`git tag -m v0.2.0 v0.2.0 && git push origin v0.2.0`. `release.yml` checks that
the tag matches the version, runs `bun run check` and publishes through npm
trusted publishing, so no npm token is stored.

## Sources

- Endpoints: `SunatEndpoints.php` in
  [thegreenter/greenter](https://github.com/thegreenter/greenter), package `ws`.
- Beta credentials: the demo in
  [thegreenter/gr-demo](https://github.com/thegreenter/gr-demo), `src/Util.php`,
  and the `gre-api` test in thegreenter/greenter.
- XML namespaces and structure: the `invoice2.1.xml.twig` and
  `notacr2.1.xml.twig` templates in the `xml` package of thegreenter/greenter.
- SOAP namespace `http://service.sunat.gob.pe`, `urn:sendBill` and the
  WS-Security user token: `SoapClient.php` and `WSSESecurityHeader.php` in the
  `ws` package.
- Fault codes:
  [thegreenter/gr-xcodes](https://github.com/thegreenter/gr-xcodes),
  `CodeErrors.xml`.
- QR content: `QrRender.php` in thegreenter/greenter.

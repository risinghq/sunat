import { DOMParser, XMLSerializer } from "@xmldom/xmldom";
import { SignedXml } from "xml-crypto";

import { SIGNATURE_ID } from "./ubl";

const C14N = "http://www.w3.org/TR/2001/REC-xml-c14n-20010315";
const ENVELOPED = "http://www.w3.org/2000/09/xmldsig#enveloped-signature";
const RSA_SHA1 = "http://www.w3.org/2000/09/xmldsig#rsa-sha1";
const SHA1 = "http://www.w3.org/2000/09/xmldsig#sha1";
const DSIG_NS = "http://www.w3.org/2000/09/xmldsig#";
const EXTENSION_CONTENT = "//*[local-name(.)='ExtensionContent']";

export interface SigningCredentials {
  /** PEM private key, PKCS#8 or PKCS#1. */
  privateKeyPem: string;
  /** PEM X.509 certificate of the issuer. */
  certificatePem: string;
}

/**
 * Enveloped XML-DSig over the whole document, written into the empty
 * `ext:ExtensionContent` of the UBL. SUNAT accepts RSA-SHA1 with SHA-1
 * digests and C14N 1.0, which is what Greenter writes, so this does too.
 */
export function signXml(xml: string, credentials: SigningCredentials): string {
  const signer = new SignedXml({
    privateKey: credentials.privateKeyPem,
    publicCert: credentials.certificatePem,
    signatureAlgorithm: RSA_SHA1,
    canonicalizationAlgorithm: C14N,
  });
  signer.addReference({
    xpath: "/*",
    transforms: [ENVELOPED],
    digestAlgorithm: SHA1,
    isEmptyUri: true,
  });
  signer.computeSignature(xml, {
    prefix: "ds",
    attrs: { Id: SIGNATURE_ID },
    location: { reference: EXTENSION_CONTENT, action: "append" },
  });
  return signer.getSignedXml();
}

/** True when the document carries exactly one signature and it verifies against the certificate. */
export function verifyXml(signedXml: string, certificatePem: string): boolean {
  const doc = new DOMParser().parseFromString(signedXml, "text/xml");
  const signatures = doc.getElementsByTagNameNS(DSIG_NS, "Signature");
  if (signatures.length !== 1) return false;
  const verifier = new SignedXml({ publicCert: certificatePem });
  // The serialized node: xml-crypto types its Node from lib.dom, which xmldom 0.9 does not satisfy.
  verifier.loadSignature(new XMLSerializer().serializeToString(signatures[0]!));
  try {
    return verifier.checkSignature(signedXml);
  } catch {
    return false;
  }
}

/** The signature's DigestValue, which SUNAT asks every printed copy to show as the receipt's hash. */
export function digestValueOf(signedXml: string): string {
  const doc = new DOMParser().parseFromString(signedXml, "text/xml");
  const value = doc
    .getElementsByTagNameNS(DSIG_NS, "DigestValue")[0]
    ?.textContent?.trim();
  if (!value) throw new Error("The XML carries no signature");
  return value;
}

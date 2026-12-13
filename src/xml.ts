const ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
};

export function escapeXml(value: string): string {
  return value.replace(/[&<>"]/g, (char) => ESCAPES[char]!);
}

/** Free text goes in a CDATA section, as Greenter writes it. A literal `]]>` is split across two sections. */
export function cdata(value: string): string {
  return `<![CDATA[${value.replaceAll("]]>", "]]]]><![CDATA[>")}]]>`;
}

export type Child = string | false | null | undefined;

/**
 * Serialises one element with no whitespace between tags. Attribute order is
 * the order given, children that are falsy are skipped, and an element with no
 * children is self-closing.
 */
export function el(
  name: string,
  attributes: Record<string, string> | null,
  ...children: Child[]
): string {
  const attrs = attributes
    ? Object.entries(attributes)
        .map(([key, value]) => ` ${key}="${escapeXml(value)}"`)
        .join("")
    : "";
  const body = children
    .filter((child): child is string => typeof child === "string")
    .join("");
  return body === ""
    ? `<${name}${attrs}/>`
    : `<${name}${attrs}>${body}</${name}>`;
}

export function text(
  name: string,
  value: string | number,
  attributes: Record<string, string> | null = null,
): string {
  return el(name, attributes, escapeXml(String(value)));
}

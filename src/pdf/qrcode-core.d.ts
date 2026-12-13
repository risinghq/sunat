// qrcode's main entry loads its PNG renderer, whose stream subclasses fail to
// load on a Worker. The core module builds the matrix alone. The `.js` is
// required: Node's ESM loader does not add an extension to a deep import,
// though a bundler does. Only what qr-draw.ts reads is typed, so a consumer
// needs no @types/qrcode and its Node types.
declare module "qrcode/lib/core/qrcode.js" {
  export function create(
    text: string,
    options: { errorCorrectionLevel: "L" | "M" | "Q" | "H" },
  ): {
    modules: { size: number; get(row: number, col: number): number };
  };
}

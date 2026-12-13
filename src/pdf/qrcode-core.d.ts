// qrcode's main entry loads its PNG renderer, whose stream subclasses fail to
// load on a Worker. The core module builds the matrix alone, and @types/qrcode
// types only the main entry. The `.js` is required: Node's ESM loader does not
// add an extension to a deep import, though a bundler does.
declare module "qrcode/lib/core/qrcode.js" {
  export { create } from "qrcode";
}

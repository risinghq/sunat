// Vector squares, not a raster image or a QR web service: no network fetch at
// render time, and it stays crisp printed at any size.

// The reference makes a consumer's compiler load the declaration too. An
// import cannot load an ambient module declaration.
// oxlint-disable-next-line typescript/triple-slash-reference
/// <reference path="./qrcode-core.d.ts" />
import { rgb } from "@cantoo/pdf-lib";
import type { PDFPage } from "@cantoo/pdf-lib";
import { create } from "qrcode/lib/core/qrcode.js";

export const QR_DARK = "#171717";
const DARK = rgb(0x17 / 255, 0x17 / 255, 0x17 / 255);

/** A run of dark modules in one row, from `start` up to but not including `end`. */
export interface QrRun {
  row: number;
  start: number;
  end: number;
}

/** The code's width in modules and its dark runs, rows counted from the top. */
export function qrRuns(data: string): { modules: number; runs: QrRun[] } {
  const { modules } = create(data, { errorCorrectionLevel: "M" });
  const runs: QrRun[] = [];
  for (let row = 0; row < modules.size; row++) {
    let col = 0;
    while (col < modules.size) {
      if (!modules.get(row, col)) {
        col++;
        continue;
      }
      const start = col;
      while (col < modules.size && modules.get(row, col)) col++;
      runs.push({ row, start, end: col });
    }
  }
  return { modules: modules.size, runs };
}

/** Draws `data` as a QR code whose bottom-left corner is (x, y), in points. One rectangle per run. */
export function drawQr(
  page: PDFPage,
  data: string,
  x: number,
  y: number,
  size: number,
) {
  const { modules, runs } = qrRuns(data);
  const cell = size / modules;
  for (const { row, start, end } of runs) {
    page.drawRectangle({
      x: x + start * cell,
      y: y + size - (row + 1) * cell,
      width: (end - start) * cell,
      height: cell,
      color: DARK,
    });
  }
}

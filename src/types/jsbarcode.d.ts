// jsbarcode's encoders only (no drawing): we draw the bars ourselves as SVG (src/server/pdf/barcode.ts).
declare module "jsbarcode/bin/barcodes/CODE128" {
  export class CODE128 {
    constructor(data: string, options: Record<string, unknown>);
    valid(): boolean;
    encode(): { text: string; data: string };
  }
}

import qrcode from "qrcode-generator";

/** Margem branca exigida pelos leitores, em quadradinhos. */
const MARGEM = 4;

/** O QR como um caminho SVG: desenhado aqui mesmo, sem mandar o endereço a site nenhum. */
export function desenharQr(texto: string): { lado: number; caminho: string } {
  const qr = qrcode(0, "M");
  qr.addData(texto);
  qr.make();
  const n = qr.getModuleCount();
  let caminho = "";
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) if (qr.isDark(y, x)) caminho += `M${x + MARGEM} ${y + MARGEM}h1v1h-1z`;
  return { lado: n + MARGEM * 2, caminho };
}

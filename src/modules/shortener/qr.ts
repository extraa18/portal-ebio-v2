import QRCode from "qrcode";

/**
 * Official E-BIO QR styling constants (PRD 4.1 & DEC-012):
 * - High-contrast E-BIO Navy (#104A7B) modules over pure white (#FFFFFF)
 *   for reliable smartphone camera scanning (9.1:1 contrast; never yellow-on-white).
 * - Error correction level "Q" (25%) + generous quiet zone (`margin: 3`) for printed posters.
 */
export const EBIO_QR_COLORS = {
  dark: "#104A7B",
  light: "#FFFFFF",
} as const;

export async function generateEbioQrSvg(url: string): Promise<string> {
  return QRCode.toString(url, {
    type: "svg",
    errorCorrectionLevel: "Q",
    margin: 3,
    width: 320,
    color: {
      dark: EBIO_QR_COLORS.dark,
      light: EBIO_QR_COLORS.light,
    },
  });
}

export async function generateEbioQrPngDataUrl(url: string, width = 1024): Promise<string> {
  return QRCode.toDataURL(url, {
    type: "image/png",
    errorCorrectionLevel: "Q",
    margin: 3,
    width,
    color: {
      dark: EBIO_QR_COLORS.dark,
      light: EBIO_QR_COLORS.light,
    },
  });
}

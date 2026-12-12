import QRCode from "qrcode";

/**
 * Standard high-contrast QR styling constants (PRD 4.1 & DEC-012):
 * - Classic black (#000000) modules over pure white (#FFFFFF) for maximum
 *   21:1 scan reliability across printed posters and low-light phone cameras.
 * - Error correction level "Q" (25%) + generous quiet zone (`margin: 3`).
 */
export const EBIO_QR_COLORS = {
  dark: "#000000",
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

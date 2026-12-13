import { ImageResponse } from "next/og";

export const alt = "Portal E-BIO PENS — Layanan Operasional & Pemendek Tautan";
export const size = {
  width: 1200,
  height: 630,
};
export const contentType = "image/png";

export default function OpenGraphImage() {
  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        backgroundColor: "#092A47",
        color: "#FFFFFF",
        fontFamily: "sans-serif",
        position: "relative",
      }}
    >
      {/* Official E-BIO top accent bar (Navy 75% + Gold 25%) */}
      <div style={{ display: "flex", width: "100%", height: "14px" }}>
        <div style={{ width: "75%", height: "100%", backgroundColor: "#104A7B" }} />
        <div style={{ width: "25%", height: "100%", backgroundColor: "#F2CA13" }} />
      </div>

      {/* Main Content */}
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          flex: 1,
          padding: "56px 72px 60px",
        }}
      >
        {/* Eyebrow */}
        <div style={{ display: "flex", alignItems: "center", gap: "14px" }}>
          <div
            style={{
              backgroundColor: "#F2CA13",
              color: "#131313",
              fontSize: "18px",
              fontWeight: 800,
              letterSpacing: "0.08em",
              padding: "8px 18px",
              borderRadius: "8px",
            }}
          >
            E-BIO PENS
          </div>
          <div
            style={{
              color: "#D4E4F3",
              fontSize: "20px",
              fontWeight: 600,
            }}
          >
            EEPIS Bidikmisi Organization
          </div>
        </div>

        {/* Title & Subtitle */}
        <div style={{ display: "flex", flexDirection: "column", gap: "18px", maxWidth: "960px" }}>
          <div
            style={{
              fontSize: "64px",
              fontWeight: 800,
              lineHeight: 1.08,
              letterSpacing: "-0.02em",
              color: "#FFFFFF",
            }}
          >
            Portal Layanan Operasional &amp; Pemendek Tautan
          </div>
          <div
            style={{
              fontSize: "26px",
              lineHeight: 1.45,
              color: "#D4E4F3",
            }}
          >
            Satu pintu untuk Permintaan Surat, Request &amp; Konsul Desain MEDFO, Peminjaman
            Inventaris, Pelacakan Tiket, dan Pemendek Tautan.
          </div>
        </div>

        {/* Service Pills Row */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            borderTop: "1px solid rgba(255, 255, 255, 0.18)",
            paddingTop: "24px",
          }}
        >
          <div style={{ display: "flex", gap: "12px" }}>
            {["SRT · Surat", "DSN · Desain", "KSL · Konsul", "INV · Inventaris", "Shortener"].map(
              (label) => (
                <div
                  key={label}
                  style={{
                    backgroundColor: "rgba(255, 255, 255, 0.1)",
                    border: "1px solid rgba(255, 255, 255, 0.2)",
                    color: "#FFFFFF",
                    fontSize: "17px",
                    fontWeight: 700,
                    padding: "8px 16px",
                    borderRadius: "8px",
                  }}
                >
                  {label}
                </div>
              ),
            )}
          </div>
        </div>
      </div>
    </div>,
    size,
  );
}

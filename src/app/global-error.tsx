"use client";

interface GlobalErrorProps {
  error: Error & { digest?: string };
  reset: () => void;
}

export default function GlobalError({ error, reset }: GlobalErrorProps) {
  return (
    <html lang="id">
      <body
        style={{
          margin: 0,
          minHeight: "100vh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: "24px",
          backgroundColor: "#F8F7F4",
          color: "#131313",
          fontFamily: "system-ui, -apple-system, sans-serif",
        }}
      >
        <main
          style={{
            maxWidth: "460px",
            width: "100%",
            backgroundColor: "#FFFFFF",
            border: "1px solid #DDE5EE",
            borderTop: "4px solid #CE1F49",
            borderRadius: "16px",
            padding: "28px",
          }}
        >
          <p
            style={{
              margin: "0 0 8px",
              fontSize: "12px",
              fontWeight: 700,
              letterSpacing: "0.06em",
              color: "#104A7B",
              textTransform: "uppercase",
            }}
          >
            Portal E-BIO PENS
          </p>
          <h1 style={{ margin: "0 0 10px", fontSize: "20px", color: "#092A47" }}>
            Terjadi gangguan tak terduga
          </h1>
          <p style={{ margin: "0 0 20px", fontSize: "14px", lineHeight: 1.6, color: "#4A5968" }}>
            Halaman tidak dapat ditampilkan sementara waktu. Coba muat ulang halaman atau kembali ke
            beranda portal.
          </p>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "10px" }}>
            <button
              type="button"
              onClick={() => reset()}
              style={{
                backgroundColor: "#104A7B",
                color: "#FFFFFF",
                border: "none",
                borderRadius: "10px",
                padding: "10px 18px",
                fontSize: "14px",
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              Muat Ulang
            </button>
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
            <a
              href="/"
              style={{
                display: "inline-flex",
                alignItems: "center",
                backgroundColor: "#FFFFFF",
                color: "#092A47",
                border: "1px solid #C6D4E3",
                borderRadius: "10px",
                padding: "10px 18px",
                fontSize: "14px",
                fontWeight: 600,
                textDecoration: "none",
              }}
            >
              Kembali ke Beranda
            </a>
          </div>
          {error.digest ? (
            <p style={{ margin: "16px 0 0", fontSize: "11px", color: "#6A7786" }}>
              Kode referensi: {error.digest}
            </p>
          ) : null}
        </main>
      </body>
    </html>
  );
}

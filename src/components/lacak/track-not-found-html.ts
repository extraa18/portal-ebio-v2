/**
 * Single static, input-independent HTML source for `/lacak/*` HTTP 404 responses (F-15 / DEC-024).
 *
 * Shared by:
 * - `src/proxy.ts`: returned directly as `new NextResponse(TRACK_NOT_FOUND_DOCUMENT_HTML, { status: 404 })`
 *   without `NextResponse.rewrite`, guaranteeing mathematically byte-identical bodies regardless of
 *   the requested path (`<script>`, unicode, 2,000-char segments, existing vs missing codes).
 * - `src/components/lacak/track-not-found-view.tsx` (`src/app/lacak/not-found.tsx`): renders the
 *   exact same `TRACK_NOT_FOUND_MAIN_HTML` and `TRACK_NOT_FOUND_CARD_CSS` so both fallback surfaces
 *   stay visually and structurally identical.
 */

export const TRACK_NOT_FOUND_TITLE = "Lacak Status Tiket | Portal E-BIO PENS";

export const TRACK_NOT_FOUND_CARD_CSS = `
.tnf-wrap {
  max-width: 36rem;
  margin: 0 auto;
  padding: 2.5rem 1rem;
  display: flex;
  flex-direction: column;
  gap: 1.5rem;
}
@media (min-width: 640px) {
  .tnf-wrap {
    padding: 4rem 1.5rem;
  }
}
.tnf-back {
  display: inline-flex;
  align-items: center;
  gap: 0.375rem;
  width: fit-content;
  color: #57554f;
  font-size: 0.875rem;
  font-weight: 500;
  text-decoration: none;
  border-radius: 0.375rem;
}
.tnf-back:hover {
  color: #104a7b;
}
.tnf-card {
  background: #ffffff;
  border: 1px solid #dcd9d0;
  border-radius: 1rem;
  box-shadow: 0 1px 2px rgba(9, 42, 71, 0.05);
  padding: 1.5rem;
  display: flex;
  flex-direction: column;
  gap: 1.25rem;
}
.tnf-card-head {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}
.tnf-head-row {
  display: flex;
  align-items: center;
  gap: 0.75rem;
}
.tnf-icon-box {
  width: 2.75rem;
  height: 2.75rem;
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 0.75rem;
  border: 1px solid #dcd9d0;
  background: #f1efea;
  color: #104a7b;
}
.tnf-eyebrow {
  margin: 0;
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 0.75rem;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: #57554f;
}
.tnf-title {
  margin: 0.125rem 0 0;
  font-size: 1.5rem;
  line-height: 1.25;
  font-weight: 700;
  letter-spacing: -0.02em;
  color: #092a47;
}
.tnf-desc {
  margin: 0;
  font-size: 0.9375rem;
  line-height: 1.6;
  color: #57554f;
}
.tnf-code {
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 0.875rem;
  color: #131313;
  background: #f1efea;
  border: 1px solid #dcd9d0;
  border-radius: 0.375rem;
  padding: 0.0625rem 0.375rem;
}
.tnf-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.625rem;
}
.tnf-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.5rem;
  min-height: 2.75rem;
  padding: 0.625rem 1.125rem;
  border-radius: 0.625rem;
  font-size: 0.875rem;
  font-weight: 600;
  text-decoration: none;
  border: 1px solid transparent;
  transition: background-color 150ms ease, border-color 150ms ease, color 150ms ease;
}
.tnf-btn-primary {
  background: #104a7b;
  color: #ffffff;
}
.tnf-btn-primary:hover {
  background: #0c3b63;
}
.tnf-btn-outline {
  background: #ffffff;
  border-color: #8c8980;
  color: #131313;
}
.tnf-btn-outline:hover {
  background: #f1efea;
}
.tnf-back:focus-visible,
.tnf-btn:focus-visible {
  outline: 2px solid #104a7b;
  outline-offset: 2px;
}
`.trim();

export const TRACK_NOT_FOUND_MAIN_HTML = `
<div class="tnf-wrap">
  <a href="/" class="tnf-back">
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="m12 19-7-7 7-7"></path>
      <path d="M19 12H5"></path>
    </svg>
    <span>Kembali ke Beranda</span>
  </a>

  <section class="tnf-card" aria-labelledby="tnf-heading">
    <div class="tnf-card-head">
      <div class="tnf-head-row">
        <span class="tnf-icon-box" aria-hidden="true">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M14 2v4a2 2 0 0 0 2 2h4"></path>
            <path d="M4.268 21a2 2 0 0 0 1.727 1H18a2 2 0 0 0 2-2V7l-5-5H6a2 2 0 0 0-2 2v3"></path>
            <path d="m9 18-1.5-1.5"></path>
            <circle cx="5" cy="14" r="3"></circle>
          </svg>
        </span>
        <div>
          <p class="tnf-eyebrow">Pelacakan Tiket</p>
          <h1 id="tnf-heading" class="tnf-title">Tiket tidak ditemukan</h1>
        </div>
      </div>
      <p class="tnf-desc">
        Pastikan kamu memasukkan kode lacak lengkap yang diberikan saat pengajuan (contoh:
        <code class="tnf-code">SRT-0142-k7m2x9q4</code>) atau membuka langsung tautan lacak dari
        pesan WhatsApp. Tiket yang tautannya diperbarui atau sudah dihapus tidak lagi tersedia pada
        tautan lama.
      </p>
    </div>

    <div class="tnf-actions">
      <a href="/#lacak" class="tnf-btn tnf-btn-primary">Lacak Kode Lain</a>
      <a href="/sop/surat" class="tnf-btn tnf-btn-outline">Ajukan Permintaan Surat</a>
      <a href="/" class="tnf-btn tnf-btn-outline">Kembali ke Beranda</a>
    </div>
  </section>
</div>
`.trim();

const TRACK_NOT_FOUND_SHELL_CSS = `
*, *::before, *::after {
  box-sizing: border-box;
}
html, body {
  margin: 0;
  padding: 0;
  min-height: 100%;
  background: #f8f7f4;
  color: #131313;
  font-family: ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  -webkit-font-smoothing: antialiased;
}
.tnf-shell {
  min-height: 100vh;
  display: flex;
  flex-direction: column;
}
.tnf-header {
  position: sticky;
  top: 0;
  z-index: 40;
  background: rgba(255, 255, 255, 0.96);
  border-bottom: 1px solid #dcd9d0;
}
.tnf-ribbon {
  display: flex;
  height: 3px;
  width: 100%;
}
.tnf-ribbon-navy {
  width: 75%;
  background: #104a7b;
}
.tnf-ribbon-gold {
  width: 25%;
  background: #f2ca13;
}
.tnf-header-inner {
  max-width: 72rem;
  margin: 0 auto;
  height: 4rem;
  padding: 0 1rem;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
}
@media (min-width: 640px) {
  .tnf-header-inner {
    padding: 0 1.5rem;
  }
}
.tnf-brand {
  display: inline-flex;
  align-items: center;
  gap: 0.625rem;
  text-decoration: none;
  color: inherit;
  border-radius: 0.625rem;
  padding: 0.25rem 0.5rem 0.25rem 0;
}
.tnf-logo-box {
  width: 2.25rem;
  height: 2.25rem;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: 1px solid #dcd9d0;
  border-radius: 0.625rem;
  background: #ffffff;
  flex-shrink: 0;
}
.tnf-brand-text {
  display: flex;
  flex-direction: column;
  min-width: 0;
}
.tnf-brand-title-row {
  display: flex;
  align-items: center;
  gap: 0.375rem;
}
.tnf-brand-title {
  font-size: 1rem;
  font-weight: 800;
  color: #092a47;
  letter-spacing: -0.02em;
}
.tnf-brand-badge {
  display: none;
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 0.625rem;
  font-weight: 600;
  color: #104a7b;
  background: #edf4fa;
  border: 1px solid #a9c9e7;
  border-radius: 0.375rem;
  padding: 0.125rem 0.375rem;
}
@media (min-width: 640px) {
  .tnf-brand-badge {
    display: inline-block;
  }
}
.tnf-brand-sub {
  font-size: 0.6875rem;
  font-weight: 500;
  color: #57554f;
}
.tnf-nav {
  display: none;
}
@media (min-width: 768px) {
  .tnf-nav {
    display: block;
  }
}
.tnf-nav-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  align-items: center;
  gap: 0.25rem;
}
.tnf-nav-link {
  display: inline-flex;
  align-items: center;
  min-height: 2.5rem;
  padding: 0 0.875rem;
  border-radius: 0.625rem;
  font-size: 0.875rem;
  font-weight: 500;
  color: #57554f;
  text-decoration: none;
}
.tnf-nav-link:hover {
  background: #f1efea;
  color: #131313;
}
.tnf-admin-link {
  display: inline-flex;
  align-items: center;
  gap: 0.375rem;
  min-height: 2.25rem;
  padding: 0 0.75rem;
  border-radius: 0.625rem;
  border: 1px solid #8c8980;
  background: #ffffff;
  color: #131313;
  font-size: 0.8125rem;
  font-weight: 600;
  text-decoration: none;
}
.tnf-admin-link:hover {
  background: #f1efea;
}
.tnf-page-main {
  flex: 1;
}
.tnf-footer {
  background: #092a47;
  border-top: 4px solid #f2ca13;
  color: #ffffff;
}
.tnf-footer-inner {
  max-width: 72rem;
  margin: 0 auto;
  padding: 2.5rem 1rem;
}
@media (min-width: 640px) {
  .tnf-footer-inner {
    padding: 3rem 1.5rem;
  }
}
.tnf-footer-grid {
  display: grid;
  gap: 2rem;
}
@media (min-width: 768px) {
  .tnf-footer-grid {
    grid-template-columns: 5fr 4fr 3fr;
  }
}
.tnf-footer-brand {
  display: flex;
  align-items: center;
  gap: 0.75rem;
}
.tnf-footer-title {
  margin: 0;
  font-size: 1.125rem;
  font-weight: 700;
  color: #ffffff;
}
.tnf-footer-sub {
  margin: 0.125rem 0 0;
  font-size: 0.75rem;
  color: #a9c9e7;
}
.tnf-footer-heading {
  margin: 0 0 0.75rem;
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 0.75rem;
  font-weight: 600;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  color: #f2ca13;
}
.tnf-footer-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}
.tnf-footer-link {
  color: #d4e4f3;
  font-size: 0.875rem;
  text-decoration: none;
}
.tnf-footer-link:hover {
  color: #f2ca13;
}
.tnf-footer-bottom {
  margin-top: 2rem;
  padding-top: 1.25rem;
  border-top: 1px solid rgba(255, 255, 255, 0.16);
  font-size: 0.75rem;
  color: #a9c9e7;
}
.tnf-brand:focus-visible,
.tnf-nav-link:focus-visible,
.tnf-admin-link:focus-visible,
.tnf-footer-link:focus-visible {
  outline: 2px solid #f2ca13;
  outline-offset: 2px;
}
`.trim();

/**
 * Frozen static HTML5 document returned directly by `src/proxy.ts` with HTTP 404.
 * Zero request-derived data, zero script execution, zero Next.js RSC flight payload.
 */
export const TRACK_NOT_FOUND_DOCUMENT_HTML = `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="robots" content="noindex, nofollow, nocache" />
  <meta name="referrer" content="no-referrer" />
  <title>${TRACK_NOT_FOUND_TITLE}</title>
  <link rel="icon" href="/icon.png" />
  <style>${TRACK_NOT_FOUND_SHELL_CSS}
${TRACK_NOT_FOUND_CARD_CSS}</style>
</head>
<body>
  <div class="tnf-shell">
    <header class="tnf-header">
      <div class="tnf-ribbon" aria-hidden="true">
        <span class="tnf-ribbon-navy"></span>
        <span class="tnf-ribbon-gold"></span>
      </div>
      <div class="tnf-header-inner">
        <a href="/" class="tnf-brand">
          <span class="tnf-logo-box">
            <img src="/assets/logo ebio/logo ebio_logo ebio.png" alt="Logo E-BIO PENS" width="28" height="28" />
          </span>
          <span class="tnf-brand-text">
            <span class="tnf-brand-title-row">
              <span class="tnf-brand-title">Portal E-BIO</span>
              <span class="tnf-brand-badge">PENS</span>
            </span>
            <span class="tnf-brand-sub">Layanan Operasional &amp; Tautan</span>
          </span>
        </a>
        <nav aria-label="Utama" class="tnf-nav">
          <ul class="tnf-nav-list">
            <li><a href="/" class="tnf-nav-link">Beranda</a></li>
            <li><a href="/pendekkan" class="tnf-nav-link">Pendekkan</a></li>
            <li><a href="/#layanan" class="tnf-nav-link">Layanan SOP</a></li>
            <li><a href="/#lacak" class="tnf-nav-link">Lacak Tiket</a></li>
          </ul>
        </nav>
        <a href="/admin" class="tnf-admin-link">Admin</a>
      </div>
    </header>
    <main id="konten-utama" tabindex="-1" class="tnf-page-main">
      ${TRACK_NOT_FOUND_MAIN_HTML}
    </main>
    <footer class="tnf-footer">
      <div class="tnf-footer-inner">
        <div class="tnf-footer-grid">
          <div class="tnf-footer-brand">
            <img src="/assets/logo ebio/logo ebio-white_logo ebio.png" alt="Logo E-BIO PENS" width="32" height="36" loading="lazy" />
            <div>
              <p class="tnf-footer-title">Portal E-BIO PENS</p>
              <p class="tnf-footer-sub">EEPIS Bidikmisi Organization</p>
            </div>
          </div>
          <div>
            <h2 class="tnf-footer-heading">Layanan Portal</h2>
            <ul class="tnf-footer-list">
              <li><a href="/sop/surat" class="tnf-footer-link">Permintaan Surat (SRT)</a></li>
              <li><a href="/sop/desain" class="tnf-footer-link">Request Desain MEDFO (DSN)</a></li>
              <li><a href="/sop/konsul" class="tnf-footer-link">Konsul Desain MEDFO (KSL)</a></li>
              <li><a href="/sop/inventaris" class="tnf-footer-link">Inventaris E-BIO (INV)</a></li>
              <li><a href="/pendekkan" class="tnf-footer-link">Pemendek Tautan &amp; QR Code</a></li>
            </ul>
          </div>
          <div>
            <h2 class="tnf-footer-heading">Akses &amp; Pengelolaan</h2>
            <ul class="tnf-footer-list">
              <li><a href="/#lacak" class="tnf-footer-link">Lacak Status Tiket</a></li>
              <li><a href="/admin" class="tnf-footer-link">Admin Panel Pengurus</a></li>
              <li><a href="/privasi" class="tnf-footer-link">Kebijakan Privasi</a></li>
            </ul>
          </div>
        </div>
        <div class="tnf-footer-bottom">
          Dikelola oleh Departemen Media &amp; Informasi — E-BIO PENS.
        </div>
      </div>
    </footer>
  </div>
</body>
</html>`;

const TRACK_UNAVAILABLE_MAIN_HTML = `
<div class="tnf-wrap">
  <a href="/" class="tnf-back">
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="m12 19-7-7 7-7"></path>
      <path d="M19 12H5"></path>
    </svg>
    <span>Kembali ke Beranda</span>
  </a>

  <section class="tnf-card" aria-labelledby="tnf-unavailable-heading">
    <div class="tnf-card-head">
      <div class="tnf-head-row">
        <span class="tnf-icon-box" aria-hidden="true">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"></path>
            <path d="M12 9v4"></path>
            <path d="M12 17h.01"></path>
          </svg>
        </span>
        <div>
          <p class="tnf-eyebrow">Pelacakan Tiket</p>
          <h1 id="tnf-unavailable-heading" class="tnf-title">Layanan sementara tidak tersedia</h1>
        </div>
      </div>
      <p class="tnf-desc">
        Sistem pelacakan tiket sedang mengalami gangguan sementara. Silakan muat ulang halaman ini
        beberapa saat lagi atau kembali ke beranda Portal E-BIO.
      </p>
    </div>

    <div class="tnf-actions">
      <a href="/" class="tnf-btn tnf-btn-primary">Kembali ke Beranda</a>
      <a href="/#lacak" class="tnf-btn tnf-btn-outline">Lacak Kode Lain</a>
    </div>
  </section>
</div>
`.trim();

/**
 * Frozen static HTML5 document returned directly by `src/proxy.ts` with HTTP 503 (NEW-08).
 * Fail-closed fallback when DB or server security configuration is temporarily unavailable.
 * Zero request-derived data, zero env var names, zero error details.
 */
export const TRACK_SERVICE_UNAVAILABLE_DOCUMENT_HTML = TRACK_NOT_FOUND_DOCUMENT_HTML.replace(
  TRACK_NOT_FOUND_MAIN_HTML,
  TRACK_UNAVAILABLE_MAIN_HTML,
);

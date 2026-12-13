import { describe, expect, it } from "vitest";
import {
  buildTicketInlineKeyboard,
  escapeTelegramHtml,
  formatTelegramActorName,
  formatTelegramTicketHtml,
  isTelegramButtonUrlSafe,
  TELEGRAM_SAFE_HTML_LIMIT,
  truncateTelegramHtmlSafely,
} from "./formatter";
import { getRetryDelaySeconds } from "./queue";
import { DEFAULT_TELEGRAM_ROUTING, telegramRoutingMapSchema } from "./types";
import { parseTelegramCommand, parseTicketCallbackData, verifySecretToken } from "./webhook";

describe("escapeTelegramHtml", () => {
  it("escapes HTML control characters to prevent broken formatting or injection", () => {
    expect(escapeTelegramHtml('<script>alert("x")</script> & A > B')).toBe(
      "&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; A &gt; B",
    );
  });

  it("truncates long Telegram HTML safely without splitting tags or entities (&amp;, &lt;, <b>, <a>; F-17)", () => {
    const repeated = `<b>Item &amp; &lt;Tag&gt; &quot;Quote&quot;</b> `;
    const hugeBody = repeated.repeat(200); // > 9,000 chars
    const footer = `🔎 <b>Lacak publik:</b> https://portal-ebio.test/lacak/DSN-0001-k7m2x9q4`;

    const result = truncateTelegramHtmlSafely(hugeBody, TELEGRAM_SAFE_HTML_LIMIT, footer);
    expect(result.length).toBeLessThanOrEqual(TELEGRAM_SAFE_HTML_LIMIT);
    expect(result).toContain(footer);
    // Zero split HTML entities
    expect(result.replace(/&(?:amp|lt|gt|quot);/g, "")).not.toContain("&");
    // Balanced <b> and <i> tags
    const openB = (result.match(/<b>/g) ?? []).length;
    const closeB = (result.match(/<\/b>/g) ?? []).length;
    expect(openB).toBe(closeB);
    const openI = (result.match(/<i>/g) ?? []).length;
    const closeI = (result.match(/<\/i>/g) ?? []).length;
    expect(openI).toBe(closeI);
  });
});

describe("buildTicketInlineKeyboard & isTelegramButtonUrlSafe", () => {
  it("allows public HTTPS URLs and rejects localhost or HTTP URLs", () => {
    expect(isTelegramButtonUrlSafe("https://portal-ebio-v2.vercel.app/admin")).toBe(true);
    expect(isTelegramButtonUrlSafe("http://localhost:3000/admin")).toBe(false);
    expect(isTelegramButtonUrlSafe("https://localhost:3000/admin")).toBe(false);
    expect(isTelegramButtonUrlSafe("not-a-url")).toBe(false);
  });

  it("returns Ambil, Selesai, and Buka di Admin buttons for baru tickets on HTTPS", () => {
    const markup = buildTicketInlineKeyboard({
      ticketId: 42,
      status: "baru",
      adminUrl: "https://portal-ebio-v2.vercel.app/admin",
      trackingUrl: "https://portal-ebio-v2.vercel.app/lacak/SRT-0042",
    });

    expect(markup?.inline_keyboard).toHaveLength(2);
    expect(markup?.inline_keyboard[0]?.map((b) => b.callback_data)).toEqual([
      "ticket:claim:42",
      "ticket:complete:42",
    ]);
    expect(markup?.inline_keyboard[1]?.[0]?.url).toBe("https://portal-ebio-v2.vercel.app/admin");
  });

  it("omits Ambil on diproses and removes action buttons on selesai", () => {
    const processing = buildTicketInlineKeyboard({
      ticketId: 42,
      status: "diproses",
      adminUrl: "https://portal-ebio-v2.vercel.app/admin",
      trackingUrl: "https://portal-ebio-v2.vercel.app/lacak/SRT-0042",
    });
    expect(processing?.inline_keyboard[0]?.[0]?.callback_data).toBe("ticket:complete:42");

    const done = buildTicketInlineKeyboard({
      ticketId: 42,
      status: "selesai",
      adminUrl: "https://portal-ebio-v2.vercel.app/admin",
      trackingUrl: "https://portal-ebio-v2.vercel.app/lacak/SRT-0042",
    });
    expect(done?.inline_keyboard[0]?.every((b) => !b.callback_data && Boolean(b.url))).toBe(true);
  });

  it("omits localhost URL button safely so local sendMessage never fails with BUTTON_URL_INVALID", () => {
    const localMarkup = buildTicketInlineKeyboard({
      ticketId: 7,
      status: "baru",
      adminUrl: "http://localhost:3000/admin",
      trackingUrl: "http://localhost:3000/lacak/SRT-0007",
    });
    expect(localMarkup?.inline_keyboard).toHaveLength(1);
    expect(localMarkup?.inline_keyboard[0]?.map((b) => b.callback_data)).toEqual([
      "ticket:claim:7",
      "ticket:complete:7",
    ]);
  });
});

describe("formatTelegramTicketHtml", () => {
  it("escapes user-provided HTML tags and formats status, assignee, and clickable WA link", () => {
    const html = formatTelegramTicketHtml({
      ticket: {
        code: "SRT-0001",
        service: "surat",
        status: "diproses",
        title: "Seminar <Cepat> & Resmi",
        department: "MEDFO",
        dueDate: "2026-12-19",
        assignedName: "Nadia <Sekre>",
        requesterName: "Rina",
        requesterContact: "6281234567890",
        payload: {
          departemen: "MEDFO",
          jenisSurat: "Undangan",
          namaKegiatan: "Seminar <Cepat> & Resmi",
          ditujukanUntuk: "Wadir 3",
          tanggalAcara: "2026-12-20",
          tempat: "Auditorium",
          tanpaJamKhusus: true,
          deadlineSurat: "2026-12-19",
          namaPj: "Rina",
          nrpPj: "2122600001",
          kontakPj: "6281234567890",
          namaKetupel: "Dimas",
          nrpKetupel: "2122600042",
        },
      },
      trackingUrl: "https://portal-ebio-v2.vercel.app/lacak/SRT-0001",
      adminUrl: "https://portal-ebio-v2.vercel.app/admin",
    });

    expect(html).toContain("<b>[SRT-0001] PERMINTAAN SURAT</b>");
    expect(html).toContain("Ditangani oleh: <b>Nadia &lt;Sekre&gt;</b>");
    expect(html).toContain("Seminar &lt;Cepat&gt; &amp; Resmi");
    expect(html).toContain('<a href="https://wa.me/6281234567890">081234567890</a>');
    expect(html).toContain("Tidak memerlukan jam khusus");
    expect(html).toContain("https://portal-ebio-v2.vercel.app/lacak/SRT-0001");
  });

  it("formats Request Desain (DSN) with multi-URL references & escaped HTML", () => {
    const html = formatTelegramTicketHtml({
      ticket: {
        code: "DSN-0005",
        service: "desain",
        status: "baru",
        title: "Poster <Seminar> & Talkshow",
        department: "PSDM",
        dueDate: "2026-12-23",
        assignedName: null,
        requesterName: "Rina",
        requesterContact: "6281234567890",
        payload: {
          departemen: "PSDM",
          namaKegiatan: "Poster <Seminar> & Talkshow",
          temaKegiatan: "Kolaborasi",
          taglineKegiatan: "#EBIO",
          tujuanKegiatan: "Publikasi acara",
          jenisDesain: ["Feed Instagram", "Poster / Pamflet"],
          dipublikasiDi: ["Instagram E-BIO"],
          tanggalPublikasi: "2026-12-23",
          referensiDesain: ["https://drive.google.com/a", "https://pinterest.com/b"],
          namaPj: "Rina",
          nrpPj: "2122600001",
          kontakPj: "6281234567890",
          namaKetupel: "Dimas",
          nrpKetupel: "2122600042",
        },
      },
      trackingUrl: "https://portal-ebio-v2.vercel.app/lacak/DSN-0005",
      adminUrl: "https://portal-ebio-v2.vercel.app/admin",
    });

    expect(html).toContain("<b>[DSN-0005] REQUEST DESAIN</b>");
    expect(html).toContain("Feed Instagram, Poster / Pamflet");
    expect(html).toContain("1. https://drive.google.com/a");
    expect(html).toContain("2. https://pinterest.com/b");
    expect(html).toContain("Poster &lt;Seminar&gt; &amp; Talkshow");
  });

  it("formats Telegram actor names cleanly", () => {
    expect(formatTelegramActorName({ id: 1, first_name: "Ayu", last_name: "Putri" })).toBe(
      "Ayu Putri",
    );
    expect(formatTelegramActorName({ id: 2, first_name: "", username: "sekre_ebio" })).toBe(
      "@sekre_ebio",
    );
  });
});

describe("webhook parsers & security verification", () => {
  it("parses /status, /bantuan, /help, and /id including @botusername suffixes", () => {
    expect(parseTelegramCommand("/status SRT-0001")).toEqual({
      command: "status",
      arg: "SRT-0001",
    });
    expect(parseTelegramCommand("/status@ebio_pens_bot srt-0042")).toEqual({
      command: "status",
      arg: "srt-0042",
    });
    expect(parseTelegramCommand("/bantuan@ebio_pens_bot")).toEqual({
      command: "bantuan",
      arg: "",
    });
    expect(parseTelegramCommand("/id")).toEqual({ command: "id", arg: "" });
    expect(parseTelegramCommand("Halo semua")).toBeNull();
  });

  it("parses valid ticket callback_data and rejects tampered payloads", () => {
    expect(parseTicketCallbackData("ticket:claim:12")).toEqual({
      action: "claim",
      ticketId: 12,
    });
    expect(parseTicketCallbackData("ticket:complete:99")).toEqual({
      action: "complete",
      ticketId: 99,
    });
    expect(parseTicketCallbackData("ticket:delete:12")).toBeNull();
    expect(parseTicketCallbackData("ticket:claim:-1")).toBeNull();
    expect(parseTicketCallbackData("random")).toBeNull();
  });

  it("verifies webhook secret token strictly in constant time", () => {
    expect(verifySecretToken("super-secret-token", "super-secret-token")).toBe(true);
    expect(verifySecretToken("wrong-token", "super-secret-token")).toBe(false);
    expect(verifySecretToken(null, "super-secret-token")).toBe(false);
    expect(verifySecretToken("any", null)).toBe(false);
  });
});

describe("telegram routing validation & retry backoff", () => {
  it("validates routing entries and blocks enabling without chatId", () => {
    expect(telegramRoutingMapSchema.safeParse(DEFAULT_TELEGRAM_ROUTING).success).toBe(true);

    const enabledWithoutChat = {
      ...DEFAULT_TELEGRAM_ROUTING,
      surat: { chatId: "", threadId: 5, enabled: true },
    };
    expect(telegramRoutingMapSchema.safeParse(enabledWithoutChat).success).toBe(false);

    const validEnabled = {
      ...DEFAULT_TELEGRAM_ROUTING,
      surat: { chatId: "-1002345678901", threadId: 12, enabled: true },
    };
    expect(telegramRoutingMapSchema.safeParse(validEnabled).success).toBe(true);
  });

  it("computes progressive backoff delays capped at 1 hour", () => {
    expect(getRetryDelaySeconds(1)).toBe(60);
    expect(getRetryDelaySeconds(2)).toBe(300);
    expect(getRetryDelaySeconds(3)).toBe(900);
    expect(getRetryDelaySeconds(4)).toBe(1800);
    expect(getRetryDelaySeconds(5)).toBe(3600);
    expect(getRetryDelaySeconds(99)).toBe(3600);
  });
});

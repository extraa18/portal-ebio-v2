import { describe, expect, it, vi } from "vitest";
import { fetchJsonWithFeedback } from "./client-fetch";
import {
  prefersReducedMotion,
  resolveScrollBehavior,
  revealFeedbackElement,
} from "./use-feedback-scroll";

function makeFakeElement(tagName: string, callLog: string[]) {
  return {
    tagName: tagName.toUpperCase(),
    blur: vi.fn(() => callLog.push(`blur:${tagName}`)),
    focus: vi.fn((opts?: FocusOptions) =>
      callLog.push(`focus:${tagName}:${opts?.preventScroll ? "noScroll" : "scroll"}`),
    ),
    scrollIntoView: vi.fn((opts?: ScrollIntoViewOptions) =>
      callLog.push(`scroll:${tagName}:${opts?.behavior}:${opts?.block}`),
    ),
  };
}

describe("use-feedback-scroll helpers", () => {
  it("resolves scroll behavior to 'auto' when prefers-reduced-motion is active, else 'smooth'", () => {
    const winNormal = { matchMedia: vi.fn(() => ({ matches: false })) };
    const winReduced = { matchMedia: vi.fn(() => ({ matches: true })) };
    expect(prefersReducedMotion(winNormal)).toBe(false);
    expect(resolveScrollBehavior(winNormal)).toBe("smooth");
    expect(prefersReducedMotion(winReduced)).toBe(true);
    expect(resolveScrollBehavior(winReduced)).toBe("auto");
    expect(resolveScrollBehavior(undefined)).toBe("auto");
  });

  it("blurs focused input (iPhone Safari keyboard), calls focus({ preventScroll: true }), then calls scrollIntoView ONCE", () => {
    const log: string[] = [];
    const input = makeFakeElement("input", log);
    const alertBox = makeFakeElement("div", log);
    const win = {
      innerHeight: 800,
      matchMedia: () => ({ matches: false }),
    };
    const doc = {
      activeElement: input,
      documentElement: { scrollHeight: 2400 },
    };

    const res = revealFeedbackElement(alertBox as unknown as HTMLElement, {
      block: "center",
      focus: true,
      win,
      doc,
    });

    expect(res).toEqual({
      didFocus: true,
      didScroll: true,
      blurredActiveElement: true,
      behavior: "smooth",
      block: "center",
    });
    expect(log).toEqual(["blur:input", "focus:div:noScroll", "scroll:div:smooth:center"]);
    expect(alertBox.scrollIntoView).toHaveBeenCalledTimes(1);
    expect(alertBox.focus).toHaveBeenCalledWith({ preventScroll: true });
  });

  it("uses behavior 'auto' when prefers-reduced-motion is enabled and does not blur target field itself", () => {
    const log: string[] = [];
    const targetInput = makeFakeElement("input", log);
    const win = {
      innerHeight: 800,
      matchMedia: () => ({ matches: true }),
    };
    const doc = {
      activeElement: targetInput,
      documentElement: { scrollHeight: 1600 },
    };

    const res = revealFeedbackElement(targetInput as unknown as HTMLElement, {
      block: "center",
      focus: true,
      blurActiveInput: false,
      win,
      doc,
    });

    expect(res.behavior).toBe("auto");
    expect(res.blurredActiveElement).toBe(false);
    expect(log).toEqual(["focus:input:noScroll", "scroll:input:auto:center"]);
  });

  it("skips scrollIntoView on short pages that do not overflow vertically, while still focusing", () => {
    const log: string[] = [];
    const box = makeFakeElement("section", log);
    const win = { innerHeight: 800, matchMedia: () => ({ matches: false }) };
    const doc = { activeElement: null, documentElement: { scrollHeight: 790 } };

    const res = revealFeedbackElement(box as unknown as HTMLElement, {
      block: "start",
      focus: true,
      win,
      doc,
    });

    expect(res.didScroll).toBe(false);
    expect(res.didFocus).toBe(true);
    expect(box.scrollIntoView).not.toHaveBeenCalled();
    expect(box.focus).toHaveBeenCalledWith({ preventScroll: true });
  });
});

describe("fetchJsonWithFeedback error handling (offline, timeout, 429, 500, non-JSON)", () => {
  it("maps offline / TypeError fetch failures to a friendly Indonesian message", async () => {
    const fetchMock = vi.fn().mockRejectedValue(new TypeError("Failed to fetch"));
    const res = await fetchJsonWithFeedback(
      "/api/test",
      { method: "POST" },
      {
        fetchImpl: fetchMock,
        fallbackErrorMessage: "Gagal.",
        networkErrorMessage: "Koneksi terputus saat mengirim.",
      },
    );
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.isNetworkError).toBe(true);
      expect(res.isTimeout).toBe(false);
      expect(res.message).toBe("Koneksi terputus saat mengirim.");
    }
  });

  it("maps AbortError timeouts to a clear Indonesian timeout message", async () => {
    const abortErr = Object.assign(new Error("Aborted"), { name: "AbortError" });
    const fetchMock = vi.fn().mockRejectedValue(abortErr);
    const res = await fetchJsonWithFeedback(
      "/api/test",
      { method: "POST" },
      {
        fetchImpl: fetchMock,
        timeoutMs: 100,
      },
    );
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.isTimeout).toBe(true);
      expect(res.message).toMatch(/waktu tunggu|timeout/i);
    }
  });

  it("handles HTTP 429 and non-JSON 500 HTML responses without throwing", async () => {
    const fetch429 = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ ok: false }), {
        status: 429,
        headers: { "content-type": "application/json" },
      }),
    );
    const r429 = await fetchJsonWithFeedback(
      "/api/test",
      { method: "POST" },
      { fetchImpl: fetch429 },
    );
    expect(r429.ok).toBe(false);
    if (!r429.ok) {
      expect(r429.status).toBe(429);
      expect(r429.message).toMatch(/terlalu banyak/i);
    }

    const fetch500Html = vi.fn().mockResolvedValue(
      new Response("<html><body>502 Bad Gateway</body></html>", {
        status: 502,
        headers: { "content-type": "text/html" },
      }),
    );
    const r502 = await fetchJsonWithFeedback(
      "/api/test",
      { method: "POST" },
      { fetchImpl: fetch500Html },
    );
    expect(r502.ok).toBe(false);
    if (!r502.ok) {
      expect(r502.status).toBe(502);
      expect(r502.message).toMatch(/server|502/i);
    }
  });

  it("preserves explicit server JSON message when ok:false", async () => {
    const fetch400 = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ ok: false, message: "Pesan spesifik server." }), {
        status: 400,
        headers: { "content-type": "application/json" },
      }),
    );
    const res = await fetchJsonWithFeedback(
      "/api/test",
      { method: "POST" },
      { fetchImpl: fetch400 },
    );
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.message).toBe("Pesan spesifik server.");
    }
  });
});

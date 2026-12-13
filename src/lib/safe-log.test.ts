import { describe, expect, it, vi } from "vitest";
import { logSafeError, sanitizeForLog } from "./safe-log";

describe("F-38 — Sanitized Error Logger (Zero chat_id, payload, or token leaks)", () => {
  it("strips Telegram bot tokens, chat IDs, tracking tokens, and Drizzle params/payloads", () => {
    const fakeDrizzleErr = Object.assign(
      new Error(
        'Failed query: insert into telegram_notifications (chat_id, payload_html) values (-100999888777, "<b>Nama Rahasia & https://portal.ebio.test/lacak/SRT-0042-k7m2x9q4</b>") via bot123456789:AAFakeSecretTokenXYZ123456',
      ),
      {
        cause: {
          code: "23505",
          detail: "Key (chat_id)=(-100999888777) already exists",
        },
        params: ["-100999888777", "<b>PII RAHASIA 081234567890</b>", "SRT-0042-k7m2x9q4"],
      },
    );

    const scrubbed = sanitizeForLog(fakeDrizzleErr);
    expect(scrubbed).toContain("pgCode=23505");
    expect(scrubbed).not.toContain("-100999888777");
    expect(scrubbed).not.toContain("AAFakeSecretTokenXYZ123456");
    expect(scrubbed).not.toContain("k7m2x9q4");
    expect(scrubbed).not.toContain("PII RAHASIA");
    expect(scrubbed).not.toContain("081234567890");

    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      logSafeError("[test/context]", fakeDrizzleErr);
      expect(spy).toHaveBeenCalledTimes(1);
      const output = spy.mock.calls[0]!.map((v) => String(v)).join(" ");
      expect(output).toContain("[test/context]");
      expect(output).toContain("pgCode=23505");
      expect(output).not.toContain("-100999888777");
      expect(output).not.toContain("AAFakeSecretTokenXYZ123456");
      expect(output).not.toContain("k7m2x9q4");
      expect(output).not.toContain("PII RAHASIA");
    } finally {
      spy.mockRestore();
    }
  });
});

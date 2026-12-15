import fs from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { logSafeError, sanitizeForLog } from "./safe-log";

function walkSrcFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...walkSrcFiles(full));
    } else if (/\.(ts|tsx)$/.test(entry.name) && !entry.name.endsWith(".test.ts")) {
      out.push(full);
    }
  }
  return out;
}

describe("F-38 / NEW-05 — Sanitized Error Logger & Repo-Wide Raw console.error Scanner", () => {
  it("strips Telegram bot tokens, chat IDs, tracking tokens, Postgres URIs, IP_HASH_SALT, CRON_SECRET, JWTs, Bearer tokens, and Drizzle params", () => {
    const prevSalt = process.env.IP_HASH_SALT;
    const prevCron = process.env.CRON_SECRET;
    process.env.IP_HASH_SALT = "super_secret_ip_salt_canary_9999";
    process.env.CRON_SECRET = "super_secret_cron_canary_8888";

    try {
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

      const secretLeakErr = new Error(
        "Connect failed postgresql://postgres.abc:UltraSecretDbPass@aws-0-ap-south-1.pooler.supabase.com:6543/postgres salt=super_secret_ip_salt_canary_9999 cron=super_secret_cron_canary_8888 key=sb_secret_abcdef1234567890 auth=Bearer my_super_secret_bearer_token_999 jwt=eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.signatureXYZ",
      );
      const scrubbedSecrets = sanitizeForLog(secretLeakErr);
      expect(scrubbedSecrets).not.toContain("UltraSecretDbPass");
      expect(scrubbedSecrets).not.toContain("postgresql://");
      expect(scrubbedSecrets).not.toContain("super_secret_ip_salt_canary_9999");
      expect(scrubbedSecrets).not.toContain("super_secret_cron_canary_8888");
      expect(scrubbedSecrets).not.toContain("sb_secret_abcdef1234567890");
      expect(scrubbedSecrets).not.toContain("my_super_secret_bearer_token_999");
      expect(scrubbedSecrets).not.toContain("eyJhbGciOiJIUzI1NiJ9");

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
    } finally {
      if (prevSalt === undefined) delete process.env.IP_HASH_SALT;
      else process.env.IP_HASH_SALT = prevSalt;
      if (prevCron === undefined) delete process.env.CRON_SECRET;
      else process.env.CRON_SECRET = prevCron;
    }
  });

  it("scans all non-test files under src/ and fails if any console.error passes a raw error object", () => {
    const srcRoot = path.resolve(process.cwd(), "src");
    const safeLogFile = path.resolve(srcRoot, "lib/safe-log.ts");
    const violations: string[] = [];

    function extractCallArgs(source: string, openParenIdx: number): string[] {
      const args: string[] = [];
      let depth = 1;
      let start = openParenIdx + 1;
      let quote: string | null = null;
      for (let i = openParenIdx + 1; i < source.length && depth > 0; i++) {
        const ch = source[i]!;
        if (quote) {
          if (ch === "\\" && quote !== "`") {
            i++;
          } else if (ch === quote) {
            quote = null;
          }
          continue;
        }
        if (ch === '"' || ch === "'" || ch === "`") {
          quote = ch;
        } else if (ch === "(" || ch === "[" || ch === "{") {
          depth++;
        } else if (ch === ")" || ch === "]" || ch === "}") {
          depth--;
          if (depth === 0) {
            const tail = source.slice(start, i).trim();
            if (tail) args.push(tail);
          }
        } else if (ch === "," && depth === 1) {
          args.push(source.slice(start, i).trim());
          start = i + 1;
        }
      }
      return args;
    }

    const callRe = /\bconsole\.error\s*\(/g;

    for (const file of walkSrcFiles(srcRoot)) {
      if (path.resolve(file) === safeLogFile) continue;
      const content = fs.readFileSync(file, "utf8");
      for (const m of content.matchAll(callRe)) {
        const openIdx = (m.index ?? 0) + m[0].length - 1;
        const args = extractCallArgs(content, openIdx);
        const lineNum = content.slice(0, m.index ?? 0).split("\n").length;
        const rel = path.relative(process.cwd(), file).replace(/\\/g, "/");
        // Disallow any multi-argument console.error (must use logSafeError) or bare error-object arg
        const hasMultipleArgs = args.length > 1;
        const singleArgIsRawError =
          args.length === 1 &&
          /^(?:err|error|e|[a-zA-Z0-9_]+(?:Err|Error))(?:\??\.message)?$/.test(args[0]!);
        if (hasMultipleArgs || singleArgIsRawError) {
          violations.push(`${rel}:${lineNum} -> console.error(${args.join(", ").slice(0, 120)})`);
        }
      }
    }

    expect(violations).toEqual([]);
  });
});

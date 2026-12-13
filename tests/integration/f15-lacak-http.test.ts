import { execSync, spawn, type ChildProcess } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getDb } from "@/db";
import { tickets } from "@/db/schema";
import { generatePublicTrackingToken } from "@/modules/tickets/tracking-token";
import { resetAndSeedTestDb } from "../helpers/db";

async function getFreePort(): Promise<number> {
  return new Promise((resolvePort, reject) => {
    const server = net.createServer();
    server.unref();
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      if (!addr || typeof addr === "string") {
        server.close(() => reject(new Error("Failed to allocate free port")));
        return;
      }
      const { port } = addr;
      server.close(() => resolvePort(port));
    });
  });
}

async function waitForServerReady(baseUrl: string, timeoutMs = 30_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${baseUrl}/api/health`);
      if (res.status > 0) return;
    } catch {
      // keep waiting
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`next start did not become ready at ${baseUrl} within ${timeoutMs}ms`);
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length === 0) return 0;
  return sorted.length % 2 === 0 ? (sorted[mid - 1]! + sorted[mid]!) / 2 : sorted[mid]!;
}

describe("F-15 — Real HTTP (next build + next start) /lacak 1,000-Guess Uniformity, Headers & Split Rate Limit", () => {
  let serverProc: ChildProcess | null = null;
  let serverStderr = "";
  let baseUrl = "";
  let seededTickets: Array<{ code: string; token: string }> = [];

  beforeAll(async () => {
    const cwd = process.cwd();
    const buildIdPath = path.join(cwd, ".next", "BUILD_ID");

    // In CI (after `npm run build`), SKIP_NEXT_BUILD_FOR_HTTP_TEST=1 reuses the freshly built `.next`.
    // Locally, rebuild whenever not explicitly skipped so we never test stale build artifacts.
    if (process.env.SKIP_NEXT_BUILD_FOR_HTTP_TEST !== "1" || !fs.existsSync(buildIdPath)) {
      execSync("npm run build", {
        cwd,
        stdio: "pipe",
        env: {
          ...process.env,
          NEXT_PUBLIC_APP_URL: "https://portal-ebio.test",
          NEXT_PUBLIC_SUPABASE_URL: "https://staging-mock.supabase.test",
          NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test_key_local",
        },
      });
    }

    await resetAndSeedTestDb();
    const db = getDb();

    seededTickets = [];
    for (let i = 1; i <= 5; i++) {
      const code = `SRT-${String(i).padStart(4, "0")}`;
      const token = generatePublicTrackingToken();
      await db.insert(tickets).values({
        code,
        publicToken: token,
        service: "surat",
        status: "baru",
        title: `Kegiatan Rahasia Uji ${i}`,
        department: "MEDFO",
        payload: {
          departemen: "MEDFO",
          jenisSurat: "Undangan",
          namaKegiatan: `Kegiatan Rahasia Uji ${i}`,
          namaPj: "Nama Pribadi Rahasia",
          kontakPj: "6281234567890",
        },
        requesterName: "Nama Pribadi Rahasia",
        requesterContact: "6281234567890",
      });
      seededTickets.push({ code, token });
    }

    const port = await getFreePort();
    baseUrl = `http://127.0.0.1:${port}`;
    const nextCli = path.join(cwd, "node_modules", "next", "dist", "bin", "next");

    serverProc = spawn(
      process.execPath,
      [nextCli, "start", "-H", "127.0.0.1", "-p", String(port)],
      {
        cwd,
        stdio: ["ignore", "pipe", "pipe"],
        windowsHide: true,
        env: {
          ...process.env,
          NODE_ENV: "production",
          DATABASE_URL: process.env.DATABASE_URL!,
          DIRECT_URL: process.env.DATABASE_URL!,
          NEXT_PUBLIC_APP_URL: baseUrl,
          NEXT_PUBLIC_SUPABASE_URL: "https://staging-mock.supabase.test",
          NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test_key_local",
          IP_HASH_SALT: process.env.IP_HASH_SALT!,
        },
      },
    );
    serverProc.stderr?.on("data", (chunk: Buffer) => {
      serverStderr += chunk.toString("utf8");
      if (serverStderr.length > 8000) serverStderr = serverStderr.slice(-8000);
    });

    await waitForServerReady(baseUrl);
  }, 180_000);

  afterAll(async () => {
    if (serverProc && !serverProc.killed) {
      serverProc.kill("SIGTERM");
      await new Promise((r) => setTimeout(r, 300));
      if (!serverProc.killed) {
        serverProc.kill("SIGKILL");
      }
    }
  });

  it("ensures src/app/lacak/[kode]/loading.tsx has been removed so Next.js never streams HTTP 200 on 404", () => {
    const loadingPath = path.resolve(process.cwd(), "src/app/lacak/[kode]/loading.tsx");
    expect(fs.existsSync(loadingPath)).toBe(false);
  });

  it("serves valid tokenized /lacak URL with HTTP 200, generic metadata, noindex, no-store, no-referrer, and zero PII", async () => {
    const target = seededTickets[0]!;
    const res = await fetch(`${baseUrl}/lacak/${target.code}-${target.token}`, {
      redirect: "manual",
      headers: { "x-vercel-forwarded-for": "198.51.100.250" },
    });

    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")?.toLowerCase()).toContain("no-store");
    expect(res.headers.get("referrer-policy")?.toLowerCase()).toBe("no-referrer");
    expect(res.headers.get("x-robots-tag")?.toLowerCase()).toContain("noindex");
    expect(res.headers.get("x-robots-tag")?.toLowerCase()).toContain("nofollow");

    const html = await res.text();
    expect(html).toContain("SRT-0001");
    expect(html).toContain("Kegiatan Rahasia Uji 1");
    // Metadata <title> must remain generic (no ticket code or title in <title>)
    const titleMatch = /<title>([^<]+)<\/title>/i.exec(html);
    expect(titleMatch?.[1]).toBe("Lacak Status Tiket | Portal E-BIO PENS");
    expect(html).toMatch(/<meta[^>]+name="robots"[^>]+noindex/i);
    // Zero PII on public tracking page
    expect(html).not.toContain("Nama Pribadi Rahasia");
    expect(html).not.toContain("6281234567890");
  });

  it("returns true HTTP 404 with 100% identical response body SHA-256 and negligible timing delta across 1,000 guesses", async () => {
    type GuessKind =
      "existing_short" | "missing_short" | "existing_wrong_tok" | "missing_wrong_tok";
    const guesses: Array<{ kind: GuessKind; slug: string; ip: string }> = [];

    // Interleave all 4 guess categories across 1,000 requests so timing comparisons are unbiased
    for (let i = 0; i < 250; i++) {
      const existingCode = seededTickets[i % seededTickets.length]!.code;
      const missingCode = `SRT-${9000 + i}`;
      const wrongTok1 = generatePublicTrackingToken();
      const wrongTok2 = generatePublicTrackingToken();
      const ipBucket = `198.51.${Math.floor(i / 250) + 10}.${(i % 250) + 1}`;
      const ipBucket2 = `198.51.${Math.floor(i / 250) + 20}.${(i % 250) + 1}`;

      guesses.push(
        { kind: "existing_short", slug: existingCode, ip: ipBucket },
        { kind: "missing_short", slug: missingCode, ip: ipBucket },
        { kind: "existing_wrong_tok", slug: `${existingCode}-${wrongTok1}`, ip: ipBucket2 },
        { kind: "missing_wrong_tok", slug: `${missingCode}-${wrongTok2}`, ip: ipBucket2 },
      );
    }

    expect(guesses).toHaveLength(1000);

    const hashes = new Set<string>();
    const timings: Record<GuessKind, number[]> = {
      existing_short: [],
      missing_short: [],
      existing_wrong_tok: [],
      missing_wrong_tok: [],
    };

    const concurrency = 10;
    let cursor = 0;

    const worker = async () => {
      while (true) {
        const idx = cursor++;
        if (idx >= guesses.length) return;
        const g = guesses[idx]!;
        const started = performance.now();
        const res = await fetch(`${baseUrl}/lacak/${g.slug}`, {
          redirect: "manual",
          headers: { "x-vercel-forwarded-for": g.ip },
        });
        const body = await res.text();
        const elapsedMs = performance.now() - started;

        if (res.status !== 404) {
          throw new Error(
            `guess ${idx} (${g.kind} ${g.slug}) returned ${res.status} instead of 404.\nServer stderr tail:\n${serverStderr.slice(-2000)}`,
          );
        }
        expect(res.status, `guess ${idx} (${g.kind} ${g.slug}) must be true HTTP 404`).toBe(404);
        expect(res.headers.get("cache-control")?.toLowerCase()).toContain("no-store");
        expect(res.headers.get("referrer-policy")?.toLowerCase()).toBe("no-referrer");
        expect(res.headers.get("x-robots-tag")?.toLowerCase()).toContain("noindex");

        const digest = crypto.createHash("sha256").update(body).digest("hex");
        hashes.add(digest);
        timings[g.kind].push(elapsedMs);
      }
    };

    await Promise.all(Array.from({ length: concurrency }, () => worker()));

    expect(hashes.size).toBe(1);

    const shortExistingMed = median(timings.existing_short);
    const shortMissingMed = median(timings.missing_short);
    const tokExistingMed = median(timings.existing_wrong_tok);
    const tokMissingMed = median(timings.missing_wrong_tok);

    const shortDeltaMs = Math.abs(shortExistingMed - shortMissingMed);
    const tokDeltaMs = Math.abs(tokExistingMed - tokMissingMed);

    // Report exact cryptographic hash uniformity & timing medians in test output for audit evidence
    console.info(
      `[F-15 1,000-guess HTTP proof] uniqueBodySha256=${[...hashes][0]} (count=${hashes.size}), ` +
        `shortMedian(exist=${shortExistingMed.toFixed(2)}ms, miss=${shortMissingMed.toFixed(2)}ms, delta=${shortDeltaMs.toFixed(2)}ms), ` +
        `wrongTokMedian(exist=${tokExistingMed.toFixed(2)}ms, miss=${tokMissingMed.toFixed(2)}ms, delta=${tokDeltaMs.toFixed(2)}ms)`,
    );

    // Both pairs must stay close (no DB-vs-non-DB or heap-read oracle)
    expect(shortDeltaMs).toBeLessThan(25);
    expect(tokDeltaMs).toBeLessThan(25);
  }, 120_000);

  it("returns static 404 HTML directly from src/proxy.ts (no NextResponse.rewrite) with identical SHA-256 across <script>, unicode, 2,000-char paths, and equal-length existing-vs-missing wrong-token guesses without echoing input", async () => {
    const proxySource = fs.readFileSync(path.resolve(process.cwd(), "src/proxy.ts"), "utf8");
    const notFoundViewSource = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/lacak/track-not-found-view.tsx"),
      "utf8",
    );
    expect(proxySource).not.toMatch(/NextResponse\.rewrite\s*\(/);
    expect(proxySource).not.toContain("NextResponse.rewrite");
    expect(proxySource).toContain("@/components/lacak/track-not-found-html");
    expect(notFoundViewSource).toContain("@/components/lacak/track-not-found-html");

    const existingWrongSlug = `${seededTickets[0]!.code}-abcdefgh`;
    const missingWrongSlug = "SRT-9999-abcdefgh";
    expect(existingWrongSlug.length).toBe(missingWrongSlug.length);

    const probes: Array<{ name: string; rawPathSegment: string; ip: string }> = [
      {
        name: "existing_wrong_tok",
        rawPathSegment: existingWrongSlug,
        ip: "198.51.100.210",
      },
      {
        name: "missing_wrong_tok",
        rawPathSegment: missingWrongSlug,
        ip: "198.51.100.211",
      },
      {
        name: "existing_short",
        rawPathSegment: seededTickets[0]!.code,
        ip: "198.51.100.212",
      },
      {
        name: "missing_short",
        rawPathSegment: "SRT-9999",
        ip: "198.51.100.213",
      },
      {
        name: "xss_script",
        rawPathSegment: encodeURIComponent('<script>alert("xss-probe-123")</script>'),
        ip: "198.51.100.214",
      },
      {
        name: "xss_script_nested_slash",
        rawPathSegment: `${encodeURIComponent("<script>alert(1)</script>")}/nested`,
        ip: "198.51.100.215",
      },
      {
        name: "unicode_and_bidi",
        rawPathSegment: encodeURIComponent("SRT-0001-uji-🔥-البيانات-日本語-\u202Eabc"),
        ip: "198.51.100.216",
      },
      {
        name: "long_2000_chars",
        rawPathSegment: "a".repeat(2000),
        ip: "198.51.100.217",
      },
    ];

    const digestByProbe = new Map<string, string>();
    const uniqueHashes = new Set<string>();

    for (const probe of probes) {
      const res = await fetch(`${baseUrl}/lacak/${probe.rawPathSegment}`, {
        redirect: "manual",
        headers: { "x-vercel-forwarded-for": probe.ip },
      });
      const body = await res.text();

      expect(res.status, `probe ${probe.name} must return HTTP 404`).toBe(404);
      expect(res.headers.get("content-type")?.toLowerCase()).toContain("text/html");
      expect(res.headers.get("cache-control")?.toLowerCase()).toContain("no-store");
      expect(res.headers.get("referrer-policy")?.toLowerCase()).toBe("no-referrer");
      expect(res.headers.get("x-robots-tag")?.toLowerCase()).toContain("noindex");
      expect(res.headers.get("x-robots-tag")?.toLowerCase()).toContain("nofollow");
      expect(res.headers.get("x-powered-by")).toBeNull();
      expect(res.headers.get("x-content-type-options")?.toLowerCase()).toBe("nosniff");
      expect(res.headers.get("x-frame-options")?.toUpperCase()).toBe("DENY");

      // Must render the shared static not-found page without RSC flight data or input reflection
      expect(body).toContain("Tiket tidak ditemukan");
      expect(body).toContain("Lacak Status Tiket | Portal E-BIO PENS");
      expect(body).not.toContain("__next_f");
      expect(body).not.toContain("xss-probe-123");
      expect(body).not.toContain("<script>alert");
      expect(body).not.toContain("%3Cscript");
      expect(body).not.toContain("🔥");
      expect(body).not.toContain("البيانات");
      expect(body).not.toContain("日本語");
      expect(body).not.toContain("a".repeat(50));
      expect(body).not.toContain("SRT-9999");
      expect(body).not.toContain(existingWrongSlug);
      expect(body).not.toContain(missingWrongSlug);

      const digest = crypto.createHash("sha256").update(body).digest("hex");
      digestByProbe.set(probe.name, digest);
      uniqueHashes.add(digest);
    }

    expect(digestByProbe.get("existing_wrong_tok")).toBe(digestByProbe.get("missing_wrong_tok"));
    expect(uniqueHashes.size).toBe(1);
  });

  it("enforces split rate limits on /lacak/* (30/5m not_found -> friendly 429 with wait time on 31st vs 60/5m valid ok -> 35 consecutive 200s)", async () => {
    const attackerIp = "198.51.100.201";
    for (let i = 1; i <= 30; i++) {
      const res = await fetch(`${baseUrl}/lacak/SRT-0001-abcdefgh`, {
        redirect: "manual",
        headers: { "x-vercel-forwarded-for": attackerIp },
      });
      expect(res.status, `miss #${i} should be 404`).toBe(404);
    }

    // 31st request from same IP must be blocked with HTTP 429 + Retry-After + friendly wait message + privacy headers
    const blockedRes = await fetch(`${baseUrl}/lacak/SRT-0001-abcdefgh`, {
      redirect: "manual",
      headers: { "x-vercel-forwarded-for": attackerIp },
    });
    expect(blockedRes.status).toBe(429);
    const retryAfter = Number(blockedRes.headers.get("retry-after") ?? "0");
    expect(retryAfter).toBeGreaterThan(0);
    expect(blockedRes.headers.get("cache-control")?.toLowerCase()).toContain("no-store");
    expect(blockedRes.headers.get("referrer-policy")?.toLowerCase()).toBe("no-referrer");
    expect(blockedRes.headers.get("x-robots-tag")?.toLowerCase()).toContain("noindex");
    const blockedBody = await blockedRes.text();
    expect(blockedBody).toMatch(/menit|detik/i);
    expect(blockedBody).toContain(String(retryAfter));

    // Meanwhile, valid lookups from a campus NAT IP use the separate 60/5m counter (>30 succeeds!)
    const campusIp = "198.51.100.202";
    const target = seededTickets[0]!;
    for (let i = 1; i <= 35; i++) {
      const res = await fetch(`${baseUrl}/lacak/${target.code}-${target.token}`, {
        redirect: "manual",
        headers: { "x-vercel-forwarded-for": campusIp },
      });
      expect(res.status, `valid lookup #${i} should succeed 200`).toBe(200);
    }
  });
});

import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import * as envModule from "./env";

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

function parseEnvExampleKeys(content: string): Set<string> {
  const keys = new Set<string>();
  for (const line of content.split(/\r?\n/)) {
    const match = /^\s*([A-Z][A-Z0-9_]*)\s*=/.exec(line);
    if (match?.[1]) {
      keys.add(match[1]);
    }
  }
  return keys;
}

const CLI_OR_RUNTIME_BUILTINS = new Set([
  "NODE_ENV",
  "SEED_INITIAL_ADMIN_EMAIL",
  "SEED_INITIAL_ADMIN_NAME",
  "VERIFY_SKIP_LIVE_ANON_API",
]);

describe("NEW-13 — Env Parity (src/ <-> env.ts <-> .env.example) & Doc Accuracy", () => {
  it("declares RETENTION_DRY_RUN_ONLY, TELEGRAM_GROUP_PACE_PER_MINUTE, and GLOBAL_*_PER_HOUR_LIMIT in both env.ts and .env.example and keeps full parity with src/", () => {
    const root = process.cwd();
    const envExamplePath = path.join(root, ".env.example");
    const envExampleKeys = parseEnvExampleKeys(fs.readFileSync(envExamplePath, "utf8"));

    const schema = (envModule as { serverEnvSchema?: { shape: Record<string, unknown> } })
      .serverEnvSchema;
    expect(schema, "src/lib/env.ts must export serverEnvSchema").toBeDefined();
    const schemaKeys = new Set(Object.keys(schema!.shape));

    const requiredOptionalVars = [
      "RETENTION_DRY_RUN_ONLY",
      "TELEGRAM_GROUP_PACE_PER_MINUTE",
      "GLOBAL_TICKETS_PER_HOUR_LIMIT",
      "GLOBAL_UPLOADS_PER_HOUR_LIMIT",
      "GLOBAL_SHORTENER_PER_HOUR_LIMIT",
    ];

    for (const key of requiredOptionalVars) {
      expect(schemaKeys.has(key), `${key} must be declared in src/lib/env.ts`).toBe(true);
      expect(envExampleKeys.has(key), `${key} must be documented in .env.example`).toBe(true);
    }

    // Scan every `process.env.<NAME>` in src/ and assert parity with BOTH env.ts and .env.example
    const srcRoot = path.join(root, "src");
    const referencedVars = new Set<string>();
    for (const file of walkSrcFiles(srcRoot)) {
      const content = fs.readFileSync(file, "utf8");
      for (const m of content.matchAll(/process\.env\.([A-Z][A-Z0-9_]*)/g)) {
        const name = m[1]!;
        if (!CLI_OR_RUNTIME_BUILTINS.has(name)) {
          referencedVars.add(name);
        }
      }
    }

    for (const name of referencedVars) {
      expect(schemaKeys.has(name), `src/ references ${name} which is missing from env.ts`).toBe(
        true,
      );
      expect(
        envExampleKeys.has(name),
        `src/ references ${name} which is missing from .env.example`,
      ).toBe(true);
    }

    // Every schema key in env.ts must also be documented in .env.example
    for (const key of schemaKeys) {
      expect(
        envExampleKeys.has(key),
        `env.ts declares ${key} which is missing from .env.example`,
      ).toBe(true);
    }
  });

  it("removes stale Admin Support wording in HANDOVER.md and corrects inventory-proofs bucket name in README.md", () => {
    const root = process.cwd();
    const handover = fs.readFileSync(path.join(root, "HANDOVER.md"), "utf8");
    const readme = fs.readFileSync(path.join(root, "README.md"), "utf8");

    expect(handover).not.toMatch(/Admin Support/i);
    expect(readme).not.toContain("inventory-return-proofs");
    expect(readme).toContain("`inventory-proofs`");
  });
});

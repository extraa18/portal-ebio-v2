import fs from "node:fs";
import path from "node:path";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { getDb } from "@/db";
import { admins, settings } from "@/db/schema";
import { seedDatabase } from "@/db/seed-runner";
import { resetAndSeedTestDb } from "../helpers/db";

describe("F-49 — Zero-to-Admin Seed Runner, .env.example & README Setup Parity", () => {
  beforeEach(async () => {
    await resetAndSeedTestDb();
  });

  it("seeds an active super-admin when SEED_INITIAL_ADMIN_EMAIL is provided and stays idempotent on re-run", async () => {
    const db = getDb();
    await db.delete(admins);
    await db.delete(settings);

    const first = await seedDatabase(db, {
      initialAdminEmail: "Pengurus.Pertama@gmail.com",
      initialAdminName: "Ketua E-BIO Dev",
    });
    expect(first.seededInitialAdmin).toBe(true);
    expect(first.activeAdminCount).toBe(1);
    expect(first.warning).toBeNull();

    const [createdAdmin] = await db
      .select()
      .from(admins)
      .where(eq(admins.email, "pengurus.pertama@gmail.com"))
      .limit(1);
    expect(createdAdmin).toMatchObject({
      email: "pengurus.pertama@gmail.com",
      name: "Ketua E-BIO Dev",
      role: "admin",
      active: true,
    });

    // Mutate a setting and re-run seed -> custom setting MUST be preserved
    await db
      .update(settings)
      .set({ value: [{ value: "CUSTOM_DEPT", label: "CUSTOM_DEPT", active: true }] })
      .where(eq(settings.key, "departments"));

    const second = await seedDatabase(db, {
      initialAdminEmail: "pengurus.pertama@gmail.com",
      initialAdminName: "Ketua E-BIO Dev",
    });
    expect(second.activeAdminCount).toBe(1);

    const [deptSetting] = await db
      .select()
      .from(settings)
      .where(eq(settings.key, "departments"))
      .limit(1);
    expect(deptSetting?.value).toEqual([
      { value: "CUSTOM_DEPT", label: "CUSTOM_DEPT", active: true },
    ]);
  });

  it("emits an explicit warning when database still has 0 active admins due to placeholder SEED_INITIAL_ADMIN_EMAIL", async () => {
    const db = getDb();
    await db.delete(admins);

    const outcome = await seedDatabase(db, {
      initialAdminEmail: "ebio.pens@example.com",
      initialAdminName: "Admin E-BIO",
    });
    expect(outcome.seededInitialAdmin).toBe(false);
    expect(outcome.activeAdminCount).toBe(0);
    expect(outcome.warning).toMatch(/SEED_INITIAL_ADMIN_EMAIL/i);
  });

  it("keeps .env.example and README.md in sync with required env vars and zero-to-admin OAuth prerequisites", () => {
    const root = process.cwd();
    const envExample = fs.readFileSync(path.join(root, ".env.example"), "utf-8");
    const envTs = fs.readFileSync(path.join(root, "src/lib/env.ts"), "utf-8");
    const readme = fs.readFileSync(path.join(root, "README.md"), "utf-8");

    // Extract every uppercase env key declared in src/lib/env.ts
    const declaredKeys = [...envTs.matchAll(/^\s+([A-Z][A-Z0-9_]+):/gm)].map((m) => m[1]!);
    expect(declaredKeys.length).toBeGreaterThanOrEqual(8);
    for (const key of declaredKeys) {
      expect(envExample, `.env.example missing ${key}`).toMatch(new RegExp(`^${key}=`, "m"));
    }
    expect(envExample).toMatch(/^SEED_INITIAL_ADMIN_EMAIL=/m);
    expect(envExample).toMatch(/^SEED_INITIAL_ADMIN_NAME=/m);

    // README must guide a clean setup all the way to the first Google-OAuth admin login
    expect(readme).toContain("SEED_INITIAL_ADMIN_EMAIL");
    expect(readme).toContain("Google OAuth");
    expect(readme).toContain("/auth/v1/callback");
    expect(readme).toContain("http://localhost:3000/auth/callback");
    expect(readme).toMatch(/Email\/Password/i);
    expect(readme).not.toContain("DEC-001` s/d `DEC-019");
  });
});

import { beforeEach, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { admins } from "@/db/schema";
import { deleteAdminAccount, updateAdminAccount } from "@/modules/admin/service";
import { resetAndSeedTestDb } from "../helpers/db";

async function seedTwoActiveSuperAdmins(): Promise<{ admin1Id: number; admin2Id: number }> {
  const db = getDb();
  const [admin1] = await db
    .select({ id: admins.id })
    .from(admins)
    .where(and(eq(admins.role, "admin"), eq(admins.active, true)))
    .limit(1);

  const [admin2] = await db
    .insert(admins)
    .values({
      email: "admin-kedua@ebio.test",
      name: "Admin Kedua",
      role: "admin",
      active: true,
    })
    .returning({ id: admins.id });

  return { admin1Id: admin1!.id, admin2Id: admin2!.id };
}

async function countActiveSuperAdmins(): Promise<number> {
  const db = getDb();
  const rows = await db
    .select({ id: admins.id })
    .from(admins)
    .where(and(eq(admins.role, "admin"), eq(admins.active, true)));
  return rows.length;
}

describe("F-21 — Transactional Anti-Lockout Guard (FOR UPDATE on admins)", () => {
  beforeEach(async () => {
    await resetAndSeedTestDb();
  });

  it("allows exactly 1 of 2 active admins to succeed when both deactivate each other concurrently (5 rounds)", async () => {
    for (let round = 1; round <= 5; round++) {
      await resetAndSeedTestDb();
      const { admin1Id, admin2Id } = await seedTwoActiveSuperAdmins();
      expect(await countActiveSuperAdmins()).toBe(2);

      const [r1, r2] = await Promise.all([
        updateAdminAccount({ targetId: admin2Id, actingAdminId: admin1Id, active: false }),
        updateAdminAccount({ targetId: admin1Id, actingAdminId: admin2Id, active: false }),
      ]);

      const successes = [r1, r2].filter((r) => r.ok);
      const failures = [r1, r2].filter((r) => !r.ok);

      expect(
        successes,
        `round ${round}: exactly 1 concurrent deactivation must succeed`,
      ).toHaveLength(1);
      expect(failures, `round ${round}: exactly 1 concurrent deactivation must fail`).toHaveLength(
        1,
      );
      if (!failures[0]?.ok) {
        expect(failures[0]?.status).toBe(400);
      }

      expect(
        await countActiveSuperAdmins(),
        `round ${round}: at least 1 active super-admin must survive`,
      ).toBe(1);
    }
  });

  it("prevents concurrent mutual demotion to operator from leaving 0 active super-admins", async () => {
    const { admin1Id, admin2Id } = await seedTwoActiveSuperAdmins();

    const [r1, r2] = await Promise.all([
      updateAdminAccount({ targetId: admin2Id, actingAdminId: admin1Id, role: "operator" }),
      updateAdminAccount({ targetId: admin1Id, actingAdminId: admin2Id, role: "operator" }),
    ]);

    const successes = [r1, r2].filter((r) => r.ok);
    const failures = [r1, r2].filter((r) => !r.ok);

    expect(successes).toHaveLength(1);
    expect(failures).toHaveLength(1);
    if (!failures[0]?.ok) {
      expect(failures[0]?.status).toBe(400);
    }
    expect(await countActiveSuperAdmins()).toBe(1);
  });

  it("prevents concurrent mutual deletion from leaving 0 active super-admins", async () => {
    const { admin1Id, admin2Id } = await seedTwoActiveSuperAdmins();

    const [r1, r2] = await Promise.all([
      deleteAdminAccount({ targetId: admin2Id, actingAdminId: admin1Id }),
      deleteAdminAccount({ targetId: admin1Id, actingAdminId: admin2Id }),
    ]);

    const successes = [r1, r2].filter((r) => r.ok);
    const failures = [r1, r2].filter((r) => !r.ok);

    expect(successes).toHaveLength(1);
    expect(failures).toHaveLength(1);
    if (!failures[0]?.ok) {
      expect(failures[0]?.status).toBe(400);
    }
    expect(await countActiveSuperAdmins()).toBe(1);
  });

  it("still allows the sole remaining active admin to deactivate or delete an operator account", async () => {
    const db = getDb();
    const [soleAdmin] = await db
      .select({ id: admins.id })
      .from(admins)
      .where(and(eq(admins.role, "admin"), eq(admins.active, true)))
      .limit(1);
    const [operator] = await db
      .select({ id: admins.id })
      .from(admins)
      .where(and(eq(admins.role, "operator"), eq(admins.active, true)))
      .limit(1);

    expect(await countActiveSuperAdmins()).toBe(1);

    const deactivateOp = await updateAdminAccount({
      targetId: operator!.id,
      actingAdminId: soleAdmin!.id,
      active: false,
    });
    expect(deactivateOp.ok).toBe(true);

    const deleteOp = await deleteAdminAccount({
      targetId: operator!.id,
      actingAdminId: soleAdmin!.id,
    });
    expect(deleteOp.ok).toBe(true);
    expect(await countActiveSuperAdmins()).toBe(1);
  });
});

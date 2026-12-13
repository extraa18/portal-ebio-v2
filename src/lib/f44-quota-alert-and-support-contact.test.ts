import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS } from "@/db/defaults";
import { QUOTA_ALERT_SERVICE_ORDER, selectQuotaAlertTarget } from "./quota-alert";

describe("F-44 — Remove dead support_contact & deterministic quota alert routing (DEC-027)", () => {
  it("removes support_contact from DEFAULT_SETTINGS and SettingsManager UI", () => {
    expect(DEFAULT_SETTINGS.some((entry) => entry.key === "support_contact")).toBe(false);

    const settingsUi = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/admin/settings-manager.tsx"),
      "utf8",
    );
    expect(settingsUi).not.toContain("support_contact");
    expect(settingsUi).not.toContain("Nama Admin Support");
  });

  it("routes 70% quota alert deterministically: surat first, else lowest active service order", () => {
    expect(QUOTA_ALERT_SERVICE_ORDER).toEqual(["surat", "desain", "konsul", "inventaris"]);

    // 1. Surat enabled -> always picks surat
    expect(
      selectQuotaAlertTarget({
        surat: { chatId: "-100111", threadId: 10, enabled: true },
        desain: { chatId: "-100222", threadId: 20, enabled: true },
        konsul: { chatId: "-100333", threadId: null, enabled: true },
        inventaris: { chatId: "-100444", threadId: 40, enabled: true },
      }),
    ).toEqual({ chatId: "-100111", threadId: 10 });

    // 2. Surat disabled -> falls back to desain (next lowest service order)
    expect(
      selectQuotaAlertTarget({
        surat: { chatId: "-100111", threadId: 10, enabled: false },
        desain: { chatId: "-100222", threadId: 20, enabled: true },
        konsul: { chatId: "-100333", threadId: null, enabled: true },
        inventaris: { chatId: "-100444", threadId: 40, enabled: true },
      }),
    ).toEqual({ chatId: "-100222", threadId: 20 });

    // 3. Surat empty chatId + desain disabled -> picks konsul
    expect(
      selectQuotaAlertTarget({
        surat: { chatId: "   ", threadId: null, enabled: true },
        desain: { chatId: "-100222", threadId: 20, enabled: false },
        konsul: { chatId: "-100333", threadId: null, enabled: true },
        inventaris: { chatId: "-100444", threadId: 40, enabled: true },
      }),
    ).toEqual({ chatId: "-100333", threadId: null });

    // 4. Only inventaris enabled -> picks inventaris
    expect(
      selectQuotaAlertTarget({
        surat: { chatId: "", threadId: null, enabled: false },
        desain: { chatId: "", threadId: null, enabled: false },
        konsul: { chatId: "", threadId: null, enabled: false },
        inventaris: { chatId: "-100444", threadId: 40, enabled: true },
      }),
    ).toEqual({ chatId: "-100444", threadId: 40 });

    // 5. None enabled -> null
    expect(
      selectQuotaAlertTarget({
        surat: { chatId: "-100111", threadId: 10, enabled: false },
        desain: { chatId: "", threadId: null, enabled: true },
        konsul: { chatId: "", threadId: null, enabled: false },
        inventaris: { chatId: "", threadId: null, enabled: false },
      }),
    ).toBeNull();
  });

  it("quota-alert.ts no longer reads support_contact", () => {
    const src = fs.readFileSync(path.resolve(process.cwd(), "src/lib/quota-alert.ts"), "utf8");
    expect(src).not.toContain("support_contact");
  });
});

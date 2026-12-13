import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  usePathname: () => "/privasi",
}));

import PrivacyPolicyPage from "@/app/privasi/page";
import { setSettingValue } from "@/lib/settings";
import { resetAndSeedTestDb } from "../helpers/db";

describe("F-42 — /privasi renders live retention policy numbers from database settings", () => {
  beforeEach(async () => {
    await resetAndSeedTestDb();
  });

  it("renders default retention numbers initially and updates immediately when admin changes retention_policy", async () => {
    // 1. Default seeded policy: 180 / 90 / 365 / 730 days
    const initialHtml = renderToStaticMarkup(await PrivacyPolicyPage());
    expect(initialHtml).toContain("180 hari");
    expect(initialHtml).toContain("90 hari");
    expect(initialHtml).toContain("365 hari");
    expect(initialHtml).toContain("730 hari");

    // 2. Admin customizes retention_policy in database
    await setSettingValue({
      key: "retention_policy",
      value: {
        contactAnonymizeAfterDays: 120,
        returnPhotoRetentionDays: 45,
        rawClickRetentionDays: 200,
        ticketRetentionDays: 500,
        dryRunOnly: true,
      },
    });

    // 3. Re-render /privasi and prove all 4 numbers reflect the live DB setting
    const updatedHtml = renderToStaticMarkup(await PrivacyPolicyPage());
    expect(updatedHtml).toContain("120 hari");
    expect(updatedHtml).toContain("45 hari");
    expect(updatedHtml).toContain("200 hari");
    expect(updatedHtml).toContain("500 hari");
    expect(updatedHtml).not.toContain("90 hari");
    expect(updatedHtml).not.toContain("365 hari");
    expect(updatedHtml).not.toContain("730 hari");
  });
});

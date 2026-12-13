import { describe, expect, it } from "vitest";
import { getPgErrorCode } from "./errors";

describe("getPgErrorCode (F-27)", () => {
  it("extracts SQLSTATE code from raw PostgresError-like objects", () => {
    expect(getPgErrorCode({ code: "23505" })).toBe("23505");
    expect(getPgErrorCode({ code: "23503" })).toBe("23503");
  });

  it("extracts SQLSTATE code nested inside DrizzleQueryError.cause", () => {
    const wrapped = new Error("Failed query: insert into links...", {
      cause: Object.assign(new Error("duplicate key"), { code: "23505" }),
    });
    expect(getPgErrorCode(wrapped)).toBe("23505");

    const doubleWrapped = new Error("outer", { cause: wrapped });
    expect(getPgErrorCode(doubleWrapped)).toBe("23505");
  });

  it("returns null safely for non-database or primitive errors", () => {
    expect(getPgErrorCode(null)).toBeNull();
    expect(getPgErrorCode(undefined)).toBeNull();
    expect(getPgErrorCode("boom")).toBeNull();
    expect(getPgErrorCode(new Error("generic"))).toBeNull();
  });
});

import { describe, expect, it } from "vitest";
import { isPinnedToLatest } from "./scroll-follow";

describe("isPinnedToLatest", () => {
  it("stays with the latest text when the reader is at the bottom", () => {
    expect(isPinnedToLatest({ scrollHeight: 800, scrollTop: 430, clientHeight: 360 })).toBe(true);
  });

  it("leaves the reader in place when they moved up to review earlier phrases", () => {
    expect(isPinnedToLatest({ scrollHeight: 800, scrollTop: 0, clientHeight: 360 })).toBe(false);
  });
});

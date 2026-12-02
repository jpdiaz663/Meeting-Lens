import { describe, expect, it } from "vitest";
import { healthStatus } from "./health.js";

describe("healthStatus", () => {
  it("reports the service as ok", () => {
    expect(healthStatus()).toEqual({ status: "ok" });
  });
});

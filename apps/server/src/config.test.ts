import { describe, expect, it } from "vitest";
import { readPort } from "./config.js";

describe("readPort", () => {
  it("uses 3001 when the variable is missing", () => {
    expect(readPort(undefined)).toBe(3001);
  });

  it("accepts a valid port", () => {
    expect(readPort("4010")).toBe(4010);
  });

  it("rejects a port that is not an integer in range", () => {
    expect(() => readPort("0")).toThrow(/PORT must be an integer/);
    expect(() => readPort("65536")).toThrow(/PORT must be an integer/);
    expect(() => readPort("abc")).toThrow(/PORT must be an integer/);
  });
});

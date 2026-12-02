import { healthStatus } from "@meeting-lens/shared";
import { describe, expect, it } from "vitest";
import { buildApp } from "./app.js";

describe("server", () => {
  it("returns the shared health status", async () => {
    const app = buildApp();
    const response = await app.inject({ method: "GET", url: "/health" });
    await app.close();

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual(healthStatus());
  });

  it("returns a safe not-found response", async () => {
    const app = buildApp();
    const response = await app.inject({ method: "GET", url: "/missing" });
    await app.close();

    expect(response.statusCode).toBe(404);
    expect(response.json()).toEqual({ error: "Not found" });
    expect(response.body).not.toContain("stack");
  });

  it("hides internal error details", async () => {
    const app = buildApp();
    app.get("/boom", () => {
      throw new Error("database password");
    });

    const response = await app.inject({ method: "GET", url: "/boom" });
    await app.close();

    expect(response.statusCode).toBe(500);
    expect(response.json()).toEqual({ error: "Internal server error" });
    expect(response.body).not.toContain("database password");
  });
});

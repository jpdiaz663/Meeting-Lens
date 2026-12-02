import { healthStatus } from "@meeting-lens/shared";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { App } from "./App";

describe("App", () => {
  it("shows an idle meeting workspace", () => {
    render(<App />);

    expect(screen.getByRole("heading", { name: "Lisaa Assistant" })).toBeTruthy();
    expect(screen.queryByText("Reunión")).toBeNull();
    expect(document.querySelector(".product-banner img")).toBeTruthy();
    expect(screen.getByText("No meeting detected.")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Transcript" })).toBeTruthy();
    expect(screen.getByText("Transcript waiting.")).toBeTruthy();
    expect(document.querySelector(".transcript-waiting svg")).toBeTruthy();
    expect(screen.getByText("Recognized English will appear here, phrase by phrase.")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Start capture" }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByRole("heading", { name: "Information" })).toBeTruthy();
    expect(screen.getByText("Do not reload the page, or you will lose your transcript.")).toBeTruthy();
    expect(document.querySelector(".info-notes svg")).toBeTruthy();
    const credit = screen.getByRole("link", { name: "Juan Diaz" });
    expect(credit.getAttribute("href")).toBe("https://juanpdiaz.dev/");
    expect(credit.getAttribute("target")).toBe("_blank");
    expect(credit.getAttribute("rel")).toBe("noopener noreferrer");
  });

  it("can import the shared health contract", () => {
    expect(healthStatus()).toEqual({ status: "ok" });
  });
});

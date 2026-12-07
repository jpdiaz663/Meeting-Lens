import { describe, expect, it } from "vitest";
import { unmetDiscoveryCriteria, type DiscoverySighting } from "./discovery-policy";
import { phraseKey, soundex } from "./phonetic";

function sighting(segmentId: number, display: string, probability = 0.95): DiscoverySighting {
  return {
    segmentId,
    display,
    tokens: display.split(" ").map((text) => ({ text, probability })),
  };
}

describe("discovery criteria", () => {
  it("rejects a repeated ordinary phrase", () => {
    expect(
      unmetDiscoveryCriteria({
        sightings: [sighting(1, "pull request"), sighting(2, "pull request")],
        phoneticConflict: false,
        trustedConfusion: false,
        producedByCorrection: false,
      }),
    ).toContain("proper-name-or-acronym");
  });

  it("rejects a single confident proper name", () => {
    expect(
      unmetDiscoveryCriteria({
        sightings: [sighting(1, "Kubernetes")],
        phoneticConflict: false,
        trustedConfusion: false,
        producedByCorrection: false,
      }),
    ).toEqual(["distinct-sightings"]);
  });

  it("accepts two confident sightings that include a proper name and no conflict", () => {
    expect(
      unmetDiscoveryCriteria({
        sightings: [sighting(1, "Kubernetes Cluster"), sighting(2, "Kubernetes Cluster")],
        phoneticConflict: false,
        trustedConfusion: false,
        producedByCorrection: false,
      }),
    ).toEqual([]);
  });

  it("rejects a correction and a phonetic conflict even when the phrase was repeated", () => {
    expect(
      unmetDiscoveryCriteria({
        sightings: [sighting(1, "Pool Request", 0.99), sighting(2, "Pool Request", 0.99)],
        phoneticConflict: true,
        trustedConfusion: true,
        producedByCorrection: true,
      }),
    ).toEqual(["no-phonetic-conflict", "not-trusted-confusion", "not-a-correction"]);
  });
});

describe("phrase phonetic key", () => {
  it("gives pull, pool, and poll the same code", () => {
    expect(soundex("pull")).toBe("P400");
    expect(soundex("pool")).toBe(soundex("pull"));
    expect(soundex("poll")).toBe(soundex("pull"));
    expect(phraseKey("pool request")).toBe(phraseKey("pull request"));
  });
});

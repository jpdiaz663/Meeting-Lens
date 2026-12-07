import { isValidatedToken } from "./tokens";

export const discoveryConfidence = 0.9;
export const requiredDistinctSightings = 2;

export type DiscoveryCriterion =
  | "token-confidence"
  | "distinct-sightings"
  | "identical-form"
  | "proper-name-or-acronym"
  | "no-phonetic-conflict"
  | "not-trusted-confusion"
  | "not-a-correction";

export type DiscoverySighting = {
  readonly segmentId: number;
  readonly display: string;
  readonly tokens: readonly { readonly text: string; readonly probability: number }[];
};

export function unmetDiscoveryCriteria(input: {
  readonly sightings: readonly DiscoverySighting[];
  readonly phoneticConflict: boolean;
  readonly trustedConfusion: boolean;
  readonly producedByCorrection: boolean;
}): DiscoveryCriterion[] {
  const failed: DiscoveryCriterion[] = [];
  const segmentIds = new Set(input.sightings.map((sighting) => sighting.segmentId));
  const forms = new Set(input.sightings.map((sighting) => sighting.display.toLowerCase()));

  if (input.sightings.length < requiredDistinctSightings || segmentIds.size < requiredDistinctSightings) {
    failed.push("distinct-sightings");
  }

  if (forms.size !== 1) {
    failed.push("identical-form");
  }

  if (input.sightings.some((sighting) => sighting.tokens.some((token) => token.probability < discoveryConfidence))) {
    failed.push("token-confidence");
  }

  if (!input.sightings.some((sighting) => sighting.tokens.some((token) => isValidatedToken(token.text)))) {
    failed.push("proper-name-or-acronym");
  }

  if (input.phoneticConflict) {
    failed.push("no-phonetic-conflict");
  }

  if (input.trustedConfusion) {
    failed.push("not-trusted-confusion");
  }

  if (input.producedByCorrection) {
    failed.push("not-a-correction");
  }

  return failed;
}

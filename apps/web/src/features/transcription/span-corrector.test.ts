import { describe, expect, it } from "vitest";
import type { PhraseTarget } from "./session-lexicon";
import { correctTranscript } from "./span-corrector";
import type { TranscriptWord } from "./types";

const pullRequest: PhraseTarget = {
  phrase: "pull request",
  confusions: ["pool request", "poll request"],
  support: ["review", "merge", "branch", "commit", "repository", "code"],
};

function word(text: string, probability: number): TranscriptWord {
  return { word: text, start: 0, end: 0.2, probability };
}

describe("correctTranscript", () => {
  it("marks pool request as pull request when the line supports it and keeps the distance", () => {
    const decision = correctTranscript({
      text: "review the pool request",
      words: [word("review", 0.95), word("the", 0.99), word("pool", 0.2), word("request", 0.3)],
      targets: [pullRequest],
      topic: "",
      previous: null,
    });

    expect(decision.current).toEqual({
      text: "review the pull request",
      spans: [
        {
          start: 11,
          end: 23,
          original: "pool request",
          replacement: "pull request",
          probability: 0.2,
          distance: 2,
        },
      ],
    });
  });

  it("leaves a confident pool request unchanged", () => {
    expect(
      correctTranscript({
        text: "review the pool request",
        words: [word("review", 0.95), word("the", 0.99), word("pool", 0.9), word("request", 0.9)],
        targets: [pullRequest],
        topic: "",
        previous: null,
      }).current,
    ).toBeNull();
  });

  it("does not correct pool request without support or pool as a single word", () => {
    expect(
      correctTranscript({
        text: "the pool request",
        words: [word("the", 0.99), word("pool", 0.2), word("request", 0.2)],
        targets: [pullRequest],
        topic: "",
        previous: null,
      }).current,
    ).toBeNull();
    expect(
      correctTranscript({
        text: "pool",
        words: [word("pool", 0.2)],
        targets: [pullRequest],
        topic: "review",
        previous: null,
      }).current,
    ).toBeNull();
  });

  it("uses the previous line when poll and request were split", () => {
    const decision = correctTranscript({
      text: "request to day",
      words: [word("request", 0.93), word("to", 0.9), word("day", 0.9)],
      targets: [pullRequest],
      topic: "",
      previous: {
        text: "review the poll",
        words: [word("review", 0.95), word("the", 0.99), word("poll", 0.2)],
      },
    });

    expect(decision.current).toBeNull();
    expect(decision.previous?.text).toBe("review the pull");
    expect(decision.previous?.spans[0]?.original).toBe("poll");
    expect(decision.previous?.spans[0]?.replacement).toBe("pull");
  });

  it("does not add or delete a sentence", () => {
    expect(
      correctTranscript({
        text: "Ship the beta",
        words: [word("Ship", 0.2), word("the", 0.2), word("beta", 0.2)],
        targets: [{ phrase: "Ship the. beta", confusions: ["Ship the beta"], support: ["Ship"] }],
        topic: "",
        previous: null,
      }).current,
    ).toBeNull();
  });
});

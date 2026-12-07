import { describe, expect, it } from "vitest";
import { softwareEngineeringDomainId } from "./domain-vocabulary";
import { maxTrustedEntries, SessionLexicon } from "./session-lexicon";
import { correctTranscript } from "./span-corrector";
import { emptyVocabularyConfiguration, type VocabularyConfiguration } from "./types";

const engineering: VocabularyConfiguration = {
  domains: [softwareEngineeringDomainId],
  trustedTerms: [],
  initialContext: { topic: "", phrases: [] },
};

function words(phrase: string, probability = 0.96) {
  return phrase.split(" ").map((word) => ({ word, start: 0, end: 0.2, probability }));
}

describe("SessionLexicon", () => {
  it("starts with no domain vocabulary and does not trust the listener identity", () => {
    const lexicon = new SessionLexicon();
    lexicon.seed("Ana Ruiz", "Engineer", emptyVocabularyConfiguration);

    expect(emptyVocabularyConfiguration.domains).toEqual([]);
    expect(lexicon.listenerContext()).toEqual({ name: "Ana Ruiz", role: "Engineer" });
    expect(lexicon.trustedTerms()).toEqual([]);
    expect(lexicon.trustedTerms()).not.toContain("pull request");
  });

  it("keeps the listener identity out of decoder keywords and correction support", () => {
    const lexicon = new SessionLexicon();
    lexicon.seed("Juan Pablo", "review", engineering);

    expect(lexicon.listenerContext()).toEqual({ name: "Juan Pablo", role: "review" });
    expect(lexicon.topicText()).toBe("");
    expect(lexicon.trustedTerms()).toEqual(["pull request", "code review", "merge request"]);
    expect(lexicon.correctionTargets().map((target) => target.phrase)).toEqual([
      "pull request",
      "code review",
      "merge request",
    ]);
    expect(
      correctTranscript({
        text: "the pool request",
        words: words("the pool request", 0.2),
        targets: lexicon.correctionTargets(),
        topic: lexicon.topicText(),
        previous: null,
      }).current,
    ).toBeNull();
    expect(
      correctTranscript({
        text: "hello Joan Pablo",
        words: words("hello Joan Pablo", 0.2),
        targets: lexicon.correctionTargets(),
        topic: lexicon.topicText(),
        previous: null,
      }).current,
    ).toBeNull();
  });

  it("uses configured domains, explicit terms, and initial phrases without splitting the topic", () => {
    const lexicon = new SessionLexicon();
    lexicon.seed("Ana Ruiz", "Engineer", {
      domains: [softwareEngineeringDomainId, "unknown-domain"],
      trustedTerms: ["Ada Lovelace"],
      initialContext: { topic: "The roadmap mentions Monday", phrases: ["design review"] },
    });

    expect(lexicon.listenerContext()).toEqual({ name: "Ana Ruiz", role: "Engineer" });
    expect(lexicon.trustedTerms()).toEqual([
      "Ada Lovelace",
      "Ada",
      "Lovelace",
      "design review",
      "pull request",
      "code review",
      "merge request",
    ]);
    expect(lexicon.correctionTargets().map((target) => target.phrase)).toEqual([
      "pull request",
      "code review",
      "merge request",
      "Ada Lovelace",
      "Ada",
      "Lovelace",
      "design review",
    ]);
    expect(lexicon.topicText()).toBe("The roadmap mentions Monday");
    expect(lexicon.trustedTerms()).not.toContain("roadmap");
    expect(lexicon.trustedTerms()).not.toContain("Monday");
  });

  it("does not discover a phrase from repetition alone", () => {
    const lexicon = new SessionLexicon();
    lexicon.seed("Ana", "Engineer", emptyVocabularyConfiguration);
    lexicon.observeRecognition(1, words("pull request"));
    lexicon.observeRecognition(2, words("pull request"));

    expect(lexicon.discoveredTerms()).not.toContain("pull request");
    expect(lexicon.candidateTerms()).toContain("pull request");
    expect(lexicon.trustedTerms()).not.toContain("pull request");
  });

  it("discovers a proper name only after two confident agreeing sightings", () => {
    const lexicon = new SessionLexicon();
    lexicon.seed("Ana", "Engineer", emptyVocabularyConfiguration);
    lexicon.observeRecognition(1, words("Kubernetes Cluster"));
    expect(lexicon.discoveredTerms()).not.toContain("Kubernetes Cluster");

    lexicon.observeRecognition(1, words("Kubernetes Cluster", 0.99));
    expect(lexicon.discoveredTerms()).not.toContain("Kubernetes Cluster");

    lexicon.observeRecognition(2, words("Kubernetes Cluster"));
    expect(lexicon.discoveredTerms()).toContain("Kubernetes Cluster");
    expect(lexicon.candidateTerms()).not.toContain("Kubernetes Cluster");
    expect(lexicon.trustedTerms()).not.toContain("Kubernetes Cluster");
  });

  it("keeps a phonetic neighbor of a trusted phrase unverified", () => {
    const lexicon = new SessionLexicon();
    lexicon.seed("Ana", "Engineer", engineering);
    lexicon.observeRecognition(1, words("Pool Request"));
    lexicon.observeRecognition(2, words("Pool Request"));

    expect(lexicon.discoveredTerms()).not.toContain("Pool Request");
    expect(lexicon.candidateTerms()).toContain("Pool Request");
  });

  it("does not promote a correction into trusted or discovered vocabulary", () => {
    const lexicon = new SessionLexicon();
    lexicon.seed("Ana", "Engineer", engineering);
    lexicon.recordCorrection("pull request");
    lexicon.recordCorrection("Nova Platform");
    lexicon.observeRecognition(3, words("Pull Request"));
    lexicon.observeRecognition(4, words("Pull Request"));
    lexicon.observeRecognition(5, words("Nova Platform"));
    lexicon.observeRecognition(6, words("Nova Platform"));

    expect(lexicon.correctionPhrases()).toEqual(["pull request", "Nova Platform"]);
    expect(lexicon.trustedTerms()).toContain("pull request");
    expect(lexicon.discoveredTerms()).not.toContain("pull request");
    expect(lexicon.discoveredTerms()).not.toContain("Pull Request");
    expect(lexicon.discoveredTerms()).not.toContain("Nova Platform");
    expect(lexicon.trustedTerms()).not.toContain("Nova Platform");
  });

  it("keeps the earliest trusted terms when the list reaches 100", () => {
    const lexicon = new SessionLexicon();
    lexicon.seed("Ada", "Lead", {
      domains: [],
      trustedTerms: Array.from({ length: 105 }, (_, index) => `Term${index.toString().padStart(3, "0")}`),
      initialContext: { topic: "", phrases: [] },
    });

    expect(lexicon.trustedTerms()).toHaveLength(maxTrustedEntries);
    expect(lexicon.trustedTerms()[0]).toBe("Term000");
    expect(lexicon.trustedTerms()).not.toContain("Term100");
  });

  it("is empty after clear", () => {
    const lexicon = new SessionLexicon();
    lexicon.seed("Ada", "Lead", engineering);
    lexicon.observeRecognition(1, words("Kubernetes Cluster"));
    lexicon.clear();

    expect(lexicon.trustedTerms()).toEqual([]);
    expect(lexicon.discoveredTerms()).toEqual([]);
    expect(lexicon.candidateTerms()).toEqual([]);
    expect(lexicon.listenerContext()).toEqual({ name: "", role: "" });
    expect(lexicon.topicText()).toBe("");
  });
});

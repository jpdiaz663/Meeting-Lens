import { findDomain, type DomainPhrase } from "./domain-vocabulary";
import { unmetDiscoveryCriteria, type DiscoverySighting } from "./discovery-policy";
import { phraseKey } from "./phonetic";
import { collapseSpace, coreToken, isAcronym, isCommon, isProperName } from "./tokens";
import type { MeetingIdentity, SessionVocabulary, TranscriptWord, VocabularyConfiguration } from "./types";

export const maxTrustedEntries = 100;
export const maxDiscoveredEntries = 100;
export const maxCandidateEntries = 200;

export type PhraseTarget = {
  readonly phrase: string;
  readonly confusions: readonly string[];
  readonly support: readonly string[];
};

type TokenObservation = {
  readonly text: string;
  readonly probability: number;
};

export class SessionLexicon {
  private readonly trusted: string[] = [];
  private readonly trustedKeys = new Set<string>();
  private readonly discovered: string[] = [];
  private readonly discoveredKeys = new Set<string>();
  private readonly candidates: string[] = [];
  private readonly candidateKeys = new Set<string>();
  private readonly sightings = new Map<string, DiscoverySighting[]>();
  private readonly phoneticForms = new Map<string, Set<string>>();
  private readonly domainPhrases: DomainPhrase[] = [];
  private readonly blockedDiscovery = new Set<string>();
  private readonly correctionLog: string[] = [];
  private listener: MeetingIdentity = { name: "", role: "" };
  private topic = "";

  seed(name: string, role: string, configuration: VocabularyConfiguration): void {
    this.listener = { name: collapseSpace(name), role: collapseSpace(role) };
    this.topic = collapseSpace(configuration.initialContext.topic);

    for (const term of configuration.trustedTerms) {
      this.addConfiguredPhrase(term);
    }

    for (const phrase of configuration.initialContext.phrases) {
      this.addConfiguredPhrase(phrase);
    }

    for (const domainId of configuration.domains) {
      const domain = findDomain(domainId);

      if (domain === undefined) {
        continue;
      }

      for (const entry of domain.phrases) {
        this.domainPhrases.push(entry);
        this.addTrusted(entry.phrase);
      }
    }
  }

  observeRecognition(segmentId: number, words: readonly TranscriptWord[]): void {
    for (const run of confidentRuns(words)) {
      for (const window of phraseWindows(run)) {
        if (window.some((token) => isCommon(token.text))) {
          continue;
        }

        const display = window.map((token) => token.text).join(" ");
        const key = display.toLowerCase();
        this.recordSighting(key, {
          segmentId,
          display,
          tokens: window,
        });
        this.tryAdmit(key);
      }
    }

    for (const word of words) {
      const token = coreToken(word.word);

      if (token.length >= 2 && word.probability < 0.9) {
        this.rememberCandidate(token);
      }
    }
  }

  recordCorrection(phrase: string): void {
    const key = collapseSpace(phrase).toLowerCase();

    if (key.length < 2) {
      return;
    }

    this.blockedDiscovery.add(key);
    this.correctionLog.push(collapseSpace(phrase));
    this.candidateKeys.delete(key);
    this.removeEntry(this.candidates, key);
  }

  trustedTerms(): readonly string[] {
    return [...this.trusted];
  }

  discoveredTerms(): readonly string[] {
    return [...this.discovered];
  }

  candidateTerms(): readonly string[] {
    return [...this.candidates];
  }

  correctionPhrases(): readonly string[] {
    return [...this.correctionLog];
  }

  sessionVocabulary(): SessionVocabulary {
    return {
      trusted: this.trustedTerms(),
      discovered: this.discoveredTerms(),
    };
  }

  correctionTargets(): readonly PhraseTarget[] {
    const configured: PhraseTarget[] = this.domainPhrases.map((entry) => ({
      phrase: entry.phrase,
      confusions: entry.confusions,
      support: entry.support,
    }));
    const extras = [...this.trusted, ...this.discovered]
      .filter((phrase) => !configured.some((entry) => entry.phrase.toLowerCase() === phrase.toLowerCase()))
      .map((phrase) => ({
        phrase,
        confusions: [] as readonly string[],
        support: phrase.split(" ").filter((token) => !isCommon(token)),
      }));

    return [...configured, ...extras];
  }

  listenerContext(): MeetingIdentity {
    return this.listener;
  }

  topicText(): string {
    return this.topic;
  }

  clear(): void {
    this.trusted.length = 0;
    this.trustedKeys.clear();
    this.discovered.length = 0;
    this.discoveredKeys.clear();
    this.candidates.length = 0;
    this.candidateKeys.clear();
    this.sightings.clear();
    this.phoneticForms.clear();
    this.domainPhrases.length = 0;
    this.blockedDiscovery.clear();
    this.correctionLog.length = 0;
    this.listener = { name: "", role: "" };
    this.topic = "";
  }

  private addConfiguredPhrase(value: string): void {
    const trimmed = collapseSpace(value);

    if (trimmed.length < 2) {
      return;
    }

    this.addTrusted(trimmed);

    for (const token of trimmed.split(" ")) {
      if (isProperName(token) || isAcronym(token)) {
        this.addTrusted(token);
      }
    }
  }

  private addTrusted(term: string): void {
    const trimmed = collapseSpace(term);
    const key = trimmed.toLowerCase();

    if (trimmed.length < 2 || this.trustedKeys.has(key) || this.trusted.length >= maxTrustedEntries) {
      return;
    }

    this.trustedKeys.add(key);
    this.trusted.push(trimmed);
    this.indexPhonetic(key);
  }

  private recordSighting(key: string, sighting: DiscoverySighting): void {
    const existing = this.sightings.get(key) ?? [];

    if (existing.some((item) => item.segmentId === sighting.segmentId)) {
      return;
    }

    existing.push(sighting);
    this.sightings.set(key, existing);
    this.indexPhonetic(key);
    this.rememberCandidate(sighting.display);
  }

  private tryAdmit(key: string): void {
    if (this.trustedKeys.has(key) || this.discoveredKeys.has(key)) {
      this.removeCandidate(key);
      return;
    }

    const failed = unmetDiscoveryCriteria({
      sightings: this.sightings.get(key) ?? [],
      phoneticConflict: this.hasPhoneticConflict(key),
      trustedConfusion: this.isTrustedConfusion(key),
      producedByCorrection: this.blockedDiscovery.has(key),
    });

    if (failed.length > 0 || this.discovered.length >= maxDiscoveredEntries) {
      return;
    }

    const display = this.sightings.get(key)?.at(-1)?.display ?? key;
    this.discoveredKeys.add(key);
    this.discovered.push(display);
    this.removeCandidate(key);
  }

  private hasPhoneticConflict(key: string): boolean {
    const forms = this.phoneticForms.get(phraseKey(key));

    if (forms === undefined) {
      return false;
    }

    for (const form of forms) {
      if (form !== key) {
        return true;
      }
    }

    return false;
  }

  private isTrustedConfusion(key: string): boolean {
    const spokenKey = phraseKey(key);

    for (const phrase of this.trusted) {
      if (phrase.toLowerCase() !== key && phraseKey(phrase) === spokenKey && phraseKey(phrase) !== "") {
        return true;
      }
    }

    return this.domainPhrases.some((entry) =>
      entry.confusions.some((confusion) => confusion.toLowerCase() === key),
    );
  }

  private indexPhonetic(key: string): void {
    const phonetic = phraseKey(key);

    if (phonetic.trim() === "") {
      return;
    }

    const forms = this.phoneticForms.get(phonetic) ?? new Set<string>();
    forms.add(key);
    this.phoneticForms.set(phonetic, forms);
  }

  private rememberCandidate(phrase: string): void {
    const key = phrase.toLowerCase();

    if (
      key.length < 2 ||
      this.trustedKeys.has(key) ||
      this.discoveredKeys.has(key) ||
      this.candidateKeys.has(key) ||
      this.candidates.length >= maxCandidateEntries
    ) {
      return;
    }

    this.candidateKeys.add(key);
    this.candidates.push(phrase);
  }

  private removeCandidate(key: string): void {
    this.candidateKeys.delete(key);
    this.removeEntry(this.candidates, key);
  }

  private removeEntry(entries: string[], key: string): void {
    const index = entries.findIndex((entry) => entry.toLowerCase() === key);

    if (index >= 0) {
      entries.splice(index, 1);
    }
  }
}

function confidentRuns(words: readonly TranscriptWord[]): TokenObservation[][] {
  const runs: TokenObservation[][] = [];
  let current: TokenObservation[] = [];

  const flush = (): void => {
    if (current.length > 0) {
      runs.push(current);
      current = [];
    }
  };

  for (const word of words) {
    const text = coreToken(word.word);

    if (text.length === 0 || word.probability < 0.9) {
      flush();
      continue;
    }

    current.push({ text, probability: word.probability });
  }

  flush();
  return runs;
}

function phraseWindows(tokens: readonly TokenObservation[]): TokenObservation[][] {
  const windows: TokenObservation[][] = [];

  for (let size = 1; size <= 3; size += 1) {
    for (let index = 0; index <= tokens.length - size; index += 1) {
      const window = tokens.slice(index, index + size);

      const token = window[0]?.text ?? "";

      if (window.length === size && (size > 1 || isAcronym(token))) {
        windows.push(window);
      }
    }
  }

  return windows;
}

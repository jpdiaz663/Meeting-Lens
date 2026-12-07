import type { PhraseTarget } from "./session-lexicon";
import { phraseKey } from "./phonetic";
import { coreToken, isAcronym, isProperName } from "./tokens";
import type { TranscriptCorrection, TranscriptWord } from "./types";

const lowConfidence = 0.6;

type AlignedWord = {
  readonly word: TranscriptWord;
  readonly start: number;
  readonly end: number;
  readonly normalized: string;
  readonly group: number;
};

type Replacement = {
  readonly start: number;
  readonly end: number;
  readonly original: string;
  readonly replacement: string;
  readonly probability: number;
  readonly distance: number;
  readonly words: number;
};

export type LineLookback = {
  readonly text: string;
  readonly words: readonly TranscriptWord[];
};

export type CorrectionDecision = {
  readonly current: TranscriptCorrection | null;
  readonly previous: TranscriptCorrection | null;
};

export function correctTranscript(input: {
  readonly text: string;
  readonly words: readonly TranscriptWord[];
  readonly targets: readonly PhraseTarget[];
  readonly topic: string;
  readonly previous: LineLookback | null;
}): CorrectionDecision {
  return {
    current: correctLine(input.text, input.words, input.targets, input.topic, input.previous?.text ?? ""),
    previous: correctBoundary(input),
  };
}

function correctLine(
  text: string,
  words: readonly TranscriptWord[],
  targets: readonly PhraseTarget[],
  topic: string,
  previousText: string,
): TranscriptCorrection | null {
  if (words.length === 0 || targets.length === 0 || text.trim().length === 0) {
    return null;
  }

  const replacements = chooseReplacements(text, alignWords(text, words), targets, topic, previousText, text);

  if (replacements.length === 0) {
    return null;
  }

  return {
    text: applyReplacements(text, replacements),
    spans: replacements.map(toSpan),
  };
}

function correctBoundary(input: {
  readonly text: string;
  readonly words: readonly TranscriptWord[];
  readonly targets: readonly PhraseTarget[];
  readonly topic: string;
  readonly previous: LineLookback | null;
}): TranscriptCorrection | null {
  if (input.previous === null) {
    return null;
  }

  const previousWords = alignWords(input.previous.text, input.previous.words);
  const currentWords = alignWords(input.text, input.words);
  const left = previousWords.at(-1);
  const right = currentWords[0];

  if (left === undefined || right === undefined || !uncertain([left, right])) {
    return null;
  }

  const spoken = `${left.normalized} ${right.normalized}`;
  const target = input.targets.find((entry) => matchesPhrase(spoken, entry));

  if (target === undefined || !supported(target, input.topic, input.previous.text, input.text, spoken)) {
    return null;
  }

  const expected = target.phrase.split(" ");
  const leftExpected = expected[0];

  if (leftExpected === undefined || left.normalized.toLowerCase() === leftExpected.toLowerCase() || left.word.probability >= lowConfidence) {
    return null;
  }

  const replacement = replacementFor(input.previous.text, [left], leftExpected, spoken);

  if (replacement === null) {
    return null;
  }

  return {
    text: applyReplacements(input.previous.text, [replacement]),
    spans: [toSpan(replacement)],
  };
}

function chooseReplacements(
  text: string,
  aligned: readonly AlignedWord[],
  targets: readonly PhraseTarget[],
  topic: string,
  previousText: string,
  currentText: string,
): Replacement[] {
  const replacements: Replacement[] = [];
  let index = 0;

  while (index < aligned.length) {
    const match = matchWindow(text, aligned, index, targets, topic, previousText, currentText);

    if (match !== null) {
      replacements.push(match);
      index += match.words;
      continue;
    }

    index += 1;
  }

  return replacements;
}

function matchWindow(
  text: string,
  aligned: readonly AlignedWord[],
  index: number,
  targets: readonly PhraseTarget[],
  topic: string,
  previousText: string,
  currentText: string,
): Replacement | null {
  for (const size of [3, 2, 1]) {
    const window = aligned.slice(index, index + size);
    const opening = window[0];
    const closing = window[size - 1];

    if (opening === undefined || closing === undefined || window.length !== size || window.some((item) => item.group !== opening.group)) {
      continue;
    }

    if (!uncertain(window)) {
      continue;
    }

    const spoken = window.map((item) => item.normalized).join(" ");
    const slice = text.slice(opening.start, closing.end);
    const target = targets.find((entry) => (size === 1 ? matchesSingle(spoken, entry) : matchesPhrase(spoken, entry)));

    if (target === undefined || !supported(target, topic, previousText, currentText, slice) || terminatorCount(slice) !== terminatorCount(target.phrase)) {
      continue;
    }

    return replacementFor(text, window, target.phrase, spoken);
  }

  return null;
}

function replacementFor(text: string, window: readonly AlignedWord[], phrase: string, spoken: string): Replacement | null {
  const opening = window[0];
  const closing = window.at(-1);

  if (opening === undefined || closing === undefined) {
    return null;
  }

  const slice = text.slice(opening.start, closing.end);

  if (Math.abs(slice.length - phrase.length) > 2 && window.length > 1) {
    return null;
  }

  return {
    start: opening.start,
    end: closing.end,
    original: slice,
    replacement: phrase,
    probability: Math.min(...window.map((item) => item.word.probability)),
    distance: levenshtein(spoken.toLowerCase(), phrase.toLowerCase()),
    words: window.length,
  };
}

function matchesPhrase(spoken: string, target: PhraseTarget): boolean {
  const normalized = spoken.toLowerCase();
  const phrase = target.phrase.toLowerCase();
  const spokenCount = countWords(normalized);
  const phraseCount = countWords(phrase);

  if (spokenCount < 2 || spokenCount !== phraseCount || normalized === phrase) {
    return false;
  }

  if (target.confusions.some((confusion) => confusion.toLowerCase() === normalized)) {
    return true;
  }

  return phraseKey(normalized) === phraseKey(phrase);
}

function matchesSingle(spoken: string, target: PhraseTarget): boolean {
  if (countWords(spoken) !== 1 || countWords(target.phrase) !== 1) {
    return false;
  }

  if (!isProperName(target.phrase) && !isAcronym(target.phrase)) {
    return false;
  }

  const distance = levenshtein(spoken.toLowerCase(), target.phrase.toLowerCase());
  return distance === 1 && spoken.length >= 4 && target.phrase.length >= 4;
}

function supported(target: PhraseTarget, topic: string, previousText: string, currentText: string, slice: string): boolean {
  const outside = currentText.replace(slice, " ");
  const haystack = `${topic}\n${previousText}\n${outside}`;
  return target.support.some((term) => containsWord(haystack, term));
}

function uncertain(window: readonly AlignedWord[]): boolean {
  return window.some((item) => item.word.probability < lowConfidence);
}

function alignWords(text: string, words: readonly TranscriptWord[]): AlignedWord[] {
  const aligned: AlignedWord[] = [];
  let cursor = 0;
  let group = 0;

  for (const word of words) {
    const normalized = coreToken(word.word);

    if (normalized.length === 0) {
      group += 1;
      continue;
    }

    const start = findToken(text, normalized, cursor);

    if (start === -1) {
      group += 1;
      continue;
    }

    aligned.push({ word, start, end: start + normalized.length, normalized, group });
    cursor = start + normalized.length;
  }

  return aligned;
}

function applyReplacements(text: string, replacements: readonly Replacement[]): string {
  let corrected = text;

  for (const replacement of [...replacements].reverse()) {
    corrected = `${corrected.slice(0, replacement.start)}${replacement.replacement}${corrected.slice(replacement.end)}`;
  }

  return corrected;
}

function toSpan(replacement: Replacement): TranscriptCorrection["spans"][number] {
  return {
    start: replacement.start,
    end: replacement.end,
    original: replacement.original,
    replacement: replacement.replacement,
    probability: replacement.probability,
    distance: replacement.distance,
  };
}

function containsWord(text: string, term: string): boolean {
  return findToken(text, term, 0) !== -1;
}

function findToken(text: string, token: string, from: number): number {
  const haystack = text.toLowerCase();
  const needle = token.toLowerCase();
  let index = haystack.indexOf(needle, from);

  while (index !== -1) {
    const before = text[index - 1] ?? "";
    const after = text[index + needle.length] ?? "";

    if (!/[A-Za-z0-9]/.test(before) && !/[A-Za-z0-9]/.test(after)) {
      return index;
    }

    index = haystack.indexOf(needle, index + 1);
  }

  return -1;
}

function countWords(value: string): number {
  return value.trim().split(/\s+/).filter((part) => part.length > 0).length;
}

function terminatorCount(value: string): number {
  return [...value].filter((character) => character === "." || character === "!" || character === "?").length;
}

function levenshtein(left: string, right: string): number {
  const previous = Array.from({ length: right.length + 1 }, (_, index) => index);
  const current = Array.from({ length: right.length + 1 }, () => 0);

  for (let leftIndex = 1; leftIndex <= left.length; leftIndex += 1) {
    current[0] = leftIndex;

    for (let rightIndex = 1; rightIndex <= right.length; rightIndex += 1) {
      const cost = left[leftIndex - 1] === right[rightIndex - 1] ? 0 : 1;
      const insert = (current[rightIndex - 1] ?? 0) + 1;
      const remove = (previous[rightIndex] ?? 0) + 1;
      const replace = (previous[rightIndex - 1] ?? 0) + cost;
      current[rightIndex] = Math.min(insert, remove, replace);
    }

    previous.splice(0, previous.length, ...current);
  }

  return previous[right.length] ?? 0;
}

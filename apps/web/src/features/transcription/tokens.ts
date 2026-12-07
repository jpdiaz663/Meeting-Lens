const commonWords = new Set([
  "a", "about", "after", "also", "am", "an", "and", "are", "as", "at", "be", "because", "been", "before",
  "being", "between", "but", "by", "call", "can", "could", "did", "do", "does", "done", "during", "for",
  "from", "get", "go", "going", "good", "got", "had", "has", "have", "he", "hello", "her", "here", "hi",
  "his", "how", "i", "if", "in", "into", "is", "it", "just", "let", "lets", "me", "meeting", "might",
  "morning", "must", "my", "no", "not", "now", "of", "ok", "okay", "on", "or", "our", "over", "please",
  "really", "she", "should", "so", "team", "thank", "thanks", "that", "the", "their", "then", "there",
  "these", "they", "this", "those", "through", "to", "today", "tomorrow", "us", "very", "was", "we",
  "were", "what", "when", "where", "which", "who", "why", "will", "with", "would", "yes", "you", "your",
]);

const excludedAcronyms = new Set(["AM", "OK", "PM"]);

export function collapseSpace(value: string): string {
  return value.trim().replace(/\s+/g, " ");
}

export function coreToken(word: string): string {
  return word.trim().replace(/^[^A-Za-z0-9]+/, "").replace(/[^A-Za-z0-9]+$/, "");
}

export function isCommon(token: string): boolean {
  return commonWords.has(token.toLowerCase());
}

export function isAcronym(token: string): boolean {
  return /^[A-Z][A-Z0-9]{1,}$/.test(token) && !excludedAcronyms.has(token);
}

export function isProperName(token: string): boolean {
  return /^[A-Z][a-z]{2,}$/.test(token) && !isCommon(token);
}

export function isValidatedToken(token: string): boolean {
  return isProperName(token) || isAcronym(token);
}

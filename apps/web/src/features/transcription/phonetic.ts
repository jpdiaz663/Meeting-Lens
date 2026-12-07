const consonantCodes: Record<string, string> = {
  B: "1",
  F: "1",
  P: "1",
  V: "1",
  C: "2",
  G: "2",
  J: "2",
  K: "2",
  Q: "2",
  S: "2",
  X: "2",
  Z: "2",
  D: "3",
  T: "3",
  L: "4",
  M: "5",
  N: "5",
  R: "6",
};

export function soundex(value: string): string {
  const word = value.toUpperCase().replace(/[^A-Z]/g, "");
  const first = word[0];

  if (first === undefined) {
    return "";
  }

  let coded = first;
  let previous = consonantCodes[first] ?? "";

  for (const character of word.slice(1)) {
    if (coded.length === 4) {
      break;
    }

    if ("AEIOUY".includes(character)) {
      previous = "";
      continue;
    }

    if ("HW".includes(character)) {
      continue;
    }

    const code = consonantCodes[character] ?? "";

    if (code !== "" && code !== previous) {
      coded += code;
      previous = code;
    }
  }

  return `${coded}000`.slice(0, 4);
}

export function phraseKey(phrase: string): string {
  return phrase
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .map((token) => soundex(token))
    .join(" ");
}

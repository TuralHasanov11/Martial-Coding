/**
 * Pronunciation fixes applied only to the text the voice reads. Subtitles keep the
 * real spelling ("C#", ".NET"), because the spoken words are mapped back onto the
 * original words after narration.
 *
 * Keep entries to terms a text-to-speech model is known to misread. When a video
 * shows a new mispronunciation (the narrator logs sentences with low speech-check
 * similarity), add the term here with a test.
 */
export const LEXICON: ReadonlyArray<{ word: string; say: string; caseSensitive?: boolean }> = [
  { word: "C#", say: "C sharp" },
  { word: "F#", say: "F sharp" },
  { word: ".NET", say: "dot net" },
  { word: "ASP.NET", say: "A S P dot net" },
  { word: "VB.NET", say: "V B dot net" },
  { word: "nginx", say: "engine X" },
  { word: "kubectl", say: "cube control" },
  { word: "jq", say: "jay queue", caseSensitive: true },
  { word: "OAuth", say: "oh auth" },
  { word: "npm", say: "N P M" },
  { word: "pnpm", say: "P N P M" },
  { word: "YAML", say: "yammel" },
  { word: "CLI", say: "C L I", caseSensitive: true },
  { word: "CLIs", say: "C L Is", caseSensitive: true },
  { word: "SDK", say: "S D K", caseSensitive: true },
  { word: "SDKs", say: "S D Ks", caseSensitive: true },
  { word: "IDE", say: "I D E", caseSensitive: true },
  { word: "IDEs", say: "I D Es", caseSensitive: true },
  { word: "MCP", say: "M C P", caseSensitive: true },
  { word: "LLM", say: "L L M", caseSensitive: true },
  { word: "LLMs", say: "L L Ms", caseSensitive: true },
  { word: "CI/CD", say: "C I C D", caseSensitive: true },
  { word: "JWT", say: "J W T", caseSensitive: true },
  { word: "SQL", say: "sequel", caseSensitive: true },
  { word: "VS", say: "V S", caseSensitive: true },
];

const LEADING = /^[("'“‘[]+/;
const TRAILING = /[)"'”’\]]*[.,;:!?…]*[)"'”’\]]*$/;

/** Spoken form of one whitespace-separated token (punctuation around it is kept). */
export function speakToken(token: string): string {
  const lead = token.match(LEADING)?.[0] ?? "";
  const rest = token.slice(lead.length);
  const trail = rest.match(TRAILING)?.[0] ?? "";
  let core = rest.slice(0, rest.length - trail.length);
  // A sentence-final ".NET." loses its own dot to TRAILING; keep the leading dot of the core.
  if (core === "" && rest.startsWith(".")) core = rest;
  const entry = LEXICON.find((e) => (e.caseSensitive ? e.word === core : e.word.toLowerCase() === core.toLowerCase()));
  return entry ? `${lead}${entry.say}${trail}` : token;
}

export interface SpokenText {
  /** Text for the voice. */
  spoken: string;
  /** For each original token, how many spoken tokens it became. */
  spans: number[];
}

export function toSpoken(text: string): SpokenText {
  const tokens = text.split(/\s+/).filter(Boolean);
  const spokenTokens = tokens.map(speakToken);
  return { spoken: spokenTokens.join(" "), spans: spokenTokens.map((t) => t.split(/\s+/).filter(Boolean).length) };
}

/**
 * Maps timed spoken words back onto the original tokens of one scene: a replaced
 * term spans from the start of its first spoken word to the end of its last.
 * Returns null when the counts do not line up (then the spoken words are used as is).
 */
export function restoreWords<W extends { text: string; start: number; end: number }>(original: string, spans: number[], spokenWords: W[]): W[] | null {
  const tokens = original.split(/\s+/).filter(Boolean);
  const total = spans.reduce((a, b) => a + b, 0);
  if (tokens.length !== spans.length || total !== spokenWords.length) return null;
  const out: W[] = [];
  let k = 0;
  tokens.forEach((tok, i) => {
    const group = spokenWords.slice(k, k + spans[i]!);
    k += spans[i]!;
    out.push({ ...group[0]!, text: tok, end: group.at(-1)!.end });
  });
  return out;
}

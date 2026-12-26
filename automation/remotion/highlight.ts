/**
 * Syntax highlighting for code scenes, the way VS Code shows it: Shiki runs the same
 * TextMate grammars as VS Code, with its default "Dark+" theme. It runs synchronously
 * on the JavaScript regex engine (no WASM to load), so a frame never waits for it.
 */
import { createHighlighterCoreSync, type ThemedToken } from "shiki/core";
import { createJavaScriptRegexEngine } from "shiki/engine/javascript";
import bash from "shiki/langs/bash.mjs";
import c from "shiki/langs/c.mjs";
import cpp from "shiki/langs/cpp.mjs";
import csharp from "shiki/langs/csharp.mjs";
import css from "shiki/langs/css.mjs";
import dockerfile from "shiki/langs/dockerfile.mjs";
import fsharp from "shiki/langs/fsharp.mjs";
import go from "shiki/langs/go.mjs";
import html from "shiki/langs/html.mjs";
import java from "shiki/langs/java.mjs";
import javascript from "shiki/langs/javascript.mjs";
import json from "shiki/langs/json.mjs";
import kotlin from "shiki/langs/kotlin.mjs";
import php from "shiki/langs/php.mjs";
import powershell from "shiki/langs/powershell.mjs";
import python from "shiki/langs/python.mjs";
import razor from "shiki/langs/razor.mjs";
import ruby from "shiki/langs/ruby.mjs";
import rust from "shiki/langs/rust.mjs";
import sql from "shiki/langs/sql.mjs";
import swift from "shiki/langs/swift.mjs";
import tsx from "shiki/langs/tsx.mjs";
import typescript from "shiki/langs/typescript.mjs";
import xml from "shiki/langs/xml.mjs";
import yaml from "shiki/langs/yaml.mjs";
import darkPlus from "shiki/themes/dark-plus.mjs";

/** VS Code Dark+ editor colours, for the parts of the editor around the code. */
export const EDITOR = {
  background: "#1e1e1e",
  tabStrip: "#252526",
  tabBorder: "#2b2b2b",
  text: "#d4d4d4",
  lineNumber: "#858585",
  activeLineNumber: "#c6c6c6",
  indentGuide: "#404040",
  cursor: "#aeafad",
} as const;

export interface CodeToken {
  text: string;
  color: string;
  italic: boolean;
  bold: boolean;
}

const THEME = "dark-plus";

/** Every name the storyboard may use for a language, mapped to the grammar that colours it. */
const ALIASES: Record<string, string> = {
  "c#": "csharp", cs: "csharp", csharp: "csharp", dotnet: "csharp",
  "f#": "fsharp", fs: "fsharp", fsharp: "fsharp",
  razor: "razor", cshtml: "razor", blazor: "razor",
  ts: "typescript", typescript: "typescript", tsx: "tsx",
  js: "javascript", javascript: "javascript", jsx: "javascript", node: "javascript",
  py: "python", python: "python",
  sh: "bash", bash: "bash", shell: "bash", shellscript: "bash", zsh: "bash", console: "bash", terminal: "bash",
  ps: "powershell", ps1: "powershell", pwsh: "powershell", powershell: "powershell",
  json: "json", jsonc: "json",
  yml: "yaml", yaml: "yaml",
  java: "java", kt: "kotlin", kotlin: "kotlin", swift: "swift",
  go: "go", golang: "go", rs: "rust", rust: "rust",
  c: "c", cpp: "cpp", "c++": "cpp",
  php: "php", rb: "ruby", ruby: "ruby", sql: "sql",
  html: "html", xml: "xml", xaml: "xml", csproj: "xml", css: "css",
  dockerfile: "dockerfile", docker: "dockerfile",
};

/** File extension shown on the editor tab. */
const EXTENSIONS: Record<string, string> = {
  csharp: "cs", fsharp: "fs", razor: "razor", typescript: "ts", tsx: "tsx", javascript: "js", python: "py",
  bash: "sh", powershell: "ps1", json: "json", yaml: "yaml", java: "java", kotlin: "kt", swift: "swift",
  go: "go", rust: "rs", c: "c", cpp: "cpp", php: "php", ruby: "rb", sql: "sql", html: "html", xml: "xml",
  css: "css", dockerfile: "Dockerfile",
};

let highlighter: ReturnType<typeof createHighlighterCoreSync> | undefined;

function getHighlighter() {
  highlighter ??= createHighlighterCoreSync({
    themes: [darkPlus],
    langs: [bash, c, cpp, csharp, css, dockerfile, fsharp, go, html, java, javascript, json, kotlin, php, powershell, python, razor, ruby, rust, sql, swift, tsx, typescript, xml, yaml],
    engine: createJavaScriptRegexEngine({ forgiving: true }),
  });
  return highlighter;
}

/** The grammar for a storyboard language name, or null for plain text (prompts, output, unknown languages). */
export function grammarFor(language: string): string | null {
  return ALIASES[language.trim().toLowerCase()] ?? null;
}

/** Name for the editor tab, e.g. "snippet.cs"; plain text gets "snippet.txt". */
export function tabName(language: string): string {
  const grammar = grammarFor(language);
  const ext = grammar ? EXTENSIONS[grammar] : "txt";
  return ext === "Dockerfile" ? ext : `snippet.${ext}`;
}

/** Tabs become 4 spaces, so widths and indent guides line up in a monospace font. */
export function normalizeCode(code: string): string {
  return code.replace(/\t/g, "    ").replace(/[ \t]+$/gm, "");
}

/** One array of coloured tokens per line, in VS Code's Dark+ colours. */
export function highlightCode(code: string, language: string): CodeToken[][] {
  const text = normalizeCode(code);
  const grammar = grammarFor(language);
  if (!grammar) return text.split("\n").map((line) => (line ? [{ text: line, color: EDITOR.text, italic: false, bold: false }] : []));
  const lines: ThemedToken[][] = getHighlighter().codeToTokensBase(text, { lang: grammar, theme: THEME });
  return lines.map((line) =>
    line.map((t) => ({
      text: t.content,
      color: t.color ?? EDITOR.text,
      italic: ((t.fontStyle ?? 0) & 1) !== 0,
      bold: ((t.fontStyle ?? 0) & 2) !== 0,
    })),
  );
}

/** The first `chars` characters of a highlighted line (for the typing animation), keeping each token's colour. */
export function sliceTokens(tokens: readonly CodeToken[], chars: number): CodeToken[] {
  const out: CodeToken[] = [];
  let left = chars;
  for (const t of tokens) {
    if (left <= 0) break;
    out.push(left >= t.text.length ? t : { ...t, text: t.text.slice(0, left) });
    left -= t.text.length;
  }
  return out;
}

/** Spaces per indent level in this snippet (the smallest indentation used), 4 when nothing is indented. */
export function indentUnit(lines: readonly string[]): number {
  const indents = lines.map((l) => l.match(/^ */)![0].length).filter((n, i) => n > 0 && lines[i]!.trim() !== "");
  return indents.length ? Math.min(...indents) : 4;
}

import { describe, expect, it } from "vitest";
import { EDITOR, grammarFor, highlightCode, indentUnit, normalizeCode, sliceTokens, tabName } from "../remotion/highlight";

const colorOf = (lines: ReturnType<typeof highlightCode>, text: string) => lines.flat().find((t) => t.text === text)?.color.toUpperCase();

describe("highlightCode", () => {
  it("colours C# the way VS Code Dark+ does", () => {
    const lines = highlightCode('IChatClient claude = new AnthropicClient()\n    .AsIChatClient("claude-sonnet-5-5"); // model', "csharp");
    expect(colorOf(lines, "IChatClient")).toBe("#4EC9B0"); // type
    expect(colorOf(lines, "new")).toBe("#569CD6"); // keyword
    expect(colorOf(lines, "AsIChatClient")).toBe("#DCDCAA"); // method
    expect(colorOf(lines, '"claude-sonnet-5-5"')).toBe("#CE9178"); // string
    expect(colorOf(lines, "// model")).toBe("#6A9955"); // comment
  });

  it("keeps every character, including indentation, in order", () => {
    const code = "if (ready)\n{\n    await Run();\n}";
    const lines = highlightCode(code, "c#");
    expect(lines.map((l) => l.map((t) => t.text).join(""))).toEqual(code.split("\n"));
  });

  it("shows unknown languages and plain text in the editor's default colour", () => {
    const lines = highlightCode("Design a low bookshelf\n\nwith two shelves", "text");
    expect(lines).toHaveLength(3);
    expect(lines[1]).toEqual([]);
    expect(lines[0]![0]).toMatchObject({ text: "Design a low bookshelf", color: EDITOR.text });
    expect(highlightCode("x = 1", "brainfork")[0]![0]!.color).toBe(EDITOR.text);
  });
});

describe("language names", () => {
  it("accepts the usual spellings", () => {
    expect(grammarFor("C#")).toBe("csharp");
    expect(grammarFor(" CSharp ")).toBe("csharp");
    expect(grammarFor("ts")).toBe("typescript");
    expect(grammarFor("pwsh")).toBe("powershell");
    expect(grammarFor("text")).toBeNull();
  });

  it("names the editor tab after the language", () => {
    expect(tabName("csharp")).toBe("snippet.cs");
    expect(tabName("python")).toBe("snippet.py");
    expect(tabName("dockerfile")).toBe("Dockerfile");
    expect(tabName("text")).toBe("snippet.txt");
  });
});

describe("sliceTokens", () => {
  const tokens = highlightCode("var code = 1;", "csharp")[0]!;

  it("types out the first characters and keeps their colours", () => {
    expect(sliceTokens(tokens, 0)).toEqual([]);
    const five = sliceTokens(tokens, 5);
    expect(five.map((t) => t.text).join("")).toBe("var c");
    expect(five[0]!.color).toBe(tokens[0]!.color);
  });

  it("returns the whole line once every character is typed", () => {
    expect(sliceTokens(tokens, 999).map((t) => t.text).join("")).toBe("var code = 1;");
  });
});

describe("indentation", () => {
  it("turns tabs into four spaces and drops trailing spaces", () => {
    expect(normalizeCode("a  \n\tb\t")).toBe("a\n    b");
  });

  it("finds the indent step used by the snippet", () => {
    expect(indentUnit(["a", "  b", "    c"])).toBe(2);
    expect(indentUnit(["a", "    b", "", "        c"])).toBe(4);
    expect(indentUnit(["a", "b"])).toBe(4);
  });
});

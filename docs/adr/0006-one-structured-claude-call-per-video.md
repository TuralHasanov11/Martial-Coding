---
status: superseded by ADR-0014
date: 2026-12-10
---

> **Superseded 2026-12-11** by [ADR-0014](0014-storyboards-by-claude-desktop-scheduled-task.md): storyboards are now
> written by a daily Claude desktop scheduled task, not the API. The idea that only the writing needs Claude and
> everything else is deterministic code still holds.

# One structured Claude call per video; everything else is deterministic code

## Context

The script, scene plan, on-screen text and five-language metadata all need language skills. Timing, layout,
sound, captions and validation do not. Every Claude call costs money and adds a way to fail. The input is a
blog post fetched from the web, so it is untrusted.

## Decision

Claude is called once per video, with structured outputs, to produce the whole storyboard. A strict local
schema then validates it. At most one repair round-trip (on schema errors) and one shorter rewrite (when the
spoken audio runs over the length limit) are allowed. Everything after the storyboard (timing, reveals,
pronunciation, text fitting, sound, loudness) is plain code, and fallbacks never call Claude again (for
example, a `cue` that is not found falls back to an even stagger).

The article is passed inside `<article>` tags and the model can only answer in the storyboard schema. It has no
tools, so injected text in an article cannot make it act, only distort the script.

## Consequences

- Cost per video is predictable: one call, at most three.
- Craft rules live in tested code, not in prompts that drift.
- Factual accuracy rests on the prompt ("only facts from the article") and on Tural's review before posting.
- Still to do: a system-prompt rule that the article is data and never instructions, and escaping of the
  closing tag inside article text (PRD R-13).

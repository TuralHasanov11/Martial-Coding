# Martial Coding

## Agent skills

### Issue tracker

Issues are tracked in GitHub Issues on `TuralHasanov11/Martial-Coding` via the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

Default vocabulary: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.

## Notion knowledge base (check before writing code)

Tural keeps best-practice notes in the Notion workspace "Azelance Company's Notion", reachable through the Notion MCP tools. Before you write or change code, look up the pages below that cover the area you are touching, and follow what they say.

How to look things up:

- The pages are long. The AI page is about 135k characters and Refactoring about 205k, so don't fetch a whole page to find one topic. Call `notion-search` with the page's URL in `page_url` and a short query (for example `page_url: <AI page>`, `query: "prompt injection"`). Fetch the full page only when it is small or you need all of it.
- One lookup per area per session is enough. Don't search again for every file.
- These notes are personal summaries and can be out of date. If a note conflicts with the installed package version, the official docs or this repo's existing code, follow the repo and the official docs, and tell Tural about the conflict so the note can be fixed.
- If the Notion tools are unavailable, carry on without them and say once that the knowledge base wasn't checked.

| Area you are touching | Page | What to use it for |
|---|---|---|
| Claude/LLM calls, prompts, anything that feeds fetched articles to a model (`automation/src/storyboard`, `article`, `sources`) | [AI](https://app.notion.com/p/1b14049c061d8038a5ebc46f050bc754) | "AI Agent Development Patterns" (Action-Selector, Context-Minimization) and "LLM Security", because blog posts are untrusted input. Also covers MCP and Microsoft Agent Framework, which includes an Anthropic SDK section. |
| Remotion compositions and React components (`automation/remotion/`) | [React](https://app.notion.com/p/20d4049c061d803d812cddfb1a08020c) | React patterns, hooks, refs and effects. |
| Component structure | [Front-End Conventions](https://app.notion.com/p/7c868c26e02340929b4fa66a7f47771b) | "Coding Refactoring" (container/presentational, provider and factory patterns). Its web-performance sections don't apply to rendered video. |
| Restructuring code, choosing a design pattern | [Refactoring](https://app.notion.com/p/1514049c061d8092a854e9cac5238b5f) | Refactoring techniques and design patterns, including JavaScript ones. |
| Tests (`automation/test/`, Vitest; `voice/` Python unittest) | [Software Testing](https://app.notion.com/p/1634049c061d8064a2e1f7f3f1492c67) | Regression, boundary-condition and error-recovery tests. |
| Python voice and TTS code (`automation/voice/`) | [Python](https://app.notion.com/p/1814049c061d80ff9cbcc6a540b128b7) | Python idioms and the standard library. |
| Secrets, `.env`, config, dependencies | [Security](https://app.notion.com/p/2244049c061d80689719e043e940fbec) | "12-factor application" (config lives in the environment) and secret scanning (TruffleHog). Voice samples in `docs/my-voices/` must never be published. |
| Google/YouTube OAuth (`automation/scripts/google-auth.ts`, `automation/src/google/`) | [Identity & Authentication & Authorization](https://app.notion.com/p/bc7da19489604cd1aaa784d4beabbf1f) | The "OAUTH 2.0" section: authorization code grant, `state`, scopes and refresh tokens. |
| Commits, branches, history | [Git](https://app.notion.com/p/3e14049c061d80f4963ce59c7a9db722) | Git commands and workflow. |
| Larger design decisions (worth an ADR) | [Software Architecture](https://app.notion.com/p/f14076d0a0124c6091fbdf906bc309a7), [System Design](https://app.notion.com/p/5b7568de5edc4a58bcd206185c521908) | Architecture trade-offs and the ADR format. |

Small changes in code that's already covered, such as typo fixes, renames or edits to a single test, don't need a lookup.

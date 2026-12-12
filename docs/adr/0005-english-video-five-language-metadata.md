---
status: accepted
date: 2026-12-10
---

# English video, YouTube metadata in five languages

## Context

The audience is developers worldwide, and Tural's own audiences include German, Russian, Turkish and
Azerbaijani speakers. Narrating every video in five languages would multiply voice time and render time.

## Decision

The video itself (narration, on-screen text, subtitles) is English only. Only the YouTube title and description
are written in English, German, Russian, Turkish and Azerbaijani, natively for each audience rather than
translated word for word, all from the same Claude call.

## Consequences

- One render per post.
- Non-English viewers find the video through search in their language but watch it in English.
- Adding a language is a schema and prompt change, not a pipeline change.

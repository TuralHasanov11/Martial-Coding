---
status: superseded by ADR-0015
date: 2026-12-10
---

# Narration in Tural's cloned voice, generated locally with Chatterbox

## Context

The channel's narration should sound like Tural, stronger on hooks and key points, and must not add a monthly
bill per video.

## Decision

Narration is generated in code by `automation/voice/narrate.py` with Chatterbox Multilingual (MIT licence),
conditioned on short samples of Tural's voice. faster-whisper (MIT) times every word and checks each sentence;
a sentence that sounds too different from the script is regenerated with another seed. Four samples cover
different delivery styles, picked per scene type.

The samples in `docs/my-voices/` are never committed: the repository is public and anyone could clone the voice
from them. For GitHub Actions they live in a private Drive folder (`npm run voice:upload`).

## Considered options

- **ElevenLabs or another paid voice API:** better quality and speed, but a per-character cost and the voice
  model lives with a third party.

## Consequences

- No voice cost; the price is CPU time and a Python stack (PyTorch) in the runner.
- Quality depends on the samples and the open model; the Whisper check catches the worst failures.
- Word timings are available for free, which drives captions, reveals and sound effects.

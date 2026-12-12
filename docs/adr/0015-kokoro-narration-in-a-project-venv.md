---
status: accepted
date: 2026-12-12
---

# Narration with Kokoro, in a project virtual environment

## Context

Narration used Chatterbox to clone Tural's voice ([ADR-0004](0004-self-hosted-voice-clone.md)). It needed PyTorch
and several GB of models, was slow on the CPU of Tural's PC, and was installed into the global Python.

## Decision

`automation/voice/narrate.py` speaks with Kokoro-82M (Apache 2.0) through `kokoro-onnx`, using one built-in voice
(`KOKORO_VOICE`, default `am_michael`). faster-whisper still times every word and checks each sentence. Kokoro reads
the same text the same way every time, so a sentence that fails the check is repeated slightly slower.

`npm run voice:setup` creates `automation/.venv`, installs the pinned packages there and downloads the models to
`automation/voice/models`. The pipeline uses that environment by default; nothing goes into the global Python.

## Considered options

- **Chatterbox (ADR-0004):** keeps Tural's own voice, but is heavy and slow on this PC.
- **The `kokoro` package:** the same model, but it needs PyTorch.

## Consequences

- Videos no longer use Tural's voice, and the delivery style no longer changes per scene.
- A one-minute script is narrated in about a minute on the CPU, and renders need no model downloads.
- Voice samples are not used any more, so nothing private is needed to run the pipeline elsewhere.

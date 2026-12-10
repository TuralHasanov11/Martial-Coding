#!/usr/bin/env python3
"""
Martial Coding narrator: speaks English narration in Tural's own voice, fully in code.

* Voice cloning: Chatterbox Multilingual (Resemble AI, MIT licence) conditions on a
  short reference clip of Tural (docs/my-voices/*.mp3) and speaks the text in English.
* Timing: every sentence is generated separately, silence-trimmed and joined with
  fixed pauses, so sentence boundaries are known exactly. Word times inside a
  sentence come from faster-whisper (MIT) word timestamps, aligned back onto the
  script's own words; when Whisper is unavailable they are spread by length.
* Self-check: if Whisper hears something too different from the script (a TTS
  hallucination or a cut-off), the sentence is regenerated with another seed.

Usage:  python narrate.py --job job.json --out narration.wav --timings timings.json

job.json:
  {
    "language": "en",
    "scenes": [{"text": "...", "reference": "/abs/voice-persuasive.mp3"}, ...],
    "sample_rate": 48000,
    "sentence_pause": 0.16, "scene_pause": 0.42,
    "exaggeration": 0.55, "cfg_weight": 0.4, "temperature": 0.8,
    "seed": 1234, "device": "auto", "whisper_model": "small",
    "min_similarity": 0.72, "max_retries": 2
  }

timings.json:
  {"duration": 93.1, "engine": "...", "words": [{"scene": 0, "text": "Merhaba", "start": 0.0, "end": 0.42}, ...],
   "sentences": [{"scene": 0, "text": "...", "start": 0.0, "end": 2.1, "similarity": 0.93, "attempts": 1}]}

The pure helpers (sentence splitting, word alignment) have no third-party imports so
they can be unit-tested without PyTorch.
"""
from __future__ import annotations

import argparse
import difflib
import json
import re
import sys
import unicodedata
from dataclasses import dataclass, field

# --------------------------------------------------------------------------------------
# Pure helpers
# --------------------------------------------------------------------------------------

_SENTENCE_END = re.compile(r"(?<=[.!?…])[\"')\]]*\s+")
_MAX_SENTENCE_CHARS = 220


def split_sentences(text: str, max_chars: int = _MAX_SENTENCE_CHARS) -> list[str]:
    """Splits narration into TTS-sized sentences; over-long ones are split at commas/semicolons, then words."""
    text = re.sub(r"\s+", " ", text).strip()
    if not text:
        return []
    out: list[str] = []
    for sentence in _SENTENCE_END.split(text):
        sentence = sentence.strip()
        if not sentence:
            continue
        out.extend(_split_long(sentence, max_chars))
    return out


def _split_long(sentence: str, max_chars: int) -> list[str]:
    if len(sentence) <= max_chars:
        return [sentence]
    parts: list[str] = []
    current = ""
    for clause in re.split(r"(?<=[,;:])\s+", sentence):
        candidate = f"{current} {clause}".strip()
        if current and len(candidate) > max_chars:
            parts.append(current)
            current = clause
        else:
            current = candidate
    if current:
        parts.append(current)
    # A single clause can still be too long: cut at word boundaries.
    final: list[str] = []
    for p in parts:
        while len(p) > max_chars:
            cut = p.rfind(" ", 0, max_chars)
            cut = cut if cut > 0 else max_chars
            final.append(p[:cut].strip())
            p = p[cut:].strip()
        if p:
            final.append(p)
    return final


def norm_word(word: str) -> str:
    """Comparable form of a word: lower case (dotted/dotless i folded together), accents and punctuation removed."""
    w = word.lower().replace("ı", "i")
    w = unicodedata.normalize("NFKD", w)
    w = "".join(ch for ch in w if not unicodedata.combining(ch))
    return re.sub(r"[^\w%]+", "", w)


def tokens(text: str) -> list[str]:
    return [t for t in text.split() if t]


@dataclass
class HeardWord:
    text: str
    start: float
    end: float


def align_words(script_words: list[str], heard: list[HeardWord], duration: float) -> list[tuple[float, float]]:
    """
    Gives each script word a (start, end) inside [0, duration].

    Words that match what Whisper heard take Whisper's times; the rest are spread
    over the gap between their matched neighbours, proportionally to their length.
    """
    n = len(script_words)
    if n == 0:
        return []
    times: list[tuple[float, float] | None] = [None] * n
    if heard:
        a = [norm_word(w) for w in script_words]
        b = [norm_word(h.text) for h in heard]
        matcher = difflib.SequenceMatcher(a=a, b=b, autojunk=False)
        for block in matcher.get_matching_blocks():
            for k in range(block.size):
                h = heard[block.b + k]
                times[block.a + k] = (max(0.0, h.start), min(duration, max(h.end, h.start + 0.03)))

    # Fill the unmatched runs between anchors (or the sentence edges).
    i = 0
    while i < n:
        if times[i] is not None:
            i += 1
            continue
        j = i
        while j < n and times[j] is None:
            j += 1
        left = times[i - 1][1] if i > 0 and times[i - 1] else 0.0
        right = times[j][0] if j < n and times[j] else duration
        if right < left:
            right = left
        weights = [max(1, len(script_words[k])) for k in range(i, j)]
        total = sum(weights)
        t = left
        for k, w in zip(range(i, j), weights):
            span = (right - left) * w / total
            times[k] = (t, t + span)
            t += span
        i = j

    # Enforce monotonic, non-overlapping times.
    fixed: list[tuple[float, float]] = []
    last_end = 0.0
    for s, e in times:  # type: ignore[misc]
        s = max(s, last_end)
        e = max(e, s + 0.02)
        e = min(e, duration) if duration > s else s + 0.02
        fixed.append((s, e))
        last_end = e
    return fixed


def collapse_letters(words: list[str]) -> list[str]:
    """Joins runs of single letters ("c i c d" -> "cicd"): spelled-out acronyms are written spaced for the voice, Whisper writes them joined."""
    out: list[str] = []
    run = ""
    for w in words:
        if len(w) == 1 and w.isalpha():
            run += w
            continue
        if run:
            out.append(run)
            run = ""
        out.append(w)
    if run:
        out.append(run)
    return out


def similarity(script: str, heard: str) -> float:
    a = collapse_letters([norm_word(w) for w in tokens(script)])
    b = collapse_letters([norm_word(w) for w in tokens(heard)])
    if not a:
        return 1.0
    return difflib.SequenceMatcher(a=a, b=b, autojunk=False).ratio()


# --------------------------------------------------------------------------------------
# Engine (heavy imports are local so the helpers above stay importable without them)
# --------------------------------------------------------------------------------------


@dataclass
class Job:
    language: str
    scenes: list[dict]
    sample_rate: int = 48000
    sentence_pause: float = 0.16
    scene_pause: float = 0.42
    exaggeration: float = 0.55
    cfg_weight: float = 0.4
    temperature: float = 0.8
    seed: int = 1234
    device: str = "auto"
    whisper_model: str = "small"
    min_similarity: float = 0.72
    max_retries: int = 2
    extra: dict = field(default_factory=dict)

    @staticmethod
    def load(path: str) -> "Job":
        with open(path, encoding="utf-8") as f:
            raw = json.load(f)
        known = {k: raw[k] for k in Job.__dataclass_fields__ if k in raw and k != "extra"}
        job = Job(**known)
        if not job.scenes:
            raise ValueError("job has no scenes")
        for i, s in enumerate(job.scenes):
            if not str(s.get("text", "")).strip():
                raise ValueError(f"scene {i} has no text")
            if not s.get("reference"):
                raise ValueError(f"scene {i} has no reference clip")
        return job


def log(msg: str) -> None:
    print(f"[narrate] {msg}", file=sys.stderr, flush=True)


class Narrator:
    def __init__(self, job: Job):
        import torch  # noqa: WPS433

        self.job = job
        self.torch = torch
        if job.device == "auto":
            device = "cuda" if torch.cuda.is_available() else ("mps" if torch.backends.mps.is_available() else "cpu")
        else:
            device = job.device
        self.device = device
        if device == "cpu":
            torch.set_num_threads(max(1, (torch.get_num_threads() or 1)))
        log(f"loading Chatterbox Multilingual on {device}")
        import inspect

        from chatterbox.mtl_tts import ChatterboxMultilingualTTS

        kwargs = {"device": device}
        # Newer releases ship an improved "v3" checkpoint; older ones take only `device`.
        if "t3_model" in inspect.signature(ChatterboxMultilingualTTS.from_pretrained).parameters:
            kwargs["t3_model"] = "v3"
        self.tts = ChatterboxMultilingualTTS.from_pretrained(**kwargs)
        self.engine = f"chatterbox-multilingual{'-v3' if 't3_model' in kwargs else ''}"
        self.whisper = self._load_whisper()

    def _load_whisper(self):
        try:
            from faster_whisper import WhisperModel

            compute = "float16" if self.device == "cuda" else "int8"
            log(f"loading faster-whisper '{self.job.whisper_model}' ({compute})")
            return WhisperModel(self.job.whisper_model, device="cuda" if self.device == "cuda" else "cpu", compute_type=compute)
        except Exception as exc:  # pragma: no cover - optional dependency
            log(f"whisper unavailable ({exc}); word times will be estimated")
            return None

    def synth(self, text: str, reference: str, seed: int):
        import librosa
        import numpy as np

        self.torch.manual_seed(seed)
        wav = self.tts.generate(
            text,
            language_id=self.job.language,
            audio_prompt_path=reference,
            exaggeration=self.job.exaggeration,
            cfg_weight=self.job.cfg_weight,
            temperature=self.job.temperature,
        )
        y = wav.squeeze().detach().cpu().numpy().astype(np.float32)
        y = librosa.resample(y, orig_sr=self.tts.sr, target_sr=self.job.sample_rate)
        trimmed, _ = librosa.effects.trim(y, top_db=38, frame_length=1024, hop_length=256)
        # Keep a few ms so plosives are not clipped.
        pad = np.zeros(int(0.03 * self.job.sample_rate), dtype=np.float32)
        return np.concatenate([pad, trimmed, pad])

    def listen(self, y) -> list[HeardWord]:
        if self.whisper is None:
            return []
        import librosa

        y16 = librosa.resample(y, orig_sr=self.job.sample_rate, target_sr=16000)
        segments, _ = self.whisper.transcribe(
            y16, language=self.job.language, word_timestamps=True, beam_size=5, vad_filter=False, condition_on_previous_text=False
        )
        heard: list[HeardWord] = []
        for seg in segments:
            for w in seg.words or []:
                heard.append(HeardWord(text=w.word.strip(), start=float(w.start), end=float(w.end)))
        return heard

    def run(self) -> tuple[object, dict]:
        import numpy as np

        sr = self.job.sample_rate
        pieces: list = []
        words_out: list[dict] = []
        sentences_out: list[dict] = []
        cursor = 0.0
        seed = self.job.seed
        for scene_idx, scene in enumerate(self.job.scenes):
            sentences = split_sentences(scene["text"])
            for sent_idx, sentence in enumerate(sentences):
                best = None
                for attempt in range(1, self.job.max_retries + 2):
                    y = self.synth(sentence, scene["reference"], seed)
                    seed += 1
                    heard = self.listen(y)
                    score = similarity(sentence, " ".join(h.text for h in heard)) if heard else 1.0
                    if best is None or score > best[2]:
                        best = (y, heard, score, attempt)
                    if score >= self.job.min_similarity:
                        break
                    log(f"scene {scene_idx} sentence {sent_idx}: similarity {score:.2f} < {self.job.min_similarity}, retrying")
                y, heard, score, attempts = best  # type: ignore[misc]
                duration = len(y) / sr
                script_words = tokens(sentence)
                for word, (s, e) in zip(script_words, align_words(script_words, heard, duration)):
                    words_out.append({"scene": scene_idx, "text": word, "start": round(cursor + s, 3), "end": round(cursor + e, 3)})
                sentences_out.append(
                    {"scene": scene_idx, "text": sentence, "start": round(cursor, 3), "end": round(cursor + duration, 3), "similarity": round(score, 3), "attempts": attempts}
                )
                pieces.append(y)
                cursor += duration
                last_of_scene = sent_idx == len(sentences) - 1
                last_overall = last_of_scene and scene_idx == len(self.job.scenes) - 1
                if not last_overall:
                    gap = self.job.scene_pause if last_of_scene else self.job.sentence_pause
                    pieces.append(np.zeros(int(gap * sr), dtype=np.float32))
                    cursor += gap
            log(f"scene {scene_idx + 1}/{len(self.job.scenes)} done ({cursor:.1f}s)")

        audio = np.concatenate(pieces) if pieces else np.zeros(1, dtype=np.float32)
        audio = loudness_normalize(audio, sr)
        timings = {"duration": round(len(audio) / sr, 3), "engine": self.engine, "words": words_out, "sentences": sentences_out}
        return audio, timings


def loudness_normalize(audio, sr: int, target_lufs: float = -16.0):
    """Normalizes speech to about -16 LUFS (YouTube-friendly) with a -1 dBFS peak ceiling."""
    import numpy as np

    try:
        import pyloudnorm as pyln

        meter = pyln.Meter(sr)
        loudness = meter.integrated_loudness(audio)
        if np.isfinite(loudness):
            audio = pyln.normalize.loudness(audio, loudness, target_lufs)
    except Exception as exc:  # pragma: no cover - optional dependency
        log(f"loudness normalization skipped ({exc})")
    peak = float(np.max(np.abs(audio))) if audio.size else 0.0
    ceiling = 10 ** (-1 / 20)
    if peak > ceiling:
        audio = audio * (ceiling / peak)
    return audio.astype(np.float32)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("--job", required=True)
    parser.add_argument("--out", required=True)
    parser.add_argument("--timings", required=True)
    args = parser.parse_args(argv)

    job = Job.load(args.job)
    narrator = Narrator(job)
    audio, timings = narrator.run()

    import soundfile as sf

    sf.write(args.out, audio, job.sample_rate, subtype="PCM_16")
    with open(args.timings, "w", encoding="utf-8") as f:
        json.dump(timings, f, ensure_ascii=False, indent=1)
    low = [s for s in timings["sentences"] if s["similarity"] < job.min_similarity]
    log(f"wrote {args.out} ({timings['duration']}s, {len(timings['words'])} words, {len(low)} low-confidence sentences)")
    return 0


if __name__ == "__main__":
    sys.exit(main())

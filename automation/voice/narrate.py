#!/usr/bin/env python3
"""
Martial Coding narrator: speaks the English narration with Kokoro, fully in code.

* Voice: Kokoro-82M (Apache 2.0) through kokoro-onnx (MIT), with one of its built-in
  voices. It runs locally on the CPU: no account, no API key, no PyTorch.
* Timing: every sentence is generated separately, silence-trimmed and joined with
  fixed pauses, so sentence boundaries are known exactly. Word times inside a
  sentence come from faster-whisper (MIT) word timestamps, aligned back onto the
  script's own words; when Whisper is unavailable they are spread by length.
* Self-check: if Whisper hears something too different from the script, the sentence
  is spoken again a little slower (Kokoro always reads the same text the same way).

Usage:  python narrate.py --setup                (once: downloads the models)
        python narrate.py --job job.json --out narration.wav --timings timings.json

job.json:
  {
    "language": "en",
    "scenes": [{"text": "..."}, ...],
    "voice": "am_michael", "speed": 1.0,
    "sample_rate": 48000,
    "sentence_pause": 0.16, "scene_pause": 0.42,
    "whisper_model": "small",
    "min_similarity": 0.72, "max_retries": 2
  }

timings.json:
  {"duration": 93.1, "engine": "...", "words": [{"scene": 0, "text": "Hello", "start": 0.0, "end": 0.42}, ...],
   "sentences": [{"scene": 0, "text": "...", "start": 0.0, "end": 2.1, "similarity": 0.93, "attempts": 1}]}

The pure helpers (sentence splitting, word alignment) have no third-party imports so
they can be unit-tested without the voice packages.
"""
from __future__ import annotations

import argparse
import difflib
import hashlib
import json
import os
import re
import sys
import unicodedata
import urllib.request
from dataclasses import dataclass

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
    voice: str = "am_michael"
    speed: float = 1.0
    sample_rate: int = 48000
    sentence_pause: float = 0.16
    scene_pause: float = 0.42
    whisper_model: str = "small"
    min_similarity: float = 0.72
    max_retries: int = 2

    @staticmethod
    def load(path: str) -> "Job":
        with open(path, encoding="utf-8") as f:
            raw = json.load(f)
        known = {k: raw[k] for k in Job.__dataclass_fields__ if k in raw}
        job = Job(**known)
        if not job.scenes:
            raise ValueError("job has no scenes")
        for i, s in enumerate(job.scenes):
            if not str(s.get("text", "")).strip():
                raise ValueError(f"scene {i} has no text")
        return job


def log(msg: str) -> None:
    print(f"[narrate] {msg}", file=sys.stderr, flush=True)


MODELS_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "models")
_RELEASE = "https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0"
KOKORO_MODEL = "kokoro-v1.0.onnx"
KOKORO_VOICES = "voices-v1.0.bin"
MODEL_SHA256 = {
    KOKORO_MODEL: "7d5df8ecf7d4b1878015a32686053fd0eebe2bc377234608764cc0ef3636a6c5",
    KOKORO_VOICES: "bca610b8308e8d99f32e6fe4197e7ec01679264efed0cac9140fe9c29f1fbf7d",
}


def sha256_of(path: str) -> str:
    digest = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            digest.update(chunk)
    return digest.hexdigest()


def ensure_model(name: str, models_dir: str = MODELS_DIR) -> str:
    """Path of a Kokoro file, downloading it first if needed. An interrupted download never looks complete."""
    path = os.path.join(models_dir, name)
    if os.path.exists(path):
        return path
    os.makedirs(models_dir, exist_ok=True)
    part = f"{path}.part"
    log(f"downloading {name}")
    urllib.request.urlretrieve(f"{_RELEASE}/{name}", part)
    if sha256_of(part) != MODEL_SHA256[name]:
        os.remove(part)
        raise RuntimeError(f"{name}: the download is damaged or was changed (checksum mismatch)")
    os.replace(part, path)
    return path


def load_whisper(model: str):
    from faster_whisper import WhisperModel

    root = os.path.join(MODELS_DIR, "whisper")
    try:
        # Already downloaded: never contact Hugging Face.
        return WhisperModel(model, device="cpu", compute_type="int8", download_root=root, local_files_only=True)
    except Exception:
        log(f"downloading faster-whisper '{model}' (once)")
        return WhisperModel(model, device="cpu", compute_type="int8", download_root=root)


def resample(y, orig_sr: int, target_sr: int):
    import math

    import numpy as np
    from scipy.signal import resample_poly

    g = math.gcd(orig_sr, target_sr)
    return resample_poly(y, target_sr // g, orig_sr // g).astype(np.float32)


def retry_speed(speed: float, attempt: int) -> float:
    """Kokoro is deterministic, so a retry only helps when something changes: each one is 7% slower."""
    return max(0.5, speed * (1 - 0.07 * (attempt - 1)))


class Narrator:
    def __init__(self, job: Job):
        from kokoro_onnx import Kokoro

        self.job = job
        log(f"loading Kokoro (voice {job.voice})")
        self.tts = Kokoro(ensure_model(KOKORO_MODEL), ensure_model(KOKORO_VOICES))
        voices = self.tts.get_voices()
        if job.voice not in voices:
            english = [v for v in voices if v[0] in "ab"]
            raise ValueError(f'Unknown voice "{job.voice}". English voices: {", ".join(english)}')
        self.engine = "kokoro-v1.0"
        try:
            self.whisper = load_whisper(job.whisper_model)
        except Exception as exc:  # pragma: no cover - needs a broken install
            log(f"whisper unavailable ({exc}); word times will be estimated")
            self.whisper = None

    def synth(self, text: str, speed: float):
        import numpy as np

        # Voices starting with "b" are British; the rest of the English ones are American.
        lang = "en-gb" if self.job.voice.startswith("b") else "en-us"
        y, sr = self.tts.create(text, voice=self.job.voice, speed=speed, lang=lang, trim=True)
        y = resample(np.asarray(y, dtype=np.float32).squeeze(), sr, self.job.sample_rate)
        # Keep a few ms so plosives are not clipped.
        pad = np.zeros(int(0.03 * self.job.sample_rate), dtype=np.float32)
        return np.concatenate([pad, y, pad])

    def listen(self, y) -> list[HeardWord]:
        if self.whisper is None:
            return []
        y16 = resample(y, self.job.sample_rate, 16000)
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
        for scene_idx, scene in enumerate(self.job.scenes):
            sentences = split_sentences(scene["text"])
            for sent_idx, sentence in enumerate(sentences):
                best = None
                for attempt in range(1, self.job.max_retries + 2):
                    y = self.synth(sentence, retry_speed(self.job.speed, attempt))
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
    parser.add_argument("--setup", action="store_true", help="download the models, then exit")
    parser.add_argument("--whisper-model", default="small", help="Whisper model that --setup downloads")
    parser.add_argument("--job")
    parser.add_argument("--out")
    parser.add_argument("--timings")
    args = parser.parse_args(argv)

    if args.setup:
        for name in MODEL_SHA256:
            ensure_model(name)
        load_whisper(args.whisper_model)
        log(f"models ready in {MODELS_DIR}")
        return 0
    if not (args.job and args.out and args.timings):
        parser.error("--job, --out and --timings are required")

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

"""Unit tests for the pure parts of narrate.py (no voice packages needed)."""
import json
import os
import sys
import tempfile
import unittest
from unittest import mock

sys.path.insert(0, os.path.dirname(__file__))

import narrate  # noqa: E402
from narrate import HeardWord, Job, align_words, collapse_letters, norm_word, retry_speed, similarity, split_sentences  # noqa: E402


class SplitSentences(unittest.TestCase):
    def test_splits_on_terminal_punctuation(self):
        self.assertEqual(
            split_sentences("Claude Haiku geldi! Çok hızlı. Peki ya fiyat?"),
            ["Claude Haiku geldi!", "Çok hızlı.", "Peki ya fiyat?"],
        )

    def test_keeps_decimal_numbers_together(self):
        self.assertEqual(split_sentences("Sürüm 5.5 çıktı. Harika."), ["Sürüm 5.5 çıktı.", "Harika."])

    def test_long_sentence_is_split_at_commas_then_words(self):
        text = ", ".join(["bu çok uzun bir cümle parçası"] * 20) + "."
        parts = split_sentences(text, max_chars=80)
        self.assertTrue(all(len(p) <= 80 for p in parts))
        self.assertEqual(" ".join(parts).replace(" ", ""), text.replace(" ", ""))

    def test_empty(self):
        self.assertEqual(split_sentences("   "), [])


class Normalize(unittest.TestCase):
    def test_case_and_punctuation(self):
        self.assertEqual(norm_word("Intelligence,"), norm_word("intelligence"))
        self.assertEqual(norm_word("Claude's"), norm_word("claudes"))
        self.assertEqual(norm_word("İSTANBUL,"), norm_word("istanbul"))
        self.assertEqual(norm_word("%75"), "%75")


class Align(unittest.TestCase):
    def test_uses_whisper_times_for_matches_and_fills_gaps(self):
        script = ["Claude", "Haiku", "five", "point", "five", "landed."]
        heard = [
            HeardWord("Claude", 0.10, 0.40),
            HeardWord("Haiku", 0.45, 0.80),
            HeardWord("5.5", 0.85, 1.60),  # Whisper wrote digits: not a match
            HeardWord("landed", 1.65, 2.00),
        ]
        times = align_words(script, heard, duration=2.1)
        self.assertEqual(times[0], (0.10, 0.40))
        self.assertEqual(times[1], (0.45, 0.80))
        self.assertAlmostEqual(times[5][0], 1.65)
        # The three unmatched words fill the gap between "Haiku" and "landed".
        self.assertAlmostEqual(times[2][0], 0.80, places=3)
        self.assertAlmostEqual(times[4][1], 1.65, places=3)
        starts = [s for s, _ in times]
        self.assertEqual(starts, sorted(starts))

    def test_without_whisper_spreads_by_length(self):
        times = align_words(["a", "bbbb"], [], duration=1.0)
        self.assertAlmostEqual(times[0][0], 0.0)
        self.assertAlmostEqual(times[1][1], 1.0)
        self.assertLess(times[0][1] - times[0][0], times[1][1] - times[1][0])

    def test_monotonic_even_with_overlapping_whisper_output(self):
        heard = [HeardWord("bir", 0.5, 0.9), HeardWord("iki", 0.4, 0.6)]
        times = align_words(["bir", "iki"], heard, duration=1.0)
        self.assertLessEqual(times[0][1], times[1][0])


class Similarity(unittest.TestCase):
    def test_spelled_out_acronyms_match_whisper_spelling(self):
        self.assertEqual(collapse_letters(["the", "m", "c", "p", "server"]), ["the", "mcp", "server"])
        self.assertAlmostEqual(similarity("Use the M C P server.", "Use the MCP server."), 1.0)
        self.assertAlmostEqual(similarity("C sharp and dot net", "C sharp and dot net"), 1.0)

    def test_identical_and_different(self):
        self.assertAlmostEqual(similarity("Merhaba dünya", "merhaba, dünya!"), 1.0)
        self.assertLess(similarity("Merhaba dünya nasılsın", "bambaşka bir şey"), 0.3)


class JobLoading(unittest.TestCase):
    def test_validates_scenes(self):
        with tempfile.NamedTemporaryFile("w", suffix=".json", delete=False, encoding="utf-8") as f:
            json.dump({"language": "en", "scenes": [{"text": " "}]}, f)
        with self.assertRaises(ValueError):
            Job.load(f.name)
        os.unlink(f.name)


class Retry(unittest.TestCase):
    def test_each_retry_is_slower_because_kokoro_is_deterministic(self):
        speeds = [retry_speed(1.0, attempt) for attempt in (1, 2, 3)]
        self.assertEqual(speeds[0], 1.0)
        self.assertEqual(speeds, sorted(speeds, reverse=True))
        self.assertEqual(len(set(speeds)), 3)


class ModelDownload(unittest.TestCase):
    def test_damaged_download_is_rejected_and_not_kept(self):
        def fake(_url, target):
            with open(target, "wb") as f:
                f.write(b"not the model")

        with tempfile.TemporaryDirectory() as d, mock.patch.object(narrate.urllib.request, "urlretrieve", fake):
            with self.assertRaisesRegex(RuntimeError, "checksum"):
                narrate.ensure_model(narrate.KOKORO_MODEL, d)
            self.assertEqual(os.listdir(d), [])


if __name__ == "__main__":
    unittest.main()

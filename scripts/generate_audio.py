#!/usr/bin/env python3
"""Record the spoken texts of the lessons as MP3 files.

Every listening text, pronunciation item and dictation sentence in data/lessons/*.json is read aloud
with Piper, an open-source neural text-to-speech engine that runs offline. The files go to
assets/audio/lessons/<lesson>/ and are listed in assets/audio/lessons/index.json together with a hash
of the text they were made from. The lesson page plays a recording when the list names one and falls
back to the browser's own voice otherwise.

One-time setup (Python 3.9 or newer, plus ffmpeg on the PATH):

    python3 -m venv .venv && .venv/bin/pip install piper-tts
    .venv/bin/python -m piper.download_voices --data-dir .voices de_DE-thorsten-high de_DE-kerstin-low

Run from the repository root:

    .venv/bin/python scripts/generate_audio.py            # new and changed texts only
    .venv/bin/python scripts/generate_audio.py --force    # record everything again
    .venv/bin/python scripts/generate_audio.py kueche     # one lesson
    .venv/bin/python scripts/generate_audio.py --pruefung          # the model tests and the exam training
    .venv/bin/python scripts/generate_audio.py --pruefung mt-01    # one model test (or "training")

Runs with different ids can record at the same time (the list of recordings is updated under a lock).

Both voices are published under CC0, so the recordings may be published with the site.
"""
import argparse
import hashlib
import json
import os
import re
import subprocess
import sys
import tempfile
import wave

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from validate import audio_texts  # noqa: E402  (the same texts the validator hashes)
import validate_exam  # noqa: E402

OUT = "assets/audio/lessons"
MANIFEST = OUT + "/index.json"
# Voice model per speaker gender and its speed (length_scale: higher = slower).
VOICES = {
    "m": {"model": "de_DE-thorsten-high", "length_scale": 1.0},
    "f": {"model": "de_DE-kerstin-low", "length_scale": 1.03},
}
# A second or third speaker of the same gender speaks a little slower or faster, to tell them apart.
SPEED_STEPS = (0.0, 0.09, -0.06, 0.15)
SINGLE = {"voice": "m", "length_scale": 1.12}   # pronunciation items and dictation: calm and clear
PAUSE_BETWEEN_SPEAKERS = 0.45                   # seconds
PAUSE_AT_START = 0.3
MP3_BITRATE = "48k"                             # mono speech, about 0.36 MB per minute

# Written forms the speech engine misreads.
REPLACEMENTS = [
    (r"\bz\.\s?B\.", "zum Beispiel"), (r"\bd\.\s?h\.", "das heißt"), (r"\bu\.\s?a\.", "unter anderem"),
    (r"\bbzw\.", "beziehungsweise"), (r"\busw\.", "und so weiter"), (r"\bca\.", "circa"),
    (r"\bv\.\s?Chr\.", "vor Christus"), (r"\bn\.\s?Chr\.", "nach Christus"), (r"\bJh\.", "Jahrhundert"),
    (r"\bDr\.", "Doktor"), (r"\bProf\.", "Professor"), (r"\bc\.\s?t\.", "c t"), (r"\bs\.\s?t\.", "s t"),
    (r"\bWG\b", "W G"), (r"[„“”\"]", ""), (r"\s[–—]\s", ", "), (r"…", ","), (r"[|]", ","),
]


def spoken(text, single=False):
    for pattern, replacement in REPLACEMENTS[:-3] if single else REPLACEMENTS:
        text = re.sub(pattern, replacement, text)
    if single:
        # "die Küche – der Kuchen": a clear break between the two words.
        text = re.sub(r"\s[–—]\s", ". ", text)
    return text.strip()


def text_hash(text):
    return hashlib.sha1(text.encode("utf-8")).hexdigest()[:12]


def clips(lesson):
    """key -> (lines, file) where lines is a list of (voice, length_scale, text)."""
    out = {}
    for step in lesson["steps"]:
        key = "%s/%s" % (lesson["id"], step["id"])
        base = "%s/%s/%s" % (OUT, lesson["id"], step["id"])
        if step["type"] == "hoeren":
            scale, seen = {}, {"m": 0, "f": 0}
            for name, speaker in step["speakers"].items():
                voice = speaker["voice"]
                scale[name] = VOICES[voice]["length_scale"] + SPEED_STEPS[seen[voice] % len(SPEED_STEPS)]
                seen[voice] += 1
            out[key] = ([(step["speakers"][l["speaker"]]["voice"], scale[l["speaker"]], spoken(l["text"]))
                         for l in step["transcript"]], base + ".mp3")
        elif step["type"] == "aussprache":
            for i, item in enumerate(step["items"]):
                out["%s/%d" % (key, i)] = ([(SINGLE["voice"], SINGLE["length_scale"], spoken(item["text"], True))],
                                           "%s-%d.mp3" % (base, i))
        elif step["type"] == "diktat":
            for i, sentence in enumerate(step["sentences"]):
                out["%s/%d" % (key, i)] = ([(SINGLE["voice"], SINGLE["length_scale"], spoken(sentence, True))],
                                           "%s-%d.mp3" % (base, i))
    return out


def synthesise(lines, voices, out_path, workdir, bitrate=None):
    """Speak every line with its voice and join the lines into one MP3."""
    from piper import SynthesisConfig
    inputs, filters = [], []
    for i, (voice, length_scale, text) in enumerate(lines):
        wav_path = os.path.join(workdir, "line%03d.wav" % i)
        with wave.open(wav_path, "wb") as wav:
            voices[voice].synthesize_wav(text, wav, syn_config=SynthesisConfig(length_scale=length_scale))
        inputs += ["-i", wav_path]
        pause = PAUSE_AT_START if i == 0 else PAUSE_BETWEEN_SPEAKERS
        # Same sample rate and loudness for every voice, with silence in front of each turn.
        filters.append("[%d:a]aresample=22050,loudnorm=I=-18:TP=-2:LRA=11,aresample=22050,adelay=%d[a%d]"
                       % (i, int(pause * 1000), i))
    n = len(lines)
    graph = ";".join(filters) + ";" + "".join("[a%d]" % i for i in range(n)) + "concat=n=%d:v=0:a=1,apad=pad_dur=0.3[out]" % n
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error"] + inputs +
                   ["-filter_complex", graph, "-map", "[out]", "-ac", "1", "-b:a", bitrate or MP3_BITRATE,
                    "-map_metadata", "-1", out_path], check=True)


EXAM_OUT = "assets/audio/pruefung"
EXAM_BITRATE = "32k"   # the exam texts are long: about 0.24 MB per minute


def load_listed(folder, key):
    with open("%s/index.json" % folder, encoding="utf-8") as fh:
        names = json.load(fh)[key]
    out = []
    for name in names:
        if os.path.exists("%s/%s" % (folder, name)):
            with open("%s/%s" % (folder, name), encoding="utf-8") as fh:
                out.append(json.load(fh))
    return out


def update_manifest(path, change):
    """Read the manifest, apply `change(manifest)` and write it back, under a lock: several runs may record at once."""
    import fcntl
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "a+", encoding="utf-8") as fh:
        fcntl.flock(fh, fcntl.LOCK_EX)
        fh.seek(0)
        text = fh.read()
        manifest = json.loads(text) if text.strip() else {}
        change(manifest)
        fh.seek(0)
        fh.truncate()
        json.dump(dict(sorted(manifest.items())), fh, ensure_ascii=False, indent=1)
        fh.write("\n")
    return manifest


def record_exam(args):
    """The listening texts of the model tests and the training: one MP3 per clip under assets/audio/pruefung/.
    With ids (mt-01 …, training) only those are recorded, so several runs can work side by side on different ids."""
    clips = validate_exam.audio_clips(load_listed("data/tests", "tests"), load_listed("data/training", "tracks"))
    manifest_path = EXAM_OUT + "/index.json"
    manifest = update_manifest(manifest_path, lambda m: None)
    from piper import PiperVoice
    voices = {g: PiperVoice.load(os.path.join(args.voices_dir, spec["model"] + ".onnx")) for g, spec in VOICES.items()}
    for key, lines in sorted(clips.items()):
        if args.lessons and key.split("/")[0] not in args.lessons:
            continue
        path = "%s/%s.mp3" % (EXAM_OUT, key)
        digest = validate_exam.clip_hash(lines)
        if manifest.get(key, {}).get("hash") == digest and os.path.isfile(path) and not args.force:
            continue
        spoken_lines = [(voice or "m", VOICES[voice or "m"]["length_scale"] + SPEED_STEPS[variant % len(SPEED_STEPS)], spoken(text))
                        for voice, text, variant in lines]
        with tempfile.TemporaryDirectory() as workdir:
            synthesise(spoken_lines, voices, path, workdir, EXAM_BITRATE)
        entry = {"file": path, "hash": digest}
        update_manifest(manifest_path, lambda m: m.__setitem__(key, entry))   # after every clip: a run can be interrupted
        print("wrote", path, flush=True)
    if not args.lessons:
        # Forget recordings whose text no longer exists.
        def forget(m):
            for key in [k for k in m if k not in clips]:
                if os.path.isfile(m[key]["file"]):
                    os.remove(m[key]["file"])
                del m[key]
        update_manifest(manifest_path, forget)
    return 0


def main():
    parser = argparse.ArgumentParser(description="Record the spoken texts of the lessons.")
    parser.add_argument("lessons", nargs="*", help="lesson ids (default: all lessons)")
    parser.add_argument("--voices-dir", default=".voices", help="folder with the downloaded Piper voices")
    parser.add_argument("--force", action="store_true", help="record again even if the text is unchanged")
    parser.add_argument("--pruefung", action="store_true",
                        help="record the model tests and the exam training instead (ids: mt-01 …, training)")
    args = parser.parse_args()
    os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
    if args.pruefung:
        return record_exam(args)

    with open("data/lessons/index.json", encoding="utf-8") as fh:
        files = json.load(fh)["lessons"]
    lessons = []
    for name in files:
        if args.lessons and os.path.splitext(name)[0] not in args.lessons:
            continue
        with open("data/lessons/" + name, encoding="utf-8") as fh:
            lessons.append(json.load(fh))

    manifest = {}
    if os.path.exists(MANIFEST):
        with open(MANIFEST, encoding="utf-8") as fh:
            manifest = json.load(fh)

    from piper import PiperVoice
    voices = {g: PiperVoice.load(os.path.join(args.voices_dir, spec["model"] + ".onnx")) for g, spec in VOICES.items()}

    wanted = {}
    for lesson in lessons:
        hashes = {key: text_hash(text) for key, text in audio_texts(lesson).items()}
        for key, (lines, path) in clips(lesson).items():
            wanted[key] = path
            fresh = manifest.get(key, {}).get("hash") == hashes[key] and os.path.isfile(path)
            if fresh and not args.force:
                continue
            with tempfile.TemporaryDirectory() as workdir:
                synthesise(lines, voices, path, workdir)
            manifest[key] = {"file": path, "hash": hashes[key]}
            print("wrote", path)

    # Forget recordings whose text no longer exists.
    lesson_ids = {lesson["id"] for lesson in lessons}
    for key in [k for k in manifest if k not in wanted and k.split("/")[0] in lesson_ids]:
        if os.path.isfile(manifest[key]["file"]):
            os.remove(manifest[key]["file"])
        del manifest[key]

    os.makedirs(OUT, exist_ok=True)
    with open(MANIFEST, "w", encoding="utf-8") as fh:
        json.dump(dict(sorted(manifest.items())), fh, ensure_ascii=False, indent=1)
        fh.write("\n")
    return 0


if __name__ == "__main__":
    sys.exit(main())

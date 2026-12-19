
import os
import sys
import time
import tempfile
import traceback
from pathlib import Path
from urllib.parse import urlparse, unquote

import requests
from faster_whisper import WhisperModel
from deep_translator import GoogleTranslator
from supabase import create_client
from unidecode import unidecode

SUPABASE_URL = os.environ["SUPABASE_URL"]
SUPABASE_KEY = os.environ["SUPABASE_SERVICE_ROLE_KEY"]
VIDEO_URL = os.environ["VIDEO_URL"]
ANIME_TITLE = os.environ.get("ANIME_TITLE", "BOFURI")
EPISODE = int(os.environ["EPISODE"])

VIDEO_TABLE = "anime_uploads"
SUBTITLE_TABLE = "anime_subtitles"
BUCKET = "anime-media"

LANGUAGES = {
    "ja": "ja", "en": "en", "hi": "hi",
    "hi-Latn": "hi-Latn", "bn": "bn",
    "ta": "ta", "te": "te", "ml": "ml",
    "kn": "kn", "mr": "mr", "gu": "gu",
    "pa": "pa", "ur": "ur", "ar": "ar",
    "zh-CN": "zh-CN", "ko": "ko", "th": "th",
    "id": "id", "vi": "vi", "fr": "fr",
    "de": "de", "es": "es", "pt": "pt"
}

db = create_client(SUPABASE_URL, SUPABASE_KEY)


def log(message):
    print(f"[AnimeNoona] {message}", flush=True)


def get_episode():
    log("Finding episode...")

    result = (
        db.table(VIDEO_TABLE)
        .select("id,title,episode,video_url")
        .eq("episode", EPISODE)
        .execute()
    )

    wanted = unquote(Path(urlparse(VIDEO_URL).path).name)

    for row in result.data or []:
        saved = unquote(
            Path(urlparse(row.get("video_url", "")).path).name
        )
        if saved == wanted:
            log(f"Episode found: {row['title']}")
            return row

    title = ANIME_TITLE.strip().lower()

    for row in result.data or []:
        if (row.get("title") or "").strip().lower() == title:
            return row

    raise RuntimeError(
        f"Episode not found: {ANIME_TITLE}, episode {EPISODE}"
    )


def download_video(path):
    log("Downloading video...")
    with requests.get(
        VIDEO_URL, stream=True, timeout=(30, 300)
    ) as response:
        response.raise_for_status()
        with open(path, "wb") as output:
            for chunk in response.iter_content(1024 * 1024):
                if chunk:
                    output.write(chunk)

    if os.path.getsize(path) == 0:
        raise RuntimeError("Downloaded video is empty.")

    log("Video downloaded.")


def timecode(seconds):
    ms = int(seconds * 1000)
    hours, ms = divmod(ms, 3600000)
    minutes, ms = divmod(ms, 60000)
    secs, ms = divmod(ms, 1000)
    return f"{hours:02}:{minutes:02}:{secs:02}.{ms:03}"


def transcribe(path):
    log("Loading Whisper...")
    model = WhisperModel("small", device="cpu", compute_type="int8")

    segments, info = model.transcribe(
        path, beam_size=5, vad_filter=True
    )

    result = []
    for segment in segments:
        text = segment.text.strip()
        if text:
            result.append({
                "start": segment.start,
                "end": segment.end,
                "text": text
            })

    if not result:
        raise RuntimeError("No speech detected.")

    log(f"Transcription complete: {len(result)} segments.")
    return result


def translate(text, language):
    for attempt in range(5):
        try:
            result = GoogleTranslator(
                source="auto", target=language
            ).translate(text)

            if result and result.strip():
                return result.strip()

            raise RuntimeError("Empty translation")

        except Exception as error:
            log(f"Retry {attempt + 1}: {language}: {error}")
            time.sleep(3 * (attempt + 1))

    raise RuntimeError(f"Translation failed: {language}")


def make_vtt(segments, translated):
    lines = ["WEBVTT", ""]

    for segment, text in zip(segments, translated):
        text = text.replace("-->", "->").strip()
        if not text:
            continue

        lines.append(
            f"{timecode(segment['start'])} --> "
            f"{timecode(max(segment['end'], segment['start'] + 0.1))}"
        )
        lines.append(text)
        lines.append("")

    return "\n".join(lines).encode("utf-8")


def save_subtitle(episode_id, language, content):
    path = f"subtitles/{episode_id}/{language}.vtt"

    db.storage.from_(BUCKET).upload(
        path,
        content,
        file_options={
            "content-type": "text/vtt",
            "upsert": "true"
        }
    )

    url = db.storage.from_(BUCKET).get_public_url(path)

    existing = (
        db.table(SUBTITLE_TABLE)
        .select("id")
        .eq("episode_id", episode_id)
        .eq("language", language)
        .limit(1)
        .execute()
    )

    record = {
        "episode_id": episode_id,
        "language": language,
        "subtitle_url": url
    }

    if existing.data:
        db.table(SUBTITLE_TABLE).update(
            record
        ).eq("id", existing.data[0]["id"]).execute()
    else:
        db.table(SUBTITLE_TABLE).insert(record).execute()

    log(f"Saved: {language}")


def main():
    log("AnimeNoona worker started.")

    episode = get_episode()
    episode_id = episode["id"]

    with tempfile.TemporaryDirectory() as directory:
        video = str(Path(directory) / "episode.mp4")
        download_video(video)
        segments = transcribe(video)

        hindi_cache = None
        failed = []

        for language, target in LANGUAGES.items():
            try:
                log(f"Translating: {language}")

                if language == "hi-Latn":
                    if hindi_cache is None:
                        hindi_cache = [
                            translate(s["text"], "hi")
                            for s in segments
                        ]
                    translated = [
                        unidecode(t) for t in hindi_cache
                    ]
                else:
                    translated = [
                        translate(s["text"], target)
                        for s in segments
                    ]

                    if language == "hi":
                        hindi_cache = translated

                save_subtitle(
                    episode_id,
                    language,
                    make_vtt(segments, translated)
                )

            except Exception as error:
                failed.append(language)
                log(f"FAILED {language}: {error}")
                traceback.print_exc()

        log(f"Finished: {23 - len(failed)}/23 languages.")

        if failed:
            raise RuntimeError(
                "Failed languages: " + ", ".join(failed)
            )

    log("All subtitles generated successfully.")


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        log(f"WORKER ERROR: {error}")
        traceback.print_exc()
        sys.exit(1)

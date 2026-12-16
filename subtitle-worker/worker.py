
import os
import re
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


# ==========================================
# ANIMENOONA - COMPLETE SUBTITLE WORKER
# Whisper transcription + 23 translations
# Supabase Storage + anime_subtitles table
# ==========================================

SUPABASE_URL = os.environ.get("SUPABASE_URL", "").strip()
SUPABASE_KEY = os.environ.get("SUPABASE_SERVICE_ROLE_KEY", "").strip()

VIDEO_URL = os.environ.get("VIDEO_URL", "").strip()
ANIME_KEY = os.environ.get("ANIME_KEY", "").strip()
ANIME_TITLE = os.environ.get("ANIME_TITLE", "").strip()
EPISODE = os.environ.get("EPISODE", "").strip()

VIDEO_TABLE = "anime_uploads"
SUBTITLE_TABLE = "anime_subtitles"
STORAGE_BUCKET = "anime-media"

WHISPER_MODEL = os.environ.get("WHISPER_MODEL", "small")

LANGUAGES = {
    "ja": "ja",
    "en": "en",
    "hi": "hi",
    "hi-Latn": "hi-Latn",
    "bn": "bn",
    "ta": "ta",
    "te": "te",
    "ml": "ml",
    "kn": "kn",
    "mr": "mr",
    "gu": "gu",
    "pa": "pa",
    "ur": "ur",
    "ar": "ar",
    "zh-CN": "zh-CN",
    "ko": "ko",
    "th": "th",
    "id": "id",
    "vi": "vi",
    "fr": "fr",
    "de": "de",
    "es": "es",
    "pt": "pt",
}

supabase = None


def log(message):
    print(f"[AnimeNoona] {message}", flush=True)


def check_environment():
    missing = []

    if not SUPABASE_URL:
        missing.append("SUPABASE_URL")
    if not SUPABASE_KEY:
        missing.append("SUPABASE_SERVICE_ROLE_KEY")
    if not VIDEO_URL:
        missing.append("VIDEO_URL")
    if not EPISODE:
        missing.append("EPISODE")

    if missing:
        raise RuntimeError(
            "Missing GitHub Actions environment variables: "
            + ", ".join(missing)
        )

    try:
        int(EPISODE)
    except ValueError:
        raise RuntimeError("EPISODE must be a number.")


def get_episode():
    log("Finding episode in Supabase...")

    episode_number = int(EPISODE)

    # First: match exact video URL.
    result = (
        supabase.table(VIDEO_TABLE)
        .select("id, title, episode, video_url")
        .eq("video_url", VIDEO_URL)
        .eq("episode", episode_number)
        .limit(1)
        .execute()
    )

    if result.data:
        log("Episode found using exact video URL.")
        return result.data[0]

    # Second: match the video filename.
    wanted_filename = unquote(
        os.path.basename(urlparse(VIDEO_URL).path)
    )

    result = (
        supabase.table(VIDEO_TABLE)
        .select("id, title, episode, video_url")
        .eq("episode", episode_number)
        .execute()
    )

    candidates = result.data or []

    for row in candidates:
        saved_url = row.get("video_url") or ""
        saved_filename = unquote(
            os.path.basename(urlparse(saved_url).path)
        )

        if wanted_filename and saved_filename == wanted_filename:
            log("Episode found using video filename.")
            return row

    # Third: match anime key or title.
    search_terms = [
        ANIME_KEY.strip().lower(),
        ANIME_TITLE.strip().lower(),
    ]

    for row in candidates:
        saved_title = (row.get("title") or "").strip().lower()

        for term in search_terms:
            if term and (
                term == saved_title
                or term in saved_title
                or saved_title in term
            ):
                log("Episode found using anime title/key.")
                return row

    raise RuntimeError(
        f"Episode not found in {VIDEO_TABLE}. "
        f"Episode={episode_number}, "
        f"Anime key={ANIME_KEY}, "
        f"Title={ANIME_TITLE}. "
        "Check that the workflow video URL belongs to this database row."
    )


def download_video(url, destination):
    log("Downloading anime video...")

    response = requests.get(
        url,
        stream=True,
        timeout=(30, 300),
    )
    response.raise_for_status()

    total = 0

    with open(destination, "wb") as file:
        for chunk in response.iter_content(chunk_size=1024 * 1024):
            if chunk:
                file.write(chunk)
                total += len(chunk)

    if total == 0:
        raise RuntimeError("Downloaded video is empty.")

    log(f"Video downloaded: {total / (1024 * 1024):.1f} MB")


def timestamp(seconds):
    milliseconds = int(round(float(seconds) * 1000))

    hours = milliseconds // 3600000
    milliseconds %= 3600000

    minutes = milliseconds // 60000
    milliseconds %= 60000

    secs = milliseconds // 1000
    milliseconds %= 1000

    return (
        f"{hours:02}:{minutes:02}:{secs:02}."
        f"{milliseconds:03}"
    )


def transcribe_video(video_path):
    log(f"Loading Whisper model: {WHISPER_MODEL}")

    model = WhisperModel(
        WHISPER_MODEL,
        device="cpu",
        compute_type="int8",
    )

    log("Starting audio transcription...")

    segments_generator, info = model.transcribe(
        str(video_path),
        beam_size=5,
        vad_filter=True,
        word_timestamps=False,
    )

    segments = []

    for segment in segments_generator:
        text = (segment.text or "").strip()

        if not text:
            continue

        segments.append({
            "start": float(segment.start),
            "end": float(segment.end),
            "text": text,
        })

        if len(segments) % 50 == 0:
            log(f"Transcribed {len(segments)} subtitle segments...")

    if not segments:
        raise RuntimeError(
            "Whisper did not detect any speech in the video."
        )

    log(
        f"Transcription complete: {len(segments)} segments. "
        f"Detected audio language: {info.language}"
    )

    return segments


def translate_text(text, target_language):
    if not text.strip():
        return text

    last_error = None

    for attempt in range(1, 6):
        try:
            translator = GoogleTranslator(
                source="auto",
                target=target_language,
            )

            translated = translator.translate(text)

            if translated and translated.strip():
                return translated.strip()

            raise RuntimeError("Translator returned empty text.")

        except Exception as error:
            last_error = error
            wait_seconds = min(attempt * 3, 15)

            log(
                f"Translation retry {attempt}/5 "
                f"for {target_language}: {error}"
            )

            time.sleep(wait_seconds)

    raise RuntimeError(
        f"Translation failed for {target_language}: {last_error}"
    )


def make_vtt(segments, translated_texts):
    lines = ["WEBVTT", ""]

    for index, segment in enumerate(segments):
        text = translated_texts[index].strip()

        if not text:
            continue

        text = text.replace("-->", "->")

        start = timestamp(segment["start"])
        end = timestamp(max(segment["end"], segment["start"] + 0.1))

        lines.append(f"{start} --> {end}")
        lines.append(text)
        lines.append("")

    return "\n".join(lines).encode("utf-8")


def save_subtitle(episode_id, language, vtt_bytes):
    storage_path = f"subtitles/{episode_id}/{language}.vtt"

    log(f"Uploading {language} subtitle...")

    supabase.storage.from_(STORAGE_BUCKET).upload(
        storage_path,
        vtt_bytes,
        file_options={
            "content-type": "text/vtt; charset=utf-8",
            "upsert": "true",
        },
    )

    public_url = supabase.storage.from_(
        STORAGE_BUCKET
    ).get_public_url(storage_path)

    if not isinstance(public_url, str):
        raise RuntimeError(
            f"Could not get public URL for {language} subtitle."
        )

    existing = (
        supabase.table(SUBTITLE_TABLE)
        .select("id")
        .eq("episode_id", episode_id)
        .eq("language", language)
        .limit(1)
        .execute()
    )

    record = {
        "episode_id": episode_id,
        "language": language,
        "subtitle_url": public_url,
    }

    if existing.data:
        subtitle_id = existing.data[0]["id"]

        supabase.table(SUBTITLE_TABLE).update(
            record
        ).eq("id", subtitle_id).execute()

        log(f"Updated database record: {language}")

    else:
        supabase.table(SUBTITLE_TABLE).insert(
            record
        ).execute()

        log(f"Inserted database record: {language}")


def generate_all_subtitles(episode_id, segments):
    completed = []
    failed = []
    hindi_translations = None

    for language, target in LANGUAGES.items():
        log(f"Starting language: {language}")

        try:
            translated_texts = []

            if language == "hi-Latn":
                if hindi_translations is None:
                    hindi_translations = [
                        translate_text(item["text"], "hi")
                        for item in segments
                    ]

                translated_texts = [
                    unidecode(text)
                    for text in hindi_translations
                ]

            else:
                translated_texts = [
                    translate_text(item["text"], target)
                    for item in segments
                ]

                if language == "hi":
                    hindi_translations = translated_texts

            subtitle_file = make_vtt(
                segments,
                translated_texts,
            )

            save_subtitle(
                episode_id,
                language,
                subtitle_file,
            )

            completed.append(language)
            log(f"Completed language: {language}")

            time.sleep(1)

        except Exception as error:
            failed.append(language)
            log(f"FAILED language {language}: {error}")
            traceback.print_exc()

    log(f"Completed languages: {len(completed)}/23")

    if completed:
        log("Successful languages: " + ", ".join(completed))

    if failed:
        log("Failed languages: " + ", ".join(failed))
        raise RuntimeError(
            "Some subtitle languages failed: " + ", ".join(failed)
        )

    log("All 23 subtitle languages saved successfully.")


def main():
    global supabase

    check_environment()

    log("AnimeNoona subtitle worker starting...")
    log(f"Anime key: {ANIME_KEY or 'not supplied'}")
    log(f"Anime title: {ANIME_TITLE or 'not supplied'}")
    log(f"Episode: {EPISODE}")
    log(f"Languages requested: {len(LANGUAGES)}")

    supabase = create_client(
        SUPABASE_URL,
        SUPABASE_KEY,
    )

    episode = get_episode()
    episode_id = episode["id"]

    log(f"Matched database episode ID: {episode_id}")

    with tempfile.TemporaryDirectory() as temp_directory:
        video_path = Path(temp_directory) / "anime_video.mp4"

        download_video(VIDEO_URL, video_path)

        segments = transcribe_video(video_path)

        generate_all_subtitles(
            episode_id,
            segments,
        )

    log("AnimeNoona subtitle worker finished successfully.")


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        log(f"WORKER FAILED: {error}")
        traceback.print_exc()
        sys.exit(1)

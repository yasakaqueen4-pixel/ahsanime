
import os
import re
import time
import random
import tempfile
from pathlib import Path

import requests
from faster_whisper import WhisperModel
from deep_translator import GoogleTranslator
from supabase import create_client
from unidecode import unidecode


# ==========================================
# ANIMENOONA SUBTITLE WORKER
# 23 LANGUAGES - BATCH - RETRY - RESUME
# ==========================================

SUPABASE_URL = os.environ["SUPABASE_URL"]
SUPABASE_KEY = os.environ["SUPABASE_SERVICE_ROLE_KEY"]

ANIME_TITLE = os.environ["ANIME_TITLE"]
EPISODE = os.environ["EPISODE"]
VIDEO_URL = os.environ.get("VIDEO_URL", "").strip()

VIDEO_TABLE = "anime_uploads"
SUBTITLE_TABLE = "anime_subtitles"
BUCKET = "anime-media"

MAX_RETRIES = 6
MAX_BATCH_CHARS = 3500
REQUEST_DELAY = 2.5

LANGUAGES = {
    "ja": "ja",
    "en": "en",
    "hi": "hi",
    "hi-Latn": "hi",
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

supabase = create_client(SUPABASE_URL, SUPABASE_KEY)


def log(message):
    print(f"[AnimeNoona] {message}", flush=True)


def timestamp(seconds):
    ms = int(seconds * 1000)

    hours = ms // 3600000
    minutes = (ms % 3600000) // 60000
    secs = (ms % 60000) // 1000
    millis = ms % 1000

    return (
        f"{hours:02}:{minutes:02}:"
        f"{secs:02}.{millis:03}"
    )


def make_vtt(segments):
    lines = ["WEBVTT", ""]

    for index, segment in enumerate(segments, 1):
        clean_text = (
            segment["text"]
            .replace("-->", "→")
            .replace("\r", " ")
            .replace("\n", " ")
        )

        lines.extend([
            str(index),
            f"{timestamp(segment['start'])} --> "
            f"{timestamp(segment['end'])}",
            clean_text,
            ""
        ])

    return "\n".join(lines)


def download_video(url, destination):
    log("Downloading video...")

    with requests.get(
        url,
        stream=True,
        timeout=(30, 300)
    ) as response:

        response.raise_for_status()

        with open(destination, "wb") as output:
            for chunk in response.iter_content(
                chunk_size=1024 * 1024
            ):
                if chunk:
                    output.write(chunk)

    if os.path.getsize(destination) == 0:
        raise RuntimeError("Downloaded video is empty.")

    log("Video download complete.")


def wait_before_retry(attempt, error):
    delay = min(15 * (2 ** attempt), 300)
    delay += random.uniform(0, 5)

    log(
        f"Translation error: {error}. "
        f"Retry {attempt + 1}/{MAX_RETRIES}. "
        f"Waiting {int(delay)} seconds."
    )

    time.sleep(delay)


def translate_single(translator, text):
    for attempt in range(MAX_RETRIES):
        try:
            result = translator.translate(text)

            if not result or not result.strip():
                raise RuntimeError("Empty translation.")

            return result.strip()

        except Exception as error:
            if attempt == MAX_RETRIES - 1:
                raise

            wait_before_retry(attempt, error)

    raise RuntimeError("Single translation failed.")


def build_chunks(segments):
    chunks = []
    current = []
    current_size = 0

    for index, segment in enumerate(segments):
        marker = f"ANIMENOONAQXZ{index:07d}QXZ"

        item = {
            "marker": marker,
            "text": segment["text"],
            "start": segment["start"],
            "end": segment["end"]
        }

        item_size = len(marker) + len(segment["text"]) + 2

        if current and current_size + item_size > MAX_BATCH_CHARS:
            chunks.append(current)
            current = []
            current_size = 0

        current.append(item)
        current_size += item_size

    if current:
        chunks.append(current)

    return chunks


def translate_batch(translator, batch):
    combined = "\n".join(
        f"{item['marker']} {item['text']}"
        for item in batch
    )

    for attempt in range(MAX_RETRIES):
        try:
            result = translator.translate(combined)

            if not result:
                raise RuntimeError("Empty batch response.")

            translated_map = {}

            for item in batch:
                pattern = (
                    re.escape(item["marker"])
                    + r"\s*(.*?)(?="
                    + re.escape("ANIMENOONAQXZ")
                    + r"\d{7}QXZ|$)"
                )

                match = re.search(
                    pattern,
                    result,
                    re.DOTALL
                )

                if not match or not match.group(1).strip():
                    raise RuntimeError(
                        "Batch markers missing or changed."
                    )

                translated_map[item["marker"]] = (
                    match.group(1).strip()
                )

            return [
                translated_map[item["marker"]]
                for item in batch
            ]

        except Exception as error:
            if attempt == MAX_RETRIES - 1:
                log(
                    "Batch translation unavailable. "
                    "Switching to individual fallback."
                )
                break

            wait_before_retry(attempt, error)

    # Individual fallback with retry and spacing.
    translated = []

    for item in batch:
        translated.append(
            translate_single(translator, item["text"])
        )
        time.sleep(REQUEST_DELAY)

    return translated


def translate_language(segments, language, target):
    log(f"Starting language: {language}")

    translator = GoogleTranslator(
        source="auto",
        target=target
    )

    chunks = build_chunks(segments)
    translated_segments = []

    for number, batch in enumerate(chunks, 1):
        log(
            f"{language}: batch "
            f"{number}/{len(chunks)}"
        )

        translated_texts = translate_batch(
            translator,
            batch
        )

        for original, translated in zip(
            batch,
            translated_texts
        ):
            if language == "hi-Latn":
                translated = unidecode(translated)

            translated_segments.append({
                "start": original["start"],
                "end": original["end"],
                "text": translated
            })

        time.sleep(REQUEST_DELAY)

    return translated_segments


def get_episode():
    log("Finding episode in Supabase...")

    result = (
        supabase.table(VIDEO_TABLE)
        .select("id, video_url")
        .eq("title", ANIME_TITLE)
        .eq("episode", EPISODE)
        .limit(1)
        .execute()
    )

    if not result.data:
        raise RuntimeError(
            "Episode not found. Check title and episode."
        )

    return result.data[0]


def get_completed_languages(episode_id):
    result = (
        supabase.table(SUBTITLE_TABLE)
        .select("language")
        .eq("episode_id", episode_id)
        .execute()
    )

    return {
        item["language"]
        for item in (result.data or [])
    }


def save_subtitle(episode_id, language, segments):
    content = make_vtt(segments)

    file_path = (
        f"subtitles/{episode_id}/{language}.vtt"
    )

    log(f"Uploading {language}...")

    supabase.storage.from_(BUCKET).upload(
        file_path,
        content.encode("utf-8"),
        file_options={
            "content-type": "text/vtt",
            "upsert": "true"
        }
    )

    public_url = (
        supabase.storage
        .from_(BUCKET)
        .get_public_url(file_path)
    )

    record = {
        "episode_id": episode_id,
        "language": language,
        "subtitle_url": public_url
    }

    supabase.table(SUBTITLE_TABLE).upsert(
        record,
        on_conflict="episode_id,language"
    ).execute()

    log(f"Successfully saved: {language}")


def main():
    log("AnimeNoona Subtitle Generator started.")

    episode_row = get_episode()

    episode_id = episode_row["id"]
    video_url = VIDEO_URL or episode_row["video_url"]

    if not video_url:
        raise RuntimeError("Video URL is missing.")

    successful = []
    failed = []

    completed = get_completed_languages(episode_id)

    log(f"Already saved languages: {len(completed)}")

    with tempfile.TemporaryDirectory() as temp:
        video_path = str(
            Path(temp) / "anime_episode.mp4"
        )

        download_video(video_url, video_path)

        log("Loading Whisper model...")

        model = WhisperModel(
            "small",
            device="cpu",
            compute_type="int8"
        )

        log("Transcribing audio...")

        whisper_segments, info = model.transcribe(
            video_path,
            beam_size=5,
            vad_filter=True
        )

        original_segments = []

        for segment in whisper_segments:
            text = segment.text.strip()

            if text:
                original_segments.append({
                    "start": segment.start,
                    "end": segment.end,
                    "text": text
                })

        if not original_segments:
            raise RuntimeError("No speech detected.")

        log(f"Audio language: {info.language}")
        log(f"Subtitle segments: {len(original_segments)}")

        for language, target in LANGUAGES.items():

            if language in completed:
                log(f"Already completed, skipping: {language}")
                successful.append(language)
                continue

            try:
                translated = translate_language(
                    original_segments,
                    language,
                    target
                )

                save_subtitle(
                    episode_id,
                    language,
                    translated
                )

                successful.append(language)

            except Exception as error:
                log(f"FAILED {language}: {error}")
                failed.append(language)

    log("========== FINAL RESULT ==========")
    log(f"Successful: {successful}")
    log(f"Failed: {failed}")
    log(f"Total successful: {len(successful)}")
    log(f"Total failed: {len(failed)}")

    if failed:
        raise RuntimeError(
            "Some languages failed. "
            "Successful languages are saved. "
            "Run again to retry failed languages."
        )

    log("ALL 23 LANGUAGES COMPLETED!")


if __name__ == "__main__":
    main()

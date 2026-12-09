
import os
import re
import time
import tempfile
from pathlib import Path

import requests
from faster_whisper import WhisperModel
from deep_translator import GoogleTranslator
from supabase import create_client
from unidecode import unidecode


# ==========================================
# ANIMENOONA - SUBTITLE WORKER
# 23 LANGUAGES + BATCH TRANSLATION + RETRY
# ==========================================

SUPABASE_URL = os.environ["SUPABASE_URL"]
SUPABASE_KEY = os.environ["SUPABASE_SERVICE_ROLE_KEY"]

ANIME_TITLE = os.environ["ANIME_TITLE"]
EPISODE = int(os.environ["EPISODE"])

VIDEO_URL = os.environ.get("VIDEO_URL", "").strip()

VIDEO_TABLE = "anime_uploads"
SUBTITLE_TABLE = "anime_subtitles"
BUCKET = "anime-media"

BATCH_SIZE = 8
REQUEST_DELAY = 1.5
MAX_RETRIES = 6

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
        lines.extend([
            str(index),
            f"{timestamp(segment['start'])} --> "
            f"{timestamp(segment['end'])}",
            segment["text"],
            ""
        ])

    return "\n".join(lines)


def download_video(url, destination):
    print("Downloading video...")

    with requests.get(
        url,
        stream=True,
        timeout=(30, 300)
    ) as response:

        response.raise_for_status()

        with open(destination, "wb") as file:
            for chunk in response.iter_content(
                chunk_size=1024 * 1024
            ):
                if chunk:
                    file.write(chunk)

    if os.path.getsize(destination) == 0:
        raise RuntimeError("Downloaded video is empty.")

    print("Video downloaded successfully.")


def translate_with_retry(translator, texts):
    combined = "\n".join(texts)

    for attempt in range(MAX_RETRIES):
        try:
            result = translator.translate(combined)

            if not result:
                raise RuntimeError("Empty translation response.")

            translated = [
                line.strip()
                for line in result.splitlines()
                if line.strip()
            ]

            if len(translated) == len(texts):
                return translated

            print(
                "Batch line count changed. "
                "Trying individual translation..."
            )

            individual = []

            for text in texts:
                individual.append(
                    translate_single_with_retry(
                        translator, text
                    )
                )

            return individual

        except Exception as error:
            wait = min(15 * (2 ** attempt), 180)

            print(
                f"Translation error: {error}. "
                f"Retry {attempt + 1}/{MAX_RETRIES}. "
                f"Waiting {wait} seconds."
            )

            if attempt == MAX_RETRIES - 1:
                raise

            time.sleep(wait)

    raise RuntimeError("Translation failed.")


def translate_single_with_retry(translator, text):
    for attempt in range(MAX_RETRIES):
        try:
            result = translator.translate(text)

            if result:
                return result.strip()

            raise RuntimeError("Empty translation.")

        except Exception as error:
            wait = min(15 * (2 ** attempt), 180)

            print(
                f"Single translation error: {error}. "
                f"Waiting {wait} seconds."
            )

            if attempt == MAX_RETRIES - 1:
                raise

            time.sleep(wait)

    raise RuntimeError("Single translation failed.")


def translate_language(segments, language, target):
    print(f"\nStarting language: {language}")

    translator = GoogleTranslator(
        source="auto",
        target=target
    )

    translated_segments = []

    total = len(segments)

    for start in range(0, total, BATCH_SIZE):
        batch = segments[start:start + BATCH_SIZE]

        texts = [
            segment["text"]
            for segment in batch
        ]

        print(
            f"{language}: "
            f"{min(start + BATCH_SIZE, total)}/{total}"
        )

        translated_texts = translate_with_retry(
            translator,
            texts
        )

        for original, translated in zip(
            batch, translated_texts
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


def main():
    print("AnimeNoona Subtitle Generator started.")

    print("Finding episode in Supabase...")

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
            "Episode not found. Check anime title and episode number."
        )

    episode_row = result.data[0]

    episode_id = episode_row["id"]
    video_url = VIDEO_URL or episode_row["video_url"]

    if not video_url:
        raise RuntimeError("Video URL is missing.")

    successful = []
    failed = []

    with tempfile.TemporaryDirectory() as temp:
        video_path = str(
            Path(temp) / "anime_episode.mp4"
        )

        download_video(video_url, video_path)

        print("Loading Whisper model...")

        model = WhisperModel(
            "small",
            device="cpu",
            compute_type="int8"
        )

        print("Transcribing audio...")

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
            raise RuntimeError(
                "No speech detected in video."
            )

        print("Detected audio language:", info.language)
        print("Total subtitle segments:", len(original_segments))

        for language, target in LANGUAGES.items():
            try:
                translated_segments = translate_language(
                    original_segments,
                    language,
                    target
                )

                subtitle_content = make_vtt(
                    translated_segments
                )

                file_path = (
                    f"subtitles/{episode_id}/"
                    f"{language}.vtt"
                )

                print("Uploading:", language)

                supabase.storage.from_(BUCKET).upload(
                    file_path,
                    subtitle_content.encode("utf-8"),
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

                supabase.table(
                    SUBTITLE_TABLE
                ).upsert(
                    record,
                    on_conflict="episode_id,language"
                ).execute()

                successful.append(language)
                print("Saved:", language)

            except Exception as error:
                failed.append(language)
                print(
                    f"FAILED {language}: {error}"
                )

    print("\n========== FINAL RESULT ==========")
    print("Successful:", successful)
    print("Failed:", failed)
    print("Total successful:", len(successful))
    print("Total failed:", len(failed))

    if failed:
        raise RuntimeError(
            "Some languages failed. "
            "Successful languages have been saved."
        )

    print("ALL 23 LANGUAGES COMPLETED!")


if __name__ == "__main__":
    main()

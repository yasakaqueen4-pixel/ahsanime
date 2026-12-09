
import os
import re
import time
import tempfile
import requests
from pathlib import Path

from faster_whisper import WhisperModel
from deep_translator import GoogleTranslator
from supabase import create_client
from indic_transliteration import sanscript
from indic_transliteration.sanscript import transliterate


# ==========================================
# ANIMENOONA - AUTOMATIC SUBTITLE WORKER
# ==========================================

SUPABASE_URL = os.environ["SUPABASE_URL"]
SUPABASE_KEY = os.environ["SUPABASE_SERVICE_ROLE_KEY"]

VIDEO_URL = os.environ["VIDEO_URL"]
ANIME_KEY = os.environ["ANIME_KEY"]
ANIME_TITLE = os.environ["ANIME_TITLE"]
EPISODE = int(os.environ["EPISODE"])

SUBTITLE_TABLE = "anime_subtitles"
BUCKET = "anime-media"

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
        lines.append(str(index))
        lines.append(
            f"{timestamp(segment['start'])} --> "
            f"{timestamp(segment['end'])}"
        )
        lines.append(segment["text"].replace("-->", "—>"))
        lines.append("")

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

    if not os.path.getsize(destination):
        raise RuntimeError("Downloaded video is empty.")


def translate_with_retry(text, target):
    last_error = None

    for attempt in range(3):
        try:
            result = GoogleTranslator(
                source="auto",
                target=target
            ).translate(text)

            if not result:
                raise RuntimeError("Translation returned empty text.")

            time.sleep(0.15)
            return result

        except Exception as error:
            last_error = error
            wait = 2 ** attempt
            print(
                f"Translation retry {attempt + 1}/3: "
                f"{error}"
            )
            time.sleep(wait)

    raise RuntimeError(
        f"Translation failed for target {target}: {last_error}"
    )


def translate_text(text, language, target, source_language):
    # Keep original Japanese or English when already spoken.
    if language == source_language:
        translated = text

    elif language == "hi-Latn":
        hindi = translate_with_retry(text, "hi")

        # Convert Devanagari Hindi into Roman letters.
        translated = transliterate(
            hindi,
            sanscript.DEVANAGARI,
            sanscript.ITRANS
        )

    else:
        translated = translate_with_retry(text, target)

    return translated.strip()


def safe_storage_key(value):
    cleaned = re.sub(
        r"[^A-Za-z0-9._-]+",
        "-",
        value.strip()
    )

    if not cleaned:
        raise ValueError("Anime key is empty or invalid.")

    return cleaned


def save_subtitle(language, segments):
    subtitle_content = make_vtt(segments)

    storage_key = safe_storage_key(ANIME_KEY)

    file_path = (
        f"subtitles/{storage_key}/"
        f"{EPISODE}/{language}.vtt"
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
        "anime_key": ANIME_KEY,
        "anime_title": ANIME_TITLE,
        "episode": EPISODE,
        "language": language,
        "subtitle_url": public_url
    }

    supabase.table(SUBTITLE_TABLE).upsert(
        record,
        on_conflict="anime_key,episode,language"
    ).execute()

    print("Saved:", language)


def main():
    if not VIDEO_URL.strip():
        raise RuntimeError("VIDEO_URL is empty.")

    if not ANIME_KEY.strip():
        raise RuntimeError("ANIME_KEY is empty.")

    if EPISODE < 1:
        raise RuntimeError("Episode number must be 1 or greater.")

    print("Anime:", ANIME_TITLE)
    print("Episode:", EPISODE)
    print("Finding video from supplied URL...")

    with tempfile.TemporaryDirectory() as temp:
        video_path = str(
            Path(temp) / "anime_episode.mp4"
        )

        download_video(VIDEO_URL, video_path)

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
                "No speech detected in the video."
            )

        source_language = info.language

        print("Detected audio language:", source_language)
        print("Speech segments:", len(original_segments))

        successful = []
        failed = []

        for language, target in LANGUAGES.items():
            print("\nGenerating:", language)

            translated_segments = []

            try:
                for index, segment in enumerate(
                    original_segments, 1
                ):
                    translated = translate_text(
                        segment["text"],
                        language,
                        target,
                        source_language
                    )

                    translated_segments.append({
                        "start": segment["start"],
                        "end": segment["end"],
                        "text": translated
                    })

                    if index % 50 == 0:
                        print(
                            language,
                            "translated:",
                            index,
                            "/",
                            len(original_segments)
                        )

                save_subtitle(
                    language,
                    translated_segments
                )

                successful.append(language)

            except Exception as error:
                print(
                    "FAILED:",
                    language,
                    str(error)
                )
                failed.append(language)
                continue

        print("\n========== RESULT ==========")
        print("Successful:", successful)
        print("Failed:", failed)

        if failed:
            raise RuntimeError(
                "Some subtitle languages failed: "
                + ", ".join(failed)
            )

        print("All 23 subtitle languages completed!")


if __name__ == "__main__":
    main()

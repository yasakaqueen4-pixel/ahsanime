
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


# =====================================
# ANIMENOONA SUBTITLE WORKER
# =====================================

SUPABASE_URL = os.environ["SUPABASE_URL"]
SUPABASE_KEY = os.environ["SUPABASE_SERVICE_ROLE_KEY"]
VIDEO_URL = os.environ["VIDEO_URL"]
ANIME_TITLE = os.environ.get("ANIME_TITLE", "BOFURI")
EPISODE = int(os.environ.get("EPISODE", "1"))

DB_TABLE = "anime_uploads"
SUBTITLE_TABLE = "anime_subtitles"
BUCKET = "anime-media"

LANGUAGES = {
    "ja": "Japanese",
    "en": "English",
    "hi": "Hindi",
    "hi-Latn": "Hinglish",
    "bn": "Bengali",
    "ta": "Tamil",
    "te": "Telugu",
    "ml": "Malayalam",
    "kn": "Kannada",
    "mr": "Marathi",
    "gu": "Gujarati",
    "pa": "Punjabi",
    "ur": "Urdu",
    "ar": "Arabic",
    "zh-CN": "Chinese",
    "ko": "Korean",
    "th": "Thai",
    "id": "Indonesian",
    "vi": "Vietnamese",
    "fr": "French",
    "de": "German",
    "es": "Spanish",
    "pt": "Portuguese",
}

supabase = create_client(SUPABASE_URL, SUPABASE_KEY)


def log(message):
    print(message, flush=True)


def timestamp(seconds):
    ms = int(seconds * 1000)
    hours = ms // 3600000
    minutes = (ms % 3600000) // 60000
    secs = (ms % 60000) // 1000
    millis = ms % 1000
    return f"{hours:02}:{minutes:02}:{secs:02}.{millis:03}"


def find_episode():
    log("Finding anime episode in Supabase...")

    result = (
        supabase.table(DB_TABLE)
        .select("id,title,episode,video_url")
        .eq("video_url", VIDEO_URL)
        .limit(1)
        .execute()
    )

    if result.data:
        return result.data[0]

    result = (
        supabase.table(DB_TABLE)
        .select("id,title,episode,video_url")
        .eq("title", ANIME_TITLE)
        .eq("episode", EPISODE)
        .limit(1)
        .execute()
    )

    if result.data:
        return result.data[0]

    raise RuntimeError(
        "Episode not found. Check VIDEO_URL, ANIME_TITLE and EPISODE."
    )


def download_video():
    log("Downloading video...")

    response = requests.get(
        VIDEO_URL,
        stream=True,
        timeout=(30, 300)
    )
    response.raise_for_status()

    temp = tempfile.NamedTemporaryFile(
        suffix=".mp4",
        delete=False
    )

    total = 0
    for chunk in response.iter_content(chunk_size=1024 * 1024):
        if chunk:
            temp.write(chunk)
            total += len(chunk)

    temp.close()
    log(f"Video downloaded: {total / 1024 / 1024:.1f} MB")
    return temp.name


def transcribe(video_path):
    log("Loading Whisper model...")

    model = WhisperModel(
        "small",
        device="cpu",
        compute_type="int8"
    )

    log("Transcribing audio...")
    segments, info = model.transcribe(
        video_path,
        beam_size=5,
        vad_filter=True
    )

    output = []
    for segment in segments:
        text = segment.text.strip()
        if text:
            output.append({
                "start": segment.start,
                "end": segment.end,
                "text": text
            })

    if not output:
        raise RuntimeError("Whisper did not detect any speech.")

    log(f"Transcription complete: {len(output)} subtitle lines")
    return output


def translate_one(text, language):
    if language == "hi-Latn":
        hindi = GoogleTranslator(
            source="auto",
            target="hi"
        ).translate(text)
        return unidecode(hindi)

    return GoogleTranslator(
        source="auto",
        target=language
    ).translate(text)


def translate_batch(items, language):
    # Translate a small group using numbered markers.
    marker = " ANIMENOONA "
    source = "\n".join(
        f"{marker}{i}{marker} {item['text']}"
        for i, item in enumerate(items)
    )

    for attempt in range(5):
        try:
            if language == "hi-Latn":
                translated = GoogleTranslator(
                    source="auto",
                    target="hi"
                ).translate(source)
                translated = unidecode(translated)
            else:
                translated = GoogleTranslator(
                    source="auto",
                    target=language
                ).translate(source)

            found = {}
            pattern = re.compile(
                r"ANIMENOONA\s*(\d+)\s*ANIMENOONA\s*(.*?)(?="
                r"ANIMENOONA\s*\d+\s*ANIMENOONA|$)",
                re.I | re.S
            )

            for match in pattern.finditer(translated):
                found[int(match.group(1))] = match.group(2).strip()

            if len(found) == len(items):
                return [found[i] for i in range(len(items))]

            # If the service changed the markers, use individual translation.
            raise ValueError("Translation markers were not preserved.")

        except Exception as error:
            log(
                f"{language}: batch attempt {attempt + 1} failed: "
                f"{str(error)[:180]}"
            )
            time.sleep(min(10 * (attempt + 1), 45))

    # Last fallback: translate lines individually.
    results = []
    for item in items:
        translated = None
        for attempt in range(3):
            try:
                translated = translate_one(item["text"], language)
                break
            except Exception as error:
                log(
                    f"{language}: line retry {attempt + 1}: "
                    f"{str(error)[:120]}"
                )
                time.sleep(5 * (attempt + 1))

        if not translated:
            raise RuntimeError(
                f"Translation service failed for {language}"
            )

        results.append(translated)

    return results


def make_vtt(original, translated):
    lines = ["WEBVTT", ""]

    for index, item in enumerate(original):
        lines.append(str(index + 1))
        lines.append(
            f"{timestamp(item['start'])} --> "
            f"{timestamp(item['end'])}"
        )
        lines.append(translated[index])
        lines.append("")

    return "\n".join(lines)


def save_subtitle(episode_id, language, vtt_text):
    filename = f"subtitles/{episode_id}/{language}.vtt"
    data = vtt_text.encode("utf-8")

    supabase.storage.from_(BUCKET).upload(
        filename,
        data,
        file_options={
            "content-type": "text/vtt; charset=utf-8",
            "upsert": "true"
        }
    )

    public_url = supabase.storage.from_(BUCKET).get_public_url(
        filename
    )

    existing = (
        supabase.table(SUBTITLE_TABLE)
        .select("id")
        .eq("episode_id", episode_id)
        .eq("language", language)
        .limit(1)
        .execute()
    )

    row = {
        "episode_id": episode_id,
        "language": language,
        "subtitle_url": public_url
    }

    if existing.data:
        (
            supabase.table(SUBTITLE_TABLE)
            .update(row)
            .eq("id", existing.data[0]["id"])
            .execute()
        )
    else:
        supabase.table(SUBTITLE_TABLE).insert(row).execute()

    log(f"Saved {language}: {public_url}")


def main():
    video_path = None
    successful = []
    failed = []

    try:
        episode = find_episode()
        episode_id = episode["id"]
        log(f"Episode found: {episode.get('title')}")

        video_path = download_video()
        original = transcribe(video_path)

        for language, language_name in LANGUAGES.items():
            log(f"\nGenerating {language_name} ({language})...")

            try:
                translated_lines = []

                for start in range(0, len(original), 8):
                    batch = original[start:start + 8]
                    translated_lines.extend(
                        translate_batch(batch, language)
                    )
                    time.sleep(2)

                vtt = make_vtt(original, translated_lines)
                save_subtitle(episode_id, language, vtt)
                successful.append(language)
                log(f"SUCCESS: {language}")

            except Exception as error:
                failed.append(language)
                log(f"FAILED: {language}: {error}")

        log("\n========== FINAL RESULT ==========")
        log(f"Successful: {len(successful)} / {len(LANGUAGES)}")
        log(f"Failed: {len(failed)} / {len(LANGUAGES)}")
        log(f"Successful languages: {successful}")
        log(f"Failed languages: {failed}")

        if not successful:
            raise RuntimeError(
                "No subtitle language was saved. Check the errors above."
            )

    finally:
        if video_path and Path(video_path).exists():
            Path(video_path).unlink()


if __name__ == "__main__":
    main()

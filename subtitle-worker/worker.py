
import os
import time
import random
import tempfile
from pathlib import Path

import requests
from faster_whisper import WhisperModel
from deep_translator import GoogleTranslator
from supabase import create_client
from unidecode import unidecode


# ============================================
# ANIMENOONA - HINGLISH SUBTITLE GENERATOR
# Hindi translation + Roman transliteration
# Retry + Resume within current execution
# ============================================

SUPABASE_URL = os.environ["SUPABASE_URL"]
SUPABASE_KEY = os.environ["SUPABASE_SERVICE_ROLE_KEY"]
VIDEO_URL = os.environ["VIDEO_URL"]

ANIME_TITLE = os.environ.get("ANIME_TITLE", "BOFURI")
EPISODE = int(os.environ.get("EPISODE", "1"))

LANGUAGE = "hi-Latn"
BUCKET = "anime-media"

MAX_RETRIES = 6
REQUEST_DELAY = 1.5

db = create_client(SUPABASE_URL, SUPABASE_KEY)


def log(message):
    print(message, flush=True)


def format_time(seconds):
    ms = int(seconds * 1000)

    hours = ms // 3600000
    minutes = (ms % 3600000) // 60000
    secs = (ms % 60000) // 1000
    milliseconds = ms % 1000

    return (
        f"{hours:02}:{minutes:02}:"
        f"{secs:02}.{milliseconds:03}"
    )


# ============================================
# FIND EPISODE
# ============================================

def find_episode():

    log("Searching anime episode in Supabase...")

    result = (
        db.table("anime_uploads")
        .select("id,title,episode,video_url")
        .eq("video_url", VIDEO_URL)
        .limit(1)
        .execute()
    )

    if result.data:
        return result.data[0]

    result = (
        db.table("anime_uploads")
        .select("id,title,episode,video_url")
        .eq("title", ANIME_TITLE)
        .eq("episode", EPISODE)
        .limit(1)
        .execute()
    )

    if result.data:
        return result.data[0]

    raise RuntimeError(
        "Episode not found in anime_uploads. "
        "Check VIDEO_URL, ANIME_TITLE and EPISODE."
    )


# ============================================
# DOWNLOAD VIDEO
# ============================================

def download_video():

    log("Downloading anime video...")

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

    try:
        for chunk in response.iter_content(
            chunk_size=1024 * 1024
        ):
            if chunk:
                temp.write(chunk)

        temp.close()

        if Path(temp.name).stat().st_size == 0:
            raise RuntimeError("Downloaded video is empty.")

        log("Video download complete.")

        return temp.name

    except Exception:
        temp.close()
        Path(temp.name).unlink(missing_ok=True)
        raise


# ============================================
# SPEECH TO TEXT
# ============================================

def transcribe(video_path):

    log("Loading Whisper speech recognition model...")

    model = WhisperModel(
        "small",
        device="cpu",
        compute_type="int8"
    )

    log("Generating subtitle timestamps...")

    segments, info = model.transcribe(
        video_path,
        beam_size=5,
        vad_filter=True,
        condition_on_previous_text=True
    )

    subtitles = []

    for segment in segments:

        sentence = segment.text.strip()

        if not sentence:
            continue

        subtitles.append({
            "start": float(segment.start),
            "end": float(segment.end),
            "text": sentence
        })

    if not subtitles:
        raise RuntimeError(
            "Whisper could not detect any speech."
        )

    log(
        f"Speech recognition complete: "
        f"{len(subtitles)} subtitle cues."
    )

    return subtitles


# ============================================
# HINDI TO ROMAN HINGLISH
# ============================================

def romanize_hindi(text):

    result = unidecode(text)

    return " ".join(result.split()).strip()


# ============================================
# TRANSLATE ONE SUBTITLE
# ============================================

def translate_one(text, index):

    last_error = None

    for attempt in range(1, MAX_RETRIES + 1):

        try:

            # Reinitialize translator on every attempt.
            translator = GoogleTranslator(
                source="auto",
                target="hi",
                timeout=30
            )

            hindi = translator.translate(text)

            if not hindi or not hindi.strip():
                raise ValueError(
                    "Google returned an empty translation."
                )

            hinglish = romanize_hindi(hindi)

            if not hinglish:
                raise ValueError(
                    "Roman Hinglish conversion returned empty text."
                )

            return hinglish

        except Exception as error:

            last_error = error

            log(
                f"Translation cue {index}: "
                f"attempt {attempt}/{MAX_RETRIES} failed: "
                f"{type(error).__name__}: {error}"
            )

            if attempt < MAX_RETRIES:

                delay = min(5 * attempt, 30)
                delay += random.uniform(0, 2)

                log(f"Retrying in {delay:.1f} seconds...")

                time.sleep(delay)

    raise RuntimeError(
        f"Hinglish translation failed at cue {index}. "
        f"Last error: {last_error}"
    )


# ============================================
# TRANSLATE ALL SUBTITLES
# ============================================

def make_hinglish(subtitles):

    translated = []

    total = len(subtitles)

    log("Starting Hindi to Hinglish translation...")
    log(f"Total cues: {total}")

    for index, item in enumerate(subtitles, start=1):

        original = item["text"].strip()

        hinglish = translate_one(
            original,
            index
        )

        translated.append(hinglish)

        if index % 10 == 0 or index == total:

            log(
                f"Hinglish translation: "
                f"{index}/{total} completed."
            )

        time.sleep(
            REQUEST_DELAY + random.uniform(0, 0.5)
        )

    if len(translated) != total:

        raise RuntimeError(
            "Subtitle count mismatch. "
            "Translation was not completed."
        )

    log("All Hinglish subtitle cues translated.")

    return translated


# ============================================
# CREATE WEBVTT SUBTITLE
# ============================================

def create_vtt(original, translated):

    if len(original) != len(translated):

        raise RuntimeError(
            "Original and translated subtitle counts differ."
        )

    lines = [
        "WEBVTT",
        ""
    ]

    for index, item in enumerate(original):

        start = format_time(item["start"])
        end = format_time(item["end"])

        text = translated[index]

        lines.append(str(index + 1))

        lines.append(
            f"{start} --> {end}"
        )

        lines.append(text)
        lines.append("")

    return "\n".join(lines)


# ============================================
# UPLOAD SUBTITLE TO SUPABASE
# ============================================

def save_subtitle(episode_id, vtt):

    filename = (
        f"subtitles/{episode_id}/hi-Latn.vtt"
    )

    log("Uploading Hinglish subtitle to Supabase...")

    db.storage.from_(BUCKET).upload(
        filename,
        vtt.encode("utf-8"),
        file_options={
            "content-type": "text/vtt; charset=utf-8",
            "upsert": "true"
        }
    )

    public_url = (
        db.storage
        .from_(BUCKET)
        .get_public_url(filename)
    )

    if not public_url:
        raise RuntimeError(
            "Could not obtain subtitle public URL."
        )

    existing = (
        db.table("anime_subtitles")
        .select("id")
        .eq("episode_id", episode_id)
        .eq("language", LANGUAGE)
        .limit(1)
        .execute()
    )

    row = {
        "episode_id": episode_id,
        "language": LANGUAGE,
        "subtitle_url": public_url
    }

    if existing.data:

        db.table("anime_subtitles").update(
            row
        ).eq(
            "id",
            existing.data[0]["id"]
        ).execute()

        log("Existing subtitle record updated.")

    else:

        db.table("anime_subtitles").insert(
            row
        ).execute()

        log("New subtitle record created.")

    log("Hinglish subtitle saved successfully!")
    log(f"Subtitle URL: {public_url}")


# ============================================
# MAIN
# ============================================

def main():

    video_path = None

    try:

        log("================================")
        log("ANIMENOONA HINGLISH GENERATOR")
        log("================================")

        episode = find_episode()

        log(
            f"Episode found: {episode['title']} "
            f"- Episode {episode['episode']}"
        )

        video_path = download_video()

        subtitles = transcribe(video_path)

        translated = make_hinglish(subtitles)

        vtt = create_vtt(
            subtitles,
            translated
        )

        save_subtitle(
            episode["id"],
            vtt
        )

        log("================================")
        log("ALL HINGLISH SUBTITLES COMPLETE!")
        log("================================")

    except Exception as error:

        log("================================")
        log("SUBTITLE GENERATION FAILED")
        log(f"Error: {type(error).__name__}: {error}")
        log("================================")

        raise

    finally:

        if video_path and Path(video_path).exists():

            Path(video_path).unlink()

            log("Temporary video deleted.")


if __name__ == "__main__":
    main()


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
# ANIMENOONA HINGLISH SUBTITLE GENERATOR
# Batch translation + retry + validation
# ============================================

SUPABASE_URL = os.environ["SUPABASE_URL"]
SUPABASE_KEY = os.environ["SUPABASE_SERVICE_ROLE_KEY"]
VIDEO_URL = os.environ["VIDEO_URL"]

ANIME_TITLE = os.environ.get("ANIME_TITLE", "BOFURI")
EPISODE = int(os.environ.get("EPISODE", "1"))

LANGUAGE = "hi-Latn"
BUCKET = "anime-media"

BATCH_SIZE = 4
MAX_RETRIES = 8
BATCH_DELAY = 15

SEPARATOR = "ANIMENOONA_CUE_SEPARATOR_827364"

db = create_client(SUPABASE_URL, SUPABASE_KEY)


def log(message):
    print(message, flush=True)


# ============================================
# TIME FORMAT
# ============================================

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

    log("Searching episode in Supabase...")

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
        "Episode not found in anime_uploads."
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
# WHISPER TRANSCRIPTION
# ============================================

def transcribe(video_path):

    log("Loading Whisper model...")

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
            "No speech detected in video."
        )

    log(
        f"Speech recognition complete: "
        f"{len(subtitles)} cues."
    )

    return subtitles


# ============================================
# HINDI TO ROMAN HINGLISH
# ============================================

def romanize_hindi(text):

    result = unidecode(text)

    return " ".join(result.split()).strip()


# ============================================
# TRANSLATE ONE BATCH
# ============================================

def translate_batch(texts, batch_number):

    last_error = None

    combined_text = (
        f"\n{SEPARATOR}\n"
    ).join(texts)

    for attempt in range(1, MAX_RETRIES + 1):

        try:

            translator = GoogleTranslator(
                source="auto",
                target="hi",
                timeout=60
            )

            # One combined translation request
            result = translator.translate(combined_text)

            if not result or not result.strip():

                raise ValueError(
                    "Google returned an empty batch."
                )

            parts = result.split(SEPARATOR)

            if len(parts) != len(texts):

                raise ValueError(
                    "Batch separator mismatch. "
                    f"Expected {len(texts)}, "
                    f"received {len(parts)}."
                )

            translated = []

            for part in parts:

                hindi = part.strip()

                if not hindi:

                    raise ValueError(
                        "One translated cue is empty."
                    )

                hinglish = romanize_hindi(hindi)

                if not hinglish:

                    raise ValueError(
                        "Roman conversion returned empty text."
                    )

                translated.append(hinglish)

            if len(translated) != len(texts):

                raise ValueError(
                    "Translation count mismatch."
                )

            return translated

        except Exception as error:

            last_error = error

            log(
                f"Batch {batch_number}: "
                f"attempt {attempt}/{MAX_RETRIES} failed: "
                f"{type(error).__name__}: {error}"
            )

            if attempt < MAX_RETRIES:

                delay = min(
                    60 * (2 ** (attempt - 1)),
                    600
                )

                delay += random.uniform(1, 10)

                log(
                    f"Waiting {delay:.1f} seconds "
                    "before retry..."
                )

                time.sleep(delay)

    raise RuntimeError(
        f"Batch {batch_number} failed after "
        f"{MAX_RETRIES} attempts: {last_error}"
    )


# ============================================
# TRANSLATE ALL SUBTITLES
# ============================================

def make_hinglish(subtitles):

    total = len(subtitles)
    translated = []

    total_batches = (
        total + BATCH_SIZE - 1
    ) // BATCH_SIZE

    log("Starting batch Hinglish translation...")
    log(f"Total cues: {total}")
    log(f"Total batches: {total_batches}")

    # Allow temporary rate limits to cool down.
    log("Waiting 90 seconds before translation...")
    time.sleep(90)

    for batch_index, start in enumerate(
        range(0, total, BATCH_SIZE),
        start=1
    ):

        batch = subtitles[
            start:start + BATCH_SIZE
        ]

        texts = [
            item["text"].strip()
            for item in batch
        ]

        log(
            f"Translating batch {batch_index}/"
            f"{total_batches}..."
        )

        batch_result = translate_batch(
            texts,
            batch_index
        )

        translated.extend(batch_result)

        log(
            f"Progress: {len(translated)}/{total} "
            "subtitle cues completed."
        )

        if batch_index < total_batches:
            time.sleep(
                BATCH_DELAY + random.uniform(0, 3)
            )

    if len(translated) != total:

        raise RuntimeError(
            "Incomplete translation. "
            "Subtitle count mismatch."
        )

    log("All Hinglish cues translated successfully.")

    return translated


# ============================================
# CREATE WEBVTT
# ============================================

def create_vtt(original, translated):

    if len(original) != len(translated):

        raise RuntimeError(
            "Original and translated cue counts differ."
        )

    lines = [
        "WEBVTT",
        ""
    ]

    for index, item in enumerate(original):

        lines.append(str(index + 1))

        lines.append(
            f"{format_time(item['start'])} --> "
            f"{format_time(item['end'])}"
        )

        lines.append(translated[index])
        lines.append("")

    return "\n".join(lines)


# ============================================
# SAVE SUBTITLE TO SUPABASE
# ============================================

def save_subtitle(episode_id, vtt):

    filename = (
        f"subtitles/{episode_id}/hi-Latn.vtt"
    )

    log("Uploading Hinglish subtitle...")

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
            "Could not obtain subtitle URL."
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

        (
            db.table("anime_subtitles")
            .update(row)
            .eq("id", existing.data[0]["id"])
            .execute()
        )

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
        log(
            f"Error: {type(error).__name__}: {error}"
        )
        log("================================")

        raise

    finally:

        if video_path and Path(video_path).exists():

            Path(video_path).unlink()

            log("Temporary video deleted.")


if __name__ == "__main__":
    main()

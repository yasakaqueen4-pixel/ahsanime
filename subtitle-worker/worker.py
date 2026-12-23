
import os
import re
import json
import time
import random
import tempfile
from pathlib import Path

import requests
from faster_whisper import WhisperModel
from supabase import create_client


# ============================================
# ANIMENOONA - GEMINI HINGLISH GENERATOR
# AUTO + MANUAL MODEL SELECTION
# ============================================

SUPABASE_URL = os.environ["SUPABASE_URL"]
SUPABASE_KEY = os.environ["SUPABASE_SERVICE_ROLE_KEY"]
GEMINI_API_KEY = os.environ["GEMINI_API_KEY"]
VIDEO_URL = os.environ["VIDEO_URL"]

ANIME_TITLE = os.environ.get("ANIME_TITLE", "BOFURI")
ANIME_KEY = os.environ.get("ANIME_KEY", "")
EPISODE = int(os.environ.get("EPISODE", "1"))

LANGUAGE = "hi-Latn"
BUCKET = "anime-media"

# ============================================
# GEMINI MODEL CONFIGURATION
# ============================================

REQUESTED_MODEL = os.environ.get(
    "GEMINI_MODEL", "auto"
).strip()

# Previously tested default model.
DEFAULT_MODEL = "gemini-3.5-flash-lite"

# Manual choices supplied by the workflow.
ALLOWED_MODELS = [
    "gemini-3.5-flash-lite",
    "gemini-3.1-flash-lite",
    "gemini-3.8-flash",
    "gemini-4-hydrogen",
    "gemini-helium",
]

if REQUESTED_MODEL.lower() == "auto":
    ACTIVE_MODEL = DEFAULT_MODEL
elif REQUESTED_MODEL in ALLOWED_MODELS:
    ACTIVE_MODEL = REQUESTED_MODEL
else:
    raise ValueError(
        f"Unsupported model selection: {REQUESTED_MODEL}"
    )

GEMINI_URL = (
    "https://generativelanguage.googleapis.com/"
    "v1beta/models/"
    + ACTIVE_MODEL
    + ":generateContent"
)

# ============================================
# TRANSLATION SETTINGS
# ============================================

BATCH_SIZE = 8
MAX_RETRIES = 6
BATCH_DELAY = 5

REQUEST_TIMEOUT = (30, 180)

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
            raise RuntimeError(
                "Downloaded video is empty."
            )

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
# GEMINI JSON EXTRACTION
# ============================================

def extract_json(text):

    text = text.strip()

    text = re.sub(
        r"^```(?:json)?\s*",
        "",
        text,
        flags=re.IGNORECASE
    )

    text = re.sub(
        r"\s*```$",
        "",
        text
    )

    start = text.find("[")
    end = text.rfind("]")

    if start == -1 or end == -1:

        raise ValueError(
            "Gemini did not return a JSON array."
        )

    return json.loads(
        text[start:end + 1]
    )


# ============================================
# GEMINI TRANSLATION
# ============================================

def translate_batch(texts, batch_number):

    prompt = """
You are a professional anime subtitle translator.

Translate every subtitle into natural Hindi spoken language,
but WRITE THE HINDI USING ENGLISH/ROMAN LETTERS (HINGLISH).

IMPORTANT RULES:

1. Translate the meaning accurately.
2. Output Roman Hindi, NOT Devanagari Hindi.
3. Preserve character names.
4. Preserve anime terminology.
5. Keep each subtitle short and natural.
6. Preserve original order.
7. Do not combine subtitles.
8. Do not remove subtitles.
9. Do not add explanations.
10. Return ONLY a valid JSON array of strings.
11. Output exactly the same number of entries as input.

Examples:

"Where are you going?"
-> "Tum kahan ja rahe ho?"

"I will protect everyone."
-> "Main sabki raksha karungi."

"Thank you very much."
-> "Bahut bahut shukriya."

Translate this JSON array:

""" + json.dumps(
        texts,
        ensure_ascii=False
    )

    last_error = None

    for attempt in range(1, MAX_RETRIES + 1):

        try:

            response = requests.post(
                GEMINI_URL,

                headers={
                    "x-goog-api-key": GEMINI_API_KEY,
                    "Content-Type": "application/json"
                },

                json={
                    "contents": [{
                        "role": "user",
                        "parts": [{
                            "text": prompt
                        }]
                    }],

                    "generationConfig": {
                        "temperature": 0.2,
                        "responseMimeType": "application/json"
                    }
                },

                timeout=REQUEST_TIMEOUT
            )

            # Rate limit
            if response.status_code == 429:

                raise RuntimeError(
                    "Gemini API quota/rate limit reached: "
                    + response.text[:500]
                )

            # Temporary server errors
            if response.status_code in (
                500, 502, 503, 504
            ):

                raise RuntimeError(
                    f"Gemini server error "
                    f"{response.status_code}: "
                    + response.text[:300]
                )

            # Invalid model or API key
            if response.status_code in (
                400, 401, 403, 404
            ):

                raise RuntimeError(
                    f"Gemini request rejected "
                    f"({response.status_code}). "
                    f"Check model availability, API key "
                    f"and quota: {response.text[:500]}"
                )

            response.raise_for_status()

            data = response.json()

            candidates = data.get(
                "candidates", []
            )

            if not candidates:

                raise RuntimeError(
                    "Gemini returned no candidates: "
                    + str(data)[:500]
                )

            parts = (
                candidates[0]
                .get("content", {})
                .get("parts", [])
            )

            result_text = "".join(
                part.get("text", "")
                for part in parts
            )

            if not result_text.strip():

                raise RuntimeError(
                    "Gemini returned empty text."
                )

            translated = extract_json(
                result_text
            )

            if not isinstance(translated, list):

                raise ValueError(
                    "Gemini output is not a list."
                )

            if len(translated) != len(texts):

                raise ValueError(
                    f"Expected {len(texts)} translations, "
                    f"received {len(translated)}."
                )

            final = []

            for item in translated:

                if (
                    not isinstance(item, str)
                    or not item.strip()
                ):

                    raise ValueError(
                        "Empty subtitle translation."
                    )

                final.append(
                    " ".join(item.split()).strip()
                )

            log(
                f"Batch {batch_number} translated "
                f"successfully using {ACTIVE_MODEL}."
            )

            return final

        except Exception as error:

            last_error = error

            log(
                f"Batch {batch_number}: "
                f"attempt {attempt}/{MAX_RETRIES} failed: "
                f"{type(error).__name__}: {error}"
            )

            if attempt < MAX_RETRIES:

                delay = min(
                    30 * (2 ** (attempt - 1)),
                    240
                )

                delay += random.uniform(2, 8)

                log(
                    f"Retrying after "
                    f"{delay:.1f} seconds..."
                )

                time.sleep(delay)

    raise RuntimeError(
        f"Gemini batch {batch_number} failed: "
        f"{last_error}"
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

    log("Starting Gemini Hinglish translation...")

    log(f"Requested model: {REQUESTED_MODEL}")
    log(f"Active model: {ACTIVE_MODEL}")

    log(f"Total cues: {total}")
    log(f"Total batches: {total_batches}")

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
            f"Translating batch "
            f"{batch_index}/{total_batches}..."
        )

        result = translate_batch(
            texts,
            batch_index
        )

        translated.extend(result)

        log(
            f"Progress: "
            f"{len(translated)}/{total} cues."
        )

        if batch_index < total_batches:

            time.sleep(
                BATCH_DELAY
                + random.uniform(0, 2)
            )

    if len(translated) != total:

        raise RuntimeError(
            "Subtitle count mismatch."
        )

    log(
        "All Hinglish translations completed."
    )

    return translated


# ============================================
# CREATE WEBVTT
# ============================================

def create_vtt(original, translated):

    if len(original) != len(translated):

        raise RuntimeError(
            "Original and translated counts differ."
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

        lines.append(
            translated[index]
        )

        lines.append("")

    return "\n".join(lines)


# ============================================
# SAVE SUBTITLE TO SUPABASE
# ============================================

def save_subtitle(episode_id, vtt):

    filename = (
        f"subtitles/{episode_id}/{LANGUAGE}.vtt"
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

        log(
            "Existing subtitle record updated."
        )

    else:

        (
            db.table("anime_subtitles")
            .insert(row)
            .execute()
        )

        log(
            "New subtitle record created."
        )

    log(
        "Hinglish subtitle saved successfully!"
    )

    log(
        f"Subtitle URL: {public_url}"
    )


# ============================================
# MAIN
# ============================================

def main():

    video_path = None

    try:

        log("================================")
        log("ANIMENOONA GEMINI HINGLISH")
        log("================================")

        log(
            f"Anime key: {ANIME_KEY}"
        )

        log(
            f"Anime title: {ANIME_TITLE}"
        )

        log(
            f"Episode: {EPISODE}"
        )

        log(
            f"Requested Gemini model: {REQUESTED_MODEL}"
        )

        log(
            f"Active Gemini model: {ACTIVE_MODEL}"
        )

        episode = find_episode()

        log(
            f"Episode found: {episode['title']} "
            f"- Episode {episode['episode']}"
        )

        video_path = download_video()

        subtitles = transcribe(
            video_path
        )

        translated = make_hinglish(
            subtitles
        )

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

        log(
            "SUBTITLE GENERATION FAILED"
        )

        log(
            f"Error: {type(error).__name__}: {error}"
        )

        log("================================")

        raise

    finally:

        if (
            video_path
            and Path(video_path).exists()
        ):

            Path(video_path).unlink()

            log(
                "Temporary video deleted."
            )


if __name__ == "__main__":
    main()

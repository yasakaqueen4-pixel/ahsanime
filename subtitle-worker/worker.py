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

# ============================================================
# ANIMENOONA - HINGLISH ROMAN SUBTITLE GENERATOR
# GEMINI + INFERWAY QWEN
# ============================================================

SUPABASE_URL = os.environ["SUPABASE_URL"]
SUPABASE_KEY = os.environ["SUPABASE_SERVICE_ROLE_KEY"]
VIDEO_URL = os.environ["VIDEO_URL"]

ANIME_TITLE = os.environ.get("ANIME_TITLE", "BOFURI").strip()
ANIME_KEY = os.environ.get("ANIME_KEY", "").strip()
EPISODE = int(os.environ.get("EPISODE", "1"))

GEMINI_API_KEY = os.environ.get("GEMINI_API_KEY", "").strip()
INFERWAY_API_KEY = os.environ.get("INFERWAY_API_KEY", "").strip()

LANGUAGE = "hi-Latn"
BUCKET = "anime-media"

# ============================================================
# MODEL SELECTION
# ============================================================

MODEL_SELECTION = (
    os.environ.get("MODEL_SELECTION")
    or os.environ.get("AI_MODEL")
    or os.environ.get("GEMINI_MODEL")
    or "auto"
).strip()

DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite"

GEMINI_MODELS = [
    "gemini-3.5-flash-lite",
    "gemini-3.1-flash-lite",
    "gemini-3.8-flash",
    "gemini-4-hydrogen",
    "gemini-helium",
]

INFERWAY_MODEL = "qwen/qwen4-35b-a3b-uncensored"

GEMINI_URL_BASE = (
    "https://generativelanguage.googleapis.com/"
    "v1beta/models/"
)

INFERWAY_URL = "https://api.inferway.ai/v1/chat/completions"

if MODEL_SELECTION.lower() == "auto":
    PROVIDER = "gemini"
    ACTIVE_MODEL = DEFAULT_GEMINI_MODEL

elif MODEL_SELECTION in GEMINI_MODELS:
    PROVIDER = "gemini"
    ACTIVE_MODEL = MODEL_SELECTION

elif MODEL_SELECTION.lower() in (
    "inferway", "qwen", INFERWAY_MODEL
):
    PROVIDER = "inferway"
    ACTIVE_MODEL = INFERWAY_MODEL

else:
    raise ValueError(
        f"Unsupported model selection: {MODEL_SELECTION}"
    )

if PROVIDER == "gemini" and not GEMINI_API_KEY:
    raise RuntimeError("GEMINI_API_KEY is missing.")

if PROVIDER == "inferway" and not INFERWAY_API_KEY:
    raise RuntimeError("INFERWAY_API_KEY is missing.")

GEMINI_URL = (
    GEMINI_URL_BASE + ACTIVE_MODEL + ":generateContent"
)

# ============================================================
# SETTINGS
# ============================================================

BATCH_SIZE = 8
MAX_RETRIES = 6
BATCH_DELAY = 5
REQUEST_TIMEOUT = (30, 180)

db = create_client(SUPABASE_URL, SUPABASE_KEY)


def log(message):
    print(message, flush=True)


def response_error(response, provider):
    try:
        detail = response.text[:2000]
    except Exception:
        detail = "No response body."

    return RuntimeError(
        f"{provider} HTTP {response.status_code}: {detail}"
    )


# ============================================================
# TIME FORMAT
# ============================================================

def format_time(seconds):
    ms = max(0, int(float(seconds) * 1000))

    hours = ms // 3600000
    minutes = (ms % 3600000) // 60000
    secs = (ms % 60000) // 1000
    milliseconds = ms % 1000

    return (
        f"{hours:02}:{minutes:02}:"
        f"{secs:02}.{milliseconds:03}"
    )


# ============================================================
# FIND EPISODE
# ============================================================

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


# ============================================================
# DOWNLOAD VIDEO
# ============================================================

def download_video():
    log("Downloading anime video...")

    response = requests.get(
        VIDEO_URL,
        stream=True,
        timeout=(30, 300),
        headers={
            "User-Agent": "AnimeNoona-Subtitle-Worker/1.0"
        }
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

        file_size = Path(temp.name).stat().st_size

        if file_size == 0:
            raise RuntimeError("Downloaded video is empty.")

        log(f"Video download complete: {file_size} bytes.")
        return temp.name

    except Exception:
        temp.close()
        Path(temp.name).unlink(missing_ok=True)
        raise


# ============================================================
# WHISPER TRANSCRIPTION
# ============================================================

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
        raise RuntimeError("No speech detected in video.")

    log(
        f"Speech recognition complete: "
        f"{len(subtitles)} cues."
    )

    return subtitles


# ============================================================
# HINGLISH TRANSLATION PROMPT
# ============================================================

def make_prompt(texts):
    return (
        "You are a professional anime subtitle translator.\n\n"
        "Translate every subtitle into natural spoken Hindi.\n\n"
        "IMPORTANT RULES:\n"
        "1. Write Hindi ONLY using English/Roman letters.\n"
        "2. Never use Devanagari script.\n"
        "3. Preserve character names.\n"
        "4. Preserve anime terminology.\n"
        "5. Keep subtitles short and natural.\n"
        "6. Preserve original order.\n"
        "7. Do not combine subtitles.\n"
        "8. Do not remove subtitles.\n"
        "9. Do not add explanations.\n"
        "10. Return ONLY a valid JSON array of strings.\n"
        "11. Return exactly the same number of entries as input.\n\n"
        "Examples:\n"
        '"Where are you going?" -> "Tum kahan ja rahe ho?"\n'
        '"I will protect everyone." -> "Main sabki raksha karungi."\n'
        '"Thank you very much." -> "Bahut bahut shukriya."\n\n'
        "Translate this JSON array:\n"
        + json.dumps(texts, ensure_ascii=False)
    )


# ============================================================
# EXTRACT JSON
# ============================================================

def extract_json(text):
    if not isinstance(text, str):
        raise ValueError("Model response was not text.")

    text = text.strip()

    text = re.sub(
        r"^```(?:json)?\s*",
        "",
        text,
        flags=re.IGNORECASE
    )

    text = re.sub(r"\s*```$", "", text)

    start = text.find("[")
    end = text.rfind("]")

    if start == -1 or end == -1 or end < start:
        raise ValueError(
            "Model did not return a JSON array."
        )

    return json.loads(text[start:end + 1])


# ============================================================
# GEMINI REQUEST
# ============================================================

def call_gemini(prompt):
    response = requests.post(
        GEMINI_URL,
        headers={
            "x-goog-api-key": GEMINI_API_KEY,
            "Content-Type": "application/json"
        },
        json={
            "contents": [{
                "role": "user",
                "parts": [{"text": prompt}]
            }],
            "generationConfig": {
                "temperature": 0.2,
                "responseMimeType": "application/json"
            }
        },
        timeout=REQUEST_TIMEOUT
    )

    if not response.ok:
        raise response_error(response, "Gemini")

    data = response.json()

    if data.get("error"):
        raise RuntimeError(str(data["error"]))

    candidates = data.get("candidates", [])

    if not candidates:
        raise RuntimeError("Gemini returned no candidates.")

    parts = (
        candidates[0]
        .get("content", {})
        .get("parts", [])
    )

    result = "".join(
        part.get("text", "")
        for part in parts
        if isinstance(part, dict)
    )

    if not result.strip():
        raise RuntimeError("Gemini returned empty text.")

    return result


# ============================================================
# INFERWAY QWEN REQUEST
# ============================================================

def call_inferway(prompt):
    response = requests.post(
        INFERWAY_URL,
        headers={
            "Authorization": f"Bearer {INFERWAY_API_KEY}",
            "Content-Type": "application/json"
        },
        json={
            "model": INFERWAY_MODEL,
            "messages": [
                {
                    "role": "system",
                    "content": (
                        "You are a professional anime subtitle "
                        "translator. Follow the requested JSON "
                        "output format exactly."
                    )
                },
                {
                    "role": "user",
                    "content": prompt
                }
            ],
            "temperature": 0.2,
            "max_tokens": 4096,
            "stream": False
        },
        timeout=REQUEST_TIMEOUT
    )

    if not response.ok:
        raise response_error(response, "Inferway")

    data = response.json()

    if data.get("error"):
        raise RuntimeError(str(data["error"]))

    choices = data.get("choices", [])

    if not choices:
        raise RuntimeError(
            "Inferway returned no choices."
        )

    result = (
        choices[0]
        .get("message", {})
        .get("content", "")
    )

    if isinstance(result, list):
        result = "".join(
            item.get("text", "")
            for item in result
            if isinstance(item, dict)
        )

    if not isinstance(result, str) or not result.strip():
        raise RuntimeError("Inferway returned empty text.")

    return result


# ============================================================
# TRANSLATE ONE BATCH
# ============================================================

def translate_batch(texts, batch_number):
    prompt = make_prompt(texts)
    last_error = None

    for attempt in range(1, MAX_RETRIES + 1):
        try:
            log(
                f"Batch {batch_number}: "
                f"using {PROVIDER} / {ACTIVE_MODEL}"
            )

            if PROVIDER == "gemini":
                result_text = call_gemini(prompt)
            else:
                result_text = call_inferway(prompt)

            translated = extract_json(result_text)

            if not isinstance(translated, list):
                raise ValueError("Model output is not a list.")

            if len(translated) != len(texts):
                raise ValueError(
                    f"Expected {len(texts)} translations, "
                    f"received {len(translated)}."
                )

            final = []

            for item in translated:
                if not isinstance(item, str) or not item.strip():
                    raise ValueError(
                        "Empty subtitle translation."
                    )

                final.append(" ".join(item.split()).strip())

            log(
                f"Batch {batch_number} completed "
                f"using {ACTIVE_MODEL}."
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
                    15 * (2 ** (attempt - 1)),
                    180
                ) + random.uniform(1, 5)

                log(f"Retrying after {delay:.1f} seconds...")
                time.sleep(delay)

    raise RuntimeError(
        f"Batch {batch_number} failed: {last_error}"
    )


# ============================================================
# TRANSLATE ALL SUBTITLES
# ============================================================

def make_hinglish(subtitles):
    total = len(subtitles)
    translated = []

    total_batches = (
        total + BATCH_SIZE - 1
    ) // BATCH_SIZE

    log("Starting Hinglish Roman translation...")
    log(f"Provider: {PROVIDER}")
    log(f"Requested model: {MODEL_SELECTION}")
    log(f"Active model: {ACTIVE_MODEL}")
    log(f"Total cues: {total}")
    log(f"Total batches: {total_batches}")

    for batch_index, start in enumerate(
        range(0, total, BATCH_SIZE),
        start=1
    ):
        batch = subtitles[start:start + BATCH_SIZE]

        texts = [
            item["text"].strip()
            for item in batch
        ]

        log(
            f"Translating batch "
            f"{batch_index}/{total_batches}..."
        )

        result = translate_batch(texts, batch_index)
        translated.extend(result)

        log(f"Progress: {len(translated)}/{total} cues.")

        if batch_index < total_batches:
            time.sleep(
                BATCH_DELAY + random.uniform(0, 2)
            )

    if len(translated) != total:
        raise RuntimeError("Subtitle count mismatch.")

    log("All Hinglish translations completed.")

    return translated


# ============================================================
# CREATE WEBVTT
# ============================================================

def create_vtt(original, translated):
    if len(original) != len(translated):
        raise RuntimeError(
            "Original and translated counts differ."
        )

    lines = ["WEBVTT", ""]

    for index, item in enumerate(original):
        start = float(item["start"])
        end = float(item["end"])

        if end < start:
            end = start + 0.1

        lines.append(str(index + 1))

        lines.append(
            f"{format_time(start)} --> "
            f"{format_time(end)}"
        )

        lines.append(translated[index])
        lines.append("")

    return "\n".join(lines)


# ============================================================
# SAVE SUBTITLE TO SUPABASE
# ============================================================

def save_subtitle(episode_id, vtt):
    filename = f"subtitles/{episode_id}/{LANGUAGE}.vtt"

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
        (
            db.table("anime_subtitles")
            .insert(row)
            .execute()
        )

        log("New subtitle record created.")

    log("Hinglish subtitle saved successfully!")
    log(f"Subtitle URL: {public_url}")


# ============================================================
# MAIN
# ============================================================

def main():
    video_path = None

    try:
        log("================================")
        log("ANIMENOONA HINGLISH ROMAN")
        log("================================")

        log(f"Anime key: {ANIME_KEY}")
        log(f"Anime title: {ANIME_TITLE}")
        log(f"Episode: {EPISODE}")
        log(f"Provider: {PROVIDER}")
        log(f"Model: {ACTIVE_MODEL}")

        episode = find_episode()

        log(
            f"Episode found: {episode['title']} "
            f"- Episode {episode['episode']}"
        )

        video_path = download_video()

        subtitles = transcribe(video_path)

        translated = make_hinglish(subtitles)

        vtt = create_vtt(subtitles, translated)

        save_subtitle(episode["id"], vtt)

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

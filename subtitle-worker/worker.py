
import os
import time
import tempfile
from pathlib import Path

import requests
from faster_whisper import WhisperModel
from deep_translator import GoogleTranslator
from supabase import create_client
from unidecode import unidecode


# ======================================
# ANIMENOONA - HINGLISH ONLY
# Hindi dialogue in English letters
# ======================================

SUPABASE_URL = os.environ["SUPABASE_URL"]
SUPABASE_KEY = os.environ["SUPABASE_SERVICE_ROLE_KEY"]
VIDEO_URL = os.environ["VIDEO_URL"]

ANIME_TITLE = os.environ.get("ANIME_TITLE", "BOFURI")
EPISODE = int(os.environ.get("EPISODE", "1"))

LANGUAGE = "hi-Latn"

db = create_client(SUPABASE_URL, SUPABASE_KEY)


def log(message):
    print(message, flush=True)


def format_time(seconds):
    ms = int(seconds * 1000)
    h = ms // 3600000
    m = (ms % 3600000) // 60000
    s = (ms % 60000) // 1000
    ms = ms % 1000
    return f"{h:02}:{m:02}:{s:02}.{ms:03}"


def find_episode():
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

    raise RuntimeError("Bofuri episode not found in anime_uploads.")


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

    for chunk in response.iter_content(1024 * 1024):
        if chunk:
            temp.write(chunk)

    temp.close()
    return temp.name


def transcribe(video_path):
    log("Loading Whisper model...")

    model = WhisperModel(
        "small",
        device="cpu",
        compute_type="int8"
    )

    log("Creating speech transcript...")

    segments, info = model.transcribe(
        video_path,
        beam_size=5,
        vad_filter=True
    )

    subtitles = []

    for segment in segments:
        sentence = segment.text.strip()

        if sentence:
            subtitles.append({
                "start": segment.start,
                "end": segment.end,
                "text": sentence
            })

    if not subtitles:
        raise RuntimeError("No speech detected in video.")

    log(f"Found {len(subtitles)} subtitle lines.")
    return subtitles


def make_hinglish(subtitles):
    translated = []

    translator = GoogleTranslator(
        source="auto",
        target="hi"
    )

    for index, item in enumerate(subtitles, start=1):
        success = False

        for attempt in range(4):
            try:
                hindi = translator.translate(item["text"])

                if not hindi:
                    raise ValueError("Empty Hindi translation")

                # Hindi script converted into English letters.
                roman_hindi = unidecode(hindi)

                translated.append(roman_hindi.strip())
                success = True
                break

            except Exception as error:
                log(
                    f"Line {index}, attempt {attempt + 1}: {error}"
                )
                time.sleep(4 * (attempt + 1))

        if not success:
            raise RuntimeError(
                f"Hinglish translation failed at line {index}."
            )

        if index % 20 == 0:
            log(f"Translated {index}/{len(subtitles)} lines.")

        time.sleep(0.7)

    return translated


def create_vtt(original, translated):
    lines = ["WEBVTT", ""]

    for index, item in enumerate(original):
        lines.append(str(index + 1))
        lines.append(
            f"{format_time(item['start'])} --> "
            f"{format_time(item['end'])}"
        )
        lines.append(translated[index])
        lines.append("")

    return "\n".join(lines)


def save_subtitle(episode_id, vtt):
    filename = f"subtitles/{episode_id}/hi-Latn.vtt"

    db.storage.from_("anime-media").upload(
        filename,
        vtt.encode("utf-8"),
        file_options={
            "content-type": "text/vtt; charset=utf-8",
            "upsert": "true"
        }
    )

    public_url = db.storage.from_(
        "anime-media"
    ).get_public_url(filename)

    existing = (
        db.table("anime_subtitles")
        .select("id")
        .eq("episode_id", episode_id)
        .eq("language", "hi-Latn")
        .limit(1)
        .execute()
    )

    row = {
        "episode_id": episode_id,
        "language": "hi-Latn",
        "subtitle_url": public_url
    }

    if existing.data:
        (
            db.table("anime_subtitles")
            .update(row)
            .eq("id", existing.data[0]["id"])
            .execute()
        )
    else:
        db.table("anime_subtitles").insert(row).execute()

    log("Hinglish subtitle saved successfully.")


def main():
    video_path = None

    try:
        episode = find_episode()
        log(f"Episode found: {episode['title']}")

        video_path = download_video()
        subtitles = transcribe(video_path)

        translated = make_hinglish(subtitles)
        vtt = create_vtt(subtitles, translated)

        save_subtitle(episode["id"], vtt)

        log("ANIMENOONA HINGLISH SUBTITLE COMPLETE!")

    finally:
        if video_path and Path(video_path).exists():
            Path(video_path).unlink()


if __name__ == "__main__":
    main()

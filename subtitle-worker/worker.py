
import os
import tempfile
import requests
from pathlib import Path

from faster_whisper import WhisperModel
from deep_translator import GoogleTranslator
from supabase import create_client
from unidecode import unidecode


# ==========================================
# ANIMENOONA - AUTOMATIC SUBTITLE WORKER
# ==========================================

SUPABASE_URL = os.environ["SUPABASE_URL"]
SUPABASE_KEY = os.environ["SUPABASE_SERVICE_ROLE_KEY"]

ANIME_TITLE = os.environ["ANIME_TITLE"]
EPISODE = int(os.environ["EPISODE"])

VIDEO_TABLE = "anime_uploads"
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
        lines.append(segment["text"])
        lines.append("")

    return "\n".join(lines)


def download_video(url, destination):
    response = requests.get(
        url,
        stream=True,
        timeout=(30, 300)
    )
    response.raise_for_status()

    with open(destination, "wb") as file:
        for chunk in response.iter_content(
            chunk_size=1024 * 1024
        ):
            if chunk:
                file.write(chunk)


def translate_text(text, language, target):
    if language == "hi-Latn":
        hindi = GoogleTranslator(
            source="auto",
            target="hi"
        ).translate(text)

        return unidecode(hindi or text)

    return GoogleTranslator(
        source="auto",
        target=target
    ).translate(text) or text


def main():

    print("Finding anime episode in Supabase...")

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
            "Anime episode not found in anime_uploads."
        )

    episode_row = result.data[0]

    episode_id = episode_row["id"]
    video_url = episode_row["video_url"]

    if not video_url:
        raise RuntimeError("Video URL is empty.")

    with tempfile.TemporaryDirectory() as temp:

        video_path = str(
            Path(temp) / "anime_episode.mp4"
        )

        print("Downloading anime episode...")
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
                "No speech detected in this episode."
            )

        print("Detected:", info.language)
        print("Segments:", len(original_segments))

        for language, target in LANGUAGES.items():

            print("Creating subtitles:", language)

            translated_segments = []

            for segment in original_segments:

                translated = translate_text(
                    segment["text"],
                    language,
                    target
                )

                translated_segments.append({
                    "start": segment["start"],
                    "end": segment["end"],
                    "text": translated
                })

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

            print("Saved:", language)

    print("All subtitle languages completed!")


if __name__ == "__main__":
    main()

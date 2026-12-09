
import os
import tempfile
import requests
from pathlib import Path
from faster_whisper import WhisperModel
from deep_translator import GoogleTranslator
from supabase import create_client
from unidecode import unidecode

# AnimeNoona subtitle worker

SUPABASE_URL = os.environ["SUPABASE_URL"]
SUPABASE_KEY = os.environ["SUPABASE_SERVICE_ROLE_KEY"]

VIDEO_URL = os.environ["VIDEO_URL"]
ANIME_KEY = os.environ["ANIME_KEY"]
ANIME_TITLE = os.environ["ANIME_TITLE"]
EPISODE = int(os.environ["EPISODE"])

BUCKET = "anime-media"
TABLE = "anime_subtitles"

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
    milliseconds = int(seconds * 1000)
    hours = milliseconds // 3600000
    minutes = (milliseconds % 3600000) // 60000
    seconds = (milliseconds % 60000) // 1000
    millis = milliseconds % 1000
    return f"{hours:02}:{minutes:02}:{seconds:02}.{millis:03}"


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
    response = requests.get(url, stream=True, timeout=(30, 300))
    response.raise_for_status()

    with open(destination, "wb") as file:
        for chunk in response.iter_content(chunk_size=1024 * 1024):
            if chunk:
                file.write(chunk)


def main():
    with tempfile.TemporaryDirectory() as temp:
        video_path = str(Path(temp) / "episode_video")

        print("Downloading episode...")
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
            raise RuntimeError("No speech detected in this video.")

        print(f"Detected language: {info.language}")
        print(f"Segments: {len(original_segments)}")

        for language, target in LANGUAGES.items():
            print(f"Creating subtitles: {language}")

            translated_segments = []

            for segment in original_segments:
                if language == "hi-Latn":
                    hindi_text = GoogleTranslator(
                        source="auto",
                        target="hi"
                    ).translate(segment["text"])
                    translated_text = unidecode(hindi_text)
                else:
                    translated_text = GoogleTranslator(
                        source="auto",
                        target=target
                    ).translate(segment["text"])

                translated_segments.append({
                    "start": segment["start"],
                    "end": segment["end"],
                    "text": translated_text or segment["text"]
                })

            subtitle_content = make_vtt(translated_segments)
            file_path = (
                f"subtitles/{ANIME_KEY}/episode-{EPISODE}/"
                f"{language}.vtt"
            )

            supabase.storage.from_(BUCKET).upload(
                file_path,
                subtitle_content.encode("utf-8"),
                file_options={
                    "content-type": "text/vtt",
                    "upsert": "true"
                }
            )

            public_url = supabase.storage.from_(BUCKET).get_public_url(
                file_path
            )

            record = {
                "anime_key": ANIME_KEY,
                "anime_title": ANIME_TITLE,
                "episode": EPISODE,
                "language": language,
                "subtitle_url": public_url
            }

            supabase.table(TABLE).upsert(
                record,
                on_conflict="anime_key,episode,language"
            ).execute()

            print(f"Saved: {language}")

        print("All subtitle jobs completed.")


if __name__ == "__main__":
    main()

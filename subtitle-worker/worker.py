
def get_episode():
    log("Finding episode in Supabase...")

    episode_number = int(EPISODE.strip())

    # First try exact video URL
    if VIDEO_URL:
        result = (
            supabase.table(VIDEO_TABLE)
            .select("id, title, episode, video_url")
            .eq("video_url", VIDEO_URL)
            .eq("episode", episode_number)
            .limit(1)
            .execute()
        )

        if result.data:
            log("Episode found using video URL.")
            return result.data[0]

    # Fallback: search by title, case-insensitive
    title = ANIME_TITLE.strip()

    result = (
        supabase.table(VIDEO_TABLE)
        .select("id, title, episode, video_url")
        .ilike("title", title)
        .eq("episode", episode_number)
        .limit(1)
        .execute()
    )

    if not result.data:
        raise RuntimeError(
            f"Episode not found. Title={title}, Episode={episode_number}. "
            "Check workflow inputs and video URL."
        )

    log("Episode found using title and episode.")
    return result.data[0]

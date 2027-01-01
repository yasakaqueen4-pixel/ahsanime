import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";

/* AnimeNoona — Supabase app */
const SUPABASE_URL = "https://yvfstkkcetyavpzqytde.supabase.co";
const SUPABASE_KEY = "sb_publishable_NgpGgHlXHz_DdJfsRLA6Ug_InIZwy8D";

const DB_TABLE = "anime_uploads";
const ADMIN_TABLE = "admin_users";
const SUBTITLE_TABLE = "anime_subtitles";
const STORAGE_BUCKET = "anime-media";

const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);
const $ = id => document.getElementById(id);

let currentUser = null;
let isAdmin = false;
let animeRows = [];
let selectedAnime = null;
let selectedEpisode = null;
let selectedSubtitles = [];

const WATCHLIST_KEY = "animenoona_watchlist";
const HISTORY_KEY = "animenoona_history";

const GENRES = [
  "Action", "Adventure", "Comedy", "Drama", "Ecchi",
  "Fantasy", "Horror", "Mahou Shoujo", "Mecha", "Music",
  "Mystery", "Psychological", "Romance", "Sci-Fi",
  "Slice of Life", "Sports", "Supernatural", "Thriller"
];

const SUBTITLE_LANGUAGES = {
  ja: "Japanese Sub",
  en: "English Sub",
  hi: "Hindi Sub",
  "hi-Latn": "Hinglish (Roman)"
};

function esc(value = "") {
  return String(value).replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[char]);
}

function message(element, value, error = false) {
  if (!element) return;
  element.textContent = value;
  element.style.color = error ? "#ff7777" : "#d4a359";
}

function readJSON(key) {
  try {
    return JSON.parse(localStorage.getItem(key) || "[]");
  } catch {
    return [];
  }
}

function getWatchlist() {
  return readJSON(WATCHLIST_KEY);
}

function getHistory() {
  return readJSON(HISTORY_KEY);
}

function makePath(folder, file) {
  const ext = (file.name.split(".").pop() || "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");

  return `${folder}/${Date.now()}-${Math.random()
    .toString(36).slice(2, 9)}${ext ? "." + ext : ""}`;
}

function genresOf(value) {
  return Array.isArray(value)
    ? value
    : String(value || "").split(",").map(x => x.trim()).filter(Boolean);
}

function grouped(rows) {
  const map = new Map();

  for (const row of rows) {
    const key = String(row.title || "").trim().toLowerCase();
    if (!key) continue;

    if (!map.has(key)) {
      map.set(key, {
        title: row.title,
        description: row.description || "",
        genre: row.genre || "",
        language: row.language || "",
        poster_url: row.poster_url || "",
        episodes: []
      });
    }

    const anime = map.get(key);
    if (!anime.poster_url && row.poster_url) anime.poster_url = row.poster_url;
    if (!anime.description && row.description) anime.description = row.description;
    anime.episodes.push(row);
  }

  return [...map.values()].map(anime => {
    anime.episodes.sort((a, b) => Number(a.episode) - Number(b.episode));
    return anime;
  });
}

function publicURL(path) {
  return supabase.storage.from(STORAGE_BUCKET).getPublicUrl(path).data.publicUrl;
}

function setDownload(element, url, filename) {
  if (!element) return;

  if (url) {
    element.href = url;
    element.download = filename;
    element.classList.remove("disabled");
  } else {
    element.href = "#";
    element.removeAttribute("download");
    element.classList.add("disabled");
  }
}

/* AUTH */

function openAuth() {
  $("authModal").hidden = false;
}

function closeAuth() {
  $("authModal").hidden = true;
}

function showLogin() {
  $("loginForm").hidden = false;
  $("signupForm").hidden = true;
  $("resetPasswordForm").hidden = true;
  $("authTitle").textContent = "Sign in";
  message($("accountMessage"), "");
}

function showSignup() {
  $("loginForm").hidden = true;
  $("signupForm").hidden = false;
  $("resetPasswordForm").hidden = true;
  $("authTitle").textContent = "Create account";
  message($("accountMessage"), "");
}

async function checkAdmin(user) {
  if (!user) return false;

  const { data, error } = await supabase
    .from(ADMIN_TABLE)
    .select("user_id,role")
    .eq("user_id", user.id)
    .maybeSingle();

  if (error) {
    console.error("Admin check:", error);
    return false;
  }

  return data?.role === "admin";
}

async function updateAccountUI() {
  $("user").textContent = currentUser ? "Signed in" : "Guest";
  $("userRole").textContent = isAdmin ? "Administrator" : "Viewer";

  $("logoutBtn").hidden = !currentUser;
  $("openLoginBtn").hidden = !!currentUser;
  $("topLoginBtn").hidden = !!currentUser;
  $("adminDashboard").hidden = !isAdmin;

  if (isAdmin) renderAdminEpisodes();
}

async function refreshSession() {
  const { data, error } = await supabase.auth.getSession();
  if (error) console.error(error);

  currentUser = data?.session?.user || null;
  isAdmin = await checkAdmin(currentUser);
  await updateAccountUI();
}

$("loginForm").addEventListener("submit", async event => {
  event.preventDefault();

  message($("accountMessage"), "Signing in...");

  const { data, error } = await supabase.auth.signInWithPassword({
    email: $("email").value.trim(),
    password: $("password").value
  });

  if (error) {
    message($("accountMessage"), error.message, true);
    return;
  }

  currentUser = data.user;
  isAdmin = await checkAdmin(currentUser);

  await updateAccountUI();
  closeAuth();
  await loadAnime();
});

$("signupForm").addEventListener("submit", async event => {
  event.preventDefault();

  const password = $("signupPassword").value;

  if (password.length < 6) {
    message($("accountMessage"), "Password must be at least 6 characters.", true);
    return;
  }

  if (password !== $("confirmPassword").value) {
    message($("accountMessage"), "Passwords do not match.", true);
    return;
  }

  message($("accountMessage"), "Creating account...");

  const { data, error } = await supabase.auth.signUp({
    email: $("signupEmail").value.trim(),
    password
  });

  if (error) {
    message($("accountMessage"), error.message, true);
    return;
  }

  if (data.session) {
    currentUser = data.user;
    isAdmin = await checkAdmin(currentUser);
    await updateAccountUI();
    closeAuth();
  } else {
    message($("accountMessage"), "Account created. Check your email to confirm.");
  }
});

$("forgotPasswordBtn").addEventListener("click", async () => {
  const email = $("email").value.trim();

  if (!email) {
    message($("accountMessage"), "Enter your email first.", true);
    return;
  }

  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: location.origin + location.pathname
  });

  message(
    $("accountMessage"),
    error ? error.message : "Password reset link sent.",
    !!error
  );
});

$("resetPasswordForm").addEventListener("submit", async event => {
  event.preventDefault();

  const password = $("newPassword").value;

  if (password.length < 6) {
    message($("accountMessage"), "Password must be at least 6 characters.", true);
    return;
  }

  const { error } = await supabase.auth.updateUser({ password });

  message(
    $("accountMessage"),
    error ? error.message : "Password updated.",
    !!error
  );

  if (!error) $("newPassword").value = "";
});

$("logoutBtn").addEventListener("click", async () => {
  const { error } = await supabase.auth.signOut();

  if (error) {
    alert(error.message);
    return;
  }

  currentUser = null;
  isAdmin = false;
  await updateAccountUI();
  await loadAnime();
});

$("openLoginBtn").addEventListener("click", () => {
  showLogin();
  openAuth();
});

$("topLoginBtn").addEventListener("click", () => {
  showLogin();
  openAuth();
});

$("closeAuthBtn").addEventListener("click", closeAuth);
$("showLoginTab").addEventListener("click", showLogin);
$("showSignupTab").addEventListener("click", showSignup);

supabase.auth.onAuthStateChange(async event => {
  if (event === "PASSWORD_RECOVERY") {
    openAuth();
    $("loginForm").hidden = true;
    $("signupForm").hidden = true;
    $("resetPasswordForm").hidden = false;
    $("authTitle").textContent = "Set new password";
  }
});

/* ADMIN GENRES */

function setupGenreChoices() {
  $("genreChoices").innerHTML = GENRES.map(genre => `
    <label>
      <input type="checkbox" value="${esc(genre)}">
      ${esc(genre)}
    </label>
  `).join("");
}

function selectedGenres() {
  return [...$("genreChoices").querySelectorAll("input:checked")]
    .map(input => input.value);
}

function chooseGenres(values) {
  const selected = new Set(genresOf(values));

  $("genreChoices").querySelectorAll("input").forEach(input => {
    input.checked = selected.has(input.value);
  });
}

$("genreChoices").addEventListener("change", event => {
  if (event.target.checked && selectedGenres().length > 6) {
    event.target.checked = false;
    message($("uploadMessage"), "Choose up to 6 genres.", true);
  }
});

function resetUploadForm() {
  $("uploadForm").reset();
  $("editId").value = "";
  chooseGenres([]);
  $("uploadHeading").textContent = "Upload anime episode";
  $("uploadButton").textContent = "Upload episode";
  $("cancelEditBtn").hidden = true;
  message($("uploadMessage"), "");
}

$("cancelEditBtn").addEventListener("click", resetUploadForm);

async function adminGuard() {
  if (!currentUser) {
    message($("uploadMessage"), "Please sign in first.", true);
    openAuth();
    return false;
  }

  isAdmin = await checkAdmin(currentUser);

  if (!isAdmin) {
    message($("uploadMessage"), "Admin permission required.", true);
    return false;
  }

  return true;
}

async function uploadAsset(file, folder) {
  if (!file) return null;

  const path = makePath(folder, file);

  const { error } = await supabase.storage
    .from(STORAGE_BUCKET)
    .upload(path, file, {
      cacheControl: "3600",
      upsert: false,
      contentType: file.type || "application/octet-stream"
    });

  if (error) throw new Error(`${folder} upload failed: ${error.message}`);

  return {
    path,
    url: publicURL(path)
  };
}

/* UPLOAD / EDIT EPISODE */

$("uploadForm").addEventListener("submit", async event => {
  event.preventDefault();

  if (!await adminGuard()) return;

  const id = $("editId").value || null;
  const title = $("uploadTitle").value.trim();
  const description = $("uploadDescription").value.trim();
  const genres = selectedGenres();
  const language = $("uploadLanguage").value;
  const episode = Number($("uploadEpisode").value);

  const mainFile = $("uploadVideo").files[0];
  const posterFile = $("uploadPoster").files[0];

  const qualityFiles = {
    "360p": $("quality360").files[0],
    "480p": $("quality480").files[0],
    "720p": $("quality720").files[0],
    "1080p": $("quality1080").files[0]
  };

  const old = animeRows.find(row => String(row.id) === String(id));

  if (
    !title ||
    !Number.isInteger(episode) ||
    episode < 1 ||
    (!id && !mainFile && !Object.values(qualityFiles).some(Boolean))
  ) {
    message($("uploadMessage"), "Enter title, episode and choose at least one video file.", true);
    return;
  }

  if (!genres.length) {
    message($("uploadMessage"), "Choose at least one genre.", true);
    return;
  }

  if (genres.length > 6) {
    message($("uploadMessage"), "Choose up to 6 genres.", true);
    return;
  }

  if (mainFile && !mainFile.type.startsWith("video/")) {
    message($("uploadMessage"), "Choose a valid video file.", true);
    return;
  }

  if (posterFile && !posterFile.type.startsWith("image/")) {
    message($("uploadMessage"), "Choose a valid poster image.", true);
    return;
  }

  $("uploadButton").disabled = true;
  $("uploadProgress").hidden = false;
  $("uploadProgressBar").style.width = "3%";
  message($("uploadProgressText"), "Uploading selected files...");

  const uploaded = [];

  try {
    const qualityURLs = { ...(old?.video_qualities || {}) };

    let videoURL = old?.video_url || null;
    let posterURL = old?.poster_url || null;

    if (mainFile) {
      const file = await uploadAsset(mainFile, "videos");
      uploaded.push(file.path);
      videoURL = file.url;
    }

    if (posterFile) {
      const file = await uploadAsset(posterFile, "posters");
      uploaded.push(file.path);
      posterURL = file.url;
    }

    const qualityKeys = Object.keys(qualityFiles)
      .filter(key => qualityFiles[key]);

    for (let i = 0; i < qualityKeys.length; i++) {
      const key = qualityKeys[i];
      const file = await uploadAsset(qualityFiles[key], `qualities/${key}`);

      uploaded.push(file.path);
      qualityURLs[key] = file.url;

      $("uploadProgressBar").style.width =
        `${Math.round((i + 1) / Math.max(qualityKeys.length, 1) * 75)}%`;
    }

    if (!videoURL && Object.keys(qualityURLs).length) {
      videoURL = qualityURLs[
        Object.keys(qualityURLs).sort((a, b) => parseInt(b) - parseInt(a))[0]
      ];
    }

    const payload = {
      title,
      description,
      episode,
      genre: genres.join(", "),
      language,
      video_url: videoURL,
      poster_url: posterURL,
      video_qualities: qualityURLs
    };

    $("uploadProgressBar").style.width = "88%";
    message($("uploadProgressText"), "Saving episode details...");

    const result = id
      ? await supabase.from(DB_TABLE).update(payload).eq("id", id)
      : await supabase.from(DB_TABLE).insert(payload);

    if (result.error) throw result.error;

    $("uploadProgressBar").style.width = "100%";
    message(
      $("uploadMessage"),
      id ? "Episode updated successfully." : "Episode uploaded successfully."
    );

    resetUploadForm();
    await loadAnime();

  } catch (error) {
    console.error("Upload error:", error);
    message($("uploadMessage"), error.message || "Upload failed.", true);

    if (uploaded.length) {
      await supabase.storage.from(STORAGE_BUCKET).remove(uploaded);
    }

  } finally {
    $("uploadButton").disabled = false;
  }
});

/* LOAD ANIME */

async function loadAnime() {
  $("animeGrid").innerHTML =
    '<div class="empty-state">Loading anime library...</div>';

  const { data, error } = await supabase
    .from(DB_TABLE)
    .select("id,title,description,episode,genre,language,video_url,poster_url,video_qualities,created_at")
    .order("created_at", { ascending: false });

  if (error) {
    console.error("Anime load error:", error);
    $("animeGrid").innerHTML =
      '<div class="empty-state">Could not load anime. Check Supabase permissions and columns.</div>';
    return;
  }

  animeRows = data || [];

  renderAnime();
  renderWatchlist();
  renderHistory();

  if (isAdmin) renderAdminEpisodes();
}

function renderAnime() {
  const search = $("searchInput").value.trim().toLowerCase() ||
    $("librarySearch").value.trim().toLowerCase();

  const genre = $("genreFilter").value;
  const language = $("languageFilter").value;

  const filtered = grouped(animeRows).filter(anime => {
    const matchesSearch =
      !search ||
      anime.title.toLowerCase().includes(search) ||
      anime.description.toLowerCase().includes(search);

    const matchesGenre =
      genre === "all" ||
      genresOf(anime.genre).some(x => x.toLowerCase() === genre.toLowerCase());

    const matchesLanguage =
      language === "all" ||
      anime.episodes.some(ep => ep.language === language);

    return matchesSearch && matchesGenre && matchesLanguage;
  });

  $("animeCount").textContent = `${filtered.length} titles`;

  $("animeGrid").innerHTML = filtered.length
    ? filtered.map((anime, index) => `
      <article class="anime-card" data-index="${index}">
        ${anime.poster_url
          ? `<img class="anime-poster" src="${esc(anime.poster_url)}" alt="${esc(anime.title)}" loading="lazy">`
          : `<div class="poster-placeholder">${esc(anime.title[0] || "A")}</div>`}
        <div class="anime-card-info">
          <h3>${esc(anime.title)}</h3>
          <p>${esc(genresOf(anime.genre).join(" · ") || "Anime")} · ${anime.episodes.length} episode(s)</p>
          <div class="card-actions">
            <button class="btn btn-gold play-anime">Watch</button>
            <button class="btn btn-outline save-anime">Save</button>
          </div>
        </div>
      </article>
    `).join("")
    : '<div class="empty-state">No anime found.</div>';

  [...$("animeGrid").querySelectorAll(".anime-card")].forEach((card, index) => {
    card.querySelector(".play-anime").addEventListener("click", () => {
      playAnime(filtered[index]);
    });

    card.querySelector(".save-anime").addEventListener("click", () => {
      toggleWatchlist(filtered[index].title);
    });
  });
}

/* PLAYER */

function playAnime(anime) {
  if (!anime?.episodes.length) return;

  selectedAnime = anime;

  $("playerTitle").textContent = anime.title;
  $("playerDescription").textContent = anime.description || "";

  $("episodeSelect").innerHTML = anime.episodes.map(ep => `
    <option value="${esc(ep.id)}">Episode ${esc(ep.episode)}</option>
  `).join("");

  playEpisode(anime.episodes[0]);
  $("player").scrollIntoView({ behavior: "smooth" });
}

function qualityMap(episode) {
  const qualities = episode.video_qualities &&
    typeof episode.video_qualities === "object"
    ? episode.video_qualities
    : {};

  return Object.entries(qualities)
    .filter(([, url]) => typeof url === "string" && url);
}

function bestQuality(episode) {
  const qualities = qualityMap(episode)
    .sort((a, b) => parseInt(b[0]) - parseInt(a[0]));

  return qualities[0]?.[1] || episode.video_url;
}

async function playEpisode(episode) {
  if (!episode) return;

  selectedEpisode = episode;

  const video = $("animeVideo");

  video.pause();
  video.removeAttribute("src");
  video.querySelectorAll("track").forEach(track => track.remove());
  video.load();

  const qualities = qualityMap(episode)
    .sort((a, b) => parseInt(a[0]) - parseInt(b[0]));

  $("qualitySelect").innerHTML =
    '<option value="auto">Auto</option>' +
    qualities.map(([label]) =>
      `<option value="${esc(label)}">${esc(label)}</option>`
    ).join("");

  const chosen = bestQuality(episode);

  video.src = chosen || "";
  video.load();

  $("episodeSelect").value = String(episode.id);
  $("playerTitle").textContent = selectedAnime?.title || episode.title;
  $("playerDescription").textContent = episode.description || "";

  setDownload(
    $("downloadVideo"),
    chosen,
    `episode-${episode.episode}.mp4`
  );

  $("qualitySelect").value = "auto";

  await loadSubtitles(episode.id);

  const history = getHistory().filter(
    item => String(item.episode_id) !== String(episode.id)
  );

  history.unshift({
    title: episode.title,
    episode: episode.episode,
    video_url: episode.video_url,
    poster_url: episode.poster_url || "",
    episode_id: episode.id
  });

  localStorage.setItem(HISTORY_KEY, JSON.stringify(history.slice(0, 20)));
  renderHistory();
}

$("animeVideo").addEventListener("loadeddata", () => {
  $("playerMessage").style.display = "none";
});

$("animeVideo").addEventListener("error", () => {
  if (selectedEpisode) {
    message(
      $("playerMessage"),
      "Video could not play. Check URL, codec, format and Storage permissions.",
      true
    );
  }

  $("playerMessage").style.display = "grid";
});

$("episodeSelect").addEventListener("change", () => {
  const episode = selectedAnime?.episodes.find(
    item => String(item.id) === $("episodeSelect").value
  );

  if (episode) playEpisode(episode);
});

$("qualitySelect").addEventListener("change", () => {
  if (!selectedEpisode) return;

  const video = $("animeVideo");
  const wasPlaying = !video.paused;
  const time = video.currentTime;
  const choice = $("qualitySelect").value;

  const url = choice === "auto"
    ? bestQuality(selectedEpisode)
    : qualityMap(selectedEpisode).find(([key]) => key === choice)?.[1]
      || selectedEpisode.video_url;

  if (!url) return;

  video.src = url;
  video.load();

  video.addEventListener("loadedmetadata", function restore() {
    video.currentTime = Math.min(time, video.duration || time);

    if (wasPlaying) video.play().catch(() => {});

    video.removeEventListener("loadedmetadata", restore);
  }, { once: true });

  setDownload(
    $("downloadVideo"),
    url,
    `episode-${selectedEpisode.episode}.mp4`
  );
});

$("speedSelect").addEventListener("change", () => {
  $("animeVideo").playbackRate = Number($("speedSelect").value);
});

/* SUBTITLES */

async function loadSubtitles(episodeId) {
  selectedSubtitles = [];

  $("subtitleSelect").value = "off";
  setDownload($("downloadSubtitle"), null, "subtitle.vtt");

  message($("subtitleStatus"), "Loading subtitles...");

  const { data, error } = await supabase
    .from(SUBTITLE_TABLE)
    .select("id,episode_id,language,subtitle_url")
    .eq("episode_id", episodeId);

  if (error) {
    console.error("Subtitle error:", error);
    message($("subtitleStatus"), "Subtitles unavailable.", true);
    return;
  }

  selectedSubtitles = data || [];

  const video = $("animeVideo");

  for (const subtitle of selectedSubtitles) {
    const track = document.createElement("track");
    track.kind = "subtitles";
    track.label = SUBTITLE_LANGUAGES[subtitle.language] || subtitle.language;
    track.srclang = subtitle.language;
    track.src = subtitle.subtitle_url;
    video.appendChild(track);
  }

  const roman = selectedSubtitles.find(
    item => item.language === "hi-Latn"
  );

  if (roman) {
    setDownload(
      $("downloadSubtitle"),
      roman.subtitle_url,
      `episode-${selectedEpisode?.episode || ""}-hinglish.vtt`
    );
  }

  message(
    $("subtitleStatus"),
    selectedSubtitles.length
      ? "Subtitles available."
      : "No subtitles uploaded for this episode."
  );
}

$("subtitleSelect").addEventListener("change", () => {
  const video = $("animeVideo");
  const language = $("subtitleSelect").value;

  for (const track of video.textTracks) {
    track.mode = "disabled";
  }

  if (language === "off") {
    message($("subtitleStatus"), "Subtitles off");
    return;
  }

  const tracks = [...video.querySelectorAll("track")];
  const chosen = tracks.find(track => track.srclang === language);

  if (!chosen) {
    message($("subtitleStatus"), "This subtitle is not available.", true);
    return;
  }

  const index = tracks.indexOf(chosen);

  if (video.textTracks[index]) {
    video.textTracks[index].mode = "showing";
  }

  const subtitle = selectedSubtitles.find(
    item => item.language === language
  );

  if (subtitle) {
    setDownload(
      $("downloadSubtitle"),
      subtitle.subtitle_url,
      `episode-${selectedEpisode?.episode || ""}-${language}.vtt`
    );
  }

  message($("subtitleStatus"), `${chosen.label} enabled.`);
});

/* CAPTION STYLE AND POSITION */

function applyCaptionSettings() {
  const size = Number($("captionSize").value);
  const color = $("captionColor").value;
  const position = $("captionPosition").value;
  const custom = Number($("captionCustom").value);

  const preview = $("captionPreview");

  preview.style.fontSize = `${size}px`;
  preview.style.color = color;

  const vertical = position === "top" ? "5%"
    : position === "middle" ? "50%"
    : position === "lower" ? "78%"
    : position === "bottom" ? "95%"
    : `${custom}%`;

  preview.style.marginTop =
    position === "top" ? "0"
    : position === "middle" ? "35px"
    : position === "bottom" ? "70px"
    : "12px";

  preview.style.transform =
    position === "middle" ? "translateY(-15px)" : "none";

  preview.style.position = "relative";
  preview.dataset.position = vertical;

  $("customPositionWrap").hidden = position !== "custom";

  const video = $("animeVideo");
  video.style.setProperty("--caption-size", `${size}px`);
  video.style.setProperty("--caption-color", color);

  try {
    for (const track of video.textTracks) {
      for (const cue of track.cues || []) {
        cue.size = 100;
        cue.line = position === "top" ? 1
          : position === "middle" ? 50
          : position === "bottom" ? 95
          : position === "custom" ? custom
          : 78;
        cue.align = "center";
      }
    }
  } catch (error) {
    console.warn("Caption positioning is limited by this browser.", error);
  }
}

["captionSize", "captionColor", "captionPosition", "captionCustom"]
  .forEach(id => $(id).addEventListener("input", applyCaptionSettings));

$("animeVideo").addEventListener("play", applyCaptionSettings);
applyCaptionSettings();

/* WATCHLIST */

function toggleWatchlist(title) {
  let list = getWatchlist();

  list = list.includes(title)
    ? list.filter(item => item !== title)
    : [...list, title];

  localStorage.setItem(WATCHLIST_KEY, JSON.stringify(list));
  renderWatchlist();

  $("watchlistBtn").textContent = list.includes(title)
    ? "Remove from Watchlist"
    : "Add to Watchlist";
}

$("watchlistBtn").addEventListener("click", () => {
  if (selectedAnime) toggleWatchlist(selectedAnime.title);
});

function renderWatchlist() {
  const items = grouped(animeRows).filter(
    anime => getWatchlist().includes(anime.title)
  );

  $("watchlistGrid").innerHTML = items.length
    ? items.map((anime, index) => `
      <article class="anime-card">
        ${anime.poster_url
          ? `<img class="anime-poster" src="${esc(anime.poster_url)}" alt="${esc(anime.title)}">`
          : `<div class="poster-placeholder">${esc(anime.title[0])}</div>`}
        <div class="anime-card-info">
          <h3>${esc(anime.title)}</h3>
          <div class="card-actions">
            <button class="btn btn-gold">Watch</button>
            <button class="btn btn-outline">Remove</button>
          </div>
        </div>
      </article>
    `).join("")
    : '<div class="empty-state">Your watchlist is empty.</div>';

  [...$("watchlistGrid").querySelectorAll(".anime-card")]
    .forEach((card, index) => {
      card.querySelector(".btn-gold").onclick = () => playAnime(items[index]);

      card.querySelector(".btn-outline").onclick = () => {
        toggleWatchlist(items[index].title);
      };
    });
}

/* CONTINUE WATCHING */

function renderHistory() {
  const items = getHistory();

  $("continueGrid").innerHTML = items.length
    ? items.map(item => `
      <article class="anime-card">
        ${item.poster_url
          ? `<img class="anime-poster" src="${esc(item.poster_url)}" alt="${esc(item.title)}">`
          : `<div class="poster-placeholder">${esc((item.title || "A")[0])}</div>`}
        <div class="anime-card-info">
          <h3>${esc(item.title)}</h3>
          <p>Episode ${esc(item.episode)}</p>
          <button class="btn btn-gold">Continue</button>
        </div>
      </article>
    `).join("")
    : '<div class="empty-state">Your watch history will appear here.</div>';

  [...$("continueGrid").querySelectorAll(".anime-card")]
    .forEach((card, index) => {
      card.querySelector("button").onclick = () => {
        const history = items[index];

        const anime = grouped(animeRows).find(
          item => item.title.toLowerCase() === history.title.toLowerCase()
        );

        if (anime) {
          selectedAnime = anime;
          playAnime(anime);

          const episode = anime.episodes.find(
            item => String(item.id) === String(history.episode_id)
          );

          if (episode) playEpisode(episode);
        } else {
          $("playerTitle").textContent = history.title;
          $("animeVideo").src = history.video_url;
          $("animeVideo").load();
        }

        $("player").scrollIntoView({ behavior: "smooth" });
      };
    });
}

/* ADMIN EDIT AND DELETE */

function renderAdminEpisodes() {
  if (!isAdmin) return;

  const rows = [...animeRows].sort((a, b) =>
    String(a.title).localeCompare(String(b.title)) ||
    Number(a.episode) - Number(b.episode)
  );

  $("adminEpisodeList").innerHTML = rows.length
    ? rows.map(row => `
      <div class="admin-episode" data-id="${esc(row.id)}">
        <div>
          <strong>${esc(row.title)}</strong>
          <small>Episode ${esc(row.episode)} · ${esc(row.genre || "")} · ${esc(row.language || "")}</small>
        </div>
        <div class="admin-episode-actions">
          <button class="btn btn-outline edit-episode">Edit</button>
          <button class="btn btn-outline delete-episode">Delete</button>
        </div>
      </div>
    `).join("")
    : '<p class="hint">No episodes uploaded yet.</p>';

  [...$("adminEpisodeList").querySelectorAll(".admin-episode")]
    .forEach((card, index) => {
      const row = rows[index];

      card.querySelector(".edit-episode").onclick = () => editEpisode(row);
      card.querySelector(".delete-episode").onclick = () => deleteEpisode(row);
    });
}

function editEpisode(row) {
  $("editId").value = row.id;
  $("uploadTitle").value = row.title || "";
  $("uploadEpisode").value = row.episode || 1;
  $("uploadDescription").value = row.description || "";
  $("uploadLanguage").value = row.language || "Japanese";

  chooseGenres(row.genre);

  $("uploadHeading").textContent = "Edit episode";
  $("uploadButton").textContent = "Save changes";
  $("cancelEditBtn").hidden = false;

  $("uploadForm").scrollIntoView({ behavior: "smooth" });

  message(
    $("uploadMessage"),
    "Select replacement files only if you want to replace them."
  );
}

async function deleteEpisode(row) {
  if (!await adminGuard()) return;

  if (!confirm(
    `Delete ${row.title} — Episode ${row.episode}? This removes the database record only.`
  )) return;

  const { error } = await supabase
    .from(DB_TABLE)
    .delete()
    .eq("id", row.id);

  if (error) {
    message($("uploadMessage"), error.message, true);
    return;
  }

  message($("uploadMessage"), "Episode record deleted.");
  await loadAnime();
}

/* SEARCH AND NAVIGATION */

$("searchInput").addEventListener("input", renderAnime);

$("librarySearch").addEventListener("input", () => {
  $("searchInput").value = $("librarySearch").value;
  renderAnime();
});

$("genreFilter").addEventListener("change", renderAnime);
$("languageFilter").addEventListener("change", renderAnime);

$("menuToggle").addEventListener("click", () => {
  $("sidebar").classList.toggle("menu-open");
});

document.querySelectorAll(".sidebar-nav a").forEach(link => {
  link.addEventListener("click", () => {
    $("sidebar").classList.remove("menu-open");

    document.querySelectorAll(".sidebar-nav a")
      .forEach(item => item.classList.remove("active"));

    link.classList.add("active");
  });
});

/* START */

async function start() {
  setupGenreChoices();
  await refreshSession();
  await loadAnime();
}

start();

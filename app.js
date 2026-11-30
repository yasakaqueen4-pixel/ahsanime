
/* =========================================================
   ANIMENOONA ♡ — COMPLETE APP.JS
   Premium Anime Website
   Supabase Auth + Anime Library + Player + Episodes
   Watchlist + Continue Watching + Subtitles + Admin Upload
========================================================= */

import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";

/* =========================================================
   1. SUPABASE CONFIGURATION
========================================================= */

const SUPABASE_URL = "https://yvfstkkcetyavpzqytde.supabase.co";
const SUPABASE_KEY = "sb_publishable_NgpGgHlXHz_DdJfsRLA6Ug_InIZwy8D";

const DB_TABLE = "anime_uploads";
const ADMIN_TABLE = "admin_users";
const STORAGE_BUCKET = "anime-media";

const db = createClient(SUPABASE_URL, SUPABASE_KEY);

/* =========================================================
   2. HTML ELEMENTS
========================================================= */

const $ = (id) => document.getElementById(id);

const el = {
  menuBtn: $("menuBtn"),
  mainNav: $("mainNav"),
  user: $("user"),
  logoutBtn: $("logoutBtn"),

  exploreBtn: $("exploreBtn"),
  heroWatchBtn: $("heroWatchBtn"),

  animeGrid: $("animeGrid"),
  animeCount: $("animeCount"),
  searchInput: $("searchInput"),
  genreFilter: $("genreFilter"),

  continueGrid: $("continueGrid"),
  watchlistGrid: $("watchlistGrid"),

  animeVideo: $("animeVideo"),
  playerTitle: $("playerTitle"),
  nowPlayingTitle: $("nowPlayingTitle"),
  playerDescription: $("playerDescription"),
  episodeSelect: $("episodeSelect"),
  subtitleSelect: $("subtitleSelect"),
  subtitleStatus: $("subtitleStatus"),
  playerMessage: $("playerMessage"),

  email: $("email"),
  password: $("password"),
  confirmPassword: $("confirmPassword"),
  newPassword: $("newPassword"),

  loginBtn: $("loginBtn"),
  signupBtn: $("signupBtn"),
  forgotPasswordBtn: $("forgotPasswordBtn"),
  resetPasswordBtn: $("resetPasswordBtn"),

  accountMessage: $("accountMessage"),

  adminDashboard: $("adminDashboard"),

  uploadForm: $("uploadForm"),
  uploadTitle: $("uploadTitle"),
  uploadDescription: $("uploadDescription"),
  uploadEpisode: $("uploadEpisode"),
  uploadVideo: $("uploadVideo"),
  uploadPoster: $("uploadPoster"),
  uploadMessage: $("uploadMessage")
};

/* =========================================================
   3. APP STATE
========================================================= */

function readJSON(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
}

function saveJSON(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (error) {
    console.error("Local storage error:", error);
  }
}

const state = {
  rows: [],
  anime: [],
  user: null,
  isAdmin: false,

  currentAnime: null,
  currentEpisode: null,

  watchlist: readJSON("animenoona_watchlist", []),
  history: readJSON("animenoona_history", []),
  subtitles: readJSON("animenoona_episode_subtitles", []),

  recoveryMode: false,
  authSubscription: null
};

/* =========================================================
   4. GENERAL HELPERS
========================================================= */

function say(element, message, error = false) {
  if (!element) return;

  element.textContent = message;
  element.style.color = error ? "#fb7185" : "#c084fc";
}

function escapeHTML(value = "") {
  return String(value).replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[char]);
}

function scrollToSection(id) {
  $(id)?.scrollIntoView({
    behavior: "smooth",
    block: "start"
  });
}

function slug(value = "") {
  return String(value)
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

function normalizeTitle(value = "") {
  return String(value).toLowerCase().trim().replace(/\s+/g, " ");
}

function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function setButtonLoading(button, loading, message = "Please wait...") {
  if (!button) return;

  if (loading) {
    button.dataset.originalText = button.textContent;
    button.textContent = message;
    button.disabled = true;
  } else {
    button.textContent =
      button.dataset.originalText || button.textContent;

    button.disabled = false;
    delete button.dataset.originalText;
  }
}

function getSelectedGenres() {
  return [...document.querySelectorAll(
    'input[name="uploadGenre"]:checked'
  )].map((input) => input.value);
}

function splitGenres(value = "") {
  return String(value)
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

/* =========================================================
   5. LANGUAGE HELPERS
========================================================= */

function languageCode(language = "") {
  const value = String(language).toLowerCase().trim();

  if (value.includes("hinglish") || value.includes("roman")) {
    return "hi-Latn";
  }

  if (value.includes("devanagari") || value === "hindi") {
    return "hi";
  }

  if (value.includes("japanese")) return "ja";
  if (value.includes("english")) return "en";

  return "en";
}

function languageLabel(language = "") {
  const code = languageCode(language);

  const labels = {
    "hi-Latn": "🇮🇳 Hindi (Hinglish)",
    "hi": "🇮🇳 Hindi (देवनागरी)",
    "en": "🇬🇧 English",
    "ja": "🇯🇵 Japanese"
  };

  return labels[code] || language;
}

function sameLanguage(a, b) {
  return languageCode(a) === languageCode(b);
}

/* =========================================================
   6. ANIME DATA
========================================================= */

function normalizeRow(row) {
  return {
    id: row.id,
    title: row.title || "Untitled Anime",
    description: row.description || "",
    episode: Number(row.episode || 1),
    genre: row.genre || "Anime",
    language: row.language || "Original",
    video_url: row.video_url || "",
    poster_url: row.poster_url || "",
    created_at: row.created_at || ""
  };
}

function groupAnime(rows) {
  const groups = new Map();

  rows.forEach((row) => {
    const key = normalizeTitle(row.title);

    if (!groups.has(key)) {
      groups.set(key, {
        key: slug(row.title),
        title: row.title,
        description: row.description,
        genre: row.genre,
        poster_url: row.poster_url,
        episodes: []
      });
    }

    const group = groups.get(key);

    group.episodes.push(row);

    if (!group.poster_url && row.poster_url) {
      group.poster_url = row.poster_url;
    }

    if (!group.description && row.description) {
      group.description = row.description;
    }

    if (!group.genre && row.genre) {
      group.genre = row.genre;
    }
  });

  return [...groups.values()]
    .map((anime) => {
      anime.episodes.sort(
        (a, b) => a.episode - b.episode
      );

      return anime;
    })
    .sort((a, b) => a.title.localeCompare(b.title));
}

/* =========================================================
   7. AUTHENTICATION + ADMIN
========================================================= */

function updateAuthUI() {
  const loggedIn = Boolean(state.user);

  if (el.user) {
    el.user.textContent = loggedIn
      ? state.user.email
      : "Guest";
  }

  if (el.logoutBtn) {
    el.logoutBtn.hidden = !loggedIn;
  }

  if (el.adminDashboard) {
    el.adminDashboard.hidden = !state.isAdmin;
  }
}

async function checkAdmin(user) {
  state.isAdmin = false;

  if (!user) {
    updateAuthUI();
    return;
  }

  try {
    const { data, error } = await db
      .from(ADMIN_TABLE)
      .select("role")
      .eq("user_id", user.id)
      .maybeSingle();

    if (error) throw error;

    state.isAdmin =
      String(data?.role || "").toLowerCase() === "admin";

  } catch (error) {
    console.error("Admin verification error:", error);

    state.isAdmin = false;

    say(
      el.accountMessage,
      "Admin verification failed. Check admin_users permissions.",
      true
    );
  }

  updateAuthUI();
}

async function refreshUser(user) {
  state.user = user || null;

  await checkAdmin(state.user);
}

/* =========================================================
   8. LOGIN + SIGNUP
========================================================= */

async function account(mode) {
  const email = el.email?.value.trim() || "";
  const password = el.password?.value || "";

  if (!email || !password) {
    say(el.accountMessage, "Enter email and password.", true);
    return;
  }

  if (!isValidEmail(email)) {
    say(el.accountMessage, "Enter a valid email address.", true);
    return;
  }

  if (password.length < 6) {
    say(
      el.accountMessage,
      "Password must contain at least 6 characters.",
      true
    );
    return;
  }

  const button =
    mode === "login" ? el.loginBtn : el.signupBtn;

  setButtonLoading(button, true);

  try {
    let result;

    if (mode === "signup") {
      result = await db.auth.signUp({
        email,
        password
      });
    } else {
      result = await db.auth.signInWithPassword({
        email,
        password
      });
    }

    if (result.error) throw result.error;

    if (mode === "signup" && !result.data.session) {
      say(
        el.accountMessage,
        "Account created! Check your email to confirm your account."
      );
    } else {
      await refreshUser(result.data.user);

      say(
        el.accountMessage,
        mode === "login"
          ? "Login successful! Welcome to AnimeNoona."
          : "Account created successfully!"
      );

      if (el.password) el.password.value = "";
    }

  } catch (error) {
    console.error("Account error:", error);

    say(
      el.accountMessage,
      error.message || "Account operation failed.",
      true
    );
  } finally {
    setButtonLoading(button, false);
  }
}

/* =========================================================
   9. LOGOUT
========================================================= */

async function logout() {
  try {
    const { error } = await db.auth.signOut();

    if (error) throw error;

    state.user = null;
    state.isAdmin = false;

    updateAuthUI();

    say(el.accountMessage, "You have been logged out.");

  } catch (error) {
    console.error("Logout error:", error);

    say(
      el.accountMessage,
      error.message || "Logout failed.",
      true
    );
  }
}

/* =========================================================
   10. PASSWORD RESET
========================================================= */

async function sendPasswordReset() {
  const email = el.email?.value.trim() || "";

  if (!isValidEmail(email)) {
    say(
      el.accountMessage,
      "Enter your valid email address first.",
      true
    );
    return;
  }

  setButtonLoading(
    el.forgotPasswordBtn,
    true,
    "Sending..."
  );

  try {
    const redirectTo =
      window.location.origin + window.location.pathname;

    const { error } = await db.auth.resetPasswordForEmail(
      email,
      { redirectTo }
    );

    if (error) throw error;

    say(
      el.accountMessage,
      "Password reset link sent! Check your email."
    );

  } catch (error) {
    say(
      el.accountMessage,
      error.message || "Could not send reset email.",
      true
    );
  } finally {
    setButtonLoading(el.forgotPasswordBtn, false);
  }
}

async function updatePassword() {
  const password = el.newPassword?.value || "";
  const confirm = el.confirmPassword?.value || "";

  if (password.length < 6) {
    say(
      el.accountMessage,
      "New password must be at least 6 characters.",
      true
    );
    return;
  }

  if (password !== confirm) {
    say(
      el.accountMessage,
      "Passwords do not match.",
      true
    );
    return;
  }

  setButtonLoading(
    el.resetPasswordBtn,
    true,
    "Updating..."
  );

  try {
    const { error } = await db.auth.updateUser({
      password
    });

    if (error) throw error;

    say(
      el.accountMessage,
      "Password updated successfully!"
    );

    if (el.newPassword) el.newPassword.value = "";
    if (el.confirmPassword) el.confirmPassword.value = "";

    state.recoveryMode = false;

  } catch (error) {
    say(
      el.accountMessage,
      error.message || "Password update failed.",
      true
    );
  } finally {
    setButtonLoading(el.resetPasswordBtn, false);
  }
}

/* =========================================================
   11. LOAD ANIME FROM SUPABASE
========================================================= */

async function loadAnime() {
  if (el.animeGrid) {
    el.animeGrid.innerHTML =
      '<p class="empty-state">Loading anime collection...</p>';
  }

  try {
    const { data, error } = await db
      .from(DB_TABLE)
      .select("*")
      .order("created_at", { ascending: false });

    if (error) throw error;

    state.rows = (data || []).map(normalizeRow);
    state.anime = groupAnime(state.rows);

    renderAnime();
    renderContinue();
    renderWatchlist();

    say(
      el.animeCount,
      `${state.anime.length} Anime`
    );

  } catch (error) {
    console.error("Anime loading error:", error);

    if (el.animeGrid) {
      el.animeGrid.innerHTML =
        '<p class="empty-state">Could not load anime. Check Supabase connection and table permissions.</p>';
    }

    say(
      el.animeCount,
      error.message || "Anime loading failed.",
      true
    );
  }
}

/* =========================================================
   12. SEARCH + GENRE FILTER
========================================================= */

function getFilteredAnime() {
  const search =
    el.searchInput?.value.toLowerCase().trim() || "";

  const selectedGenre =
    el.genreFilter?.value || "all";

  return state.anime.filter((anime) => {
    const searchText = [
      anime.title,
      anime.description,
      anime.genre
    ].join(" ").toLowerCase();

    const searchMatch =
      !search || searchText.includes(search);

    const genres = splitGenres(anime.genre);

    const genreMatch =
      selectedGenre.toLowerCase() === "all" ||
      genres.some(
        (genre) =>
          genre.toLowerCase() === selectedGenre.toLowerCase()
      );

    return searchMatch && genreMatch;
  });
}

/* =========================================================
   13. ANIME CARDS
========================================================= */

function animeCard(anime) {
  const saved = state.watchlist.includes(anime.key);

  const poster = anime.poster_url
    ? `
      <img
        src="${escapeHTML(anime.poster_url)}"
        alt="${escapeHTML(anime.title)} poster"
        loading="lazy"
      >
    `
    : `
      <div class="poster-placeholder">
        ♡ ${escapeHTML(anime.title)}
      </div>
    `;

  return `
    <article class="anime-card">

      <div class="anime-poster">
        ${poster}
      </div>

      <div class="anime-card-content">

        <h3>${escapeHTML(anime.title)}</h3>

        <div class="anime-tags">
          ${splitGenres(anime.genre)
            .map((genre) => `<span>${escapeHTML(genre)}</span>`)
            .join("")}

          <span>${anime.episodes.length} Episodes</span>
        </div>

        <p>
          ${escapeHTML(anime.description)}
        </p>

        <div class="anime-card-actions">

          <button
            type="button"
            data-action="watch"
            data-key="${escapeHTML(anime.key)}"
          >
            ▶ Watch Now
          </button>

          <button
            type="button"
            data-action="save"
            data-key="${escapeHTML(anime.key)}"
          >
            ${saved ? "♥ Saved" : "♡ Watchlist"}
          </button>

        </div>

      </div>
    </article>
  `;
}

function renderAnime() {
  if (!el.animeGrid) return;

  const list = getFilteredAnime();

  if (el.animeCount) {
    el.animeCount.textContent =
      `${list.length} Anime`;
  }

  el.animeGrid.innerHTML = list.length
    ? list.map(animeCard).join("")
    : '<p class="empty-state">No anime found. Try another search or genre.</p>';
}

function findAnime(key) {
  return state.anime.find(
    (anime) => anime.key === key
  );
}

/* =========================================================
   14. WATCHLIST
========================================================= */

function toggleWatchlist(key) {
  if (state.watchlist.includes(key)) {
    state.watchlist = state.watchlist.filter(
      (item) => item !== key
    );
  } else {
    state.watchlist.push(key);
  }

  saveJSON(
    "animenoona_watchlist",
    state.watchlist
  );

  renderAnime();
  renderWatchlist();
}

function renderWatchlist() {
  if (!el.watchlistGrid) return;

  const list = state.watchlist
    .map(findAnime)
    .filter(Boolean);

  el.watchlistGrid.innerHTML = list.length
    ? list.map(animeCard).join("")
    : '<p class="empty-state">Your watchlist is empty. Save your favourite anime here.</p>';
}

/* =========================================================
   15. CONTINUE WATCHING
========================================================= */

function saveHistory(anime, episode) {
  const item = {
    key: anime.key,
    title: anime.title,
    episode: episode.episode,
    updated: Date.now()
  };

  state.history = state.history.filter(
    (entry) => entry.key !== anime.key
  );

  state.history.unshift(item);
  state.history = state.history.slice(0, 20);

  saveJSON(
    "animenoona_history",
    state.history
  );
}

function renderContinue() {
  if (!el.continueGrid) return;

  const list = state.history
    .map((entry) => {
      const anime = findAnime(entry.key);

      if (!anime) return null;

      return {
        ...anime,
        lastEpisode: entry.episode
      };
    })
    .filter(Boolean);

  if (!list.length) {
    el.continueGrid.innerHTML =
      '<p class="empty-state">Your watching history will appear here.</p>';
    return;
  }

  el.continueGrid.innerHTML = list.map((anime) => `
    <article class="anime-card">

      <div class="anime-poster">
        ${anime.poster_url
          ? `<img src="${escapeHTML(anime.poster_url)}" alt="${escapeHTML(anime.title)}" loading="lazy">`
          : ""}
      </div>

      <div class="anime-card-content">

        <h3>${escapeHTML(anime.title)}</h3>

        <p>Continue Episode ${anime.lastEpisode}</p>

        <div class="anime-card-actions">
          <button
            type="button"
            data-action="continue"
            data-key="${escapeHTML(anime.key)}"
            data-episode="${anime.lastEpisode}"
          >
            ▶ Continue Watching
          </button>
        </div>

      </div>
    </article>
  `).join("");
}

/* =========================================================
   16. ANIME PLAYER + EPISODES
========================================================= */

function watchAnime(key, episodeNumber = null) {
  const anime = findAnime(key);

  if (!anime) return;

  state.currentAnime = anime;

  if (el.playerTitle) {
    el.playerTitle.textContent = anime.title;
  }

  if (el.playerDescription) {
    el.playerDescription.textContent =
      anime.description || "Enjoy your anime.";
  }

  if (!anime.episodes.length) {
    say(
      el.playerMessage,
      "No episodes available for this anime yet.",
      true
    );

    scrollToSection("player");
    return;
  }

  if (el.episodeSelect) {
    el.episodeSelect.innerHTML =
      anime.episodes.map((episode, index) => `
        <option value="${index}">
          Episode ${episode.episode}
        </option>
      `).join("");
  }

  let index = 0;

  if (episodeNumber !== null) {
    const found = anime.episodes.findIndex(
      (episode) =>
        Number(episode.episode) === Number(episodeNumber)
    );

    if (found >= 0) index = found;
  }

  if (el.episodeSelect) {
    el.episodeSelect.value = String(index);
  }

  playEpisode(index);
  scrollToSection("player");
}

function clearVideoTracks() {
  if (!el.animeVideo) return;

  el.animeVideo.querySelectorAll("track").forEach(
    (track) => track.remove()
  );

  try {
    for (const track of el.animeVideo.textTracks) {
      track.mode = "disabled";
    }
  } catch (error) {
    console.warn("Subtitle cleanup error:", error);
  }
}

function playEpisode(index) {
  const anime = state.currentAnime;

  if (!anime) return;

  const episode = anime.episodes[Number(index)];

  if (!episode) return;

  if (!episode.video_url) {
    say(
      el.playerMessage,
      "Video URL is missing for this episode.",
      true
    );
    return;
  }

  state.currentEpisode = episode;

  clearVideoTracks();

  if (el.animeVideo) {
    el.animeVideo.pause();
    el.animeVideo.src = episode.video_url;
    el.animeVideo.load();
  }

  if (el.nowPlayingTitle) {
    el.nowPlayingTitle.textContent =
      `Episode ${episode.episode}`;
  }

  if (el.playerTitle) {
    el.playerTitle.textContent =
      `${anime.title} — Episode ${episode.episode}`;
  }

  saveHistory(anime, episode);

  loadSubtitleOptions();

  say(
    el.playerMessage,
    "Episode loaded. Press play to start watching."
  );

  renderContinue();
}

/* =========================================================
   17. SUBTITLE SYSTEM
========================================================= */

function getEpisodeSubtitles(anime, episode) {
  if (!anime || !episode) return [];

  return state.subtitles.filter((item) =>
    item.animeKey === anime.key &&
    Number(item.episode) === Number(episode.episode)
  );
}

function loadSubtitleOptions() {
  if (!el.subtitleSelect) return;

  const subtitles = getEpisodeSubtitles(
    state.currentAnime,
    state.currentEpisode
  );

  el.subtitleSelect.innerHTML = `
    <option value="off">Subtitles Off</option>

    ${subtitles.map((item) => `
      <option value="${escapeHTML(languageCode(item.language))}">
        ${escapeHTML(languageLabel(item.language))}
      </option>
    `).join("")}
  `;

  if (el.subtitleStatus) {
    el.subtitleStatus.textContent = subtitles.length
      ? "Available: " +
        subtitles.map((item) => languageLabel(item.language)).join(", ")
      : "No subtitles uploaded for this episode.";
  }
}

function applySubtitle() {
  if (!el.animeVideo || !el.subtitleSelect) return;

  const selected = el.subtitleSelect.value;

  clearVideoTracks();

  if (selected === "off") {
    say(el.subtitleStatus, "Subtitles turned off.");
    return;
  }

  const subtitles = getEpisodeSubtitles(
    state.currentAnime,
    state.currentEpisode
  );

  const subtitle = subtitles.find(
    (item) => languageCode(item.language) === selected
  );

  if (!subtitle?.url) {
    say(
      el.subtitleStatus,
      "Subtitle file is not available.",
      true
    );
    return;
  }

  const track = document.createElement("track");

  track.kind = "subtitles";
  track.label = languageLabel(subtitle.language);
  track.srclang = languageCode(subtitle.language);
  track.src = subtitle.url;
  track.default = true;

  track.addEventListener("load", () => {
    if (track.track) {
      track.track.mode = "showing";
    }
  });

  el.animeVideo.appendChild(track);

  if (track.track) {
    track.track.mode = "showing";
  }

  say(
    el.subtitleStatus,
    `${languageLabel(subtitle.language)} selected.`
  );
}

/* =========================================================
   18. SUPABASE STORAGE UPLOAD
========================================================= */

async function uploadToStorage(file, folder) {
  if (!file) return null;

  const extension =
    file.name.split(".").pop().toLowerCase();

  const uniqueId =
    typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2)}`;

  const safeName = `${uniqueId}.${extension}`;
  const path = `${folder}/${safeName}`;

  const { error } = await db.storage
    .from(STORAGE_BUCKET)
    .upload(path, file, {
      cacheControl: "3600",
      upsert: false,
      contentType: file.type || undefined
    });

  if (error) throw error;

  const { data } = db.storage
    .from(STORAGE_BUCKET)
    .getPublicUrl(path);

  return {
    url: data.publicUrl,
    path
  };
}

/* =========================================================
   19. ADMIN ANIME UPLOAD
========================================================= */

async function uploadAnime(event) {
  event.preventDefault();

  if (!state.user || !state.isAdmin) {
    say(
      el.uploadMessage,
      "Admin access required.",
      true
    );
    return;
  }

  const title = el.uploadTitle?.value.trim() || "";
  const description =
    el.uploadDescription?.value.trim() || "";

  const genres = getSelectedGenres();
  const genre = genres.join(", ");

  const episode = Number(
    el.uploadEpisode?.value || 1
  );

  const videoFile = el.uploadVideo?.files?.[0];
  const posterFile = el.uploadPoster?.files?.[0];

  if (!title || !videoFile) {
    say(
      el.uploadMessage,
      "Anime title and video file are required.",
      true
    );
    return;
  }

  if (genres.length < 1 || genres.length > 6) {
    say(
      el.uploadMessage,
      "Select at least 1 and no more than 6 genres.",
      true
    );
    return;
  }

  if (!Number.isInteger(episode) || episode < 1) {
    say(
      el.uploadMessage,
      "Enter a valid episode number.",
      true
    );
    return;
  }

  const allowedVideoTypes = [
    "video/mp4",
    "video/webm",
    "video/quicktime"
  ];

  if (!allowedVideoTypes.includes(videoFile.type)) {
    say(
      el.uploadMessage,
      "Use MP4, WebM or MOV video files.",
      true
    );
    return;
  }

  if (videoFile.size > 50 * 1024 * 1024) {
    say(
      el.uploadMessage,
      "Video must be smaller than 50 MB.",
      true
    );
    return;
  }

  if (posterFile) {
    if (!posterFile.type.startsWith("image/")) {
      say(
        el.uploadMessage,
        "Select a valid poster image.",
        true
      );
      return;
    }

    if (posterFile.size > 5 * 1024 * 1024) {
      say(
        el.uploadMessage,
        "Poster must be smaller than 5 MB.",
        true
      );
      return;
    }
  }

  setButtonLoading(
    el.uploadForm?.querySelector('[type="submit"]'),
    true,
    "Uploading..."
  );

  let videoPath = null;
  let posterPath = null;

  try {
    say(el.uploadMessage, "Uploading video to Supabase...");

    const video = await uploadToStorage(
      videoFile,
      "videos"
    );

    videoPath = video.path;

    let posterUrl = null;

    if (posterFile) {
      say(el.uploadMessage, "Uploading anime poster...");

      const poster = await uploadToStorage(
        posterFile,
        "posters"
      );

      posterPath = poster.path;
      posterUrl = poster.url;
    }

    say(el.uploadMessage, "Saving anime details...");

    const { error } = await db
      .from(DB_TABLE)
      .insert({
        title,
        description,
        episode,
        genre,
        language: "Original",
        video_url: video.url,
        poster_url: posterUrl
      });

    if (error) throw error;

    say(
      el.uploadMessage,
      "Anime episode uploaded successfully!"
    );

    el.uploadForm?.reset();

    await loadAnime();

  } catch (error) {
    console.error("Anime upload error:", error);

    const paths = [
      videoPath,
      posterPath
    ].filter(Boolean);

    if (paths.length) {
      await db.storage
        .from(STORAGE_BUCKET)
        .remove(paths);
    }

    say(
      el.uploadMessage,
      error.message || "Anime upload failed.",
      true
    );

  } finally {
    setButtonLoading(
      el.uploadForm?.querySelector('[type="submit"]'),
      false
    );
  }
}

/* =========================================================
   20. ADMIN SUBTITLE UPLOAD PANEL
   Added automatically inside Admin Dashboard.
========================================================= */

function createSubtitleAdminPanel() {
  if (!el.adminDashboard) return;

  if ($("subtitleAdminPanel")) return;

  const panel = document.createElement("div");

  panel.id = "subtitleAdminPanel";
  panel.className = "content-panel";

  panel.style.marginTop = "25px";

  panel.innerHTML = `
    <h3 class="subsection-title">
      Subtitle Upload
    </h3>

    <div class="form-field">
      <label for="subtitleAnime">Select Anime</label>
      <select id="subtitleAnime">
        <option value="">Select Anime</option>
      </select>
    </div>

    <div class="form-field">
      <label for="subtitleEpisode">Select Episode</label>
      <select id="subtitleEpisode">
        <option value="">Select Episode</option>
      </select>
    </div>

    <div class="form-field">
      <label for="subtitleLanguage">Subtitle Language</label>
      <select id="subtitleLanguage">
        <option value="Japanese">Japanese</option>
        <option value="English">English</option>
        <option value="Hindi">Hindi (देवनागरी)</option>
        <option value="Hinglish">Hindi (Hinglish)</option>
      </select>
    </div>

    <div class="form-field">
      <label for="subtitleFile">WebVTT Subtitle File</label>
      <input
        type="file"
        id="subtitleFile"
        accept=".vtt,text/vtt"
      >
    </div>

    <button
      type="button"
      id="subtitleUploadButton"
      class="upload-submit"
    >
      Upload Subtitle
    </button>

    <p id="subtitleUploadMessage"></p>

    <small>
      Upload valid .vtt subtitle files for the selected episode.
    </small>
  `;

  el.adminDashboard.appendChild(panel);

  $("subtitleAnime")?.addEventListener(
    "change",
    populateSubtitleEpisodes
  );

  $("subtitleUploadButton")?.addEventListener(
    "click",
    uploadSubtitle
  );

  populateSubtitleAnime();
}

function populateSubtitleAnime() {
  const select = $("subtitleAnime");

  if (!select) return;

  const previous = select.value;

  select.innerHTML = `
    <option value="">Select Anime</option>

    ${state.anime.map((anime) => `
      <option value="${escapeHTML(anime.key)}">
        ${escapeHTML(anime.title)}
      </option>
    `).join("")}
  `;

  if (state.anime.some((anime) => anime.key === previous)) {
    select.value = previous;
  }

  populateSubtitleEpisodes();
}

function populateSubtitleEpisodes() {
  const anime = findAnime($("subtitleAnime")?.value || "");
  const select = $("subtitleEpisode");

  if (!select) return;

  if (!anime) {
    select.innerHTML =
      '<option value="">Select Episode</option>';
    return;
  }

  select.innerHTML = anime.episodes.map((episode) => `
    <option value="${episode.episode}">
      Episode ${episode.episode}
    </option>
  `).join("");
}

async function uploadSubtitle() {
  const message = $("subtitleUploadMessage");
  const button = $("subtitleUploadButton");

  if (!state.user || !state.isAdmin) {
    say(message, "Admin access required.", true);
    return;
  }

  const anime = findAnime(
    $("subtitleAnime")?.value || ""
  );

  const episode = Number(
    $("subtitleEpisode")?.value
  );

  const language =
    $("subtitleLanguage")?.value || "";

  const file =
    $("subtitleFile")?.files?.[0];

  if (!anime || !episode || !language || !file) {
    say(
      message,
      "Select anime, episode, language and subtitle file.",
      true
    );
    return;
  }

  if (!file.name.toLowerCase().endsWith(".vtt")) {
    say(
      message,
      "Only .vtt subtitle files are supported.",
      true
    );
    return;
  }

  if (file.size > 5 * 1024 * 1024) {
    say(
      message,
      "Subtitle file must be smaller than 5 MB.",
      true
    );
    return;
  }

  setButtonLoading(button, true, "Uploading...");

  try {
    const fileText = await file.text();
    const cleanText = fileText
      .replace(/^\uFEFF/, "")
      .trimStart();

    if (!cleanText.startsWith("WEBVTT")) {
      throw new Error(
        "Invalid subtitle file. It must start with WEBVTT."
      );
    }

    const uploaded = await uploadToStorage(
      file,
      "subtitles"
    );

    const record = {
      animeKey: anime.key,
      animeTitle: anime.title,
      episode,
      language,
      url: uploaded.url,
      createdAt: Date.now()
    };

    state.subtitles = state.subtitles.filter(
      (item) => !(
        item.animeKey === anime.key &&
        Number(item.episode) === episode &&
        sameLanguage(item.language, language)
      )
    );

    state.subtitles.push(record);

    saveJSON(
      "animenoona_episode_subtitles",
      state.subtitles
    );

    say(
      message,
      `${languageLabel(language)} subtitle uploaded successfully!`
    );

    $("subtitleFile").value = "";

    if (
      state.currentAnime?.key === anime.key &&
      Number(state.currentEpisode?.episode) === episode
    ) {
      loadSubtitleOptions();
    }

  } catch (error) {
    console.error("Subtitle upload error:", error);

    say(
      message,
      error.message || "Subtitle upload failed.",
      true
    );
  } finally {
    setButtonLoading(button, false);
  }
}

/* =========================================================
   21. GENRE BUTTONS
========================================================= */

document.querySelectorAll("[data-genre]").forEach((button) => {
  button.addEventListener("click", () => {
    const genre = button.dataset.genre;

    if (el.genreFilter) {
      el.genreFilter.value = genre;
    }

    renderAnime();
    scrollToSection("library");
  });
});

/* =========================================================
   22. ANIME CARD BUTTONS
========================================================= */

document.addEventListener("click", (event) => {
  const button = event.target.closest("[data-action]");

  if (!button) return;

  const action = button.dataset.action;
  const key = button.dataset.key;

  if (action === "watch") {
    watchAnime(key);
  }

  if (action === "save") {
    toggleWatchlist(key);
  }

  if (action === "continue") {
    watchAnime(key, button.dataset.episode);
  }
});

/* =========================================================
   23. EVENT LISTENERS
========================================================= */

// Account
el.loginBtn?.addEventListener(
  "click",
  () => account("login")
);

el.signupBtn?.addEventListener(
  "click",
  () => account("signup")
);

el.logoutBtn?.addEventListener(
  "click",
  logout
);

el.forgotPasswordBtn?.addEventListener(
  "click",
  sendPasswordReset
);

el.resetPasswordBtn?.addEventListener(
  "click",
  updatePassword
);

el.password?.addEventListener("keydown", (event) => {
  if (event.key === "Enter") {
    account("login");
  }
});

// Search
el.searchInput?.addEventListener(
  "input",
  renderAnime
);

el.genreFilter?.addEventListener(
  "change",
  renderAnime
);

// Player
el.episodeSelect?.addEventListener(
  "change",
  () => playEpisode(el.episodeSelect.value)
);

el.subtitleSelect?.addEventListener(
  "change",
  applySubtitle
);

// Anime upload
el.uploadForm?.addEventListener(
  "submit",
  uploadAnime
);

// Hero buttons
el.exploreBtn?.addEventListener(
  "click",
  () => scrollToSection("library")
);

el.heroWatchBtn?.addEventListener("click", () => {
  if (state.anime.length) {
    watchAnime(state.anime[0].key);
  } else {
    scrollToSection("library");
  }
});

// Mobile navigation
el.menuBtn?.addEventListener("click", () => {
  el.mainNav?.classList.toggle("open");
});

el.mainNav?.querySelectorAll("a").forEach((link) => {
  link.addEventListener("click", () => {
    el.mainNav?.classList.remove("open");
  });
});

/* =========================================================
   24. AUTH INITIALIZATION
========================================================= */

function detectRecoveryMode() {
  const hashParams = new URLSearchParams(
    window.location.hash.replace(/^#/, "")
  );

  return hashParams.get("type") === "recovery";
}

async function initAuth() {
  state.recoveryMode = detectRecoveryMode();

  const { data, error } = await db.auth.getSession();

  if (error) {
    console.error("Session error:", error);
  }

  await refreshUser(data?.session?.user || null);

  const { data: authData } = db.auth.onAuthStateChange(
    (event, session) => {
      if (event === "PASSWORD_RECOVERY") {
        state.recoveryMode = true;
        return;
      }

      if (
        event === "SIGNED_IN" ||
        event === "SIGNED_OUT" ||
        event === "USER_UPDATED"
      ) {
        setTimeout(() => {
          void refreshUser(session?.user || null);
        }, 0);
      }
    }
  );

  state.authSubscription =
    authData?.subscription || null;
}

/* =========================================================
   25. APP INITIALIZATION
========================================================= */

async function init() {
  console.log("AnimeNoona ♡ initializing...");

  renderWatchlist();
  renderContinue();

  try {
    await initAuth();

    createSubtitleAdminPanel();

    await loadAnime();

    populateSubtitleAnime();
    updateAuthUI();

    console.log("AnimeNoona ♡ ready!");

  } catch (error) {
    console.error("App initialization error:", error);

    say(
      el.accountMessage,
      "Website initialization failed. Check your Supabase setup.",
      true
    );
  }
}

init();

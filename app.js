
/* =========================================================
   ANIMENOONA — COMPLETE APP.JS
   Supabase Authentication
   Anime Library + Search + Filters
   Watchlist + Continue Watching
   Video Player + Episodes + Subtitles
   Admin Dashboard + Video/Poster Upload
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
   2. DOM ELEMENTS
========================================================= */

const $ = (id) => document.getElementById(id);

const el = {
  menuBtn: $("menuBtn"),
  mainNav: $("mainNav"),
  logoutBtn: $("logoutBtn"),
  user: $("user"),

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
  recoveryMode: false
};

/* =========================================================
   4. GENERAL HELPERS
========================================================= */

function say(element, message, error = false) {
  if (!element) return;

  element.textContent = message;
  element.style.color = error ? "#fb7185" : "#a78bfa";
}

function escapeHTML(value = "") {
  return String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[character]);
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

function getAnimeKey(title) {
  return slug(title);
}

function setButtonLoading(button, loading, text = "Please wait...") {
  if (!button) return;

  if (loading) {
    button.dataset.originalText = button.textContent;
    button.textContent = text;
    button.disabled = true;
  } else {
    button.textContent = button.dataset.originalText || button.textContent;
    button.disabled = false;
    delete button.dataset.originalText;
  }
}

function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

/* =========================================================
   5. LANGUAGE SYSTEM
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
    "hi-Latn": "Hindi (Hinglish)",
    "hi": "Hindi (देवनागरी)",
    "en": "English",
    "ja": "Japanese"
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
    language: row.language || "Japanese",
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
        key: getAnimeKey(row.title),
        title: row.title,
        description: row.description,
        genre: row.genre,
        language: row.language,
        poster_url: row.poster_url,
        episodes: []
      });
    }

    const anime = groups.get(key);
    anime.episodes.push(row);

    if (!anime.poster_url && row.poster_url) {
      anime.poster_url = row.poster_url;
    }

    if (!anime.description && row.description) {
      anime.description = row.description;
    }
  });

  return [...groups.values()]
    .map((anime) => {
      anime.episodes.sort((a, b) => a.episode - b.episode);
      return anime;
    })
    .sort((a, b) => a.title.localeCompare(b.title));
}

/* =========================================================
   7. AUTHENTICATION + ADMIN CHECK
========================================================= */

function updateAuthUI() {
  const loggedIn = Boolean(state.user);

  if (el.user) {
    el.user.textContent = loggedIn ? state.user.email : "Guest";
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
  }

  updateAuthUI();
}

async function setCurrentUser(user) {
  state.user = user || null;

  await checkAdmin(state.user);
}

/* =========================================================
   8. SIGNUP + LOGIN
========================================================= */

async function account(mode) {
  const email = el.email?.value.trim() || "";
  const password = el.password?.value || "";

  if (!email || !password) {
    say(el.accountMessage, "Enter your email and password.", true);
    return;
  }

  if (!isValidEmail(email)) {
    say(el.accountMessage, "Enter a valid email address.", true);
    return;
  }

  if (password.length < 6) {
    say(el.accountMessage, "Password must be at least 6 characters.", true);
    return;
  }

  if (mode === "signup") {
    const confirm = el.confirmPassword?.value || "";

    if (password !== confirm) {
      say(el.accountMessage, "Passwords do not match.", true);
      return;
    }
  }

  const button = mode === "login" ? el.loginBtn : el.signupBtn;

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
        "Account created. Check your email to confirm your account."
      );
    } else {
      await setCurrentUser(result.data.user);

      say(
        el.accountMessage,
        mode === "login"
          ? "Login successful!"
          : "Account created successfully!"
      );

      if (el.password) el.password.value = "";
      if (el.confirmPassword) el.confirmPassword.value = "";
    }

  } catch (error) {
    console.error("Authentication error:", error);
    say(el.accountMessage, error.message || "Authentication failed.", true);
  } finally {
    setButtonLoading(button, false);
  }
}

async function logout() {
  try {
    const { error } = await db.auth.signOut();

    if (error) throw error;

    state.user = null;
    state.isAdmin = false;
    state.currentAnime = null;
    state.currentEpisode = null;

    updateAuthUI();
    say(el.accountMessage, "You have been logged out.");

  } catch (error) {
    say(el.accountMessage, error.message || "Logout failed.", true);
  }
}

/* =========================================================
   9. PASSWORD RESET
========================================================= */

async function sendPasswordReset() {
  const email = el.email?.value.trim() || "";

  if (!isValidEmail(email)) {
    say(el.accountMessage, "Enter a valid email address first.", true);
    return;
  }

  setButtonLoading(el.forgotPasswordBtn, true, "Sending...");

  try {
    const redirectTo =
      window.location.origin + window.location.pathname;

    const { error } = await db.auth.resetPasswordForEmail(email, {
      redirectTo
    });

    if (error) throw error;

    say(el.accountMessage, "Password reset link sent. Check your email.");

  } catch (error) {
    say(el.accountMessage, error.message || "Could not send reset email.", true);
  } finally {
    setButtonLoading(el.forgotPasswordBtn, false);
  }
}

async function updatePassword() {
  const password = el.newPassword?.value || "";
  const confirm = el.confirmPassword?.value || "";

  if (password.length < 6) {
    say(el.accountMessage, "New password must be at least 6 characters.", true);
    return;
  }

  if (password !== confirm) {
    say(el.accountMessage, "Passwords do not match.", true);
    return;
  }

  setButtonLoading(el.resetPasswordBtn, true, "Updating...");

  try {
    const { error } = await db.auth.updateUser({ password });

    if (error) throw error;

    say(el.accountMessage, "Password updated successfully!");

    el.newPassword.value = "";
    el.confirmPassword.value = "";

    state.recoveryMode = false;

  } catch (error) {
    say(el.accountMessage, error.message || "Password update failed.", true);
  } finally {
    setButtonLoading(el.resetPasswordBtn, false);
  }
}

/* =========================================================
   10. LOAD ANIME FROM SUPABASE
========================================================= */

async function loadAnime() {
  if (el.animeGrid) {
    el.animeGrid.innerHTML =
      '<div class="empty-state">Loading anime...</div>';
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
    renderWatchlist();
    renderContinue();

    say(
      el.playerMessage,
      state.anime.length
        ? `${state.anime.length} anime loaded.`
        : "No anime uploaded yet."
    );

  } catch (error) {
    console.error("Anime loading error:", error);

    if (el.animeGrid) {
      el.animeGrid.innerHTML =
        '<div class="empty-state">Could not load anime. Check your Supabase table and permissions.</div>';
    }

    say(el.playerMessage, error.message || "Could not load anime.", true);
  }
}

/* =========================================================
   11. SEARCH + FILTER
========================================================= */

function getFilteredAnime() {
  const search = el.searchInput?.value.toLowerCase().trim() || "";
  const genre = el.genreFilter?.value || "all";

  return state.anime.filter((anime) => {
    const searchMatch =
      !search ||
      anime.title.toLowerCase().includes(search) ||
      anime.description.toLowerCase().includes(search) ||
      anime.genre.toLowerCase().includes(search) ||
      anime.language.toLowerCase().includes(search);

    const genreMatch =
      genre === "all" ||
      anime.genre.toLowerCase().includes(genre.toLowerCase()) ||
      anime.language.toLowerCase() === genre.toLowerCase();

    return searchMatch && genreMatch;
  });
}

/* =========================================================
   12. ANIME CARDS
========================================================= */

function animeCard(anime) {
  const saved = state.watchlist.includes(anime.key);

  const poster = anime.poster_url
    ? `<img src="${escapeHTML(anime.poster_url)}"
         alt="${escapeHTML(anime.title)} poster"
         loading="lazy">`
    : "";

  return `
    <article class="anime-card">
      <div class="anime-poster">
        ${poster}
      </div>

      <div class="anime-info">
        <h3>${escapeHTML(anime.title)}</h3>

        <p>
          ${escapeHTML(anime.genre)} ·
          ${anime.episodes.length} Episode(s)
        </p>

        <button
          type="button"
          data-action="watch"
          data-key="${escapeHTML(anime.key)}">
          ▶ Watch Now
        </button>

        <button
          type="button"
          data-action="save"
          data-key="${escapeHTML(anime.key)}">
          ${saved ? "♥ Saved" : "♡ Watchlist"}
        </button>
      </div>
    </article>
  `;
}

function renderAnime() {
  if (!el.animeGrid) return;

  const list = getFilteredAnime();

  if (el.animeCount) {
    el.animeCount.textContent = `${list.length} Anime`;
  }

  el.animeGrid.innerHTML = list.length
    ? list.map(animeCard).join("")
    : '<div class="empty-state">No anime found.</div>';
}

function findAnime(key) {
  return state.anime.find((anime) => anime.key === key);
}

/* =========================================================
   13. WATCHLIST
========================================================= */

function toggleWatchlist(key) {
  if (state.watchlist.includes(key)) {
    state.watchlist = state.watchlist.filter((item) => item !== key);
  } else {
    state.watchlist.push(key);
  }

  saveJSON("animenoona_watchlist", state.watchlist);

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
    : '<div class="empty-state">Your watchlist is empty.</div>';
}

/* =========================================================
   14. CONTINUE WATCHING
========================================================= */

function saveHistory(anime, episode) {
  state.history = state.history.filter(
    (item) => item.key !== anime.key
  );

  state.history.unshift({
    key: anime.key,
    episode: episode.episode,
    updated: Date.now()
  });

  state.history = state.history.slice(0, 20);

  saveJSON("animenoona_history", state.history);
}

function renderContinue() {
  if (!el.continueGrid) return;

  const list = state.history
    .map((item) => {
      const anime = findAnime(item.key);
      if (!anime) return null;

      return {
        ...anime,
        lastEpisode: item.episode
      };
    })
    .filter(Boolean);

  el.continueGrid.innerHTML = list.length
    ? list.map((anime) => `
        <article class="anime-card">
          <div class="anime-poster">
            ${anime.poster_url
              ? `<img src="${escapeHTML(anime.poster_url)}"
                   alt="${escapeHTML(anime.title)}"
                   loading="lazy">`
              : ""}
          </div>

          <div class="anime-info">
            <h3>${escapeHTML(anime.title)}</h3>
            <p>Episode ${anime.lastEpisode}</p>

            <button
              type="button"
              data-action="continue"
              data-key="${escapeHTML(anime.key)}"
              data-episode="${anime.lastEpisode}">
              ▶ Continue
            </button>
          </div>
        </article>
      `).join("")
    : '<div class="empty-state">No recently watched anime.</div>';
}

/* =========================================================
   15. VIDEO PLAYER
========================================================= */

function watchAnime(key, episodeNumber = null) {
  const anime = findAnime(key);
  if (!anime) return;

  state.currentAnime = anime;

  if (el.playerDescription) {
    el.playerDescription.textContent =
      anime.description || "Enjoy watching your anime.";
  }

  if (el.episodeSelect) {
    el.episodeSelect.innerHTML = anime.episodes.map((episode, index) => `
      <option value="${index}">
        Episode ${episode.episode}
      </option>
    `).join("");
  }

  let index = 0;

  if (episodeNumber !== null) {
    const found = anime.episodes.findIndex(
      (episode) => Number(episode.episode) === Number(episodeNumber)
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

  el.animeVideo.querySelectorAll("track").forEach((track) => {
    track.remove();
  });

  try {
    for (const track of el.animeVideo.textTracks) {
      track.mode = "disabled";
    }
  } catch (error) {
    console.warn("Subtitle track cleanup:", error);
  }
}

function playEpisode(index) {
  const anime = state.currentAnime;
  if (!anime) return;

  const episode = anime.episodes[Number(index)];
  if (!episode) return;

  if (!episode.video_url) {
    say(el.playerMessage, "Video URL is missing.", true);
    return;
  }

  state.currentEpisode = episode;

  clearVideoTracks();

  if (el.animeVideo) {
    el.animeVideo.pause();
    el.animeVideo.src = episode.video_url;
    el.animeVideo.load();
  }

  if (el.playerTitle) {
    el.playerTitle.textContent =
      `${anime.title} - Episode ${episode.episode}`;
  }

  if (el.nowPlayingTitle) {
    el.nowPlayingTitle.textContent =
      `Now Playing: Episode ${episode.episode}`;
  }

  saveHistory(anime, episode);
  loadSubtitleOptions();

  say(el.playerMessage, "Episode loaded. Press play to watch.");

  renderContinue();
}

/* =========================================================
   16. SUBTITLE SYSTEM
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
    <option value="off">Off</option>

    ${subtitles.map((item, index) => `
      <option value="${index}">
        ${escapeHTML(languageLabel(item.language))}
      </option>
    `).join("")}
  `;

  say(
    el.subtitleStatus,
    subtitles.length
      ? `${subtitles.length} subtitle language(s) available.`
      : "No subtitles uploaded for this episode."
  );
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

  const subtitle = subtitles[Number(selected)];

  if (!subtitle?.url) {
    say(el.subtitleStatus, "Subtitle file not found.", true);
    return;
  }

  const track = document.createElement("track");

  track.kind = "subtitles";
  track.label = languageLabel(subtitle.language);
  track.srclang = languageCode(subtitle.language);
  track.src = subtitle.url;
  track.default = true;

  track.addEventListener("load", () => {
    if (track.track) track.track.mode = "showing";
  });

  el.animeVideo.appendChild(track);

  say(
    el.subtitleStatus,
    `${languageLabel(subtitle.language)} selected.`
  );
}

/* =========================================================
   17. ADMIN SUBTITLE PANEL
========================================================= */

function createSubtitleAdminPanel() {
  if (!el.adminDashboard || $("subtitleAdminPanel")) return;

  const panel = document.createElement("div");
  panel.id = "subtitleAdminPanel";
  panel.className = "admin-card";

  panel.innerHTML = `
    <h3>Upload Episode Subtitles</h3>

    <div class="form-group">
      <label for="subtitleAnimeSelect">Select Anime</label>
      <select id="subtitleAnimeSelect">
        <option value="">Select Anime</option>
      </select>
    </div>

    <div class="form-group">
      <label for="subtitleEpisodeSelect">Select Episode</label>
      <select id="subtitleEpisodeSelect">
        <option value="">Select Episode</option>
      </select>
    </div>

    <div class="form-group">
      <label for="subtitleLanguageUpload">Subtitle Language</label>
      <select id="subtitleLanguageUpload">
        <option value="en">English</option>
        <option value="ja">Japanese</option>
        <option value="hi">Hindi (देवनागरी)</option>
        <option value="hi-Latn">Hindi (Hinglish)</option>
      </select>
    </div>

    <div class="form-group">
      <label for="subtitleFileUpload">Subtitle File (.vtt)</label>
      <input id="subtitleFileUpload" type="file" accept=".vtt,text/vtt">
    </div>

    <button id="subtitleUploadButton" class="btn btn-primary" type="button">
      Upload Subtitle
    </button>

    <p id="subtitleUploadMessage" class="status-message"></p>
  `;

  el.adminDashboard.appendChild(panel);

  $("subtitleAnimeSelect")?.addEventListener(
    "change",
    populateSubtitleEpisodeSelect
  );

  $("subtitleUploadButton")?.addEventListener(
    "click",
    uploadSubtitle
  );

  populateSubtitleAnimeSelect();
}

function populateSubtitleAnimeSelect() {
  const select = $("subtitleAnimeSelect");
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

  populateSubtitleEpisodeSelect();
}

function populateSubtitleEpisodeSelect() {
  const animeSelect = $("subtitleAnimeSelect");
  const episodeSelect = $("subtitleEpisodeSelect");

  if (!episodeSelect) return;

  const anime = findAnime(animeSelect?.value || "");

  if (!anime) {
    episodeSelect.innerHTML =
      '<option value="">Select Episode</option>';
    return;
  }

  episodeSelect.innerHTML = anime.episodes.map((episode) => `
    <option value="${episode.episode}">
      Episode ${episode.episode}
    </option>
  `).join("");
}

/* =========================================================
   18. STORAGE UPLOAD
========================================================= */

async function uploadToStorage(file, folder) {
  if (!file) return null;

  const extension = file.name.split(".").pop().toLowerCase();
  const uniqueName = `${Date.now()}-${crypto.randomUUID()}.${extension}`;
  const path = `${folder}/${uniqueName}`;

  const { error } = await db.storage
    .from(STORAGE_BUCKET)
    .upload(path, file, {
      cacheControl: "3600",
      upsert: false
    });

  if (error) throw error;

  const { data } = db.storage
    .from(STORAGE_BUCKET)
    .getPublicUrl(path);

  return data.publicUrl;
}

/* =========================================================
   19. ADMIN VIDEO + POSTER UPLOAD
========================================================= */

async function uploadAnime(event) {
  event.preventDefault();

  if (!state.user || !state.isAdmin) {
    say(el.uploadMessage, "Admin access required.", true);
    return;
  }

  const title = el.uploadTitle?.value.trim();
  const description = el.uploadDescription?.value.trim() || "";
  const episode = Number(el.uploadEpisode?.value);
  const videoFile = el.uploadVideo?.files?.[0];
  const posterFile = el.uploadPoster?.files?.[0];

  if (!title || !videoFile) {
    say(el.uploadMessage, "Anime title and video are required.", true);
    return;
  }

  const allowedVideoTypes = [
    "video/mp4",
    "video/webm",
    "video/quicktime"
  ];

  if (!allowedVideoTypes.includes(videoFile.type)) {
    say(el.uploadMessage, "Use MP4, WebM or MOV video files.", true);
    return;
  }

  if (videoFile.size > 50 * 1024 * 1024) {
    say(el.uploadMessage, "Video file must be under 50 MB.", true);
    return;
  }

  if (posterFile && !posterFile.type.startsWith("image/")) {
    say(el.uploadMessage, "Select a valid poster image.", true);
    return;
  }

  if (posterFile && posterFile.size > 5 * 1024 * 1024) {
    say(el.uploadMessage, "Poster must be under 5 MB.", true);
    return;
  }

  if (!Number.isInteger(episode) || episode < 1) {
    say(el.uploadMessage, "Enter a valid episode number.", true);
    return;
  }

  const button = el.uploadForm?.querySelector('[type="submit"]');
  setButtonLoading(button, true, "Uploading...");

  try {
    say(el.uploadMessage, "Uploading video...");

    const videoUrl = await uploadToStorage(videoFile, "videos");

    say(el.uploadMessage, "Uploading poster...");

    const posterUrl = posterFile
      ? await uploadToStorage(posterFile, "posters")
      : null;

    const { error } = await db
      .from(DB_TABLE)
      .insert({
        title,
        description,
        episode,
        genre: "Anime",
        language: "Japanese",
        video_url: videoUrl,
        poster_url: posterUrl
      });

    if (error) throw error;

    say(el.uploadMessage, "Episode uploaded successfully!");

    el.uploadForm.reset();

    await loadAnime();
    populateSubtitleAnimeSelect();

  } catch (error) {
    console.error("Upload error:", error);
    say(el.uploadMessage, error.message || "Upload failed.", true);
  } finally {
    setButtonLoading(button, false);
  }
}

/* =========================================================
   20. SUBTITLE UPLOAD
========================================================= */

async function uploadSubtitle() {
  const message = $("subtitleUploadMessage");
  const button = $("subtitleUploadButton");

  if (!state.user || !state.isAdmin) {
    say(message, "Admin access required.", true);
    return;
  }

  const anime = findAnime($("subtitleAnimeSelect")?.value || "");
  const episode = Number($("subtitleEpisodeSelect")?.value);
  const language = $("subtitleLanguageUpload")?.value;
  const file = $("subtitleFileUpload")?.files?.[0];

  if (!anime || !episode || !language || !file) {
    say(message, "Select anime, episode, language and subtitle file.", true);
    return;
  }

  if (!file.name.toLowerCase().endsWith(".vtt")) {
    say(message, "Only WebVTT (.vtt) files are supported.", true);
    return;
  }

  if (file.size > 5 * 1024 * 1024) {
    say(message, "Subtitle file must be under 5 MB.", true);
    return;
  }

  setButtonLoading(button, true, "Uploading...");

  try {
    const content = (await file.text()).replace(/^\uFEFF/, "").trimStart();

    if (!content.startsWith("WEBVTT")) {
      throw new Error("Invalid subtitle file. It must start with WEBVTT.");
    }

    const url = await uploadToStorage(file, "subtitles");

    const record = {
      animeKey: anime.key,
      animeTitle: anime.title,
      episode,
      language,
      url,
      createdAt: Date.now()
    };

    state.subtitles = state.subtitles.filter((item) =>
      !(
        item.animeKey === anime.key &&
        Number(item.episode) === episode &&
        sameLanguage(item.language, language)
      )
    );

    state.subtitles.push(record);

    saveJSON("animenoona_episode_subtitles", state.subtitles);

    say(message, `${languageLabel(language)} subtitle uploaded successfully!`);

    $("subtitleFileUpload").value = "";

    if (
      state.currentAnime?.key === anime.key &&
      Number(state.currentEpisode?.episode) === episode
    ) {
      loadSubtitleOptions();
    }

  } catch (error) {
    console.error("Subtitle upload error:", error);
    say(message, error.message || "Subtitle upload failed.", true);
  } finally {
    setButtonLoading(button, false);
  }
}

/* =========================================================
   21. EVENT LISTENERS
========================================================= */

// Account
el.loginBtn?.addEventListener("click", () => account("login"));
el.signupBtn?.addEventListener("click", () => account("signup"));
el.logoutBtn?.addEventListener("click", logout);

el.forgotPasswordBtn?.addEventListener("click", sendPasswordReset);
el.resetPasswordBtn?.addEventListener("click", updatePassword);

// Enter key for login
el.password?.addEventListener("keydown", (event) => {
  if (event.key === "Enter") account("login");
});

// Search and filters
el.searchInput?.addEventListener("input", renderAnime);
el.genreFilter?.addEventListener("change", renderAnime);

// Video player
el.episodeSelect?.addEventListener("change", () => {
  playEpisode(el.episodeSelect.value);
});

el.subtitleSelect?.addEventListener("change", applySubtitle);

// Admin upload
el.uploadForm?.addEventListener("submit", uploadAnime);

// Hero buttons
el.exploreBtn?.addEventListener("click", () => {
  scrollToSection("anime");
});

el.heroWatchBtn?.addEventListener("click", () => {
  if (state.anime.length) {
    watchAnime(state.anime[0].key);
  } else {
    scrollToSection("anime");
  }
});

// Mobile menu
el.menuBtn?.addEventListener("click", () => {
  el.mainNav?.classList.toggle("open");
});

el.mainNav?.querySelectorAll("a").forEach((link) => {
  link.addEventListener("click", () => {
    el.mainNav?.classList.remove("open");
  });
});

// Card buttons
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
   22. AUTH INITIALIZATION
========================================================= */

function detectRecoveryMode() {
  const params = new URLSearchParams(
    window.location.hash.replace(/^#/, "")
  );

  return params.get("type") === "recovery";
}

async function initAuth() {
  state.recoveryMode = detectRecoveryMode();

  const { data, error } = await db.auth.getSession();

  if (error) {
    console.error("Session error:", error);
  }

  await setCurrentUser(data?.session?.user || null);

  db.auth.onAuthStateChange((event, session) => {
    if (event === "PASSWORD_RECOVERY") {
      state.recoveryMode = true;
      return;
    }

    if (event === "SIGNED_OUT") {
      state.recoveryMode = false;
      void setCurrentUser(null);
      return;
    }

    if (event === "SIGNED_IN" || event === "USER_UPDATED") {
      void setCurrentUser(session?.user || null);
    }
  });
}

/* =========================================================
   23. INITIALIZE WEBSITE
========================================================= */

async function init() {
  console.log("AnimeNoona initializing...");

  renderWatchlist();
  renderContinue();

  try {
    await initAuth();

    createSubtitleAdminPanel();

    await loadAnime();

    createSubtitleAdminPanel();
    populateSubtitleAnimeSelect();

    console.log("AnimeNoona ready!");

  } catch (error) {
    console.error("AnimeNoona initialization error:", error);
    say(el.playerMessage, "Website initialization failed.", true);
  }
}

init();

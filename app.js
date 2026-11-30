
/* =====================================================
   ANIMENOONA ♡ — UPDATED APP.JS
   Supabase Auth + Anime Library + Video Player
   Episodes + CC Subtitles + Admin + Upload System
===================================================== */

import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";

/* 1. SUPABASE CONFIGURATION */
const SUPABASE_URL = "https://yvfstkkcetyavpzqytde.supabase.co";
const SUPABASE_KEY = "sb_publishable_NgpGgHlXHz_DdJfsRLA6Ug_InIZwy8D";

const DB_TABLE = "anime_uploads";
const ADMIN_TABLE = "admin_users";
const STORAGE_BUCKET = "anime-media";

const db = createClient(SUPABASE_URL, SUPABASE_KEY);

/* 2. DOM ELEMENTS */
const $ = (id) => document.getElementById(id);

const el = {
  menuBtn: $("menuBtn"),
  mainNav: $("mainNav"),
  headerLoginBtn: $("headerLoginBtn"),
  logoutBtn: $("logoutBtn"),
  logoutAccountBtn: $("logoutAccountBtn"),
  user: $("user"),

  exploreBtn: $("exploreBtn"),
  heroWatchBtn: $("heroWatchBtn"),

  animeGrid: $("animeGrid"),
  animeCount: $("animeCount"),
  searchInput: $("searchInput"),
  genreFilter: $("genreFilter"),
  languageFilter: $("languageFilter"),
  libraryMessage: $("libraryMessage"),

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

  loginPanel: $("loginPanel"),
  resetPanel: $("resetPanel"),
  accountInfo: $("accountInfo"),
  emailInput: $("emailInput"),
  passwordInput: $("passwordInput"),
  loginBtn: $("loginBtn"),
  signupBtn: $("signupBtn"),
  forgotBtn: $("forgotBtn"),
  newPassword: $("newPassword"),
  confirmPassword: $("confirmPassword"),
  updatePasswordBtn: $("updatePasswordBtn"),
  resetMessage: $("resetMessage"),
  accountUser: $("accountUser"),
  accountMessage: $("accountMessage"),

  adminDashboard: $("adminDashboard"),
  adminStatus: $("adminStatus"),

  uploadForm: $("uploadForm"),
  uploadTitle: $("uploadTitle"),
  uploadDescription: $("uploadDescription"),
  uploadGenre: $("uploadGenre"),
  uploadLanguage: $("uploadLanguage"),
  uploadEpisode: $("uploadEpisode"),
  uploadVideo: $("uploadVideo"),
  uploadPoster: $("uploadPoster"),
  uploadButton: $("uploadButton"),
  uploadMessage: $("uploadMessage")
};

/* 3. APP STATE */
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
    console.error("Storage error:", error);
  }
}

const state = {
  rows: [],
  anime: [],
  user: null,
  isAdmin: false,
  currentAnime: null,
  currentEpisode: null,
  subtitles: readJSON("animenoona_episode_subtitles", []),
  watchlist: readJSON("animenoona_watchlist", []),
  history: readJSON("animenoona_history", []),
  lastAuthUserId: null,
  recoveryMode: false
};

/* 4. GENERAL HELPERS */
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

function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function setButtonLoading(button, loading, loadingText = "Please wait...") {
  if (!button) return;

  if (loading) {
    if (!button.dataset.originalText) {
      button.dataset.originalText = button.textContent;
    }
    button.textContent = loadingText;
    button.disabled = true;
  } else {
    button.textContent = button.dataset.originalText || button.textContent;
    button.disabled = false;
    delete button.dataset.originalText;
  }
}

/* 5. LANGUAGE SYSTEM */
function languageCode(language = "") {
  const value = String(language).toLowerCase().trim();

  if (value.includes("hinglish") || value.includes("roman")) return "hi-Latn";
  if (value.includes("devanagari") || value === "hindi") return "hi";
  if (value.includes("japanese")) return "ja";
  if (value.includes("english")) return "en";

  return value;
}

function languageLabel(language = "") {
  const code = languageCode(language);

  const labels = {
    "hi-Latn": "🇮🇳 Hinglish (Roman)",
    "hi": "🇮🇳 Hindi (देवनागरी)",
    "en": "🇬🇧 English",
    "ja": "🇯🇵 Japanese"
  };

  return labels[code] || language;
}

function sameLanguage(a, b) {
  return languageCode(a) === languageCode(b);
}

/* 6. ANIME DATA */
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

    const group = groups.get(key);
    group.episodes.push(row);

    if (!group.poster_url && row.poster_url) {
      group.poster_url = row.poster_url;
    }

    if (!group.description && row.description) {
      group.description = row.description;
    }
  });

  return [...groups.values()]
    .map((anime) => {
      anime.episodes.sort((a, b) => a.episode - b.episode);
      return anime;
    })
    .sort((a, b) => a.title.localeCompare(b.title));
}

/* 7. AUTH UI + ADMIN */
function updateAuthUI() {
  const loggedIn = Boolean(state.user);

  if (el.user) {
    el.user.textContent = loggedIn ? state.user.email : "Guest";
  }

  el.headerLoginBtn?.classList.toggle("hidden", loggedIn);
  el.logoutBtn?.classList.toggle("hidden", !loggedIn);

  el.loginPanel?.classList.toggle("hidden", loggedIn || state.recoveryMode);
  el.accountInfo?.classList.toggle("hidden", !loggedIn || state.recoveryMode);
  el.resetPanel?.classList.toggle("hidden", !state.recoveryMode);

  if (el.accountUser && loggedIn) {
    el.accountUser.textContent = state.user.email;
  }

  el.adminDashboard?.classList.toggle("hidden", !state.isAdmin);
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

    state.isAdmin = String(data?.role || "").toLowerCase() === "admin";

    say(
      el.adminStatus,
      state.isAdmin
        ? "Admin access verified."
        : "Admin access is not enabled for this account.",
      !state.isAdmin
    );
  } catch (error) {
    console.error("Admin check error:", error);
    state.isAdmin = false;
    say(el.adminStatus, "Admin verification failed. Check admin_users permissions.", true);
  }

  updateAuthUI();
}

async function setCurrentUser(user) {
  const newId = user?.id || null;
  state.user = user || null;

  if (newId !== state.lastAuthUserId) {
    state.lastAuthUserId = newId;
    await checkAdmin(user);
  } else {
    updateAuthUI();
  }
}

/* 8. LOGIN / SIGNUP / LOGOUT */
async function account(mode) {
  const email = el.emailInput?.value.trim() || "";
  const password = el.passwordInput?.value || "";

  if (!email || !password) {
    say(el.accountMessage, "Please enter email and password.", true);
    return;
  }

  if (!isValidEmail(email)) {
    say(el.accountMessage, "Please enter a valid email address.", true);
    return;
  }

  if (password.length < 6) {
    say(el.accountMessage, "Password must be at least 6 characters.", true);
    return;
  }

  const button = mode === "login" ? el.loginBtn : el.signupBtn;
  setButtonLoading(button, true);

  try {
    const result = mode === "signup"
      ? await db.auth.signUp({ email, password })
      : await db.auth.signInWithPassword({ email, password });

    if (result.error) throw result.error;

    if (mode === "signup" && !result.data.session) {
      say(el.accountMessage, "Account created! Please check your email to confirm.");
    } else {
      say(el.accountMessage, mode === "login" ? "Login successful!" : "Account created successfully!");
      await setCurrentUser(result.data.user);
    }

    if (mode === "login" && el.passwordInput) {
      el.passwordInput.value = "";
    }
  } catch (error) {
    console.error("Account error:", error);
    say(el.accountMessage, error.message || "Account operation failed.", true);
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
    state.lastAuthUserId = null;

    updateAuthUI();
    say(el.accountMessage, "You have been logged out.");
  } catch (error) {
    console.error("Logout error:", error);
    say(el.accountMessage, error.message || "Logout failed.", true);
  }
}

/* 9. PASSWORD RESET */
async function sendPasswordReset() {
  const email = el.emailInput?.value.trim() || "";

  if (!isValidEmail(email)) {
    say(el.accountMessage, "Enter your valid email address first.", true);
    return;
  }

  setButtonLoading(el.forgotBtn, true, "Sending...");

  try {
    const redirectTo = window.location.origin + window.location.pathname;
    const { error } = await db.auth.resetPasswordForEmail(email, { redirectTo });

    if (error) throw error;
    say(el.accountMessage, "Password reset link sent! Check your email.");
  } catch (error) {
    console.error("Password reset error:", error);
    say(el.accountMessage, error.message || "Could not send reset email.", true);
  } finally {
    setButtonLoading(el.forgotBtn, false);
  }
}

async function updatePassword() {
  const password = el.newPassword?.value || "";
  const confirm = el.confirmPassword?.value || "";

  if (password.length < 6) {
    say(el.resetMessage, "Password must be at least 6 characters.", true);
    return;
  }

  if (password !== confirm) {
    say(el.resetMessage, "Passwords do not match.", true);
    return;
  }

  setButtonLoading(el.updatePasswordBtn, true, "Updating...");

  try {
    const { error } = await db.auth.updateUser({ password });
    if (error) throw error;

    say(el.resetMessage, "Password updated successfully!");

    if (el.newPassword) el.newPassword.value = "";
    if (el.confirmPassword) el.confirmPassword.value = "";

    state.recoveryMode = false;
    updateAuthUI();
  } catch (error) {
    console.error("Password update error:", error);
    say(el.resetMessage, error.message || "Password update failed.", true);
  } finally {
    setButtonLoading(el.updatePasswordBtn, false);
  }
}
/* =====================================================
   10. ANIME LIBRARY — LOAD FROM SUPABASE
===================================================== */

async function loadAnime() {
  say(el.libraryMessage, "Loading anime...");

  try {
    const { data, error } = await db
      .from(DB_TABLE)
      .select("*")
      .order("created_at", { ascending: false });

    if (error) throw error;

    state.rows = (data || []).map(normalizeRow);
    state.anime = groupAnime(state.rows);

    renderLibrary();
    renderContinueWatching();
    renderWatchlist();

    say(
      el.libraryMessage,
      state.anime.length
        ? `${state.anime.length} anime loaded successfully.`
        : "No anime uploaded yet."
    );
  } catch (error) {
    console.error("Anime loading error:", error);
    say(
      el.libraryMessage,
      error.message || "Unable to load anime. Check Supabase table permissions.",
      true
    );
  }
}

/* =====================================================
   11. GENRE + LANGUAGE FILTERS
===================================================== */

function getGenres(genreValue) {
  return String(genreValue || "Anime")
    .split(",")
    .map(item => item.trim())
    .filter(Boolean);
}

function matchesGenre(anime, selectedGenre) {
  if (!selectedGenre || selectedGenre === "All") return true;

  return anime.episodes.some(row =>
    getGenres(row.genre).some(
      genre => genre.toLowerCase() === selectedGenre.toLowerCase()
    )
  );
}

function matchesLanguage(anime, selectedLanguage) {
  if (!selectedLanguage || selectedLanguage === "All") return true;

  return anime.episodes.some(row =>
    sameLanguage(row.language, selectedLanguage)
  );
}

function getFilteredAnime() {
  const search = el.searchInput?.value.trim().toLowerCase() || "";
  const genre = el.genreFilter?.value || "All";
  const language = el.languageFilter?.value || "All";

  return state.anime.filter(anime => {
    const matchesSearch =
      anime.title.toLowerCase().includes(search) ||
      anime.description.toLowerCase().includes(search) ||
      anime.episodes.some(row =>
        getGenres(row.genre).some(g => g.toLowerCase().includes(search))
      );

    return (
      matchesSearch &&
      matchesGenre(anime, genre) &&
      matchesLanguage(anime, language)
    );
  });
}

/* =====================================================
   12. ANIME CARDS
===================================================== */

function animeCard(anime, section = "library") {
  const poster = anime.poster_url
    ? `style="background-image:url('${escapeHTML(anime.poster_url)}');"`
    : "";

  const saved = state.watchlist.includes(anime.key);

  return `
    <article class="anime-card" data-anime="${escapeHTML(anime.key)}">
      <div class="anime-poster" ${poster}>
        ${!anime.poster_url ? `<span class="poster-placeholder">ANIMENOONA</span>` : ""}
        <span class="anime-episode-count">
          ${anime.episodes.length} Episodes
        </span>
      </div>

      <div class="anime-card-content">
        <h3>${escapeHTML(anime.title)}</h3>

        <p>
          ${escapeHTML(anime.description || "Discover this anime.")}
        </p>

        <div class="anime-tags">
          ${getGenres(anime.genre).map(g =>
            `<span>${escapeHTML(g)}</span>`
          ).join("")}
        </div>

        <div class="anime-card-actions">
          <button type="button"
            class="watch-anime-btn"
            data-watch="${escapeHTML(anime.key)}">
            Watch Now
          </button>

          <button type="button"
            class="watchlist-btn"
            data-save="${escapeHTML(anime.key)}"
            aria-label="Add to watchlist">
            ${saved ? "♥" : "♡"}
          </button>
        </div>
      </div>
    </article>
  `;
}

function renderLibrary() {
  if (!el.animeGrid) return;

  const filtered = getFilteredAnime();

  el.animeGrid.innerHTML = filtered.length
    ? filtered.map(anime => animeCard(anime)).join("")
    : `<p class="empty-message">No anime found.</p>`;

  if (el.animeCount) {
    el.animeCount.textContent = `${filtered.length} Anime`;
  }
}

/* =====================================================
   13. WATCHLIST
===================================================== */

function toggleWatchlist(key) {
  if (state.watchlist.includes(key)) {
    state.watchlist = state.watchlist.filter(item => item !== key);
  } else {
    state.watchlist.push(key);
  }

  saveJSON("animenoona_watchlist", state.watchlist);

  renderLibrary();
  renderWatchlist();
}

function renderWatchlist() {
  if (!el.watchlistGrid) return;

  const savedAnime = state.anime.filter(anime =>
    state.watchlist.includes(anime.key)
  );

  el.watchlistGrid.innerHTML = savedAnime.length
    ? savedAnime.map(anime => animeCard(anime, "watchlist")).join("")
    : `<p class="empty-message">Your watchlist is empty.</p>`;
}

/* =====================================================
   14. CONTINUE WATCHING
===================================================== */

function saveHistory(anime, episode) {
  const key = anime.key;

  state.history = state.history.filter(item => item.key !== key);

  state.history.unshift({
    key,
    title: anime.title,
    episode: episode.episode,
    updated: Date.now()
  });

  state.history = state.history.slice(0, 20);

  saveJSON("animenoona_history", state.history);
  renderContinueWatching();
}

function renderContinueWatching() {
  if (!el.continueGrid) return;

  const items = state.history
    .map(item => {
      const anime = state.anime.find(a => a.key === item.key);
      if (!anime) return null;

      const episode = anime.episodes.find(
        ep => ep.episode === Number(item.episode)
      );

      return episode ? { anime, episode } : null;
    })
    .filter(Boolean);

  el.continueGrid.innerHTML = items.length
    ? items.map(({ anime, episode }) => `
      <article class="anime-card">
        <div class="anime-card-content">
          <h3>${escapeHTML(anime.title)}</h3>
          <p>Episode ${episode.episode}</p>

          <button type="button"
            class="continue-watch-btn"
            data-anime="${escapeHTML(anime.key)}"
            data-episode="${episode.episode}">
            Continue Watching
          </button>
        </div>
      </article>
    `).join("")
    : `<p class="empty-message">Nothing to continue watching.</p>`;
}

/* =====================================================
   15. PLAYER + EPISODE SYSTEM
===================================================== */

function findAnime(key) {
  return state.anime.find(anime => anime.key === key) || null;
}

function openAnime(key) {
  const anime = findAnime(key);
  if (!anime) return;

  state.currentAnime = anime;

  if (el.playerTitle) {
    el.playerTitle.textContent = anime.title;
  }

  if (el.playerDescription) {
    el.playerDescription.textContent = anime.description;
  }

  if (el.episodeSelect) {
    el.episodeSelect.innerHTML = anime.episodes.map(ep => `
      <option value="${ep.episode}">
        Episode ${ep.episode}
      </option>
    `).join("");
  }

  scrollToSection("player");

  const firstEpisode = anime.episodes[0];

  if (firstEpisode) {
    playEpisode(firstEpisode.episode);
  }
}

function playEpisode(episodeNumber) {
  if (!state.currentAnime) return;

  const episode = state.currentAnime.episodes.find(
    ep => ep.episode === Number(episodeNumber)
  );

  if (!episode) {
    say(el.playerMessage, "Episode not found.", true);
    return;
  }

  if (!episode.video_url) {
    say(el.playerMessage, "Video URL is missing.", true);
    return;
  }

  state.currentEpisode = episode;

  if (el.nowPlayingTitle) {
    el.nowPlayingTitle.textContent =
      `${state.currentAnime.title} — Episode ${episode.episode}`;
  }

  if (el.episodeSelect) {
    el.episodeSelect.value = String(episode.episode);
  }

  if (el.animeVideo) {
    el.animeVideo.pause();
    el.animeVideo.querySelectorAll("track").forEach(track => track.remove());

    el.animeVideo.src = episode.video_url;
    el.animeVideo.load();

    applySubtitle();
  }

  saveHistory(state.currentAnime, episode);

  say(el.playerMessage, "Episode ready. Press play to watch.");
}

/* =====================================================
   16. CC SUBTITLE SYSTEM
===================================================== */

function getSubtitleRecord() {
  if (!state.currentAnime || !state.currentEpisode) return null;

  return state.subtitles.find(item =>
    item.animeKey === state.currentAnime.key &&
    Number(item.episode) === Number(state.currentEpisode.episode) &&
    sameLanguage(item.language, el.subtitleSelect?.value || "off")
  ) || null;
}

function applySubtitle() {
  if (!el.animeVideo) return;

  el.animeVideo.querySelectorAll("track").forEach(track => track.remove());

  const selected = el.subtitleSelect?.value || "off";

  if (selected === "off") {
    for (const track of el.animeVideo.textTracks) {
      track.mode = "disabled";
    }

    say(el.subtitleStatus, "Subtitles Off");
    return;
  }

  const record = getSubtitleRecord();

  if (!record?.url) {
    say(
      el.subtitleStatus,
      `${languageLabel(selected)} selected — subtitle file not uploaded.`,
      true
    );
    return;
  }

  const track = document.createElement("track");

  track.kind = "subtitles";
  track.label = languageLabel(selected);
  track.srclang = languageCode(selected);
  track.src = record.url;
  track.default = true;

  el.animeVideo.appendChild(track);

  track.addEventListener("load", () => {
    const tracks = el.animeVideo.textTracks;

    for (const item of tracks) {
      item.mode = item === track.track ? "showing" : "disabled";
    }

    say(el.subtitleStatus, `${languageLabel(selected)} enabled.`);
  });

  track.addEventListener("error", () => {
    say(el.subtitleStatus, "Subtitle file could not be loaded.", true);
  });

  say(el.subtitleStatus, "Loading subtitles...");
}

/* =====================================================
   17. SUPABASE STORAGE UPLOAD
===================================================== */

async function uploadFile(file, folder) {
  if (!file) return null;

  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
  const uniqueName =
    `${Date.now()}-${Math.random().toString(36).slice(2)}-${safeName}`;

  const path = `${folder}/${uniqueName}`;

  const { error } = await db.storage
    .from(STORAGE_BUCKET)
    .upload(path, file, {
      cacheControl: "3600",
      upsert: false
    });

  if (error) {
    if (
      error.message?.toLowerCase().includes("size") ||
      error.message?.toLowerCase().includes("large")
    ) {
      throw new Error(
        "File is too large. Increase the file size limit in Supabase Storage settings."
      );
    }

    throw error;
  }

  const { data } = db.storage
    .from(STORAGE_BUCKET)
    .getPublicUrl(path);

  return data.publicUrl;
}

/* =====================================================
   18. ADMIN ANIME UPLOAD
===================================================== */

async function uploadAnime(event) {
  event.preventDefault();

  if (!state.user || !state.isAdmin) {
    say(el.uploadMessage, "Admin access required.", true);
    return;
  }

  const title = el.uploadTitle?.value.trim() || "";
  const description = el.uploadDescription?.value.trim() || "";
  const episode = Number(el.uploadEpisode?.value || 1);
  const language = el.uploadLanguage?.value || "Japanese";

  const genres = [
    ...document.querySelectorAll('input[name="uploadGenre"]:checked')
  ].map(input => input.value);

  const videoFile = el.uploadVideo?.files?.[0];
  const posterFile = el.uploadPoster?.files?.[0];

  if (!title || !videoFile) {
    say(el.uploadMessage, "Enter anime title and select a video.", true);
    return;
  }

  if (!Number.isInteger(episode) || episode < 1) {
    say(el.uploadMessage, "Enter a valid episode number.", true);
    return;
  }

  if (genres.length > 6) {
    say(el.uploadMessage, "You can select a maximum of 6 genres.", true);
    return;
  }

  if (!genres.length) {
    say(el.uploadMessage, "Select at least one genre.", true);
    return;
  }

  setButtonLoading(el.uploadButton, true, "Uploading...");

  try {
    say(el.uploadMessage, "Uploading video...");

    const videoUrl = await uploadFile(videoFile, "videos");

    let posterUrl = "";

    if (posterFile) {
      say(el.uploadMessage, "Uploading poster...");
      posterUrl = await uploadFile(posterFile, "posters");
    }

    say(el.uploadMessage, "Saving anime information...");

    const { error } = await db
      .from(DB_TABLE)
      .insert({
        title,
        description,
        episode,
        genre: genres.join(", "),
        language,
        video_url: videoUrl,
        poster_url: posterUrl
      });

    if (error) throw error;

    say(el.uploadMessage, "Anime episode uploaded successfully!");

    el.uploadForm?.reset();

    await loadAnime();
  } catch (error) {
    console.error("Upload error:", error);

    say(
      el.uploadMessage,
      error.message || "Upload failed. Check Storage and database permissions.",
      true
    );
  } finally {
    setButtonLoading(el.uploadButton, false);
  }
}

/* =====================================================
   19. NAVIGATION + EVENT LISTENERS
===================================================== */

function setupEvents() {

  el.menuBtn?.addEventListener("click", () => {
    const opened = el.mainNav?.classList.toggle("open");

    el.menuBtn.setAttribute(
      "aria-expanded",
      String(Boolean(opened))
    );
  });

  el.mainNav?.querySelectorAll("a").forEach(link => {
    link.addEventListener("click", () => {
      el.mainNav.classList.remove("open");
      el.menuBtn?.setAttribute("aria-expanded", "false");
    });
  });

  el.headerLoginBtn?.addEventListener("click", () => {
    scrollToSection("account");
  });

  el.exploreBtn?.addEventListener("click", () => {
    scrollToSection("library");
  });

  el.heroWatchBtn?.addEventListener("click", () => {
    scrollToSection("library");
  });

  el.searchInput?.addEventListener("input", renderLibrary);
  el.genreFilter?.addEventListener("change", renderLibrary);
  el.languageFilter?.addEventListener("change", renderLibrary);

  el.animeGrid?.addEventListener("click", event => {
    const watchButton = event.target.closest("[data-watch]");
    const saveButton = event.target.closest("[data-save]");

    if (watchButton) {
      openAnime(watchButton.dataset.watch);
    }

    if (saveButton) {
      toggleWatchlist(saveButton.dataset.save);
    }
  });

  el.watchlistGrid?.addEventListener("click", event => {
    const watchButton = event.target.closest("[data-watch]");
    const saveButton = event.target.closest("[data-save]");

    if (watchButton) {
      openAnime(watchButton.dataset.watch);
    }

    if (saveButton) {
      toggleWatchlist(saveButton.dataset.save);
    }
  });

  el.continueGrid?.addEventListener("click", event => {
    const button = event.target.closest(".continue-watch-btn");
    if (!button) return;

    const anime = findAnime(button.dataset.anime);
    if (!anime) return;

    state.currentAnime = anime;
    scrollToSection("player");
    playEpisode(Number(button.dataset.episode));
  });

  el.episodeSelect?.addEventListener("change", event => {
    playEpisode(Number(event.target.value));
  });

  el.subtitleSelect?.addEventListener("change", applySubtitle);

  el.loginBtn?.addEventListener("click", () => account("login"));
  el.signupBtn?.addEventListener("click", () => account("signup"));

  el.logoutBtn?.addEventListener("click", logout);
  el.logoutAccountBtn?.addEventListener("click", logout);

  el.forgotBtn?.addEventListener("click", sendPasswordReset);
  el.updatePasswordBtn?.addEventListener("click", updatePassword);

  el.uploadForm?.addEventListener("submit", uploadAnime);

  document.querySelectorAll('input[name="uploadGenre"]').forEach(input => {
    input.addEventListener("change", () => {
      const checked = document.querySelectorAll(
        'input[name="uploadGenre"]:checked'
      );

      if (checked.length > 6) {
        input.checked = false;
        say(el.uploadMessage, "Maximum 6 genres allowed.", true);
      }
    });
  });
}

/* =====================================================
   20. AUTH INITIALIZATION
===================================================== */

function setupAuth() {
  db.auth.onAuthStateChange(async (event, session) => {
    if (event === "PASSWORD_RECOVERY") {
      state.recoveryMode = true;
      updateAuthUI();
    }

    await setCurrentUser(session?.user || null);
  });
}

/* =====================================================
   21. INITIALIZE WEBSITE
===================================================== */

async function initializeApp() {
  setupEvents();
  setupAuth();

  const { data, error } = await db.auth.getSession();

  if (error) {
    console.error("Session error:", error);
  }

  await setCurrentUser(data?.session?.user || null);

  await loadAnime();

  updateAuthUI();

  console.log("AnimeNoona initialized successfully.");
}

initializeApp();

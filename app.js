
/* =========================================================
   ANIMENOONA ♡ — COMPLETE APP.JS
   Existing design + Supabase setup preserved
   Library • Search • Filters • Auth • Admin • Player
   Episodes • Watchlist • Continue Watching • CC Subtitles
========================================================= */

import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";

/* 1. SUPABASE CONFIG — DO NOT CHANGE */
const SUPABASE_URL = "https://yvfstkkcetyavpzqytde.supabase.co";
const SUPABASE_KEY = "sb_publishable_NgpGgHlXHz_DdJfsRLA6Ug_InIZwy8D";

const DB_TABLE = "anime_uploads";
const ADMIN_TABLE = "admin_users";
const STORAGE_BUCKET = "anime-media";

const db = createClient(SUPABASE_URL, SUPABASE_KEY);

/* 2. HELPERS */
const $ = (id) => document.getElementById(id);

const first = (...ids) => {
  for (const id of ids) {
    const element = $(id);
    if (element) return element;
  }
  return null;
};

const el = {
  animeGrid: $("animeGrid"),
  animeCount: $("animeCount"),
  searchInput: $("searchInput"),
  genreFilter: $("genreFilter"),
  languageFilter: $("languageFilter"),

  continueGrid: $("continueGrid"),
  watchlistGrid: $("watchlistGrid"),

  video: first("animeVideo", "video"),
  playerTitle: $("playerTitle"),
  playerDescription: $("playerDescription"),
  nowPlayingTitle: $("nowPlayingTitle"),
  playerMessage: $("playerMessage"),
  episodeSelect: $("episodeSelect"),
  subtitleSelect: $("subtitleSelect"),
  subtitleStatus: $("subtitleStatus"),

  user: $("user"),
  loginBtn: first("loginBtn", "loginButton"),
  signupBtn: first("signupBtn", "signupButton"),
  logoutBtn: first("logoutBtn", "logoutButton"),

  email: first("email", "loginEmail", "accountEmail"),
  password: first("password", "loginPassword", "accountPassword"),
  confirmPassword: first("confirmPassword", "signupConfirmPassword"),
  accountMessage: $("accountMessage"),

  forgotPasswordBtn: first("forgotPasswordBtn", "forgotBtn"),
  resetPasswordBtn: first("resetPasswordBtn", "updatePasswordBtn"),
  newPassword: first("newPassword", "resetPassword"),

  adminDashboard: first("adminDashboard", "adminPanel"),
  uploadForm: $("uploadForm"),
  uploadTitle: first("uploadTitle", "animeTitle"),
  uploadDescription: first("uploadDescription", "animeDescription"),
  uploadLanguage: first("uploadLanguage", "animeLanguage"),
  uploadEpisode: first("uploadEpisode", "episodeNumber"),
  uploadVideo: first("uploadVideo", "videoFile"),
  uploadPoster: first("uploadPoster", "posterFile"),
  uploadMessage: $("uploadMessage"),

  menuBtn: $("menuBtn"),
  mainNav: $("mainNav"),
  exploreBtn: $("exploreBtn"),
  heroWatchBtn: $("heroWatchBtn")
};

const STORAGE = {
  watchlist: "animenoona_watchlist",
  history: "animenoona_history",
  subtitles: "animenoona_episode_subtitles"
};

const state = {
  anime: [],
  filtered: [],
  currentAnime: null,
  currentEpisode: null,
  currentUser: null,
  isAdmin: false,
  watchlist: readJSON(STORAGE.watchlist, []),
  history: readJSON(STORAGE.history, []),
  subtitleRecords: readJSON(STORAGE.subtitles, [])
};

function readJSON(key, fallback) {
  try {
    const value = JSON.parse(localStorage.getItem(key));
    return Array.isArray(value) ? value : fallback;
  } catch {
    return fallback;
  }
}

function saveJSON(key, value) {
  localStorage.setItem(key, JSON.stringify(value));
}

function escapeHTML(value = "") {
  return String(value).replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[char]);
}

function say(element, message, error = false) {
  if (!element) return;
  element.textContent = message;
  element.style.color = error ? "#fb7185" : "#c084fc";
}

function normalizeLanguage(value = "") {
  const language = String(value).trim().toLowerCase();

  if (["hindi", "hi", "hindi dub"].includes(language)) return "Hindi Dub";
  if (["hindi sub", "hindi subtitle"].includes(language)) return "Hindi Sub";
  if (["japanese", "ja", "jpn"].includes(language)) return "Japanese";
  if (["english", "en", "eng"].includes(language)) return "English";

  return value || "Japanese";
}

function normalizeRow(row) {
  return {
    id: row.id,
    title: row.title || "Untitled Anime",
    description: row.description || "",
    episode: Number(row.episode || 1),
    genre: row.genre || "Adventure",
    language: normalizeLanguage(row.language),
    video_url: row.video_url || "",
    poster_url: row.poster_url || "",
    created_at: row.created_at || ""
  };
}

function animeKey(anime) {
  return String(anime.title || "").trim().toLowerCase();
}

/* 3. DEMO ANIME — SHOWN IF DATABASE IS EMPTY */
const demoAnime = [
  {
    id: "demo-1",
    title: "Demon Slayer",
    description: "Tanjiro begins his journey to save his sister.",
    episode: 1,
    genre: "Action, Fantasy",
    language: "Hindi Dub",
    video_url: "",
    poster_url: ""
  },
  {
    id: "demo-2",
    title: "Jujutsu Kaisen",
    description: "A world of curses and powerful sorcerers.",
    episode: 1,
    genre: "Action, Fantasy",
    language: "Japanese",
    video_url: "",
    poster_url: ""
  },
  {
    id: "demo-3",
    title: "Your Name",
    description: "Two strangers become connected in a mysterious way.",
    episode: 1,
    genre: "Romance, Drama",
    language: "Japanese",
    video_url: "",
    poster_url: ""
  }
];

/* 4. GROUP EPISODES INTO ANIME */
function groupAnime(rows) {
  const groups = new Map();

  rows.forEach(row => {
    const key = animeKey(row);

    if (!groups.has(key)) {
      groups.set(key, {
        id: row.id,
        title: row.title,
        description: row.description,
        genre: row.genre,
        language: row.language,
        poster_url: row.poster_url,
        episodes: []
      });
    }

    const anime = groups.get(key);

    if (!anime.description && row.description) {
      anime.description = row.description;
    }

    if (!anime.poster_url && row.poster_url) {
      anime.poster_url = row.poster_url;
    }

    anime.episodes.push(row);
  });

  return [...groups.values()].map(anime => {
    anime.episodes.sort((a, b) => a.episode - b.episode);
    anime.genres = String(anime.genre || "")
      .split(",")
      .map(item => item.trim())
      .filter(Boolean);

    anime.languages = [...new Set(
      anime.episodes.map(item => normalizeLanguage(item.language))
    )];

    return anime;
  });
}

/* 5. LOAD ANIME FROM SUPABASE */
async function loadAnime() {
  if (el.animeGrid) {
    el.animeGrid.innerHTML = "<p>Loading anime...</p>";
  }

  const { data, error } = await db
    .from(DB_TABLE)
    .select("*")
    .order("created_at", { ascending: false });

  if (error) {
    console.error("Anime loading error:", error);
    say(el.playerMessage, "Could not load online anime. Check Supabase settings.", true);
    state.anime = groupAnime(demoAnime.map(normalizeRow));
  } else {
    const rows = (data || []).map(normalizeRow);
    state.anime = groupAnime(rows);
  }

  renderLibrary();
  renderContinueWatching();
  renderWatchlist();
}

/* 6. ANIME CARD */
function animeCard(anime) {
  const key = animeKey(anime);
  const saved = state.watchlist.includes(key);
  const poster = anime.poster_url
    ? `<img src="${escapeHTML(anime.poster_url)}" alt="${escapeHTML(anime.title)} poster" loading="lazy">`
    : `<div class="anime-poster-placeholder">${escapeHTML(anime.title)}</div>`;

  const genres = (anime.genres || [])
    .map(genre => `<span>${escapeHTML(genre)}</span>`)
    .join("");

  const languages = (anime.languages || [])
    .map(language => `<span>${escapeHTML(language)}</span>`)
    .join("");

  return `
    <article class="anime-card" data-anime="${escapeHTML(key)}">
      <div class="anime-poster">
        ${poster}
      </div>

      <div class="anime-card-content">
        <h3>${escapeHTML(anime.title)}</h3>

        <p>${escapeHTML(anime.description || "Explore this anime.")}</p>

        <div class="anime-tags">
          ${genres}
          ${languages}
        </div>

        <div class="anime-card-actions">
          <button type="button" class="watch-anime-btn" data-watch="${escapeHTML(key)}">
            Watch Now
          </button>

          <button type="button" class="watchlist-btn" data-save="${escapeHTML(key)}">
            ${saved ? "♥ Saved" : "♡ Watchlist"}
          </button>
        </div>
      </div>
    </article>
  `;
}

/* 7. LIBRARY FILTERS */
function renderLibrary() {
  if (!el.animeGrid) return;

  const search = (el.searchInput?.value || "").trim().toLowerCase();
  const selectedGenre = el.genreFilter?.value || "all";
  const selectedLanguage = el.languageFilter?.value || "all";

  state.filtered = state.anime.filter(anime => {
    const matchesSearch =
      !search ||
      anime.title.toLowerCase().includes(search) ||
      (anime.description || "").toLowerCase().includes(search) ||
      (anime.genres || []).join(" ").toLowerCase().includes(search);

    const matchesGenre =
      selectedGenre === "all" ||
      (anime.genres || []).some(genre =>
        genre.toLowerCase() === selectedGenre.toLowerCase()
      );

    const matchesLanguage =
      selectedLanguage === "all" ||
      (anime.languages || []).some(language =>
        language.toLowerCase() === selectedLanguage.toLowerCase()
      );

    return matchesSearch && matchesGenre && matchesLanguage;
  });

  if (el.animeCount) {
    el.animeCount.textContent = `${state.filtered.length} Anime`;
  }

  el.animeGrid.innerHTML = state.filtered.length
    ? state.filtered.map(animeCard).join("")
    : `<p class="empty-message">No anime found. Try another search.</p>`;
}

/* 8. GENRE BUTTONS */
function setupGenreButtons() {
  document.querySelectorAll("[data-genre]").forEach(button => {
    button.addEventListener("click", () => {
      const genre = button.dataset.genre || "all";

      if (el.genreFilter) {
        const option = [...el.genreFilter.options].find(item =>
          item.value.toLowerCase() === genre.toLowerCase()
        );

        if (option) {
          el.genreFilter.value = option.value;
        } else {
          el.genreFilter.value = "all";
        }
      }

      renderLibrary();
      document.getElementById("library")?.scrollIntoView({
        behavior: "smooth"
      });
    });
  });
}

/* 9. WATCHLIST */
function toggleWatchlist(key) {
  if (state.watchlist.includes(key)) {
    state.watchlist = state.watchlist.filter(item => item !== key);
  } else {
    state.watchlist.push(key);
  }

  saveJSON(STORAGE.watchlist, state.watchlist);
  renderLibrary();
  renderWatchlist();
}

function renderWatchlist() {
  if (!el.watchlistGrid) return;

  const savedAnime = state.anime.filter(anime =>
    state.watchlist.includes(animeKey(anime))
  );

  el.watchlistGrid.innerHTML = savedAnime.length
    ? savedAnime.map(animeCard).join("")
    : `<p class="empty-message">Your watchlist is empty.</p>`;
}

/* 10. CONTINUE WATCHING */
function saveProgress(anime, episode) {
  if (!anime || !episode) return;

  const key = animeKey(anime);

  state.history = state.history.filter(item => item.key !== key);

  state.history.unshift({
    key,
    title: anime.title,
    episode: episode.episode,
    updated: Date.now()
  });

  state.history = state.history.slice(0, 20);
  saveJSON(STORAGE.history, state.history);
  renderContinueWatching();
}

function renderContinueWatching() {
  if (!el.continueGrid) return;

  const items = state.history.map(history => {
    const anime = state.anime.find(item => animeKey(item) === history.key);
    return anime ? { anime, history } : null;
  }).filter(Boolean);

  el.continueGrid.innerHTML = items.length
    ? items.map(({ anime, history }) => `
      <article class="anime-card">
        <div class="anime-card-content">
          <h3>${escapeHTML(anime.title)}</h3>
          <p>Continue from Episode ${Number(history.episode) || 1}</p>
          <button type="button" class="continue-watch-btn"
            data-continue="${escapeHTML(animeKey(anime))}"
            data-episode="${Number(history.episode) || 1}">
            Continue Watching
          </button>
        </div>
      </article>
    `).join("")
    : `<p class="empty-message">Your watch history will appear here.</p>`;
}

/* 11. PLAYER */
function openAnime(key, episodeNumber = null) {
  const anime = state.anime.find(item => animeKey(item) === key);
  if (!anime) return;

  state.currentAnime = anime;

  if (el.playerTitle) el.playerTitle.textContent = anime.title;
  if (el.nowPlayingTitle) el.nowPlayingTitle.textContent = anime.title;
  if (el.playerDescription) {
    el.playerDescription.textContent = anime.description || "";
  }

  renderEpisodes(anime);

  const selectedEpisode = anime.episodes.find(item =>
    Number(item.episode) === Number(episodeNumber)
  ) || anime.episodes[0];

  if (selectedEpisode) playEpisode(selectedEpisode);

  document.getElementById("player")?.scrollIntoView({
    behavior: "smooth"
  });
}

function renderEpisodes(anime) {
  if (!el.episodeSelect) return;

  el.episodeSelect.innerHTML = anime.episodes.map(episode => `
    <option value="${Number(episode.episode)}">
      Episode ${Number(episode.episode)}
    </option>
  `).join("");
}

function playEpisode(episode) {
  if (!episode) return;

  state.currentEpisode = episode;

  if (el.episodeSelect) {
    el.episodeSelect.value = String(episode.episode);
  }

  if (el.video) {
    removeSubtitleTracks();

    if (episode.video_url) {
      el.video.src = episode.video_url;
      el.video.load();

      const savedTime = getSavedTime(
        animeKey(state.currentAnime),
        episode.episode
      );

      if (savedTime > 0) {
        el.video.addEventListener("loadedmetadata", () => {
          try {
            el.video.currentTime = savedTime;
          } catch {}
        }, { once: true });
      }

      el.video.play().catch(() => {
        say(el.playerMessage, "Press Play to start the episode.");
      });
    } else {
      el.video.removeAttribute("src");
      el.video.load();
      say(el.playerMessage, "Video is not uploaded for this episode yet.", true);
    }
  }

  saveProgress(state.currentAnime, episode);
  applySubtitle();
}

function getSavedTime(key, episode) {
  const item = state.history.find(entry =>
    entry.key === key && Number(entry.episode) === Number(episode)
  );
  return Number(item?.time || 0);
}

/* 12. SAVE VIDEO PROGRESS */
function saveVideoTime() {
  if (!el.video || !state.currentAnime || !state.currentEpisode) return;

  const key = animeKey(state.currentAnime);
  const episodeNumber = Number(state.currentEpisode.episode);

  const item = state.history.find(entry =>
    entry.key === key && Number(entry.episode) === episodeNumber
  );

  if (item) {
    item.time = el.video.currentTime || 0;
    item.updated = Date.now();
    saveJSON(STORAGE.history, state.history);
  }
}

/* 13. SUBTITLE SYSTEM */
function removeSubtitleTracks() {
  if (!el.video) return;

  el.video.querySelectorAll("track").forEach(track => track.remove());

  [...el.video.textTracks].forEach(track => {
    track.mode = "disabled";
  });
}

function sameLanguage(a, b) {
  return String(a || "").toLowerCase() === String(b || "").toLowerCase();
}

function getSubtitleRecord() {
  if (!state.currentAnime || !state.currentEpisode || !el.subtitleSelect) {
    return null;
  }

  const selectedLanguage = el.subtitleSelect.value;
  if (!selectedLanguage || selectedLanguage === "off") return null;

  return state.subtitleRecords.find(item =>
    String(item.animeKey || "").toLowerCase() === animeKey(state.currentAnime) &&
    Number(item.episode) === Number(state.currentEpisode.episode) &&
    sameLanguage(item.language, selectedLanguage)
  ) || null;
}

function applySubtitle() {
  if (!el.video || !el.subtitleSelect) return;

  removeSubtitleTracks();

  const selectedLanguage = el.subtitleSelect.value;

  if (!selectedLanguage || selectedLanguage === "off") {
    say(el.subtitleStatus, "Subtitles Off");
    return;
  }

  const record = getSubtitleRecord();

  if (!record?.url) {
    say(el.subtitleStatus, "Subtitle file not available for this episode.", true);
    return;
  }

  const track = document.createElement("track");
  track.kind = "subtitles";
  track.label = selectedLanguage;
  track.srclang = selectedLanguage;
  track.src = record.url;
  track.default = true;

  track.addEventListener("load", () => {
    track.track.mode = "showing";
  });

  el.video.appendChild(track);

  // Also attempt to activate the track after it has been added.
  setTimeout(() => {
    const textTrack = [...el.video.textTracks].find(item =>
      item.language === selectedLanguage
    );

    if (textTrack) textTrack.mode = "showing";
  }, 500);

  say(el.subtitleStatus, `${selectedLanguage} subtitles selected.`);
}

/*
  Subtitle record format in localStorage:
  {
    animeKey: "demon slayer",
    episode: 1,
    language: "en",
    url: "https://your-public-file-url/subtitle.vtt"
  }

  Supported values: ja, en, hi, hi-Latn
  Subtitle files must be WebVTT (.vtt).
*/

/* 14. ADMIN CHECK */
async function checkAdmin(user) {
  state.isAdmin = false;

  if (!user) {
    if (el.adminDashboard) el.adminDashboard.hidden = true;
    return;
  }

  const { data, error } = await db
    .from(ADMIN_TABLE)
    .select("user_id, role")
    .eq("user_id", user.id)
    .maybeSingle();

  if (error) {
    console.error("Admin check:", error);
  }

  state.isAdmin = data?.role === "admin";

  if (el.adminDashboard) {
    el.adminDashboard.hidden = !state.isAdmin;
  }
}

/* 15. AUTH UI */
function updateAuthUI(user) {
  state.currentUser = user || null;

  if (el.user) {
    el.user.textContent = user?.email || "Guest";
  }

  if (el.loginBtn) el.loginBtn.hidden = !!user;
  if (el.signupBtn) el.signupBtn.hidden = !!user;
  if (el.logoutBtn) el.logoutBtn.hidden = !user;

  checkAdmin(user);
}

/* 16. SIGN UP */
async function signUp() {
  const email = el.email?.value.trim();
  const password = el.password?.value || "";
  const confirm = el.confirmPassword?.value;

  if (!email || !password) {
    say(el.accountMessage, "Enter email and password.", true);
    return;
  }

  if (password.length < 6) {
    say(el.accountMessage, "Password must be at least 6 characters.", true);
    return;
  }

  if (confirm && password !== confirm) {
    say(el.accountMessage, "Passwords do not match.", true);
    return;
  }

  say(el.accountMessage, "Creating your account...");

  const { data, error } = await db.auth.signUp({
    email,
    password
  });

  if (error) {
    say(el.accountMessage, error.message, true);
    return;
  }

  say(
    el.accountMessage,
    data.session
      ? "Account created successfully!"
      : "Account created. Check your email to confirm it."
  );
}

/* 17. LOGIN */
async function login() {
  const email = el.email?.value.trim();
  const password = el.password?.value || "";

  if (!email || !password) {
    say(el.accountMessage, "Enter email and password.", true);
    return;
  }

  say(el.accountMessage, "Signing in...");

  const { error } = await db.auth.signInWithPassword({
    email,
    password
  });

  if (error) {
    say(el.accountMessage, error.message, true);
    return;
  }

  say(el.accountMessage, "Login successful!");
}

/* 18. LOGOUT */
async function logout() {
  const { error } = await db.auth.signOut();

  if (error) {
    say(el.accountMessage, error.message, true);
    return;
  }

  state.isAdmin = false;
  if (el.adminDashboard) el.adminDashboard.hidden = true;
  say(el.accountMessage, "You have been logged out.");
}

/* 19. FORGOT PASSWORD */
async function forgotPassword() {
  const email = el.email?.value.trim();

  if (!email) {
    say(el.accountMessage, "Enter your email first.", true);
    return;
  }

  const redirectTo = `${window.location.origin}${window.location.pathname}`;

  const { error } = await db.auth.resetPasswordForEmail(email, {
    redirectTo
  });

  if (error) {
    say(el.accountMessage, error.message, true);
    return;
  }

  say(el.accountMessage, "Password reset link sent to your email.");
}

/* 20. UPDATE PASSWORD */
async function updatePassword() {
  const password = el.newPassword?.value || "";

  if (password.length < 6) {
    say(el.accountMessage, "Password must be at least 6 characters.", true);
    return;
  }

  const { error } = await db.auth.updateUser({ password });

  if (error) {
    say(el.accountMessage, error.message, true);
    return;
  }

  say(el.accountMessage, "Password updated successfully!");
  if (el.newPassword) el.newPassword.value = "";
}

/* 21. UPLOAD FILE TO SUPABASE STORAGE */
async function uploadFile(file, folder) {
  if (!file) return null;

  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
  const filePath = `${folder}/${Date.now()}-${safeName}`;

  const { error } = await db.storage
    .from(STORAGE_BUCKET)
    .upload(filePath, file, {
      cacheControl: "3600",
      upsert: false
    });

  if (error) throw error;

  const { data } = db.storage
    .from(STORAGE_BUCKET)
    .getPublicUrl(filePath);

  return data.publicUrl;
}

/* 22. ADMIN ANIME UPLOAD */
async function uploadAnime(event) {
  event.preventDefault();

  if (!state.currentUser) {
    say(el.uploadMessage, "Please login first.", true);
    return;
  }

  if (!state.isAdmin) {
    say(el.uploadMessage, "Admin access required.", true);
    return;
  }

  const title = el.uploadTitle?.value.trim();
  const description = el.uploadDescription?.value.trim() || "";
  const language = el.uploadLanguage?.value || "Japanese";
  const episode = Number(el.uploadEpisode?.value || 1);
  const videoFile = el.uploadVideo?.files?.[0];
  const posterFile = el.uploadPoster?.files?.[0];

  const genres = [...document.querySelectorAll(
    'input[name="uploadGenre"]:checked'
  )].map(input => input.value);

  if (!title || !videoFile) {
    say(el.uploadMessage, "Enter anime title and select a video.", true);
    return;
  }

  if (!genres.length) {
    say(el.uploadMessage, "Select at least one genre.", true);
    return;
  }

  try {
    say(el.uploadMessage, "Uploading video and poster...");

    const videoURL = await uploadFile(videoFile, "videos");
    const posterURL = posterFile
      ? await uploadFile(posterFile, "posters")
      : "";

    const { error } = await db
      .from(DB_TABLE)
      .insert({
        title,
        description,
        episode,
        genre: genres.join(", "),
        language,
        video_url: videoURL,
        poster_url: posterURL
      });

    if (error) throw error;

    say(el.uploadMessage, "Anime episode uploaded successfully!");

    el.uploadForm?.reset();
    await loadAnime();

  } catch (error) {
    console.error("Upload error:", error);
    say(el.uploadMessage, error.message || "Upload failed.", true);
  }
}

/* 23. NAVIGATION */
function setupNavigation() {
  el.menuBtn?.addEventListener("click", () => {
    el.mainNav?.classList.toggle("open");
  });

  el.mainNav?.querySelectorAll("a").forEach(link => {
    link.addEventListener("click", () => {
      el.mainNav.classList.remove("open");
    });
  });

  el.exploreBtn?.addEventListener("click", () => {
    document.getElementById("library")?.scrollIntoView({
      behavior: "smooth"
    });
  });

  el.heroWatchBtn?.addEventListener("click", () => {
    document.getElementById("library")?.scrollIntoView({
      behavior: "smooth"
    });
  });
}

/* 24. EVENT LISTENERS */
function setupEvents() {
  el.searchInput?.addEventListener("input", renderLibrary);
  el.genreFilter?.addEventListener("change", renderLibrary);
  el.languageFilter?.addEventListener("change", renderLibrary);

  el.loginBtn?.addEventListener("click", login);
  el.signupBtn?.addEventListener("click", signUp);
  el.logoutBtn?.addEventListener("click", logout);

  el.forgotPasswordBtn?.addEventListener("click", forgotPassword);
  el.resetPasswordBtn?.addEventListener("click", updatePassword);

  el.uploadForm?.addEventListener("submit", uploadAnime);

  el.episodeSelect?.addEventListener("change", () => {
    if (!state.currentAnime) return;

    const episode = state.currentAnime.episodes.find(item =>
      Number(item.episode) === Number(el.episodeSelect.value)
    );

    if (episode) playEpisode(episode);
  });

  el.subtitleSelect?.addEventListener("change", applySubtitle);

  el.video?.addEventListener("timeupdate", () => {
    // Save playback position periodically without excessive writes.
    if (Math.floor(el.video.currentTime) % 10 === 0) {
      saveVideoTime();
    }
  });

  el.video?.addEventListener("ended", () => {
    if (!state.currentAnime || !state.currentEpisode) return;

    const currentIndex = state.currentAnime.episodes.findIndex(item =>
      Number(item.episode) === Number(state.currentEpisode.episode)
    );

    const nextEpisode = state.currentAnime.episodes[currentIndex + 1];

    if (nextEpisode) playEpisode(nextEpisode);
  });

  document.addEventListener("click", event => {
    const watchButton = event.target.closest("[data-watch]");
    if (watchButton) {
      openAnime(watchButton.dataset.watch);
      return;
    }

    const saveButton = event.target.closest("[data-save]");
    if (saveButton) {
      toggleWatchlist(saveButton.dataset.save);
      return;
    }

    const continueButton = event.target.closest("[data-continue]");
    if (continueButton) {
      openAnime(
        continueButton.dataset.continue,
        Number(continueButton.dataset.episode)
      );
    }
  });

  setupGenreButtons();
  setupNavigation();
}

/* 25. AUTH SESSION */
function setupAuth() {
  db.auth.onAuthStateChange((_event, session) => {
    updateAuthUI(session?.user || null);
  });
}

/* 26. INITIALIZE APP */
async function initializeApp() {
  setupEvents();
  setupAuth();

  const { data, error } = await db.auth.getSession();

  if (error) {
    console.error("Session error:", error);
  }

  updateAuthUI(data?.session?.user || null);

  await loadAnime();
}

initializeApp().catch(error => {
  console.error("ANIMENOONA initialization error:", error);
  say(el.playerMessage, "App could not start. Check the browser console.", true);
});

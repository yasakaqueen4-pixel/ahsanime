/* =========================================================
   ANIMENOONA — COMPLETE APP.JS
   Supabase + Anime Library + Player + Subtitles
   Watchlist + Continue Watching + Admin Upload
========================================================= */

import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";

/* SUPABASE CONFIG */
const SUPABASE_URL = "https://yvfstkkcetyavpzqytde.supabase.co";
const SUPABASE_KEY = "sb_publishable_NgpGgHlXHz_DdJfsRLA6Ug_InIZwy8D";

const DB_TABLE = "anime_uploads";
const ADMIN_TABLE = "admin_users";
const SUBTITLE_TABLE = "anime_subtitles";
const STORAGE_BUCKET = "anime-media";

const db = createClient(SUPABASE_URL, SUPABASE_KEY);
const $ = id => document.getElementById(id);

/* ELEMENTS */
const el = {
  menuBtn: $("menuBtn"),
  mainNav: $("mainNav"),
  headerLoginBtn: $("headerLoginBtn"),
  logoutBtn: $("logoutBtn"),
  genresBtn: $("genresBtn"),
  genreMenu: $("genreMenu"),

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
  nowPlayingTitle: $("nowPlayingTitle"),
  playerDescription: $("playerDescription"),
  playerMessage: $("playerMessage"),
  episodeSelect: $("episodeSelect"),
  episodeList: $("episodeList"),
  subtitleSelect: $("subtitleSelect"),
  subtitlePreview: $("subtitlePreview"),
  speedSelect: $("speedSelect"),
  qualitySelect: $("qualitySelect"),
  ccToggle: $("ccToggle"),
  fullscreenBtn: $("fullscreenBtn"),
  downloadVideoBtn: $("downloadVideoBtn"),
  downloadSubtitleBtn: $("downloadSubtitleBtn"),

  captionSize: $("captionSize"),
  captionColor: $("captionColor"),
  captionPosition: $("captionPosition"),
  customPosition: $("customPosition"),
  customPositionWrap: $("customPositionWrap"),

  user: $("user"),
  email: $("email"),
  password: $("password"),
  confirmPassword: $("confirmPassword"),
  loginPanel: $("loginPanel"),
  resetPanel: $("resetPanel"),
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
  uploadGenre: $("uploadGenre"),
  uploadLanguage: $("uploadLanguage"),
  uploadEpisode: $("uploadEpisode"),
  uploadVideo: $("uploadVideo"),
  uploadPoster: $("uploadPoster"),
  uploadMessage: $("uploadMessage")
};

/* STATE */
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
    console.error(error);
  }
}

const state = {
  rows: [],
  anime: [],
  user: null,
  isAdmin: false,
  currentAnime: null,
  currentEpisode: null,
  subtitles: [],
  activeTrack: null,
  watchlist: readJSON("animenoona_watchlist", []),
  history: readJSON("animenoona_history", []),
  ccEnabled: true
};

/* HELPERS */
function message(element, text, error = false) {
  if (!element) return;
  element.textContent = text;
  element.style.color = error ? "#ff7185" : "#f5bd36";
}

function safe(value = "") {
  return String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[char]);
}

function normalize(value = "") {
  return String(value).trim().toLowerCase();
}

function unique(values) {
  return [...new Set(values.filter(Boolean))].sort();
}

function scrollTo(id) {
  $(id)?.scrollIntoView({ behavior: "smooth" });
}

function animeKey(title) {
  return normalize(title).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

/* GROUP EPISODES */
function buildAnime(rows) {
  const groups = new Map();

  rows.forEach(row => {
    const key = normalize(row.title);

    if (!groups.has(key)) {
      groups.set(key, {
        title: row.title,
        description: row.description || "",
        genre: row.genre || "",
        language: row.language || "",
        poster_url: row.poster_url || "",
        episodes: []
      });
    }

    const group = groups.get(key);
    group.episodes.push(row);

    if (!group.poster_url && row.poster_url) {
      group.poster_url = row.poster_url;
    }
  });

  state.anime = [...groups.values()];

  state.anime.forEach(anime => {
    anime.episodes.sort((a, b) =>
      Number(a.episode || 0) - Number(b.episode || 0)
    );
  });
}

/* FILTER OPTIONS */
function fillFilters() {
  const genres = unique(
    state.rows.flatMap(row =>
      String(row.genre || "").split(",").map(x => x.trim())
    )
  );

  const languages = unique(state.rows.map(row => row.language));

  const oldGenre = el.genreFilter.value;
  const oldLanguage = el.languageFilter.value;

  el.genreFilter.innerHTML =
    '<option value="">All Genres</option>' +
    genres.map(g => `<option value="${safe(g)}">${safe(g)}</option>`).join("");

  el.languageFilter.innerHTML =
    '<option value="">All Languages</option>' +
    languages.map(l => `<option value="${safe(l)}">${safe(l)}</option>`).join("");

  el.genreFilter.value = oldGenre;
  el.languageFilter.value = oldLanguage;
}

/* ANIME CARD */
function animeCard(anime) {
  const poster = anime.poster_url
    ? `<img class="poster" src="${safe(anime.poster_url)}" alt="${safe(anime.title)}" loading="lazy">`
    : `<div class="poster-placeholder">${safe(anime.title)}</div>`;

  const key = animeKey(anime.title);
  const saved = state.watchlist.includes(key);

  return `
    <article class="anime-card">
      ${poster}
      <div class="card-info">
        <h3>${safe(anime.title)}</h3>
        <p>${safe(anime.genre || "Anime")} · ${anime.episodes.length} Episodes</p>
        <div class="card-buttons">
          <button class="gold-btn" data-play="${safe(key)}">Watch</button>
          <button class="outline-btn" data-save="${safe(key)}">
            ${saved ? "Saved" : "+ List"}
          </button>
        </div>
      </div>
    </article>
  `;
}

/* RENDER LIBRARY */
function renderLibrary() {
  const search = normalize(el.searchInput.value);
  const genre = normalize(el.genreFilter.value);
  const language = normalize(el.languageFilter.value);

  const filtered = state.anime.filter(anime => {
    const matchesSearch =
      normalize(anime.title).includes(search) ||
      normalize(anime.description).includes(search);

    const matchesGenre = !genre ||
      String(anime.genre).split(",").some(g => normalize(g) === genre);

    const matchesLanguage = !language ||
      normalize(anime.language) === language;

    return matchesSearch && matchesGenre && matchesLanguage;
  });

  el.animeGrid.innerHTML = filtered.length
    ? filtered.map(animeCard).join("")
    : '<p class="muted">No anime found. Upload anime or change your filters.</p>';

  el.animeCount.textContent = `${filtered.length} titles`;

  renderWatchlist();
  renderContinue();
}

/* WATCHLIST */
function renderWatchlist() {
  const items = state.anime.filter(anime =>
    state.watchlist.includes(animeKey(anime.title))
  );

  el.watchlistGrid.innerHTML = items.length
    ? items.map(animeCard).join("")
    : '<p class="muted">Your watchlist is empty.</p>';
}

function toggleWatchlist(key) {
  if (state.watchlist.includes(key)) {
    state.watchlist = state.watchlist.filter(x => x !== key);
  } else {
    state.watchlist.push(key);
  }

  saveJSON("animenoona_watchlist", state.watchlist);
  renderLibrary();
}

/* CONTINUE WATCHING */
function renderContinue() {
  const items = state.history
    .map(item => {
      const anime = state.anime.find(a => animeKey(a.title) === item.key);
      return anime ? { ...anime, lastEpisode: item.episode } : null;
    })
    .filter(Boolean);

  el.continueGrid.innerHTML = items.length
    ? items.map(anime => `
      <article class="anime-card">
        ${anime.poster_url
          ? `<img class="poster" src="${safe(anime.poster_url)}" alt="" loading="lazy">`
          : `<div class="poster-placeholder">${safe(anime.title)}</div>`}
        <div class="card-info">
          <h3>${safe(anime.title)}</h3>
          <p>Continue Episode ${Number(anime.lastEpisode.episode || 1)}</p>
          <button class="gold-btn" data-resume="${safe(animeKey(anime.title))}">Continue</button>
        </div>
      </article>
    `).join("")
    : '<p class="muted">Your watching history will appear here.</p>';
}

/* LOAD EPISODES */
function showEpisodes(anime) {
  el.episodeSelect.innerHTML = anime.episodes.map(row => `
    <option value="${safe(row.id)}">
      Episode ${Number(row.episode || 1)}
    </option>
  `).join("");

  el.episodeList.innerHTML = anime.episodes.map(row => `
    <button class="episode-item" data-episode="${safe(row.id)}">
      Episode ${Number(row.episode || 1)}
    </button>
  `).join("");
}

/* OPEN ANIME */
function openAnime(key, episodeId = null) {
  const anime = state.anime.find(a => animeKey(a.title) === key);
  if (!anime) return;

  state.currentAnime = anime;
  showEpisodes(anime);

  const selected = episodeId
    ? anime.episodes.find(row => String(row.id) === String(episodeId))
    : anime.episodes[0];

  if (selected) {
    playEpisode(selected);
  }

  scrollTo("player");
}

/* PLAY EPISODE */
async function playEpisode(row) {
  if (!row?.video_url) {
    message(el.playerMessage, "Video URL is missing.", true);
    return;
  }

  state.currentEpisode = row;
  state.subtitles = [];
  state.activeTrack = null;

  el.nowPlayingTitle.textContent =
    `${state.currentAnime.title} — Episode ${row.episode}`;

  el.playerDescription.textContent = row.description || state.currentAnime.description || "";

  el.animeVideo.pause();
  el.animeVideo.removeAttribute("src");
  el.animeVideo.querySelectorAll("track").forEach(track => track.remove());

  el.animeVideo.src = row.video_url;
  el.animeVideo.load();

  el.episodeSelect.value = String(row.id);

  document.querySelectorAll(".episode-item").forEach(button => {
    button.classList.toggle(
      "active",
      button.dataset.episode === String(row.id)
    );
  });

  const key = animeKey(state.currentAnime.title);
  const old = state.history.filter(item => item.key !== key);

  state.history = [
    ...old,
    { key, episode: row, updated: Date.now() }
  ];

  saveJSON("animenoona_history", state.history);
  renderContinue();

  message(el.playerMessage, "Loading video and subtitles...");

  await loadSubtitles(row.id);
}

/* LOAD SUBTITLES BY EPISODE ID */
async function loadSubtitles(episodeId) {
  el.subtitleSelect.innerHTML = '<option value="">Off</option>';

  const { data, error } = await db
    .from(SUBTITLE_TABLE)
    .select("*")
    .eq("episode_id", episodeId);

  if (error) {
    console.error("Subtitle error:", error);
    message(el.playerMessage, "Video ready. No subtitles found.");
    return;
  }

  state.subtitles = data || [];

  const labels = {
    "hi-latn": "Hinglish (Roman)",
    "hinglish": "Hinglish (Roman)",
    "hi": "Hindi Sub",
    "en": "English Sub",
    "ja": "Japanese Sub"
  };

  state.subtitles.forEach((sub, index) => {
    const option = document.createElement("option");
    option.value = String(index);

    const language = normalize(sub.language);
    option.textContent = labels[language] || sub.language || "Subtitle";

    el.subtitleSelect.appendChild(option);
  });

  message(
    el.playerMessage,
    state.subtitles.length
      ? "Subtitles loaded."
      : "Video ready. No subtitles available for this episode."
  );
}

/* ACTIVATE SUBTITLE */
async function activateSubtitle(index) {
  el.animeVideo.querySelectorAll("track").forEach(track => track.remove());

  state.activeTrack = null;
  el.subtitlePreview.style.display = "none";

  if (index === "") return;

  const sub = state.subtitles[Number(index)];
  if (!sub?.subtitle_url) return;

  const track = document.createElement("track");
  track.kind = "subtitles";
  track.label = sub.language || "Subtitle";
  track.srclang = normalize(sub.language).startsWith("hi") ? "hi" : "en";
  track.src = sub.subtitle_url;
  track.default = true;

  el.animeVideo.appendChild(track);

  track.addEventListener("load", () => {
    const tracks = el.animeVideo.textTracks;

    for (let i = 0; i < tracks.length; i++) {
      tracks[i].mode = "disabled";
    }

    if (tracks.length) {
      tracks[tracks.length - 1].mode = state.ccEnabled ? "showing" : "disabled";
    }

    state.activeTrack = tracks[tracks.length - 1] || null;
    message(el.playerMessage, "Subtitle activated.");
  });

  track.addEventListener("error", () => {
    message(el.playerMessage, "Subtitle file could not be loaded.", true);
  });
}

/* CAPTION PREVIEW */
function updateCaptionPreview() {
  const preview = el.subtitlePreview;

  preview.style.fontSize = `${el.captionSize.value}px`;
  preview.style.color = el.captionColor.value;

  const position = el.captionPosition.value;
  el.customPositionWrap.classList.toggle("hidden", position !== "custom");

  if (position === "top") {
    preview.style.top = "8%";
    preview.style.bottom = "auto";
  } else if (position === "middle") {
    preview.style.top = "50%";
    preview.style.bottom = "auto";
    preview.style.transform = "translate(-50%, -50%)";
  } else if (position === "lower") {
    preview.style.top = "auto";
    preview.style.bottom = "20%";
    preview.style.transform = "translateX(-50%)";
  } else if (position === "bottom") {
    preview.style.top = "auto";
    preview.style.bottom = "5%";
    preview.style.transform = "translateX(-50%)";
  } else {
    preview.style.top = "auto";
    preview.style.bottom = `${el.customPosition.value}%`;
    preview.style.transform = "translateX(-50%)";
  }

  preview.style.display = "block";
}

/* PLAYER CONTROLS */
el.subtitleSelect.addEventListener("change", () => {
  activateSubtitle(el.subtitleSelect.value);
});

el.speedSelect.addEventListener("change", () => {
  el.animeVideo.playbackRate = Number(el.speedSelect.value);
});

el.ccToggle.addEventListener("click", () => {
  state.ccEnabled = !state.ccEnabled;

  if (state.activeTrack) {
    state.activeTrack.mode = state.ccEnabled ? "showing" : "disabled";
  }

  message(el.playerMessage, state.ccEnabled ? "CC enabled." : "CC disabled.");
});

el.fullscreenBtn.addEventListener("click", async () => {
  const video = el.animeVideo;

  try {
    if (document.fullscreenElement) {
      await document.exitFullscreen();
    } else if (video.requestFullscreen) {
      await video.requestFullscreen();
    } else if (video.webkitEnterFullscreen) {
      video.webkitEnterFullscreen();
    }
  } catch (error) {
    console.error(error);
  }
});

/* QUALITY NOTE */
el.qualitySelect.addEventListener("change", () => {
  const selected = el.qualitySelect.value;

  if (selected === "auto") {
    message(el.playerMessage, "Auto quality selected. Source controls available quality.");
  } else {
    message(
      el.playerMessage,
      "Quality selection needs a separate video URL for this resolution. Your current episode has one video URL.",
      true
    );
  }
});

/* DOWNLOAD VIDEO */
el.downloadVideoBtn.addEventListener("click", () => {
  if (!state.currentEpisode?.video_url) {
    message(el.playerMessage, "Select an episode first.", true);
    return;
  }

  const link = document.createElement("a");
  link.href = state.currentEpisode.video_url;
  link.download = `AnimeNoona-Episode-${state.currentEpisode.episode}.mp4`;
  link.target = "_blank";
  link.rel = "noopener";
  document.body.appendChild(link);
  link.click();
  link.remove();

  message(el.playerMessage, "Download opened. Browser or storage permissions may affect it.");
});

/* DOWNLOAD SUBTITLE */
el.downloadSubtitleBtn.addEventListener("click", async () => {
  const sub = state.subtitles[Number(el.subtitleSelect.value)];

  if (!sub?.subtitle_url) {
    message(el.playerMessage, "Select a subtitle first.", true);
    return;
  }

  try {
    const response = await fetch(sub.subtitle_url);
    if (!response.ok) throw new Error("Subtitle download failed");

    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");

    link.href = url;
    link.download = `AnimeNoona-${sub.language || "subtitle"}.vtt`;

    link.click();
    URL.revokeObjectURL(url);
  } catch (error) {
    window.open(sub.subtitle_url, "_blank", "noopener");
    message(el.playerMessage, "Subtitle opened in browser.");
  }
});

/* CAPTION SETTINGS */
[
  el.captionSize,
  el.captionColor,
  el.captionPosition,
  el.customPosition
].forEach(input => input.addEventListener("input", updateCaptionPreview));

updateCaptionPreview();

/* VIDEO EVENTS */
el.animeVideo.addEventListener("error", () => {
  if (state.currentEpisode) {
    message(
      el.playerMessage,
      "Video could not play. Check the Supabase video URL, file format and Storage permissions.",
      true
    );
  }
});

/* CARD BUTTON EVENTS */
document.addEventListener("click", event => {
  const play = event.target.closest("[data-play]");
  const save = event.target.closest("[data-save]");
  const resume = event.target.closest("[data-resume]");
  const episode = event.target.closest("[data-episode]");
  const genre = event.target.closest("[data-genre]");

  if (play) openAnime(play.dataset.play);
  if (save) toggleWatchlist(save.dataset.save);
  if (resume) openAnime(resume.dataset.resume);

  if (episode) {
    const row = state.currentAnime?.episodes.find(
      item => String(item.id) === episode.dataset.episode
    );

    if (row) playEpisode(row);
  }

  if (genre) {
    el.genreFilter.value = genre.dataset.genre;
    renderLibrary();
    scrollTo("discover");
    el.genreMenu.classList.add("hidden");
  }
});

/* FILTER EVENTS */
el.searchInput.addEventListener("input", renderLibrary);
el.genreFilter.addEventListener("change", renderLibrary);
el.languageFilter.addEventListener("change", renderLibrary);

/* NAVIGATION */
el.menuBtn.addEventListener("click", () => {
  el.mainNav.classList.toggle("open");
});

el.mainNav.querySelectorAll("a").forEach(link => {
  link.addEventListener("click", () => el.mainNav.classList.remove("open"));
});

el.genresBtn.addEventListener("click", () => {
  el.genreMenu.classList.toggle("hidden");
});

el.exploreBtn.addEventListener("click", () => scrollTo("discover"));
el.heroWatchBtn.addEventListener("click", () => scrollTo("discover"));

el.headerLoginBtn.addEventListener("click", () => scrollTo("account"));

/* AUTH: CHECK ADMIN */
async function checkAdmin(user) {
  if (!user) return false;

  const { data, error } = await db
    .from(ADMIN_TABLE)
    .select("role")
    .eq("user_id", user.id)
    .maybeSingle();

  if (error) {
    console.error("Admin check:", error);
    return false;
  }

  return data?.role === "admin";
}

/* UPDATE AUTH UI */
async function updateAuthUI(user) {
  state.user = user || null;

  if (!user) {
    state.isAdmin = false;
    el.user.textContent = "Guest";
    el.headerLoginBtn.classList.remove("hidden");
    el.logoutBtn.classList.add("hidden");
    el.adminDashboard.classList.add("hidden");
    return;
  }

  state.isAdmin = await checkAdmin(user);

  // Email is deliberately not shown in the public header.
  el.user.textContent = "Logged in";
  el.headerLoginBtn.classList.add("hidden");
  el.logoutBtn.classList.remove("hidden");
  el.adminDashboard.classList.toggle("hidden", !state.isAdmin);
}

/* LOGIN */
el.loginBtn.addEventListener("click", async () => {
  const email = el.email.value.trim();
  const password = el.password.value;

  if (!email || !password) {
    message(el.accountMessage, "Enter email and password.", true);
    return;
  }

  message(el.accountMessage, "Logging in...");

  const { data, error } = await db.auth.signInWithPassword({
    email,
    password
  });

  if (error) {
    message(el.accountMessage, error.message, true);
    return;
  }

  await updateAuthUI(data.user);
  message(el.accountMessage, "Login successful.");
});

/* SIGNUP */
el.signupBtn.addEventListener("click", async () => {
  const email = el.email.value.trim();
  const password = el.password.value;
  const confirm = el.confirmPassword.value;

  if (!email || password.length < 6) {
    message(el.accountMessage, "Enter email and password (minimum 6 characters).", true);
    return;
  }

  if (password !== confirm) {
    message(el.accountMessage, "Passwords do not match.", true);
    return;
  }

  message(el.accountMessage, "Creating account...");

  const { data, error } = await db.auth.signUp({
    email,
    password
  });

  if (error) {
    message(el.accountMessage, error.message, true);
    return;
  }

  if (data.user && data.session) {
    await updateAuthUI(data.user);
  }

  message(el.accountMessage, "Account created. Check your email if confirmation is required.");
});

/* FORGOT PASSWORD */
el.forgotPasswordBtn.addEventListener("click", async () => {
  const email = el.email.value.trim();

  if (!email) {
    message(el.accountMessage, "Enter your email address first.", true);
    return;
  }

  const { error } = await db.auth.resetPasswordForEmail(email, {
    redirectTo: window.location.origin + window.location.pathname
  });

  message(
    el.accountMessage,
    error ? error.message : "Password reset email sent.",
    Boolean(error)
  );
});

/* PASSWORD RESET */
el.resetPasswordBtn.addEventListener("click", async () => {
  const password = el.newPassword.value;

  if (password.length < 6) {
    message(el.accountMessage, "Password must have at least 6 characters.", true);
    return;
  }

  const { error } = await db.auth.updateUser({ password });

  if (error) {
    message(el.accountMessage, error.message, true);
    return;
  }

  el.newPassword.value = "";
  el.resetPanel.classList.add("hidden");
  el.loginPanel.classList.remove("hidden");
  message(el.accountMessage, "Password updated successfully.");
});

/* LOGOUT */
el.logoutBtn.addEventListener("click", async () => {
  const { error } = await db.auth.signOut();

  if (error) {
    message(el.accountMessage, error.message, true);
    return;
  }

  await updateAuthUI(null);
  message(el.accountMessage, "Logged out.");
});

/* AUTH STATE */
db.auth.onAuthStateChange(async (event, session) => {
  if (event === "PASSWORD_RECOVERY") {
    el.loginPanel.classList.add("hidden");
    el.resetPanel.classList.remove("hidden");
  }

  await updateAuthUI(session?.user || null);
});

/* ADMIN UPLOAD */
el.uploadForm.addEventListener("submit", async event => {
  event.preventDefault();

  if (!state.user || !state.isAdmin) {
    message(el.uploadMessage, "Admin login required.", true);
    return;
  }

  const title = el.uploadTitle.value.trim();
  const episode = Number(el.uploadEpisode.value);
  const videoFile = el.uploadVideo.files[0];
  const posterFile = el.uploadPoster.files[0];

  if (!title || !episode || !videoFile) {
    message(el.uploadMessage, "Title, episode and video are required.", true);
    return;
  }

  message(el.uploadMessage, "Uploading video...");

  try {
    const safeName = title.replace(/[^a-z0-9]+/gi, "-").toLowerCase();
    const videoPath = `videos/${safeName}-episode-${episode}-${Date.now()}.${videoFile.name.split(".").pop()}`;

    const videoUpload = await db.storage
      .from(STORAGE_BUCKET)
      .upload(videoPath, videoFile, {
        cacheControl: "3600",
        upsert: false,
        contentType: videoFile.type
      });

    if (videoUpload.error) throw videoUpload.error;

    const videoResult = db.storage
      .from(STORAGE_BUCKET)
      .getPublicUrl(videoPath);

    let posterUrl = "";

    if (posterFile) {
      message(el.uploadMessage, "Uploading poster...");

      const posterPath = `posters/${safeName}-${Date.now()}.${posterFile.name.split(".").pop()}`;

      const posterUpload = await db.storage
        .from(STORAGE_BUCKET)
        .upload(posterPath, posterFile, {
          cacheControl: "3600",
          upsert: false,
          contentType: posterFile.type
        });

      if (posterUpload.error) throw posterUpload.error;

      posterUrl = db.storage
        .from(STORAGE_BUCKET)
        .getPublicUrl(posterPath).data.publicUrl;
    }

    message(el.uploadMessage, "Saving anime information...");

    const { error } = await db.from(DB_TABLE).insert({
      title,
      description: el.uploadDescription.value.trim(),
      episode,
      genre: el.uploadGenre.value,
      language: el.uploadLanguage.value,
      video_url: videoResult.data.publicUrl,
      poster_url: posterUrl
    });

    if (error) throw error;

    el.uploadForm.reset();
    message(el.uploadMessage, "Episode uploaded successfully!");

    await loadAnime();
  } catch (error) {
    console.error("Upload error:", error);
    message(el.uploadMessage, error.message || "Upload failed.", true);
  }
});

/* LOAD ANIME FROM SUPABASE */
async function loadAnime() {
  message(el.libraryMessage, "Loading AnimeNoona library...");

  const { data, error } = await db
    .from(DB_TABLE)
    .select("*")
    .order("created_at", { ascending: false });

  if (error) {
    console.error(error);
    message(el.libraryMessage, "Could not load anime. Check Supabase permissions.", true);
    return;
  }

  state.rows = data || [];

  buildAnime(state.rows);
  fillFilters();
  renderLibrary();

  message(
    el.libraryMessage,
    state.rows.length
      ? `${state.rows.length} episodes loaded.`
      : "No episodes uploaded yet."
  );
}

/* START APP */
async function startApp() {
  message(el.libraryMessage, "Connecting to AnimeNoona...");

  const { data } = await db.auth.getSession();
  await updateAuthUI(data.session?.user || null);
  await loadAnime();
}

startApp();

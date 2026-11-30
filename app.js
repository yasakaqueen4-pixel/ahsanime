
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

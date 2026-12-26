
import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";

/* ==========================================
   ANIMENOONA — SUPABASE CONFIG
========================================== */

const SUPABASE_URL = "https://yvfstkkcetyavpzqytde.supabase.co";
const SUPABASE_KEY = "sb_publishable_NgpGgHlXHz_DdJfsRLA6Ug_InIZwy8D";

const DB_TABLE = "anime_uploads";
const ADMIN_TABLE = "admin_users";
const SUBTITLE_TABLE = "anime_subtitles";
const STORAGE_BUCKET = "anime-media";

const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

const $ = (id) => document.getElementById(id);

let currentUser = null;
let isAdmin = false;
let animeRows = [];
let selectedAnime = null;
let selectedEpisode = null;

const WATCHLIST_KEY = "animenoona_watchlist";
const HISTORY_KEY = "animenoona_history";

const SUBTITLE_LANGUAGES = {
  ja: "Japanese Sub",
  en: "English Sub",
  hi: "Hindi Sub",
  "hi-Latn": "Hinglish (Roman)"
};

/* ==========================================
   HELPERS
========================================== */

function escapeHTML(value = "") {
  return String(value).replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[char]);
}

function getWatchlist() {
  try {
    return JSON.parse(localStorage.getItem(WATCHLIST_KEY) || "[]");
  } catch {
    return [];
  }
}

function saveWatchlist(list) {
  localStorage.setItem(WATCHLIST_KEY, JSON.stringify(list));
}

function getHistory() {
  try {
    return JSON.parse(localStorage.getItem(HISTORY_KEY) || "[]");
  } catch {
    return [];
  }
}

function showMessage(element, message, isError = false) {
  if (!element) return;
  element.textContent = message;
  element.style.color = isError ? "#ff7777" : "#f5bd36";
}

function setUploadBusy(busy) {
  const button = $("uploadButton");
  if (!button) return;

  button.disabled = busy;
  button.textContent = busy ? "Uploading..." : "Upload Anime Episode";
}

function getFileExtension(file) {
  const name = file.name || "";
  const extension = name.split(".").pop().toLowerCase();
  return /^[a-z0-9]+$/.test(extension) ? extension : "";
}

function makeStoragePath(folder, file) {
  const extension = getFileExtension(file);
  const safeName = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  return `${folder}/${safeName}${extension ? "." + extension : ""}`;
}

function groupAnime(rows) {
  const groups = new Map();

  rows.forEach((row) => {
    const key = String(row.title || "").trim().toLowerCase();

    if (!key) return;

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

    if (!group.poster_url && row.poster_url) {
      group.poster_url = row.poster_url;
    }

    if (!group.description && row.description) {
      group.description = row.description;
    }

    group.episodes.push(row);
  });

  return [...groups.values()].map((anime) => {
    anime.episodes.sort((a, b) => Number(a.episode) - Number(b.episode));
    return anime;
  });
}

/* ==========================================
   AUTHENTICATION
========================================== */

function openAuth() {
  $("authModal").hidden = false;
}

function closeAuth() {
  $("authModal").hidden = true;
}

function showLoginTab() {
  $("loginForm").hidden = false;
  $("signupForm").hidden = true;
  $("resetPasswordForm").hidden = true;

  $("showLoginTab").classList.add("active");
  $("showSignupTab").classList.remove("active");
  $("authTitle").textContent = "Sign in";
  showMessage($("accountMessage"), "");
}

function showSignupTab() {
  $("loginForm").hidden = true;
  $("signupForm").hidden = false;
  $("resetPasswordForm").hidden = true;

  $("showLoginTab").classList.remove("active");
  $("showSignupTab").classList.add("active");
  $("authTitle").textContent = "Create account";
  showMessage($("accountMessage"), "");
}

async function checkAdmin(user) {
  if (!user) return false;

  const { data, error } = await supabase
    .from(ADMIN_TABLE)
    .select("user_id, role")
    .eq("user_id", user.id)
    .maybeSingle();

  if (error) {
    console.error("Admin check:", error.message);
    return false;
  }

  return data?.role === "admin";
}

async function updateAccountUI() {
  $("user").textContent = currentUser ? "Signed in" : "Guest";
  $("userRole").textContent = isAdmin ? "Administrator" : "Viewer";
  $("logoutBtn").hidden = !currentUser;
  $("openLoginBtn").hidden = !!currentUser;
  $("adminDashboard").hidden = !isAdmin;
}

async function refreshSession() {
  const { data, error } = await supabase.auth.getSession();

  if (error) console.error(error.message);

  currentUser = data?.session?.user || null;
  isAdmin = await checkAdmin(currentUser);

  await updateAccountUI();
}

$("loginForm").addEventListener("submit", async (event) => {
  event.preventDefault();

  const email = $("email").value.trim();
  const password = $("password").value;

  showMessage($("accountMessage"), "Signing in...");

  const { data, error } = await supabase.auth.signInWithPassword({
    email,
    password
  });

  if (error) {
    showMessage($("accountMessage"), error.message, true);
    return;
  }

  currentUser = data.user;
  isAdmin = await checkAdmin(currentUser);

  await updateAccountUI();
  closeAuth();
  await loadAnime();
});

$("signupForm").addEventListener("submit", async (event) => {
  event.preventDefault();

  const email = $("signupEmail").value.trim();
  const password = $("signupPassword").value;
  const confirmPassword = $("confirmPassword").value;

  if (password.length < 6) {
    showMessage($("accountMessage"), "Password must be at least 6 characters.", true);
    return;
  }

  if (password !== confirmPassword) {
    showMessage($("accountMessage"), "Passwords do not match.", true);
    return;
  }

  showMessage($("accountMessage"), "Creating account...");

  const { data, error } = await supabase.auth.signUp({
    email,
    password
  });

  if (error) {
    showMessage($("accountMessage"), error.message, true);
    return;
  }

  if (data.session) {
    currentUser = data.user;
    isAdmin = await checkAdmin(currentUser);
    await updateAccountUI();
    closeAuth();
  } else {
    showMessage(
      $("accountMessage"),
      "Account created. Check your email to confirm your account."
    );
  }
});

$("forgotPasswordBtn").addEventListener("click", async () => {
  const email = $("email").value.trim();

  if (!email) {
    showMessage($("accountMessage"), "Enter your email first.", true);
    return;
  }

  showMessage($("accountMessage"), "Sending reset email...");

  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: window.location.origin + window.location.pathname
  });

  if (error) {
    showMessage($("accountMessage"), error.message, true);
  } else {
    showMessage($("accountMessage"), "Password reset link sent. Check your email.");
  }
});

$("resetPasswordForm").addEventListener("submit", async (event) => {
  event.preventDefault();

  const password = $("newPassword").value;

  if (password.length < 6) {
    showMessage($("accountMessage"), "Password must be at least 6 characters.", true);
    return;
  }

  const { error } = await supabase.auth.updateUser({ password });

  if (error) {
    showMessage($("accountMessage"), error.message, true);
    return;
  }

  showMessage($("accountMessage"), "Password updated successfully.");
  $("newPassword").value = "";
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
  showLoginTab();
  openAuth();
});

$("closeAuthBtn").addEventListener("click", closeAuth);
$("showLoginTab").addEventListener("click", showLoginTab);
$("showSignupTab").addEventListener("click", showSignupTab);

/* ==========================================
   ADMIN — VIDEO AND POSTER UPLOAD
========================================== */

$("uploadForm").addEventListener("submit", async (event) => {
  event.preventDefault();

  if (!currentUser) {
    showMessage($("uploadMessage"), "Please sign in first.", true);
    openAuth();
    return;
  }

  isAdmin = await checkAdmin(currentUser);

  if (!isAdmin) {
    showMessage($("uploadMessage"), "Admin permission required.", true);
    return;
  }

  const title = $("uploadTitle").value.trim();
  const description = $("uploadDescription").value.trim();
  const genre = $("uploadGenre").value;
  const language = $("uploadLanguage").value;
  const episode = Number($("uploadEpisode").value);
  const videoFile = $("uploadVideo").files[0];
  const posterFile = $("uploadPoster").files[0];

  if (!title || !episode || episode < 1 || !videoFile) {
    showMessage($("uploadMessage"), "Enter anime title, episode number and video.", true);
    return;
  }

  if (!Number.isInteger(episode)) {
    showMessage($("uploadMessage"), "Episode number must be a whole number.", true);
    return;
  }

  if (!videoFile.type.startsWith("video/")) {
    showMessage($("uploadMessage"), "Choose a valid video file.", true);
    return;
  }

  if (videoFile.size > 50 * 1024 * 1024) {
    showMessage($("uploadMessage"), "Video size must be 50 MB or less.", true);
    return;
  }

  if (posterFile) {
    if (!posterFile.type.startsWith("image/")) {
      showMessage($("uploadMessage"), "Choose a valid poster image.", true);
      return;
    }

    if (posterFile.size > 5 * 1024 * 1024) {
      showMessage($("uploadMessage"), "Poster size must be 5 MB or less.", true);
      return;
    }
  }

  setUploadBusy(true);
  $("uploadProgress").hidden = false;
  $("uploadProgressBar").style.width = "0%";
  $("uploadProgressText").textContent = "Uploading video...";

  let videoPath = null;
  let posterPath = null;

  try {
    /* Upload video */
    videoPath = makeStoragePath("videos", videoFile);

    const { error: videoError } = await supabase.storage
      .from(STORAGE_BUCKET)
      .upload(videoPath, videoFile, {
        cacheControl: "3600",
        upsert: false,
        contentType: videoFile.type
      });

    if (videoError) throw new Error("Video upload failed: " + videoError.message);

    $("uploadProgressBar").style.width = "65%";

    /* Upload poster if selected */
    let posterURL = null;

    if (posterFile) {
      $("uploadProgressText").textContent = "Uploading poster...";

      posterPath = makeStoragePath("posters", posterFile);

      const { error: posterError } = await supabase.storage
        .from(STORAGE_BUCKET)
        .upload(posterPath, posterFile, {
          cacheControl: "3600",
          upsert: false,
          contentType: posterFile.type
        });

      if (posterError) throw new Error("Poster upload failed: " + posterError.message);

      const { data: posterData } = supabase.storage
        .from(STORAGE_BUCKET)
        .getPublicUrl(posterPath);

      posterURL = posterData.publicUrl;
    }

    const { data: videoData } = supabase.storage
      .from(STORAGE_BUCKET)
      .getPublicUrl(videoPath);

    $("uploadProgressBar").style.width = "85%";
    $("uploadProgressText").textContent = "Saving anime details...";

    /* Save episode row in existing table */
    const { error: insertError } = await supabase
      .from(DB_TABLE)
      .insert({
        title,
        description,
        episode,
        genre,
        language,
        video_url: videoData.publicUrl,
        poster_url: posterURL
      });

    if (insertError) {
      /* Remove uploaded files if database insert fails */
      await supabase.storage.from(STORAGE_BUCKET).remove(
        [videoPath, ...(posterPath ? [posterPath] : [])]
      );

      throw new Error("Database save failed: " + insertError.message);
    }

    $("uploadProgressBar").style.width = "100%";
    $("uploadProgressText").textContent = "Upload complete.";

    showMessage($("uploadMessage"), "Anime episode uploaded successfully!");

    $("uploadForm").reset();

    await loadAnime();

  } catch (error) {
    console.error("Anime upload error:", error);
    showMessage($("uploadMessage"), error.message || "Upload failed.", true);
  } finally {
    setUploadBusy(false);
  }
});

/* ==========================================
   LOAD ANIME LIBRARY
========================================== */

async function loadAnime() {
  $("animeGrid").innerHTML = '<div class="empty-state">Loading anime library...</div>';

  const { data, error } = await supabase
    .from(DB_TABLE)
    .select("id,title,description,episode,genre,language,video_url,poster_url,created_at")
    .order("created_at", { ascending: false });

  if (error) {
    console.error("Anime load error:", error);
    $("animeGrid").innerHTML =
      '<div class="empty-state">Could not load anime. Check Supabase permissions.</div>';
    return;
  }

  animeRows = data || [];
  renderAnime();
  renderWatchlist();
  renderHistory();
}

function renderAnime() {
  const animeList = groupAnime(animeRows);
  const search = $("searchInput").value.trim().toLowerCase();
  const genre = $("genreFilter").value;
  const language = $("languageFilter").value;

  const filtered = animeList.filter((anime) => {
    const matchesSearch =
      !search ||
      anime.title.toLowerCase().includes(search) ||
      anime.description.toLowerCase().includes(search);

    const matchesGenre =
      genre === "all" ||
      String(anime.genre).toLowerCase() === genre.toLowerCase();

    const matchesLanguage =
      language === "all" ||
      anime.episodes.some((ep) => ep.language === language);

    return matchesSearch && matchesGenre && matchesLanguage;
  });

  $("animeCount").textContent = `${filtered.length} titles`;

  if (!filtered.length) {
    $("animeGrid").innerHTML = '<div class="empty-state">No anime found.</div>';
    return;
  }

  $("animeGrid").innerHTML = filtered.map((anime) => {
    const title = escapeHTML(anime.title);
    const poster = anime.poster_url
      ? `<img class="anime-poster" src="${escapeHTML(anime.poster_url)}" alt="${title}" loading="lazy">`
      : `<div class="poster-placeholder">${title.charAt(0).toUpperCase()}</div>`;

    return `
      <article class="anime-card" data-title="${title}">
        ${poster}
        <div class="anime-card-info">
          <h3>${title}</h3>
          <p>${escapeHTML(anime.genre || "Anime")} · ${anime.episodes.length} episode(s)</p>
          <div class="card-actions">
            <button class="btn btn-gold play-anime" type="button">Watch</button>
            <button class="btn btn-outline save-anime" type="button">Save</button>
          </div>
        </div>
      </article>
    `;
  }).join("");

  $("animeGrid").querySelectorAll(".anime-card").forEach((card) => {
    const anime = filtered.find(
      (item) => item.title.toLowerCase() === card.dataset.title.toLowerCase()
    );

    card.querySelector(".play-anime").addEventListener("click", () => {
      playAnime(anime);
    });

    card.querySelector(".save-anime").addEventListener("click", () => {
      toggleWatchlist(anime.title);
    });
  });
}

/* ==========================================
   PLAYER AND EPISODES
========================================== */

function playAnime(anime) {
  if (!anime || !anime.episodes.length) return;

  selectedAnime = anime;

  $("playerTitle").textContent = anime.title;
  $("playerDescription").textContent = anime.description || "";

  $("episodeSelect").innerHTML = anime.episodes.map((episode) => `
    <option value="${escapeHTML(episode.id)}">
      Episode ${escapeHTML(episode.episode)}
    </option>
  `).join("");

  playEpisode(anime.episodes[0]);

  $("player").scrollIntoView({ behavior: "smooth" });
}

async function playEpisode(episode) {
  if (!episode?.video_url) {
    showMessage($("playerMessage"), "Video URL is missing.", true);
    return;
  }

  selectedEpisode = episode;

  const video = $("animeVideo");
  const message = $("playerMessage");

  message.textContent = "Loading episode...";
  message.style.display = "grid";

  video.pause();
  video.removeAttribute("src");
  video.querySelectorAll("track").forEach((track) => track.remove());
  video.load();

  video.src = episode.video_url;
  video.load();

  $("episodeSelect").value = String(episode.id);
  $("playerTitle").textContent = selectedAnime?.title || episode.title;
  $("playerDescription").textContent = episode.description || "";

  await loadSubtitles(episode.id);

  saveHistory({
    title: episode.title,
    episode: episode.episode,
    video_url: episode.video_url,
    poster_url: episode.poster_url || "",
    episode_id: episode.id
  });
}

$("animeVideo").addEventListener("loadeddata", () => {
  $("playerMessage").style.display = "none";
});

$("animeVideo").addEventListener("error", () => {
  $("playerMessage").textContent =
    "Video could not play. Check the video URL, file format and Supabase Storage permissions.";
  $("playerMessage").style.display = "grid";
});

$("episodeSelect").addEventListener("change", () => {
  if (!selectedAnime) return;

  const episode = selectedAnime.episodes.find(
    (item) => String(item.id) === $("episodeSelect").value
  );

  if (episode) playEpisode(episode);
});

/* ==========================================
   SUBTITLE LOADING
========================================== */

async function loadSubtitles(episodeId) {
  const select = $("subtitleSelect");
  const video = $("animeVideo");

  select.value = "off";
  video.querySelectorAll("track").forEach((track) => track.remove());

  showMessage($("subtitleStatus"), "Loading subtitles...");

  const { data, error } = await supabase
    .from(SUBTITLE_TABLE)
    .select("id,episode_id,language,subtitle_url")
    .eq("episode_id", episodeId);

  if (error) {
    console.error("Subtitle load error:", error.message);
    showMessage($("subtitleStatus"), "Subtitles unavailable.");
    return;
  }

  const available = data || [];

  for (const subtitle of available) {
    const label = SUBTITLE_LANGUAGES[subtitle.language] || subtitle.language;

    const track = document.createElement("track");
    track.kind = "subtitles";
    track.label = label;
    track.srclang = subtitle.language;
    track.src = subtitle.subtitle_url;

    video.appendChild(track);
  }

  showMessage(
    $("subtitleStatus"),
    available.length ? "Subtitles available." : "No subtitles uploaded for this episode."
  );
}

$("subtitleSelect").addEventListener("change", () => {
  const video = $("animeVideo");
  const selected = $("subtitleSelect").value;

  for (const track of video.textTracks) {
    track.mode = "disabled";
  }

  if (selected === "off") {
    showMessage($("subtitleStatus"), "Subtitles off");
    return;
  }

  const tracks = [...video.querySelectorAll("track")];
  const chosen = tracks.find((track) => track.srclang === selected);

  if (!chosen) {
    showMessage($("subtitleStatus"), "This subtitle is not available.", true);
    return;
  }

  const trackIndex = tracks.indexOf(chosen);

  if (video.textTracks[trackIndex]) {
    video.textTracks[trackIndex].mode = "showing";
    showMessage($("subtitleStatus"), `${chosen.label} enabled.`);
  }
});

/* ==========================================
   WATCHLIST
========================================== */

function toggleWatchlist(title) {
  let list = getWatchlist();

  if (list.includes(title)) {
    list = list.filter((item) => item !== title);
  } else {
    list.push(title);
  }

  saveWatchlist(list);
  renderWatchlist();

  const button = $("watchlistBtn");
  if (selectedAnime?.title === title && button) {
    button.textContent = list.includes(title) ? "Remove from Watchlist" : "Add to Watchlist";
  }
}

function renderWatchlist() {
  const list = getWatchlist();

  const items = groupAnime(animeRows).filter((anime) => list.includes(anime.title));

  if (!items.length) {
    $("watchlistGrid").innerHTML = '<div class="empty-state">Your watchlist is empty.</div>';
    return;
  }

  $("watchlistGrid").innerHTML = items.map((anime) => `
    <article class="anime-card">
      ${anime.poster_url
        ? `<img class="anime-poster" src="${escapeHTML(anime.poster_url)}" alt="${escapeHTML(anime.title)}" loading="lazy">`
        : `<div class="poster-placeholder">${escapeHTML(anime.title.charAt(0))}</div>`}
      <div class="anime-card-info">
        <h3>${escapeHTML(anime.title)}</h3>
        <div class="card-actions">
          <button class="btn btn-gold watch-saved" type="button">Watch</button>
          <button class="btn btn-outline remove-saved" type="button">Remove</button>
        </div>
      </div>
    </article>
  `).join("");

  [...$("watchlistGrid").querySelectorAll(".anime-card")].forEach((card, index) => {
    card.querySelector(".watch-saved").addEventListener("click", () => playAnime(items[index]));
    card.querySelector(".remove-saved").addEventListener("click", () => {
      toggleWatchlist(items[index].title);
      renderAnime();
    });
  });
}

$("watchlistBtn").addEventListener("click", () => {
  if (!selectedAnime) return;
  toggleWatchlist(selectedAnime.title);
});

/* ==========================================
   CONTINUE WATCHING
========================================== */

function saveHistory(item) {
  let history = getHistory();

  history = history.filter((old) => old.episode_id !== item.episode_id);
  history.unshift(item);

  localStorage.setItem(HISTORY_KEY, JSON.stringify(history.slice(0, 20)));
  renderHistory();
}

function renderHistory() {
  const history = getHistory();

  if (!history.length) {
    $("continueGrid").innerHTML =
      '<div class="empty-state">Your watch history will appear here.</div>';
    return;
  }

  $("continueGrid").innerHTML = history.map((item) => `
    <article class="anime-card">
      ${item.poster_url
        ? `<img class="anime-poster" src="${escapeHTML(item.poster_url)}" alt="${escapeHTML(item.title)}" loading="lazy">`
        : `<div class="poster-placeholder">${escapeHTML((item.title || "A").charAt(0))}</div>`}
      <div class="anime-card-info">
        <h3>${escapeHTML(item.title)}</h3>
        <p>Episode ${escapeHTML(item.episode)}</p>
        <div class="card-actions">
          <button class="btn btn-gold continue-play" type="button">Continue</button>
        </div>
      </div>
    </article>
  `).join("");

  [...$("continueGrid").querySelectorAll(".anime-card")].forEach((card, index) => {
    card.querySelector(".continue-play").addEventListener("click", () => {
      const historyItem = history[index];
      const anime = groupAnime(animeRows).find(
        (item) => item.title.toLowerCase() === historyItem.title.toLowerCase()
      );

      if (anime) {
        selectedAnime = anime;
        $("playerTitle").textContent = anime.title;
        $("playerDescription").textContent = anime.description || "";
        $("episodeSelect").innerHTML = anime.episodes.map((episode) => `
          <option value="${escapeHTML(episode.id)}">
            Episode ${escapeHTML(episode.episode)}
          </option>
        `).join("");

        const episode = anime.episodes.find(
          (item) => String(item.id) === String(historyItem.episode_id)
        );

        if (episode) playEpisode(episode);
        else playAnime(anime);
      } else {
        $("animeVideo").src = historyItem.video_url;
        $("animeVideo").load();
        $("playerTitle").textContent = historyItem.title;
      }

      $("player").scrollIntoView({ behavior: "smooth" });
    });
  });
}

/* ==========================================
   SEARCH AND FILTERS
========================================== */

$("searchInput").addEventListener("input", renderAnime);
$("genreFilter").addEventListener("change", renderAnime);
$("languageFilter").addEventListener("change", renderAnime);

/* ==========================================
   MOBILE MENU
========================================== */

$("menuToggle").addEventListener("click", () => {
  document.querySelector(".sidebar").classList.toggle("menu-open");
});

document.querySelectorAll(".sidebar-nav a").forEach((link) => {
  link.addEventListener("click", () => {
    document.querySelector(".sidebar").classList.remove("menu-open");

    document.querySelectorAll(".sidebar-nav a").forEach((item) => {
      item.classList.remove("active");
    });

    link.classList.add("active");
  });
});

/* ==========================================
   PASSWORD RECOVERY ROUTE
========================================== */

supabase.auth.onAuthStateChange((event) => {
  if (event === "PASSWORD_RECOVERY") {
    openAuth();
    $("loginForm").hidden = true;
    $("signupForm").hidden = true;
    $("resetPasswordForm").hidden = false;
    $("authTitle").textContent = "Set new password";
  }
});

/* ==========================================
   START APP
========================================== */

async function startApp() {
  await refreshSession();
  await loadAnime();
}

startApp();

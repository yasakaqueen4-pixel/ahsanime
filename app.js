
import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";

/* =========================
   SUPABASE CONFIGURATION
========================= */

const SUPABASE_URL = "https://yvfstkkcetyavpzqytde.supabase.co";
const SUPABASE_KEY = "sb_publishable_NgpGgHlXHz_DdJfsRLA6Ug_InIZwy8D";
const BUCKET = "anime-media";

const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

/* =========================
   APP STATE
========================= */

let animeRows = [];
let currentUser = null;
let isAdmin = false;
let currentAnime = null;
let currentEpisode = null;
let currentSubtitles = [];
let activeSubtitleUrl = null;

const WATCHLIST_KEY = "animenoona_watchlist";
const HISTORY_KEY = "animenoona_history";

const $ = id => document.getElementById(id);

const escapeHTML = value =>
  String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[char]);

function message(element, text, isError = false) {
  if (!element) return;
  element.textContent = text;
  element.style.color = isError ? "#ed4141" : "#f5bd36";
}

function getWatchlist() {
  try {
    return JSON.parse(localStorage.getItem(WATCHLIST_KEY)) || [];
  } catch {
    return [];
  }
}

function saveWatchlist(list) {
  localStorage.setItem(WATCHLIST_KEY, JSON.stringify(list));
}

function getHistory() {
  try {
    return JSON.parse(localStorage.getItem(HISTORY_KEY)) || [];
  } catch {
    return [];
  }
}

function saveHistory(item) {
  const history = getHistory().filter(x => x.id !== item.id);
  history.unshift({
    id: item.id,
    title: item.title,
    poster_url: item.poster_url,
    video_url: item.video_url,
    episode: item.episode,
    genre: item.genre,
    language: item.language,
    watched_at: Date.now()
  });
  localStorage.setItem(HISTORY_KEY, JSON.stringify(history.slice(0, 30)));
}

/* =========================
   NAVIGATION
========================= */

function showSection(name) {
  document.querySelectorAll("[data-section]").forEach(section => {
    section.hidden = section.dataset.section !== name;
  });

  document.querySelectorAll("[data-nav]").forEach(button => {
    button.classList.toggle("active", button.dataset.nav === name);
  });

  if (name === "watchlist") renderWatchlist();
  if (name === "continue") renderContinueWatching();
  if (name === "admin") renderAdmin();

  if (location.hash !== `#${name}`) {
    history.replaceState(null, "", `#${name}`);
  }
}

document.querySelectorAll("[data-nav]").forEach(button => {
  button.addEventListener("click", () => showSection(button.dataset.nav));
});

$("menuToggle")?.addEventListener("click", () => {
  $("sidebar")?.classList.toggle("open");
});

/* =========================
   AUTHENTICATION
========================= */

function openAuth(mode = "login") {
  $("authModal")?.classList.add("open");
  showAuthTab(mode);
}

function closeAuth() {
  $("authModal")?.classList.remove("open");
}

function showAuthTab(mode) {
  const login = mode === "login";
  const signup = mode === "signup";
  const reset = mode === "reset";

  if ($("authTitle")) {
    $("authTitle").textContent =
      login ? "Login" : signup ? "Create Account" : "Reset Password";
  }

  if ($("loginForm")) $("loginForm").hidden = !login;
  if ($("signupForm")) $("signupForm").hidden = !signup;
  if ($("resetPasswordForm")) $("resetPasswordForm").hidden = !reset;
}

$("openLoginBtn")?.addEventListener("click", () => openAuth("login"));
$("closeAuthBtn")?.addEventListener("click", closeAuth);
$("showLoginTab")?.addEventListener("click", () => showAuthTab("login"));
$("showSignupTab")?.addEventListener("click", () => showAuthTab("signup"));
$("forgotPasswordBtn")?.addEventListener("click", () => showAuthTab("reset"));

$("loginForm")?.addEventListener("submit", async event => {
  event.preventDefault();

  const email = $("email")?.value.trim();
  const password = $("password")?.value;

  message($("accountMessage"), "Logging in...");

  const { error } = await supabase.auth.signInWithPassword({
    email,
    password
  });

  if (error) {
    message($("accountMessage"), error.message, true);
    return;
  }

  message($("accountMessage"), "Login successful.");
  closeAuth();
  await refreshUser();
});

$("signupForm")?.addEventListener("submit", async event => {
  event.preventDefault();

  const email = $("signupEmail")?.value.trim();
  const password = $("signupPassword")?.value;
  const confirm = $("confirmPassword")?.value;

  if (password !== confirm) {
    message($("accountMessage"), "Passwords do not match.", true);
    return;
  }

  message($("accountMessage"), "Creating account...");

  const { error } = await supabase.auth.signUp({
    email,
    password
  });

  if (error) {
    message($("accountMessage"), error.message, true);
    return;
  }

  message($("accountMessage"), "Account created. Check your email if confirmation is required.");
});

$("resetPasswordForm")?.addEventListener("submit", async event => {
  event.preventDefault();

  const email = $("email")?.value.trim();

  if (!email) {
    message($("accountMessage"), "Enter your email first.", true);
    return;
  }

  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: location.origin + location.pathname
  });

  message(
    $("accountMessage"),
    error ? error.message : "Password reset email sent.",
    !!error
  );
});

$("logoutBtn")?.addEventListener("click", async () => {
  await supabase.auth.signOut();
  await refreshUser();
});

async function refreshUser() {
  const { data } = await supabase.auth.getUser();
  currentUser = data.user || null;
  isAdmin = false;

  if (currentUser) {
    const { data: adminRow, error } = await supabase
      .from("admin_users")
      .select("role")
      .eq("user_id", currentUser.id)
      .maybeSingle();

    isAdmin = !error && adminRow?.role === "admin";
  }

  if ($("user")) {
    $("user").textContent = currentUser ? "Logged in" : "Guest";
  }

  if ($("userRole")) {
    $("userRole").textContent = isAdmin ? "Admin" : "";
  }

  if ($("openLoginBtn")) $("openLoginBtn").hidden = !!currentUser;
  if ($("logoutBtn")) $("logoutBtn").hidden = !currentUser;
  if ($("adminDashboard")) $("adminDashboard").hidden = !isAdmin;

  renderAdmin();
}

/* =========================
   LOAD ANIME
========================= */

async function loadAnime() {
  const { data, error } = await supabase
    .from("anime_uploads")
    .select("*")
    .order("created_at", { ascending: false });

  if (error) {
    console.error(error);
    message($("playerMessage"), "Could not load anime: " + error.message, true);
    return;
  }

  animeRows = data || [];
  renderAnime();
  renderContinueWatching();
  renderWatchlist();
  renderAdmin();
}

function renderAnime() {
  const grid = $("animeGrid");
  if (!grid) return;

  const search = ($("searchInput")?.value || "").toLowerCase().trim();
  const genre = $("genreFilter")?.value || "";
  const language = $("languageFilter")?.value || "";

  const filtered = animeRows.filter(anime => {
    const matchesSearch =
      !search ||
      String(anime.title || "").toLowerCase().includes(search) ||
      String(anime.description || "").toLowerCase().includes(search);

    const genres = String(anime.genre || "")
      .split(",")
      .map(x => x.trim().toLowerCase());

    const matchesGenre = !genre ||
      genres.includes(genre.toLowerCase());

    const matchesLanguage = !language ||
      String(anime.language || "").toLowerCase() === language.toLowerCase();

    return matchesSearch && matchesGenre && matchesLanguage;
  });

  if ($("animeCount")) $("animeCount").textContent = filtered.length;

  grid.innerHTML = filtered.length
    ? filtered.map(anime => animeCard(anime)).join("")
    : `<p class="empty-state">No anime found.</p>`;

  grid.querySelectorAll("[data-play]").forEach(button => {
    button.addEventListener("click", () => {
      const anime = animeRows.find(x => x.id === button.dataset.play);
      if (anime) playAnime(anime);
    });
  });
}

function animeCard(anime) {
  const poster = anime.poster_url
    ? `<img class="anime-poster" src="${escapeHTML(anime.poster_url)}" alt="${escapeHTML(anime.title)}" loading="lazy">`
    : `<div class="poster-placeholder">AnimeNoona</div>`;

  return `
    <article class="anime-card">
      <button class="anime-card-poster" data-play="${escapeHTML(anime.id)}">
        ${poster}
      </button>
      <div class="anime-card-info">
        <h3>${escapeHTML(anime.title)}</h3>
        <div class="anime-card-badges">
          <span class="anime-badge">${escapeHTML(anime.language || "Anime")}</span>
          <span class="anime-badge">Episode ${escapeHTML(anime.episode || "1")}</span>
        </div>
        <button class="play-anime-btn" data-play="${escapeHTML(anime.id)}">Watch Now</button>
      </div>
    </article>
  `;
}

$("searchInput")?.addEventListener("input", renderAnime);
$("genreFilter")?.addEventListener("change", renderAnime);
$("languageFilter")?.addEventListener("change", renderAnime);

/* =========================
   PLAYER
========================= */

async function playAnime(anime) {
  currentAnime = anime;
  currentEpisode = anime;

  const video = $("animeVideo");
  if (!video) return;

  video.pause();
  video.removeAttribute("src");
  video.load();

  video.src = anime.video_url || "";
  video.load();

  if ($("playerTitle")) {
    $("playerTitle").textContent =
      `${anime.title} - Episode ${anime.episode || "1"}`;
  }

  if ($("playerDescription")) {
    $("playerDescription").textContent = anime.description || "";
  }

  if ($("playerMessage")) {
    $("playerMessage").textContent = anime.video_url
      ? "Video ready. Press play."
      : "No video URL available.";
  }

  const watchlist = getWatchlist();
  if ($("watchlistBtn")) {
    $("watchlistBtn").textContent = watchlist.includes(anime.id)
      ? "Remove from Watchlist"
      : "Add to Watchlist";
  }

  saveHistory(anime);
  await loadEpisodeSubtitles(anime.id);
  showSection("player");
}

$("watchlistBtn")?.addEventListener("click", () => {
  if (!currentAnime) return;

  const list = getWatchlist();
  const exists = list.includes(currentAnime.id);

  saveWatchlist(
    exists
      ? list.filter(id => id !== currentAnime.id)
      : [...list, currentAnime.id]
  );

  $("watchlistBtn").textContent = exists
    ? "Add to Watchlist"
    : "Remove from Watchlist";

  renderWatchlist();
});

$("speedSelect")?.addEventListener("change", event => {
  if ($("animeVideo")) {
    $("animeVideo").playbackRate = Number(event.target.value) || 1;
  }
});

$("qualitySelect")?.addEventListener("change", event => {
  if (event.target.value === "auto") {
    message($("playerMessage"), "Using the uploaded video quality.");
  } else {
    message(
      $("playerMessage"),
      "This video has one uploaded source. Other quality versions are not available.",
      true
    );
    event.target.value = "auto";
  }
});

$("animeVideo")?.addEventListener("error", () => {
  message(
    $("playerMessage"),
    "Video could not play. Check the video URL and browser-supported format (MP4/H.264 is recommended).",
    true
  );
});

$("animeVideo")?.addEventListener("ended", () => {
  if (currentAnime) saveHistory(currentAnime);
});

/* =========================
   EPISODES
========================= */

async function loadEpisodes(anime) {
  const select = $("episodeSelect");
  if (!select) return;

  const { data, error } = await supabase
    .from("anime_uploads")
    .select("*")
    .eq("title", anime.title)
    .order("episode", { ascending: true });

  if (error || !data?.length) {
    select.innerHTML = `<option value="${escapeHTML(anime.id)}">Episode ${escapeHTML(anime.episode || "1")}</option>`;
    return;
  }

  select.innerHTML = data.map(item => `
    <option value="${escapeHTML(item.id)}" ${item.id === anime.id ? "selected" : ""}>
      Episode ${escapeHTML(item.episode || "1")}
    </option>
  `).join("");
}

$("episodeSelect")?.addEventListener("change", event => {
  const episode = animeRows.find(x => x.id === event.target.value);
  if (episode) playAnime(episode);
});

/* =========================
   SUBTITLES
========================= */

async function loadEpisodeSubtitles(episodeId) {
  const select = $("subtitleSelect");
  currentSubtitles = [];
  activeSubtitleUrl = null;

  if (select) {
    select.innerHTML = `
      <option value="off">Subtitles Off</option>
      <option value="ja">Japanese</option>
      <option value="en">English</option>
      <option value="hi">Hindi</option>
      <option value="hi-Latn">Hinglish (Roman Hindi)</option>
    `;
    select.value = "off";
  }

  if ($("downloadSubtitleBtn")) $("downloadSubtitleBtn").disabled = true;

  const { data, error } = await supabase
    .from("anime_subtitles")
    .select("*")
    .eq("episode_id", episodeId);

  if (error) {
    console.warn("Subtitle loading:", error.message);
    message($("subtitleStatus"), "Subtitle data could not be loaded.", true);
    return;
  }

  currentSubtitles = data || [];

  if ($("subtitleStatus")) {
    message(
      $("subtitleStatus"),
      currentSubtitles.length
        ? "Subtitle tracks loaded."
        : "No subtitles available for this episode."
    );
  }

  if (select) {
    const languages = [...new Set(
      currentSubtitles.map(row => row.language).filter(Boolean)
    )];

    const options = [
      ["off", "Subtitles Off"],
      ["ja", "Japanese"],
      ["en", "English"],
      ["hi", "Hindi"],
      ["hi-Latn", "Hinglish (Roman Hindi)"]
    ];

    select.innerHTML = options
      .map(([value, label]) => {
        const available = languages.some(lang =>
          String(lang).toLowerCase() === value.toLowerCase()
        );
        return `<option value="${value}" ${available ? "" : "disabled"}>${label}${available ? "" : " (not available)"}</option>`;
      }).join("");
  }
}

function subtitleContent(row) {
  return row.subtitle_content ||
    row.content ||
    row.subtitle_text ||
    row.text ||
    "";
}

function subtitleLanguage(row) {
  return String(row.language || "").toLowerCase();
}

$("subtitleSelect")?.addEventListener("change", event => {
  const language = event.target.value;

  const video = $("animeVideo");
  if (!video) return;

  [...video.querySelectorAll("track[data-animenoona]")].forEach(track => track.remove());

  if (language === "off") {
    message($("subtitleStatus"), "Subtitles turned off.");
    return;
  }

  const row = currentSubtitles.find(
    item => subtitleLanguage(item) === language.toLowerCase()
  );

  if (!row) {
    message($("subtitleStatus"), "This subtitle is not available.", true);
    return;
  }

  const content = subtitleContent(row);

  if (content) {
    const blob = new Blob([content], { type: "text/vtt" });
    activeSubtitleUrl = URL.createObjectURL(blob);

    const track = document.createElement("track");
    track.kind = "subtitles";
    track.label = language;
    track.srclang = language === "hi-Latn" ? "hi" : language;
    track.src = activeSubtitleUrl;
    track.default = true;
    track.dataset.animenoona = "true";
    video.appendChild(track);

    track.addEventListener("load", () => {
      if (track.track) track.track.mode = "showing";
    });

    message($("subtitleStatus"), "Subtitle selected.");
    if ($("downloadSubtitleBtn")) $("downloadSubtitleBtn").disabled = false;
    return;
  }

  if (row.subtitle_url) {
    const track = document.createElement("track");
    track.kind = "subtitles";
    track.label = language;
    track.srclang = language === "hi-Latn" ? "hi" : language;
    track.src = row.subtitle_url;
    track.default = true;
    track.dataset.animenoona = "true";
    video.appendChild(track);

    message($("subtitleStatus"), "Subtitle selected.");
    if ($("downloadSubtitleBtn")) $("downloadSubtitleBtn").disabled = false;
    return;
  }

  message($("subtitleStatus"), "Subtitle row has no readable subtitle content or URL.", true);
});

/* =========================
   CAPTION STYLE & PREVIEW
========================= */

function updateCaptionStyle() {
  const video = $("animeVideo");
  const preview = $("captionPreviewBox");
  const previewText = $("captionPreviewText");

  const size = Number($("captionFontSize")?.value || 22);
  const color = $("captionColor")?.value || "#ffffff";
  const position = $("captionPosition")?.value || "bottom";
  const custom = Number($("customCaptionPosition")?.value || 80);

  const apply = element => {
    if (!element) return;

    element.style.setProperty("--caption-size", `${size}px`);
    element.style.setProperty("--caption-color", color);

    if (position === "top") {
      element.style.setProperty("--caption-position", "10%");
    } else if (position === "middle") {
      element.style.setProperty("--caption-position", "50%");
    } else if (position === "lower") {
      element.style.setProperty("--caption-position", "75%");
    } else if (position === "custom") {
      element.style.setProperty("--caption-position", `${custom}%`);
    } else {
      element.style.setProperty("--caption-position", "90%");
    }
  };

  apply(video);
  apply(preview);

  if (previewText) {
    previewText.style.fontSize = `${size}px`;
    previewText.style.color = color;
  }
}

["captionFontSize", "captionColor", "captionPosition", "customCaptionPosition"]
  .forEach(id => $(id)?.addEventListener("input", updateCaptionStyle));

$("captionPosition")?.addEventListener("change", event => {
  if ($("customCaptionPosition")) {
    $("customCaptionPosition").disabled = event.target.value !== "custom";
  }
  updateCaptionStyle();
});

updateCaptionStyle();

/* =========================
   DOWNLOADS
========================= */

$("downloadVideoBtn")?.addEventListener("click", () => {
  if (!currentAnime?.video_url) {
    message($("playerMessage"), "Video URL not available.", true);
    return;
  }

  const link = document.createElement("a");
  link.href = currentAnime.video_url;
  link.download = `${currentAnime.title || "anime"}-episode-${currentAnime.episode || 1}.mp4`;
  link.target = "_blank";
  link.rel = "noopener";
  link.click();
});

$("downloadSubtitleBtn")?.addEventListener("click", () => {
  const language = $("subtitleSelect")?.value;
  const row = currentSubtitles.find(
    item => subtitleLanguage(item) === String(language).toLowerCase()
  );

  if (!row) {
    message($("subtitleStatus"), "Select an available subtitle first.", true);
    return;
  }

  const content = subtitleContent(row);

  if (content) {
    const blob = new Blob([content], { type: "text/vtt;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `episode-${currentAnime?.episode || 1}-${language}.vtt`;
    link.click();
    URL.revokeObjectURL(url);
  } else if (row.subtitle_url) {
    window.open(row.subtitle_url, "_blank", "noopener");
  } else {
    message($("subtitleStatus"), "Subtitle file is not available for download.", true);
  }
});

/* =========================
   WATCHLIST & CONTINUE
========================= */

function renderWatchlist() {
  const grid = $("watchlistGrid");
  if (!grid) return;

  const ids = getWatchlist();
  const items = animeRows.filter(anime => ids.includes(anime.id));

  grid.innerHTML = items.length
    ? items.map(anime => animeCard(anime)).join("")
    : `<p class="empty-state">Your watchlist is empty.</p>`;

  grid.querySelectorAll("[data-play]").forEach(button => {
    button.addEventListener("click", () => {
      const anime = animeRows.find(x => x.id === button.dataset.play);
      if (anime) playAnime(anime);
    });
  });
}

function renderContinueWatching() {
  const grid = $("continueGrid");
  if (!grid) return;

  const history = getHistory();
  const items = history
    .map(item => animeRows.find(anime => anime.id === item.id) || item)
    .filter(item => item.video_url);

  grid.innerHTML = items.length
    ? items.map(anime => animeCard(anime)).join("")
    : `<p class="empty-state">No watch history yet.</p>`;

  grid.querySelectorAll("[data-play]").forEach(button => {
    button.addEventListener("click", () => {
      const anime = items.find(x => x.id === button.dataset.play);
      if (anime) playAnime(anime);
    });
  });
}

/* =========================
   ADMIN ACCESS
========================= */

function renderAdmin() {
  const panel = $("adminDashboard");
  if (panel) panel.hidden = !isAdmin;

  if (!isAdmin) return;

  const list = $("adminAnimeList");
  if (!list) return;

  list.innerHTML = animeRows.map(anime => `
    <div class="admin-anime-item">
      <span>${escapeHTML(anime.title)} - Episode ${escapeHTML(anime.episode || "1")}</span>
      <button type="button" data-edit="${escapeHTML(anime.id)}">Edit</button>
      <button type="button" data-delete="${escapeHTML(anime.id)}">Delete</button>
    </div>
  `).join("");

  list.querySelectorAll("[data-edit]").forEach(button => {
    button.addEventListener("click", () => {
      const anime = animeRows.find(x => x.id === button.dataset.edit);
      if (anime) startEdit(anime);
    });
  });

  list.querySelectorAll("[data-delete]").forEach(button => {
    button.addEventListener("click", () => deleteAnime(button.dataset.delete));
  });
}

async function requireAdmin() {
  if (!currentUser || !isAdmin) {
    throw new Error("Admin permission required.");
  }
}

/* =========================
   STORAGE UPLOAD
========================= */

async function uploadFile(file, folder) {
  if (!file) return null;

  const extension = file.name.split(".").pop().toLowerCase();
  const fileName = `${folder}/${crypto.randomUUID()}.${extension}`;

  const { error } = await supabase.storage
    .from(BUCKET)
    .upload(fileName, file, {
      cacheControl: "3600",
      upsert: false
    });

  if (error) throw error;

  const { data } = supabase.storage
    .from(BUCKET)
    .getPublicUrl(fileName);

  return data.publicUrl;
}

function updateUploadProgress(percent, text) {
  if ($("uploadProgressBar")) {
    $("uploadProgressBar").style.width = `${percent}%`;
  }
  if ($("uploadProgressText")) {
    $("uploadProgressText").textContent = text;
  }
}

$("uploadForm")?.addEventListener("submit", async event => {
  event.preventDefault();

  try {
    await requireAdmin();

    const title = $("uploadTitle")?.value.trim();
    const episode = $("uploadEpisode")?.value || "1";
    const genre = $("uploadGenre")?.value || "";
    const language = $("uploadLanguage")?.value || "";
    const description = $("uploadDescription")?.value.trim() || "";
    const videoFile = $("uploadVideo")?.files?.[0];
    const posterFile = $("uploadPoster")?.files?.[0];

    if (!title || !videoFile) {
      message($("uploadMessage"), "Anime title and video are required.", true);
      return;
    }

    if (!videoFile.type.startsWith("video/")) {
      message($("uploadMessage"), "Select a valid video file.", true);
      return;
    }

    if ($("uploadButton")) $("uploadButton").disabled = true;

    updateUploadProgress(10, "Uploading video...");
    const videoUrl = await uploadFile(videoFile, "videos");

    updateUploadProgress(65, "Uploading poster...");
    const posterUrl = await uploadFile(posterFile, "posters");

    updateUploadProgress(85, "Saving anime details...");

    const { error } = await supabase
      .from("anime_uploads")
      .insert({
        title,
        episode,
        genre,
        language,
        description,
        video_url: videoUrl,
        poster_url: posterUrl
      });

    if (error) throw error;

    updateUploadProgress(100, "Upload complete.");
    message($("uploadMessage"), "Anime uploaded successfully.");
    $("uploadForm").reset();

    await loadAnime();
  } catch (error) {
    console.error(error);
    message($("uploadMessage"), error.message, true);
  } finally {
    if ($("uploadButton")) $("uploadButton").disabled = false;
  }
});

/* =========================
   EDIT ANIME
========================= */

function startEdit(anime) {
  if (!isAdmin) return;

  if ($("editAnimePanel")) $("editAnimePanel").hidden = false;

  $("editAnimeId").value = anime.id;
  $("editTitle").value = anime.title || "";
  $("editEpisode").value = anime.episode || "1";
  $("editGenre").value = anime.genre || "";
  $("editLanguage").value = anime.language || "";
  $("editDescription").value = anime.description || "";
  $("editPoster").value = "";
  $("editVideo").value = "";

  $("editAnimePanel")?.scrollIntoView({ behavior: "smooth" });
}

$("cancelEditBtn")?.addEventListener("click", () => {
  if ($("editAnimePanel")) $("editAnimePanel").hidden = true;
});

$("editAnimeForm")?.addEventListener("submit", async event => {
  event.preventDefault();

  try {
    await requireAdmin();

    const id = $("editAnimeId").value;
    const updates = {
      title: $("editTitle").value.trim(),
      episode: $("editEpisode").value,
      genre: $("editGenre").value,
      language: $("editLanguage").value,
      description: $("editDescription").value.trim()
    };

    const posterFile = $("editPoster")?.files?.[0];
    const videoFile = $("editVideo")?.files?.[0];

    if (posterFile) updates.poster_url = await uploadFile(posterFile, "posters");
    if (videoFile) updates.video_url = await uploadFile(videoFile, "videos");

    const { error } = await supabase
      .from("anime_uploads")
      .update(updates)
      .eq("id", id);

    if (error) throw error;

    message($("adminManageMessage"), "Anime updated.");
    if ($("editAnimePanel")) $("editAnimePanel").hidden = true;
    await loadAnime();
  } catch (error) {
    message($("adminManageMessage"), error.message, true);
  }
});

/* =========================
   DELETE ANIME
========================= */

async function deleteAnime(id) {
  try {
    await requireAdmin();

    if (!confirm("Delete this anime entry?")) return;

    const { error } = await supabase
      .from("anime_uploads")
      .delete()
      .eq("id", id);

    if (error) throw error;

    message($("adminManageMessage"), "Anime entry deleted.");
    await loadAnime();
  } catch (error) {
    message($("adminManageMessage"), error.message, true);
  }
}

/* =========================
   START APP
========================= */

async function init() {
  await refreshUser();
  await loadAnime();

  const section = location.hash.replace("#", "");
  if (section) showSection(section);
  else showSection("home");

  supabase.auth.onAuthStateChange(() => {
    setTimeout(refreshUser, 0);
  });
}

init();

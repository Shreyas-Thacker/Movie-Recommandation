/**
 * Movie Recommendation System — Frontend JS
 * Handles API calls, rendering, ratings, and recommendations
 */

const API = "https://movie-recommandation-2-bmva.onrender.com/api";

// ── State ──────────────────────────────────────────────
let state = {
  allMovies: [],
  genres: [],
  activeGenre: "All",
  activeRecTab: "content",
  userId: "user_" + Math.random().toString(36).slice(2, 7),
  userRatings: {},       // { movieId: star }
  openMovie: null,
  searchQuery: "",
};

// ── DOM refs ────────────────────────────────────────────
const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => document.querySelectorAll(sel);

// ── Boot ───────────────────────────────────────────────
window.addEventListener("DOMContentLoaded", async () => {
  // Show user id in header
  $("#user-id").textContent = state.userId;

  // Wire up search
  $("#search-input").addEventListener("input", (e) => {
    state.searchQuery = e.target.value.trim().toLowerCase();
    renderBrowse();
  });

  // Wire up rec tabs
  $$(".rec-tab").forEach((tab) => {
    tab.addEventListener("click", () => {
      $$(".rec-tab").forEach((t) => t.classList.remove("active"));
      tab.classList.add("active");
      state.activeRecTab = tab.dataset.tab;
      loadRecommendations();
    });
  });

  // Wire up modal close
  $("#modal-overlay").addEventListener("click", (e) => {
    if (e.target === $("#modal-overlay")) closeModal();
  });
  $("#modal-close").addEventListener("click", closeModal);
  $("#rate-submit").addEventListener("click", submitRating);

  // Load everything
  await loadMovies();
  await loadGenres();
  await loadRecommendations();
});

// ── API Helpers ─────────────────────────────────────────
async function apiFetch(path) {
  try {
    const res = await fetch(API + path);
    if (!res.ok) throw new Error("HTTP " + res.status);
    return res.json();
  } catch (err) {
    console.error("API error:", path, err);
    return null;
  }
}

async function apiPost(path, body) {
  try {
    const res = await fetch(API + path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    return res.json();
  } catch (err) {
    console.error("API post error:", path, err);
    return null;
  }
}

// ── Load Data ───────────────────────────────────────────
async function loadMovies() {
  showSkeletons("browse-grid", 12);
  const data = await apiFetch("/movies");
  if (data) {
    state.allMovies = data;
    renderBrowse();
  }
}

async function loadGenres() {
  const data = await apiFetch("/genres");
  if (data) {
    state.genres = ["All", ...data];
    renderGenrePills();
  }
}

async function loadRecommendations() {
  const tab = state.activeRecTab;
  const grid = $("#rec-grid");
  showSkeletons("rec-grid", 6);

  let endpoint;
  if (tab === "content") {
    const genre = state.activeGenre === "All" ? "Drama" : state.activeGenre;
    endpoint = `/recommend/content?genre=${encodeURIComponent(genre)}`;
    $("#algo-badge").textContent = `Content-Based · Genre: ${genre}`;
    $("#algo-badge").className = "algo-badge content";
  } else if (tab === "collaborative") {
    endpoint = `/recommend/collaborative?user_id=${state.userId}`;
    $("#algo-badge").textContent = "Collaborative Filtering · Based on your ratings";
    $("#algo-badge").className = "algo-badge";
  } else {
    const genre = state.activeGenre === "All" ? "Drama" : state.activeGenre;
    endpoint = `/recommend/hybrid?user_id=${state.userId}&genre=${encodeURIComponent(genre)}`;
    $("#algo-badge").textContent = `Hybrid · Content + Collaborative`;
    $("#algo-badge").className = "algo-badge";
  }

  const data = await apiFetch(endpoint);
  if (data) {
    if (data.length === 0) {
      grid.innerHTML = `
        <div class="empty-state" style="grid-column:1/-1">
          <div class="emoji">🎬</div>
          <h3>Rate some movies first!</h3>
          <p>Collaborative filtering needs your ratings to suggest movies. Click any movie to rate it.</p>
        </div>`;
    } else {
      grid.innerHTML = data.map(movieCard).join("");
      attachCardListeners(grid);
    }
  }
}

// ── Render Genre Pills ──────────────────────────────────
function renderGenrePills() {
  const wrap = $("#genre-filters");
  wrap.innerHTML = state.genres
    .map(
      (g) =>
        `<button class="genre-pill${g === state.activeGenre ? " active" : ""}" data-genre="${g}">${g}</button>`
    )
    .join("");

  wrap.querySelectorAll(".genre-pill").forEach((pill) => {
    pill.addEventListener("click", () => {
      state.activeGenre = pill.dataset.genre;
      wrap.querySelectorAll(".genre-pill").forEach((p) => p.classList.remove("active"));
      pill.classList.add("active");
      renderBrowse();
      if (state.activeRecTab === "content" || state.activeRecTab === "hybrid") {
        loadRecommendations();
      }
    });
  });
}

// ── Render Browse Grid ──────────────────────────────────
function renderBrowse() {
  const grid = $("#browse-grid");
  let movies = state.allMovies;

  if (state.activeGenre !== "All") {
    movies = movies.filter((m) => m.genres.includes(state.activeGenre));
  }
  if (state.searchQuery) {
    movies = movies.filter((m) => m.title.toLowerCase().includes(state.searchQuery));
  }

  if (movies.length === 0) {
    grid.innerHTML = `
      <div class="empty-state" style="grid-column:1/-1">
        <div class="emoji">🔍</div>
        <h3>No movies found</h3>
        <p>Try a different search or genre.</p>
      </div>`;
    return;
  }

  grid.innerHTML = movies.map(movieCard).join("");
  attachCardListeners(grid);
}

// ── Movie Card HTML ─────────────────────────────────────
function movieCard(m) {
  const myRating = state.userRatings[m.id];
  const stars = myRating ? `<span style="color:var(--accent);font-size:.75rem;">★ You rated ${myRating}/5</span>` : "";
  return `
    <div class="movie-card" data-id="${m.id}">
      <img class="card-poster" src="${m.poster}" alt="${m.title}" loading="lazy"
           onerror="this.src='https://via.placeholder.com/300x450/1c1c28/8887a0?text=${encodeURIComponent(m.title)}'">
      <div class="card-overlay">
        <p class="overlay-desc">${m.description.slice(0, 100)}…</p>
      </div>
      <div class="card-body">
        <div class="card-title">${m.title}</div>
        <div class="card-meta">
          <span>${m.year}</span>
          <span class="card-rating">★ ${m.rating}</span>
        </div>
        <div class="card-genres">
          ${m.genres
            .slice(0, 2)
            .map((g) => `<span class="genre-tag">${g}</span>`)
            .join("")}
        </div>
        ${stars}
      </div>
    </div>`;
}

function attachCardListeners(parent) {
  parent.querySelectorAll(".movie-card").forEach((card) => {
    card.addEventListener("click", () => openModal(+card.dataset.id));
  });
}

// ── Skeletons ────────────────────────────────────────────
function showSkeletons(gridId, count) {
  const grid = document.getElementById(gridId);
  if (!grid) return;
  grid.innerHTML = Array(count)
    .fill(`<div class="skeleton skeleton-card"></div>`)
    .join("");
}

// ── Modal ────────────────────────────────────────────────
function openModal(movieId) {
  const movie = state.allMovies.find((m) => m.id === movieId);
  if (!movie) return;
  state.openMovie = movie;

  $("#modal-poster").src = movie.poster;
  $("#modal-title").textContent = movie.title;
  $("#modal-meta").textContent = `${movie.year} · ${movie.genres.join(", ")} · ⭐ ${movie.rating} IMDB`;
  $("#modal-desc").textContent = movie.description;
  $("#modal-director").textContent = "Director: " + movie.director;

  // Set stars from existing rating
  renderModalStars(state.userRatings[movieId] || 0);
  $(".rate-success").style.display = "none";

  $("#modal-overlay").classList.add("open");
  document.body.style.overflow = "hidden";
}

function closeModal() {
  $("#modal-overlay").classList.remove("open");
  document.body.style.overflow = "";
  state.openMovie = null;
}

// ── Star Rating in Modal ─────────────────────────────────
let hoveredStar = 0;
let selectedStar = 0;

function renderModalStars(filled) {
  const container = $("#modal-stars");
  container.innerHTML = "";
  for (let i = 1; i <= 5; i++) {
    const star = document.createElement("span");
    star.className = "star" + (i <= filled ? " filled" : "");
    star.textContent = "★";
    star.dataset.val = i;

    star.addEventListener("mouseenter", () => {
      $$(".star").forEach((s) => {
        s.classList.toggle("hover-active", +s.dataset.val <= i);
      });
    });
    star.addEventListener("mouseleave", () => {
      $$(".star").forEach((s) => s.classList.remove("hover-active"));
    });
    star.addEventListener("click", () => {
      selectedStar = i;
      renderModalStars(i);
    });
    container.appendChild(star);
  }
  selectedStar = filled;
}

async function submitRating() {
  if (!state.openMovie || selectedStar === 0) {
    showToast("Pick a star rating first!", "Please select 1–5 stars.");
    return;
  }
  const movie = state.openMovie;
  state.userRatings[movie.id] = selectedStar;

  await apiPost("/rate", {
    user_id: state.userId,
    movie_id: movie.id,
    rating: selectedStar,
  });

  $(".rate-success").style.display = "block";
  showToast(`Rated "${movie.title}"`, `${selectedStar} ★ saved! Recommendations updating…`);

  // Refresh grids
  renderBrowse();
  await loadRecommendations();
}

// ── Toast ────────────────────────────────────────────────
function showToast(title, body) {
  const toast = $("#toast");
  toast.querySelector(".toast-title").textContent = title;
  toast.querySelector(".toast-body").textContent = body;
  toast.classList.add("show");
  setTimeout(() => toast.classList.remove("show"), 3500);
}

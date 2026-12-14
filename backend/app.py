"""
Movie Recommendation System - Backend
Uses Content-Based Filtering and Collaborative Filtering
"""

from flask import Flask, request, jsonify
from flask_cors import CORS
import json
import math
import os

app = Flask(__name__)
CORS(app)  # Allow frontend to talk to backend

# ─────────────────────────────────────────
# Load movie data
# ─────────────────────────────────────────
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DATA_PATH = os.path.join(BASE_DIR, "../data/movies.json")

with open(DATA_PATH, "r") as f:
    MOVIES = json.load(f)

# In-memory store for user ratings  {user_id: {movie_id: rating}}
USER_RATINGS = {}


# ─────────────────────────────────────────
# Helper: build genre vector for a movie
# ─────────────────────────────────────────
ALL_GENRES = sorted(set(g for m in MOVIES for g in m["genres"]))

def genre_vector(movie):
    """Return a binary list: 1 if the movie has that genre, else 0."""
    return [1 if g in movie["genres"] else 0 for g in ALL_GENRES]


# ─────────────────────────────────────────
# Cosine similarity between two vectors
# ─────────────────────────────────────────
def cosine_similarity(v1, v2):
    dot = sum(a * b for a, b in zip(v1, v2))
    mag1 = math.sqrt(sum(a * a for a in v1))
    mag2 = math.sqrt(sum(b * b for b in v2))
    if mag1 == 0 or mag2 == 0:
        return 0
    return dot / (mag1 * mag2)


# ─────────────────────────────────────────
# CONTENT-BASED FILTERING
# Recommend movies similar to genres the user likes
# ─────────────────────────────────────────
def content_based_recommend(liked_genre, top_n=6):
    """
    Find movies that share the most genres with the requested genre.
    'liked_genre' is a genre string like 'Action'.
    """
    query_vector = [1 if g == liked_genre else 0 for g in ALL_GENRES]

    scored = []
    for movie in MOVIES:
        vec = genre_vector(movie)
        score = cosine_similarity(query_vector, vec)
        if score > 0:
            scored.append((score, movie))

    # Sort by similarity score descending, then by rating
    scored.sort(key=lambda x: (x[0], x[1]["rating"]), reverse=True)
    return [m for _, m in scored[:top_n]]


# ─────────────────────────────────────────
# COLLABORATIVE FILTERING (User-Based)
# "Users who rated similarly also liked..."
# ─────────────────────────────────────────
def pearson_similarity(ratings_a, ratings_b):
    """Pearson correlation between two users' ratings."""
    common = set(ratings_a.keys()) & set(ratings_b.keys())
    n = len(common)
    if n == 0:
        return 0

    sum_a = sum(ratings_a[m] for m in common)
    sum_b = sum(ratings_b[m] for m in common)
    sum_sq_a = sum(ratings_a[m] ** 2 for m in common)
    sum_sq_b = sum(ratings_b[m] ** 2 for m in common)
    sum_prod = sum(ratings_a[m] * ratings_b[m] for m in common)

    num = sum_prod - (sum_a * sum_b / n)
    den = math.sqrt(
        (sum_sq_a - sum_a ** 2 / n) * (sum_sq_b - sum_b ** 2 / n)
    )
    return num / den if den != 0 else 0


def collaborative_recommend(user_id, top_n=6):
    """
    Find users similar to the current user, then recommend
    movies they liked that the current user hasn't rated.
    """
    if user_id not in USER_RATINGS or not USER_RATINGS[user_id]:
        return []

    my_ratings = USER_RATINGS[user_id]

    # Compute similarity to every other user
    similarities = []
    for other_id, other_ratings in USER_RATINGS.items():
        if other_id == user_id:
            continue
        sim = pearson_similarity(my_ratings, other_ratings)
        if sim > 0:
            similarities.append((sim, other_id))

    if not similarities:
        return []

    # Weight each unrated movie by neighbor similarity × their rating
    movie_scores = {}
    movie_sim_sum = {}
    for sim, other_id in similarities:
        for mid, rating in USER_RATINGS[other_id].items():
            if mid not in my_ratings:  # only unrated movies
                movie_scores[mid] = movie_scores.get(mid, 0) + sim * rating
                movie_sim_sum[mid] = movie_sim_sum.get(mid, 0) + sim

    # Normalise scores
    predicted = {
        mid: score / movie_sim_sum[mid]
        for mid, score in movie_scores.items()
    }

    # Sort by predicted score
    top_ids = sorted(predicted, key=predicted.get, reverse=True)[:top_n]
    movie_map = {str(m["id"]): m for m in MOVIES}
    return [movie_map[mid] for mid in top_ids if mid in movie_map]


# ─────────────────────────────────────────
# API ROUTES
# ─────────────────────────────────────────

@app.route("/api/movies", methods=["GET"])
def get_movies():
    """Return all movies (optionally filter by genre or search term)."""
    genre = request.args.get("genre", "").strip()
    search = request.args.get("search", "").strip().lower()

    result = MOVIES
    if genre:
        result = [m for m in result if genre in m["genres"]]
    if search:
        result = [m for m in result if search in m["title"].lower()]
    return jsonify(result)


@app.route("/api/genres", methods=["GET"])
def get_genres():
    """Return all unique genres."""
    return jsonify(ALL_GENRES)


@app.route("/api/rate", methods=["POST"])
def rate_movie():
    """Save a user's rating for a movie."""
    data = request.json
    user_id = data.get("user_id", "default_user")
    movie_id = str(data.get("movie_id"))
    rating = float(data.get("rating"))

    if user_id not in USER_RATINGS:
        USER_RATINGS[user_id] = {}
    USER_RATINGS[user_id][movie_id] = rating

    return jsonify({"status": "ok", "message": f"Rated movie {movie_id} as {rating}"})


@app.route("/api/ratings/<user_id>", methods=["GET"])
def get_user_ratings(user_id):
    """Return ratings submitted by a user."""
    return jsonify(USER_RATINGS.get(user_id, {}))


@app.route("/api/recommend/content", methods=["GET"])
def recommend_content():
    """Content-based recommendations by genre."""
    genre = request.args.get("genre", "Drama")
    recommendations = content_based_recommend(genre)
    return jsonify(recommendations)


@app.route("/api/recommend/collaborative", methods=["GET"])
def recommend_collaborative():
    """Collaborative filtering recommendations for a user."""
    user_id = request.args.get("user_id", "default_user")
    recommendations = collaborative_recommend(user_id)
    return jsonify(recommendations)


@app.route("/api/recommend/hybrid", methods=["GET"])
def recommend_hybrid():
    """
    Hybrid: combine content-based (genre) + collaborative (user history).
    Falls back to content-based if no ratings exist yet.
    """
    user_id = request.args.get("user_id", "default_user")
    genre = request.args.get("genre", "Drama")

    collab = collaborative_recommend(user_id, top_n=3)
    content = content_based_recommend(genre, top_n=6)

    # Merge, deduplicate, preserve order
    seen = set()
    merged = []
    for m in collab + content:
        if m["id"] not in seen:
            seen.add(m["id"])
            merged.append(m)

    return jsonify(merged[:6])


@app.route("/api/movie/<int:movie_id>", methods=["GET"])
def get_movie(movie_id):
    """Return details for a single movie."""
    movie = next((m for m in MOVIES if m["id"] == movie_id), None)
    if not movie:
        return jsonify({"error": "Movie not found"}), 404
    return jsonify(movie)


if __name__ == "__main__":
    print("🎬 Movie Recommender API running at http://localhost:5000")
    print("Endpoints:")
    print("  GET  /api/movies")
    print("  GET  /api/genres")
    print("  POST /api/rate")
    print("  GET  /api/recommend/content?genre=Action")
    print("  GET  /api/recommend/collaborative?user_id=user1")
    print("  GET  /api/recommend/hybrid?user_id=user1&genre=Drama")
    app.run(host="0.0.0.0", port=int(os.environ.get("PORT", 5000)))

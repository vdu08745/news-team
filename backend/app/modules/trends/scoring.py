import math
from datetime import UTC, datetime
from decimal import Decimal


def ensure_utc(dt: datetime) -> datetime:
    """Ensure datetime is timezone-aware UTC (handles SQLite naive roundtrips)."""
    if dt.tzinfo is None:
        return dt.replace(tzinfo=UTC)
    return dt.astimezone(UTC)


def normalize_vector(vec: list[float]) -> list[float]:
    norm = math.sqrt(sum(v * v for v in vec))
    if norm == 0.0:
        return vec
    return [round(v / norm, 6) for v in vec]


def update_running_centroid(
    current_centroid: list[float] | None,
    new_vector: list[float],
    existing_count: int,
) -> list[float]:
    """Compute normalized running average centroid when adding a new item."""
    if not current_centroid or len(current_centroid) != len(new_vector) or existing_count <= 0:
        return normalize_vector(list(new_vector))
    weight = float(existing_count)
    merged = [
        (c * weight + n) / (weight + 1.0)
        for c, n in zip(current_centroid, new_vector, strict=False)
    ]
    return normalize_vector(merged)


def compute_trend_score(
    *,
    now: datetime,
    latest_updated_at: datetime,
    recent_6h_count: int,
    recent_24h_count: int,
    total_items: int,
    unique_source_count: int,
    avg_reliability: float,
    total_social_engagement: int,
) -> Decimal:
    """Compute composite trend score from velocity, diversity, reliability, engagement, and decay."""
    ref_now = ensure_utc(now)
    latest = ensure_utc(latest_updated_at)
    age_hours = max(0.0, (ref_now - latest).total_seconds() / 3600.0)

    # Time decay half-life ~24h
    decay = math.exp(-age_hours / 24.0)

    # Cross-source diversity & velocity signals
    diversity_component = min(40.0, unique_source_count * 12.0)
    velocity_component = min(35.0, recent_6h_count * 7.5 + recent_24h_count * 2.5)
    volume_component = min(15.0, math.log1p(max(0, total_items)) * 5.0)
    reliability_component = max(0.0, min(1.0, avg_reliability)) * 10.0
    engagement_component = min(15.0, math.log1p(max(0, total_social_engagement)) * 1.4)

    raw_score = (
        diversity_component
        + velocity_component
        + volume_component
        + reliability_component
        + engagement_component
    ) * decay

    bounded = max(0.0, min(9999.9999, raw_score))
    return Decimal(f"{bounded:.4f}")

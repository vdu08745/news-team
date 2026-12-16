import hashlib
import math
import re
from dataclasses import dataclass
from typing import Protocol

import httpx

from app.core.config import get_settings

_TOKEN_RE = re.compile(r"[a-z0-9]+")


@dataclass(slots=True)
class EmbeddingResult:
    vectors: list[list[float]]
    model_name: str
    dimensions: int


class EmbeddingProvider(Protocol):
    dimensions: int
    model_name: str

    async def embed_texts(self, texts: list[str]) -> list[list[float]]: ...


def cosine_similarity(vec_a: list[float], vec_b: list[float]) -> float:
    """Compute cosine similarity between two equal-length vectors."""
    if len(vec_a) != len(vec_b) or not vec_a:
        return 0.0
    dot = sum(a * b for a, b in zip(vec_a, vec_b, strict=False))
    norm_a = math.sqrt(sum(a * a for a in vec_a))
    norm_b = math.sqrt(sum(b * b for b in vec_b))
    if norm_a == 0.0 or norm_b == 0.0:
        return 0.0
    return max(-1.0, min(1.0, dot / (norm_a * norm_b)))


class LocalHashEmbeddingProvider:
    """Deterministic 1536-dim lexical feature-hashing embedding provider for offline/test use."""

    def __init__(self, dimensions: int = 1536, model_name: str = "local-hash-1536") -> None:
        self.dimensions = dimensions
        self.model_name = model_name

    def _hash_feature(self, feature: str, weight: float, vec: list[float]) -> None:
        digest = hashlib.blake2b(feature.encode("utf-8"), digest_size=8).digest()
        idx = int.from_bytes(digest[:4], "big") % self.dimensions
        sign = 1.0 if (digest[4] & 1) == 0 else -1.0
        vec[idx] += sign * weight

    def embed_single(self, text: str) -> list[float]:
        vec = [0.0] * self.dimensions
        tokens = _TOKEN_RE.findall(text.lower())
        if not tokens:
            vec[0] = 1.0
            return vec

        for tok in tokens:
            self._hash_feature(f"w:{tok}", 1.5, vec)
        for i in range(len(tokens) - 1):
            self._hash_feature(f"bi:{tokens[i]}_{tokens[i + 1]}", 2.0, vec)

        norm = math.sqrt(sum(v * v for v in vec))
        if norm == 0.0:
            vec[0] = 1.0
            return vec
        return [round(v / norm, 6) for v in vec]

    async def embed_texts(self, texts: list[str]) -> list[list[float]]:
        return [self.embed_single(text) for text in texts]


class OpenAIEmbeddingProvider:
    """OpenAI-compatible /embeddings provider."""

    def __init__(
        self,
        *,
        api_key: str,
        base_url: str = "https://api.openai.com/v1",
        model_name: str = "text-embedding-3-small",
        dimensions: int = 1536,
    ) -> None:
        self.api_key = api_key
        self.base_url = base_url.rstrip("/")
        self.model_name = model_name
        self.dimensions = dimensions

    async def embed_texts(self, texts: list[str]) -> list[list[float]]:
        if not texts:
            return []
        async with httpx.AsyncClient(timeout=30.0) as client:
            response = await client.post(
                f"{self.base_url}/embeddings",
                headers={"Authorization": f"Bearer {self.api_key}"},
                json={
                    "model": self.model_name,
                    "input": texts,
                    "dimensions": self.dimensions,
                },
            )
            response.raise_for_status()
            payload = response.json()
            data = sorted(payload["data"], key=lambda item: item["index"])
            return [item["embedding"] for item in data]


def get_embedding_provider() -> EmbeddingProvider:
    settings = get_settings()
    if settings.embedding_provider == "openai" and settings.openai_api_key:
        return OpenAIEmbeddingProvider(
            api_key=settings.openai_api_key,
            base_url=settings.openai_base_url,
            model_name=settings.embedding_model,
            dimensions=settings.embedding_dimensions,
        )
    return LocalHashEmbeddingProvider(dimensions=settings.embedding_dimensions)

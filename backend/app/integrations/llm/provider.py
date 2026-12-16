import json
import re
import time
from collections import Counter
from dataclasses import dataclass
from typing import Any, Protocol

import httpx

from app.core.config import get_settings

_CAPITALIZED_ENTITY_RE = re.compile(r"\b([A-Z][a-zA-Z0-9]{2,}(?:\s+[A-Z][a-zA-Z0-9]{2,})*)\b")

CATEGORY_KEYWORDS: dict[str, tuple[str, ...]] = {
    "TECHNOLOGY": ("ai", "chip", "semiconductor", "software", "cloud", "model", "gpu", "tech", "cyber"),
    "FINANCE": ("bank", "fed", "rate", "stock", "market", "inflation", "earnings", "ipo", "crypto"),
    "POLICY": ("regulation", "law", "senate", "congress", "tariff", "ban", "policy", "government", "eu"),
    "BUSINESS": ("merger", "acquisition", "ceo", "startup", "revenue", "supply", "company"),
    "WORLD": ("summit", "treaty", "election", "minister", "diplomatic", "global"),
}


@dataclass(slots=True)
class LLMResult:
    text: str
    provider_name: str
    model_id: str
    prompt_tokens: int
    completion_tokens: int
    latency_ms: int


class LLMProvider(Protocol):
    provider_name: str
    model_id: str

    async def generate_text(
        self,
        prompt: str,
        *,
        system: str | None = None,
        temperature: float = 0.2,
        max_tokens: int = 512,
    ) -> LLMResult: ...

    async def generate_structured(
        self,
        prompt: str,
        *,
        system: str | None = None,
        temperature: float = 0.1,
        max_tokens: int = 800,
    ) -> tuple[dict[str, Any], LLMResult]: ...


class MockLLMProvider:
    """Deterministic offline LLM provider for event synthesis, categorization, and tests."""

    provider_name = "mock"
    model_id = "mock-newsroom-v1"

    async def generate_text(
        self,
        prompt: str,
        *,
        system: str | None = None,
        temperature: float = 0.2,
        max_tokens: int = 512,
    ) -> LLMResult:
        started = time.perf_counter()
        cleaned = " ".join(prompt.split())
        summary = cleaned[:280] + ("..." if len(cleaned) > 280 else "")
        latency_ms = max(1, int((time.perf_counter() - started) * 1000))
        return LLMResult(
            text=summary,
            provider_name=self.provider_name,
            model_id=self.model_id,
            prompt_tokens=max(1, len(prompt) // 4),
            completion_tokens=max(1, len(summary) // 4),
            latency_ms=latency_ms,
        )

    async def generate_structured(
        self,
        prompt: str,
        *,
        system: str | None = None,
        temperature: float = 0.1,
        max_tokens: int = 800,
    ) -> tuple[dict[str, Any], LLMResult]:
        started = time.perf_counter()
        lowered = prompt.lower()
        best_category = "GENERAL"
        best_hits = 0
        for category, keywords in CATEGORY_KEYWORDS.items():
            hits = sum(1 for kw in keywords if kw in lowered)
            if hits > best_hits:
                best_hits = hits
                best_category = category

        raw_entities = _CAPITALIZED_ENTITY_RE.findall(prompt)
        counts = Counter(
            e for e in raw_entities if e.lower() not in {"the", "new", "and", "for", "with"}
        )
        entities = [
            {
                "name": name,
                "type": "TOPIC",
                "salience": round(min(1.0, 0.4 + 0.15 * count), 2),
            }
            for name, count in counts.most_common(5)
        ]

        first_line = next(
            (line.strip() for line in prompt.splitlines() if line.strip()),
            "Developing News Event",
        )
        payload = {
            "title": first_line[:160],
            "summary": " ".join(prompt.split())[:320],
            "category": best_category,
            "entities": entities,
        }
        latency_ms = max(1, int((time.perf_counter() - started) * 1000))
        res = LLMResult(
            text=json.dumps(payload),
            provider_name=self.provider_name,
            model_id=self.model_id,
            prompt_tokens=max(1, len(prompt) // 4),
            completion_tokens=max(1, len(payload["summary"]) // 4),
            latency_ms=latency_ms,
        )
        return payload, res


class OpenAICompatibleLLMProvider:
    """OpenAI / OpenAI-compatible chat completions provider."""

    provider_name = "openai"

    def __init__(
        self,
        *,
        api_key: str,
        base_url: str = "https://api.openai.com/v1",
        model_id: str = "gpt-4o-mini",
    ) -> None:
        self.api_key = api_key
        self.base_url = base_url.rstrip("/")
        self.model_id = model_id

    async def generate_text(
        self,
        prompt: str,
        *,
        system: str | None = None,
        temperature: float = 0.2,
        max_tokens: int = 512,
    ) -> LLMResult:
        started = time.perf_counter()
        messages = []
        if system:
            messages.append({"role": "system", "content": system})
        messages.append({"role": "user", "content": prompt})

        async with httpx.AsyncClient(timeout=60.0) as client:
            response = await client.post(
                f"{self.base_url}/chat/completions",
                headers={"Authorization": f"Bearer {self.api_key}"},
                json={
                    "model": self.model_id,
                    "messages": messages,
                    "temperature": temperature,
                    "max_tokens": max_tokens,
                },
            )
            response.raise_for_status()
            data = response.json()

        content = data["choices"][0]["message"]["content"]
        usage = data.get("usage", {})
        latency_ms = max(1, int((time.perf_counter() - started) * 1000))
        return LLMResult(
            text=content,
            provider_name=self.provider_name,
            model_id=self.model_id,
            prompt_tokens=int(usage.get("prompt_tokens", 0)),
            completion_tokens=int(usage.get("completion_tokens", 0)),
            latency_ms=latency_ms,
        )

    async def generate_structured(
        self,
        prompt: str,
        *,
        system: str | None = None,
        temperature: float = 0.1,
        max_tokens: int = 800,
    ) -> tuple[dict[str, Any], LLMResult]:
        res = await self.generate_text(
            prompt,
            system=system,
            temperature=temperature,
            max_tokens=max_tokens,
        )
        try:
            parsed = json.loads(res.text)
            if isinstance(parsed, dict):
                return parsed, res
        except json.JSONDecodeError:
            pass
        fallback = MockLLMProvider()
        return await fallback.generate_structured(prompt, system=system)


def get_llm_provider() -> LLMProvider:
    settings = get_settings()
    if settings.llm_provider in {"openai", "openai_compatible"} and settings.openai_api_key:
        return OpenAICompatibleLLMProvider(
            api_key=settings.openai_api_key,
            base_url=settings.openai_base_url,
            model_id=settings.llm_model,
        )
    return MockLLMProvider()

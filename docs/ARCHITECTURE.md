# System Architecture: AI Newsroom Platform

**Document Status:** Draft v1.0 (Phase 0 – Architecture & Planning)  
**Date:** 2026-12-15

---

## 1. Architectural Style & Core Principles

The platform uses a **Modular Monolith** backend paired with a **TypeScript Next.js** web application and **asynchronous task workers**.

### Guiding Principles
1. **Strict Layering inside Modules:** HTTP routers (`api`) translate HTTP ↔ DTOs and enforce auth/RBAC; domain services (`service`) hold business rules and state transitions; repositories (`repository`) encapsulate SQLAlchemy 2.0 persistence; external providers sit behind abstract ports (`integrations`).
2. **No Tight Provider Coupling:** LLM, embedding, TTS, object storage, and publishing providers implement Python `Protocol` / ABC interfaces selected via configuration and registry.
3. **Database-Backed Source of Truth:** PostgreSQL + `pgvector` is the single transactional source of truth; Redis serves exclusively as Celery broker, rate-limiter store, and ephemeral cache.
4. **Heavy Work Offloaded:** Ingestion, AI summarization, embeddings, clustering, TTS synthesis, FFmpeg/Remotion rendering, and publishing execute in Celery workers with idempotency keys, timeouts, and retries.
5. **Independent Deployability Path:** Each domain module communicates via explicit Python service interfaces and domain events, enabling future extraction of heavy compute (e.g., video renderers) without rewriting business logic.

---

## 2. High-Level System Topology

```mermaid
flowchart LR
    User["Editorial Team Browser"] -->|"HTTPS / JSON"| Web["Next.js App (App Router, TS, shadcn/ui)"]
    Web -->|"REST /api/v1 + JWT"| API["FastAPI Modular Monolith"]

    API -->|"SQLAlchemy 2.0"| PG[("PostgreSQL 16 + pgvector")]
    API -->|"Rate limit / Cache / Enqueue"| Redis[("Redis 7")]
    API -->|"Presigned URLs / Asset Ops"| S3[("Cloudflare R2 / S3")]

    Beat["Celery Beat Scheduler"] -->|"Periodic Schedules"| Redis
    Redis -->|"Task Queues"| Workers["Celery Workers (ingest, ai, media, publish)"]

    Workers --> PG
    Workers --> S3
    Workers -->|"LLM / Embeddings"| LLM["LLM & Embedding Providers"]
    Workers -->|"TTS Synthesis"| TTS["TTS Providers"]
    Workers -->|"Media Processing"| Media["FFmpeg / Remotion Worker"]
    Workers -->|"Authorized APIs"| External["RSS / Social / Publishing APIs"]
```

### Container Topology (Docker Compose)
- `frontend`: Next.js 15 (Node 22 LTS)
- `api`: FastAPI + Uvicorn/Gunicorn (Python 3.12)
- `worker-default`: Celery worker for `ingest`, `ai`, `publish`, `default` queues
- `worker-media`: Celery worker with `ffmpeg` (+ optional Node/Remotion runtime) consuming `media` queue with higher memory/CPU limits
- `beat`: Celery Beat scheduler (single instance, DB/Redis lock guarded)
- `postgres`: PostgreSQL 16 with `pgvector` extension enabled
- `redis`: Redis 7
- `minio` (dev only): Local S3-compatible object storage mirroring Cloudflare R2 / AWS S3

---

## 3. Repository & Module Structure

### 3.1 Backend (`backend/`)
```text
backend/
├── pyproject.toml
├── alembic.ini
├── app/
│   ├── main.py                      # FastAPI app factory, lifespan, middleware, exception handlers
│   ├── core/
│   │   ├── config.py                # Pydantic Settings (env vars, secrets, feature flags)
│   │   ├── database.py              # Async/sync SQLAlchemy 2.0 engines, session dependencies
│   │   ├── security.py              # JWT creation/verification, Argon2id hashing, token revocation
│   │   ├── rbac.py                  # Permission enum, role matrix, FastAPI Depends guards
│   │   ├── logging.py               # Structlog JSON logging + correlation_id contextvar
│   │   ├── rate_limit.py            # Redis sliding-window rate limiter
│   │   ├── exceptions.py            # Domain exception hierarchy → HTTP error mapping
│   │   └── storage.py               # S3/R2 client abstraction & presigned URL helper
│   ├── api/
│   │   ├── router.py                # Aggregates v1 routers under /api/v1
│   │   └── deps.py                  # Common dependencies (current_user, project_context, pagination)
│   ├── models/                      # SQLAlchemy ORM models (shared base, mixins, enums)
│   ├── schemas/                     # Shared Pydantic base schemas (Pagination, Error, Health)
│   ├── modules/
│   │   ├── users/                   # Auth, users, roles, permissions, audit_logs
│   │   ├── projects/                # Projects, channels, project member role assignments
│   │   ├── sources/                 # NewsSource registry, access checks, collection runs
│   │   ├── news/                    # Ingestion, normalization, deduplication, articles, social_posts
│   │   ├── trends/                  # Embeddings, clustering, trend scoring, events
│   │   ├── research/                # Evidence linking, claim conflicts, research_notes, content promotion
│   │   ├── scripts/                 # Structured script generation, manual edits, script_versions
│   │   ├── voices/                  # TTS synthesis jobs, voice_assets, provider registry
│   │   ├── videos/                  # Video templates, video_projects, media_assets, render_jobs
│   │   ├── reviews/                 # Review Center, stage gates, comments, workflow transitions
│   │   └── publishing/              # Publishing targets, schedules, publishing_jobs, retries
│   ├── integrations/
│   │   ├── llm/                     # LLMProvider protocol + OpenAI / Anthropic / Gemini / Mock
│   │   ├── embeddings/              # EmbeddingProvider protocol + OpenAI / Local adapters
│   │   ├── tts/                     # TTSProvider protocol + ElevenLabs / OpenAI / Google adapters
│   │   ├── feeds/                   # RSS/Atom parser + Permitted Website API adapter
│   │   ├── social/                  # SocialSourceAdapter protocol (TikTok, Facebook, Manual Import)
│   │   ├── rendering/               # VideoRenderer protocol (FFmpegComposer, RemotionBridge)
│   │   └── publishers/              # PublisherAdapter protocol (YouTube, Webhook, ExportBundle)
│   ├── workers/
│   │   ├── celery_app.py            # Celery configuration, queues, retry policies, signals
│   │   └── tasks/                   # Thin Celery task wrappers delegating to module services
│   └── migrations/                  # Alembic env.py + versioned migrations
└── tests/
    ├── unit/
    ├── integration/
    └── conftest.py
```

### 3.2 Frontend (`frontend/`)
```text
frontend/
├── package.json
├── next.config.ts
├── src/
│   ├── app/
│   │   ├── (auth)/login/
│   │   └── (dashboard)/
│   │       ├── layout.tsx           # App shell, sidebar nav, project switcher, user menu
│   │       ├── page.tsx             # Dashboard overview
│   │       ├── news/
│   │       ├── trending/
│   │       ├── competitors/
│   │       ├── research/
│   │       ├── scripts/
│   │       ├── voices/
│   │       ├── videos/
│   │       ├── reviews/
│   │       ├── publishing/
│   │       ├── projects/
│   │       ├── sources/
│   │       └── settings/
│   ├── components/
│   │   ├── ui/                      # shadcn/ui primitives
│   │   └── shared/                  # StatusBadge, DataTable, Pagination, EmptyState, ErrorBanner
│   ├── features/                    # Feature-colocated components & TanStack Query hooks
│   │   ├── dashboard/
│   │   ├── news/
│   │   ├── trends/
│   │   ├── research/
│   │   ├── scripts/
│   │   ├── voices/
│   │   ├── videos/
│   │   ├── reviews/
│   │   ├── publishing/
│   │   └── settings/
│   ├── hooks/                       # Shared hooks (useAuth, usePermissions, useActiveProject)
│   ├── lib/
│   │   ├── api-client.ts            # Typed fetch wrapper, JWT refresh interceptor, error normalization
│   │   ├── query-client.ts          # TanStack Query defaults
│   │   └── rbac.ts                  # Client-side permission helpers (mirrors backend UX only)
│   ├── stores/                      # Zustand stores (activeProjectId, studioDraftUI, playerState)
│   └── types/                       # Shared TypeScript interfaces matching OpenAPI schemas
```

---

## 4. Module Boundaries & Dependency Rules

To prevent spaghetti coupling inside the modular monolith:

1. **Directed Acyclic Dependencies:**
   - `core` → no module dependencies.
   - `users`, `projects` → depend only on `core`.
   - `sources` → depends on `projects`, `integrations.feeds`, `integrations.social`.
   - `news` → depends on `sources`, `integrations.embeddings`.
   - `trends` → depends on `news`, `integrations.llm`, `integrations.embeddings`.
   - `research` → depends on `trends`, `projects`, `integrations.llm`.
   - `scripts`, `voices`, `videos` → depend on `research` (`content_items` + `workflow` service), `integrations.*`, `core.storage`.
   - `reviews` → owns the **Workflow State Engine** (`WorkflowService`); `research`, `scripts`, `voices`, `videos`, `publishing` invoke `WorkflowService.transition(...)` rather than mutating `content_items.workflow_state` directly.
   - `publishing` → depends on `reviews` / `videos` / `projects` and `integrations.publishers`.
2. **Cross-Module Data Access:** Modules do not reach into another module's internal repository/ORM queries for mutations; they call the owning module's public `service` interface.

---

## 5. Provider & Media Abstractions

| Abstraction | Interface Methods | Initial Implementations |
| :--- | :--- | :--- |
| **`LLMProvider`** | `generate_text(prompt, system, model_tier, temperature, max_tokens)`<br>`generate_structured(prompt, schema, ...)` | `OpenAILLMProvider`, `AnthropicLLMProvider`, `GeminiLLMProvider`, `OpenAICompatibleProvider` |
| **`EmbeddingProvider`** | `embed_texts(texts: list[str]) -> list[list[float]]`<br>`dimensions: int` | `OpenAIEmbeddingProvider` (1536d), `LocalEmbeddingProvider` |
| **`TTSProvider`** | `list_voices(language?) -> list[VoiceProfile]`<br>`synthesize(text, voice_id, speed, pitch, format) -> AudioResult` | `OpenAITTSProvider`, `ElevenLabsTTSProvider`, `GoogleTTSProvider` |
| **`ObjectStorage`** | `put_object(key, data, content_type)`, `get_presigned_download_url(key, ttl)`, `delete_object(key)` | `S3StorageAdapter` (works for Cloudflare R2, AWS S3, MinIO) |
| **`VideoRenderer`** | `render(spec: VideoRenderSpec, progress_cb) -> RenderArtifact` | `FFmpegRenderer` (primary), `RemotionRenderer` (Node subprocess/worker) |
| **`PublisherAdapter`** | `validate_target(config)`, `publish(asset_url, metadata, schedule_at) -> PublishReceipt` | `ExportBundlePublisher`, `WebhookPublisher`, `YouTubePublisher` |

All provider responses record `provider_name`, `model_or_voice_id`, `token_or_char_usage`, and `latency_ms` for cost visibility and debugging.

---

## 6. API Conventions & Contracts (`/api/v1`)

### 6.1 Conventions
- **Base Path:** `/api/v1` (plus `/health/live`, `/health/ready` at root).
- **Authentication:** `Authorization: Bearer <access_jwt>`. Refresh token via `POST /api/v1/auth/refresh` (HttpOnly cookie or body).
- **Project Scoping:** Project-owned endpoints accept `/api/v1/projects/{project_id}/...` or `X-Project-Id` header for studio views; RBAC checks verify user membership + permission on that project.
- **Pagination Envelope:**
  ```json
  {
    "items": [],
    "total": 142,
    "page": 1,
    "page_size": 25,
    "has_next": true
  }
  ```
- **Error Envelope:**
  ```json
  {
    "error": {
      "code": "INVALID_STATE_TRANSITION",
      "message": "Cannot move content item from SCRIPT_DRAFT to PUBLISHED.",
      "details": { "current_state": "SCRIPT_DRAFT", "target_state": "PUBLISHED" },
      "request_id": "req_01J..."
    }
  }
  ```
- **Idempotency:** Async job-creation endpoints accept `Idempotency-Key` header (stored with 24h TTL in Redis/DB) to prevent duplicate TTS/render/publish runs on retries.

### 6.2 Core Endpoint Surface

| Module | Key Endpoints |
| :--- | :--- |
| **Auth & Users** | `POST /auth/login`, `POST /auth/refresh`, `POST /auth/logout`, `GET /auth/me`<br>`GET/POST /users`, `PATCH /users/{id}`, `GET /roles`, `GET /audit-logs` |
| **Projects & Channels** | `GET/POST /projects`, `GET/PATCH /projects/{id}`, `GET/POST/DELETE /projects/{id}/members`<br>`GET/POST /projects/{id}/channels`, `PATCH /channels/{id}` |
| **Sources** | `GET/POST /sources`, `GET/PATCH/DELETE /sources/{id}`, `POST /sources/{id}/poll`, `GET /sources/{id}/runs` |
| **News & Competitors** | `GET /articles`, `GET /articles/{id}`, `GET /social-posts`, `POST /social-posts/import` |
| **Trends & Events** | `GET /events`, `GET /events/{id}`, `GET /events/{id}/timeline`, `POST /events/recluster` |
| **Research** | `PATCH /events/{id}/verification`, `GET/POST /events/{id}/notes`, `POST /events/{id}/select` (creates `content_item`) |
| **Content & Workflow** | `GET /content-items`, `GET /content-items/{id}`, `POST /content-items/{id}/transition`, `GET /content-items/{id}/history` |
| **Scripts** | `GET/POST /content-items/{id}/scripts`, `POST /scripts/{id}/generate`, `PATCH /scripts/{id}`, `GET /scripts/{id}/versions`, `POST /scripts/{id}/restore/{version_id}` |
| **Voices** | `GET /tts/providers`, `GET /tts/voices`, `POST /content-items/{id}/voices/generate`, `GET /voice-assets/{id}` |
| **Videos** | `GET/POST /video-templates`, `GET/POST /content-items/{id}/video-project`, `PATCH /video-projects/{id}`, `POST /video-projects/{id}/render`, `GET /render-jobs/{id}`, `POST /media-assets/upload-url` |
| **Reviews** | `GET /reviews/queue`, `POST /content-items/{id}/reviews`, `POST /reviews/{id}/decide`, `GET/POST /content-items/{id}/comments` |
| **Publishing** | `GET/POST /channels/{id}/targets`, `POST /content-items/{id}/publish`, `GET /publishing-jobs`, `POST /publishing-jobs/{id}/retry` |

---

## 7. Security, Reliability & Observability

1. **Authentication & Secrets:**
   - Short-lived JWT access tokens (15 min) + rotated refresh tokens (7 days, hashed in DB for revocation).
   - Integration credentials (API keys, OAuth refresh tokens) encrypted at rest using Fernet/AES-GCM (`ENCRYPTION_KEY` from env/secret manager).
   - Never log credentials, tokens, or raw PII.
2. **RBAC & Input Validation:**
   - Every route declares `require_permission(Permission.X)` dependency.
   - Strict Pydantic v2 validation + URL scheme validation (`http`/`https` only, SSRF protection blocking private/link-local IP ranges when polling user-supplied source URLs).
3. **Rate Limiting & CORS:**
   - Redis-backed rate limits on auth endpoints (e.g., 10 req/min/IP) and expensive AI generation endpoints.
   - Explicit `ALLOWED_ORIGINS` CORS configuration.
4. **Observability:**
   - JSON structured logs (`timestamp`, `level`, `request_id`, `user_id`, `task_id`, `module`, `event`).
   - `/health/live` (process up) and `/health/ready` (DB + Redis + storage connectivity).

---

## 8. Technical Risks & External Integration Dependencies

| Risk / Dependency | Impact | Mitigation Strategy |
| :--- | :--- | :--- |
| **Social Platform API Restrictions (TikTok / Meta)** | Automated scraping violates ToS; official APIs require app review and restrict competitor read access. | Strict `CollectionMethod` flags; build `SocialSourceAdapter` for official OAuth + manual/licensed aggregator imports; mark unconfigured social sources `AUTH_REQUIRED` / `UNSUPPORTED`. |
| **SSRF via User-Defined Source URLs** | Attackers could supply internal metadata IPs (`169.254.169.254`, `127.0.0.1`) as RSS URLs. | Validate DNS/IP resolution before outbound fetch; block private/reserved/loopback CIDRs; disable unsafe redirects. |
| **Copyright Exposure from Articles** | Storing full third-party article HTML/body creates legal liability. | Enforce truncation/summary-only storage at the ingestion service boundary (`excerpt <= 500 chars`, canonical URL + original summary only). |
| **Embedding Model Lock-In (`pgvector` dimensions)** | Changing embedding dimensions breaks existing `vector(N)` columns. | Store `embedding_model` + `embedding_version` alongside vectors; standardize on `1536` dims initially; support re-indexing worker. |
| **Video Render Resource Exhaustion** | FFmpeg/Remotion renders consume high CPU/RAM and can starve API/ingestion workers. | Isolate media tasks onto dedicated `worker-media` queue with concurrency limits (`--concurrency=2`), timeouts, temp disk cleanup, and upload streaming to S3/R2. |
| **AI Hallucination & Unverified Facts** | LLM could invent statistics or citations in scripts. | Enforce evidence grounding (script claims reference `research_notes` / `event_articles` IDs); prohibit automated `verification_status` promotion; require human `RESEARCH_REVIEW` and `SCRIPT_REVIEW`. |
| **Celery Task Duplication / Partial Failure** | Duplicate TTS charges or double-published videos on worker crash/retry. | Require `Idempotency-Key` / deterministic lock keys in Redis, DB state guards (`SELECT ... FOR UPDATE`), and atomic state-transition commits. |

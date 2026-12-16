# Database Design: AI Newsroom Platform

**Document Status:** Draft v1.0 (Phase 0 – Architecture & Planning)  
**Date:** 2026-12-15  
**Engine:** PostgreSQL 16 + `pgvector` extension  
**ORM / Migrations:** SQLAlchemy 2.0 + Alembic

---

## 1. Schema Conventions & Design Standards

1. **Primary Keys:** `UUID` (`uuid.uuid4` / PostgreSQL `gen_random_uuid()`) across all domain tables to avoid enumerable IDs and enable safe distributed generation.
2. **Audit Timestamps:** Every table includes `created_at TIMESTAMPTZ NOT NULL DEFAULT now()` and `updated_at TIMESTAMPTZ NOT NULL DEFAULT now()` (auto-updated via SQLAlchemy `onupdate` / DB trigger where applicable).
3. **Soft Deletion Policy:** Used **only where justified** (business entities with historical audit/referential value):
   - Soft-deleted (`deleted_at TIMESTAMPTZ NULL`): `users`, `projects`, `channels`, `news_sources`, `content_items`, `media_assets`, `video_templates`.
   - Never soft-deleted (immutable logs / append-only history / join tables): `workflow_history`, `reviews`, `script_versions`, `audit_logs`, `collection_runs`, `event_articles`, `event_social_posts`.
4. **Vector Storage:** `pgvector` `vector(1536)` columns on `articles`, `social_posts`, and `events` (`centroid_embedding`), indexed using `HNSW (vector_cosine_ops)` for fast cosine similarity search.
5. **Copyright Boundary:** `articles` and `social_posts` store metadata, canonical URL, hash, permitted short excerpt (`<= 500 chars` enforced at service/Pydantic layer), and AI summary — never unpermitted full-text article bodies.

---

## 2. Entity-Relationship Overview

```mermaid
erDiagram
    users ||--o{ project_members : "assigned"
    projects ||--o{ project_members : "has"
    roles ||--o{ project_members : "grants"
    roles ||--o{ role_permissions : "has"
    permissions ||--o{ role_permissions : "mapped"

    projects ||--o{ channels : "owns"
    projects ||--o{ news_sources : "scopes (optional)"
    news_sources ||--o{ collection_runs : "logs"
    news_sources ||--o{ articles : "ingests"
    news_sources ||--o{ social_posts : "ingests"

    events ||--o{ event_articles : "clusters"
    articles ||--o{ event_articles : "belongs to"
    events ||--o{ event_social_posts : "clusters"
    social_posts ||--o{ event_social_posts : "belongs to"
    events ||--o{ research_notes : "documented by"

    events ||--o{ content_items : "promoted to"
    projects ||--o{ content_items : "contains"
    channels ||--o{ content_items : "targets"

    content_items ||--o{ scripts : "has"
    scripts ||--o{ script_versions : "revisions"
    content_items ||--o{ voice_assets : "synthesizes"
    content_items ||--o| video_projects : "composes"
    video_projects ||--o{ render_jobs : "executes"
    projects ||--o{ media_assets : "stores"

    content_items ||--o{ reviews : "evaluated by"
    content_items ||--o{ comments : "discussed in"
    content_items ||--o{ workflow_history : "transitions"
    content_items ||--o{ publishing_jobs : "published via"
    channels ||--o{ publishing_targets : "configured with"
    publishing_targets ||--o{ publishing_jobs : "delivers to"
```

---

## 3. Core Tables & Columns

### 3.1 Identity, RBAC & Multi-Tenancy

#### `users`
| Column | Type | Constraints | Notes |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | PK | |
| `email` | `VARCHAR(320)` | UNIQUE, NOT NULL | Lowercased normalized email |
| `full_name` | `VARCHAR(150)` | NOT NULL | |
| `password_hash` | `VARCHAR(255)` | NOT NULL | Argon2id hash |
| `is_active` | `BOOLEAN` | NOT NULL DEFAULT true | |
| `is_superuser` | `BOOLEAN` | NOT NULL DEFAULT false | Global `ADMIN` bypass for bootstrap |
| `last_login_at` | `TIMESTAMPTZ` | NULL | |
| `deleted_at` | `TIMESTAMPTZ` | NULL | Soft delete |
| `created_at`, `updated_at` | `TIMESTAMPTZ` | NOT NULL | |

#### `roles`
| Column | Type | Constraints | Notes |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | PK | |
| `name` | `VARCHAR(50)` | UNIQUE, NOT NULL | `ADMIN`, `MANAGER`, `RESEARCHER`, `WRITER`, `EDITOR`, `REVIEWER`, `PUBLISHER` |
| `description` | `TEXT` | NULL | |
| `is_system` | `BOOLEAN` | NOT NULL DEFAULT true | Prevents deletion of core roles |
| `created_at`, `updated_at` | `TIMESTAMPTZ` | NOT NULL | |

#### `permissions`
| Column | Type | Constraints | Notes |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | PK | |
| `code` | `VARCHAR(100)` | UNIQUE, NOT NULL | e.g. `sources:write`, `scripts:approve`, `publishing:execute` |
| `module` | `VARCHAR(50)` | NOT NULL | |
| `description` | `TEXT` | NULL | |
| `created_at`, `updated_at` | `TIMESTAMPTZ` | NOT NULL | |

#### `role_permissions`
| Column | Type | Constraints |
| :--- | :--- | :--- |
| `role_id` | `UUID` | PK, FK → `roles.id` ON DELETE CASCADE |
| `permission_id` | `UUID` | PK, FK → `permissions.id` ON DELETE CASCADE |
| `created_at` | `TIMESTAMPTZ` | NOT NULL |

#### `projects`
| Column | Type | Constraints | Notes |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | PK | |
| `name` | `VARCHAR(120)` | NOT NULL | |
| `slug` | `VARCHAR(120)` | UNIQUE, NOT NULL | URL-safe identifier |
| `description` | `TEXT` | NULL | |
| `default_language` | `VARCHAR(16)` | NOT NULL DEFAULT `'en'` | |
| `settings` | `JSONB` | NOT NULL DEFAULT `'{}'` | Editorial defaults, citation rules |
| `is_active` | `BOOLEAN` | NOT NULL DEFAULT true | |
| `deleted_at` | `TIMESTAMPTZ` | NULL | Soft delete |
| `created_at`, `updated_at` | `TIMESTAMPTZ` | NOT NULL | |

#### `project_members`
| Column | Type | Constraints | Notes |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | PK | |
| `project_id` | `UUID` | FK → `projects.id` ON DELETE CASCADE, NOT NULL | |
| `user_id` | `UUID` | FK → `users.id` ON DELETE CASCADE, NOT NULL | |
| `role_id` | `UUID` | FK → `roles.id` ON DELETE RESTRICT, NOT NULL | |
| `created_at`, `updated_at` | `TIMESTAMPTZ` | NOT NULL | |
- **Unique Constraint:** `(project_id, user_id, role_id)` (supports one or multiple roles per user in a project).

#### `channels`
| Column | Type | Constraints | Notes |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | PK | |
| `project_id` | `UUID` | FK → `projects.id` ON DELETE CASCADE, NOT NULL | |
| `name` | `VARCHAR(120)` | NOT NULL | e.g., "Tech Daily Shorts" |
| `platform` | `VARCHAR(40)` | NOT NULL | `YOUTUBE`, `TIKTOK`, `FACEBOOK`, `INSTAGRAM`, `GENERIC` |
| `default_aspect_ratio` | `VARCHAR(16)` | NOT NULL DEFAULT `'9:16'` | `9:16`, `16:9`, `1:1` |
| `default_duration_sec` | `INTEGER` | NOT NULL DEFAULT 60 | |
| `brand_config` | `JSONB` | NOT NULL DEFAULT `'{}'` | Colors, watermark key, default voice/template |
| `is_active` | `BOOLEAN` | NOT NULL DEFAULT true | |
| `deleted_at` | `TIMESTAMPTZ` | NULL | |
| `created_at`, `updated_at` | `TIMESTAMPTZ` | NOT NULL | |
- **Unique Constraint:** `(project_id, name)` where `deleted_at IS NULL`.

#### `refresh_tokens`
| Column | Type | Constraints | Notes |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | PK | |
| `user_id` | `UUID` | FK → `users.id` ON DELETE CASCADE, NOT NULL | |
| `token_hash` | `VARCHAR(128)` | UNIQUE, NOT NULL | SHA-256 of opaque refresh token |
| `expires_at` | `TIMESTAMPTZ` | NOT NULL | |
| `revoked_at` | `TIMESTAMPTZ` | NULL | |
| `created_at` | `TIMESTAMPTZ` | NOT NULL | |

---

### 3.2 Module 1 & 2: News Intelligence & Trend Discovery

#### `news_sources`
| Column | Type | Constraints | Notes |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | PK | |
| `project_id` | `UUID` | FK → `projects.id` ON DELETE CASCADE, NULL | Null = org-wide shared source |
| `name` | `VARCHAR(160)` | NOT NULL | |
| `url` | `TEXT` | NOT NULL | Canonical feed/profile URL |
| `platform` | `VARCHAR(40)` | NOT NULL | `WEB`, `RSS`, `TIKTOK`, `FACEBOOK`, `X`, `YOUTUBE` |
| `source_type` | `VARCHAR(40)` | NOT NULL | Who the source is: `NEWS_WEBSITE`, `TIKTOK_ACCOUNT`, `FACEBOOK_PAGE`, `PUBLIC_FIGURE`, `KOL_KOC_ACCOUNT` (feed format lives in `collection_method`; legacy `RSS_FEED` merged into `NEWS_WEBSITE` by migration 0003) |
| `collection_method` | `VARCHAR(40)` | NOT NULL | `RSS`, `SITEMAP`, `OFFICIAL_API`, `AUTHORIZED_INTEGRATION`, `MANUAL_IMPORT` |
| `enabled` | `BOOLEAN` | NOT NULL DEFAULT true | |
| `polling_interval_sec` | `INTEGER` | NOT NULL DEFAULT 900 | Min 60s |
| `access_status` | `VARCHAR(30)` | NOT NULL DEFAULT `'ACTIVE'` | `ACTIVE`, `RATE_LIMITED`, `AUTH_REQUIRED`, `DISABLED`, `ERROR`, `UNSUPPORTED` |
| `reliability_score` | `NUMERIC(4,3)` | NOT NULL DEFAULT 0.500 | `0.000` to `1.000` |
| `auth_config_encrypted` | `TEXT` | NULL | Encrypted integration credentials if any |
| `last_polled_at` | `TIMESTAMPTZ` | NULL | |
| `next_poll_at` | `TIMESTAMPTZ` | NULL | Indexed for Beat scheduler |
| `consecutive_failures` | `INTEGER` | NOT NULL DEFAULT 0 | |
| `last_error` | `TEXT` | NULL | |
| `deleted_at` | `TIMESTAMPTZ` | NULL | |
| `created_at`, `updated_at` | `TIMESTAMPTZ` | NOT NULL | |
- **Indexes:** `(enabled, next_poll_at)`, `(project_id, source_type)`.

#### `collection_runs`
| Column | Type | Constraints | Notes |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | PK | |
| `source_id` | `UUID` | FK → `news_sources.id` ON DELETE CASCADE, NOT NULL | |
| `status` | `VARCHAR(30)` | NOT NULL | `RUNNING`, `SUCCESS`, `PARTIAL`, `FAILED` |
| `started_at` | `TIMESTAMPTZ` | NOT NULL | |
| `finished_at` | `TIMESTAMPTZ` | NULL | |
| `items_fetched` | `INTEGER` | NOT NULL DEFAULT 0 | |
| `items_created` | `INTEGER` | NOT NULL DEFAULT 0 | |
| `items_deduplicated` | `INTEGER` | NOT NULL DEFAULT 0 | |
| `error_message` | `TEXT` | NULL | |
| `celery_task_id` | `VARCHAR(100)` | NULL | |
| `created_at` | `TIMESTAMPTZ` | NOT NULL | |

#### `articles`
| Column | Type | Constraints | Notes |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | PK | |
| `source_id` | `UUID` | FK → `news_sources.id` ON DELETE RESTRICT, NOT NULL | |
| `external_id` | `VARCHAR(255)` | NULL | Feed GUID if provided |
| `canonical_url` | `TEXT` | NOT NULL | Normalized URL without tracking params |
| `url_hash` | `CHAR(64)` | UNIQUE, NOT NULL | SHA-256 of canonical URL |
| `content_hash` | `CHAR(64)` | NOT NULL | SHA-256 of normalized title + excerpt |
| `title` | `TEXT` | NOT NULL | |
| `excerpt` | `VARCHAR(500)` | NULL | Permitted RSS/API snippet only |
| `ai_summary` | `TEXT` | NULL | Platform-generated original summary |
| `author` | `VARCHAR(160)` | NULL | |
| `language` | `VARCHAR(16)` | NULL | |
| `image_url` | `TEXT` | NULL | |
| `published_at` | `TIMESTAMPTZ` | NULL | |
| `fetched_at` | `TIMESTAMPTZ` | NOT NULL | |
| `raw_metadata` | `JSONB` | NOT NULL DEFAULT `'{}'` | Tags, categories, feed metadata |
| `embedding` | `vector(1536)` | NULL | HNSW indexed |
| `embedding_model` | `VARCHAR(80)` | NULL | |
| `created_at`, `updated_at` | `TIMESTAMPTZ` | NOT NULL | |
- **Indexes:** `url_hash` (unique), `content_hash`, `(published_at DESC)`, `HNSW (embedding vector_cosine_ops)`.

#### `social_posts`
| Column | Type | Constraints | Notes |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | PK | |
| `source_id` | `UUID` | FK → `news_sources.id` ON DELETE RESTRICT, NOT NULL | |
| `platform` | `VARCHAR(40)` | NOT NULL | |
| `external_post_id` | `VARCHAR(255)` | NOT NULL | |
| `post_url` | `TEXT` | NOT NULL | |
| `author_handle` | `VARCHAR(160)` | NOT NULL | |
| `text_excerpt` | `VARCHAR(1000)` | NULL | |
| `media_thumbnail_url` | `TEXT` | NULL | |
| `engagement_metrics` | `JSONB` | NOT NULL DEFAULT `'{}'` | `views`, `likes`, `comments`, `shares` |
| `published_at` | `TIMESTAMPTZ` | NULL | |
| `fetched_at` | `TIMESTAMPTZ` | NOT NULL | |
| `embedding` | `vector(1536)` | NULL | HNSW indexed |
| `created_at`, `updated_at` | `TIMESTAMPTZ` | NOT NULL | |
- **Unique Constraint:** `(platform, external_post_id)`.

#### `events`
| Column | Type | Constraints | Notes |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | PK | |
| `project_id` | `UUID` | FK → `projects.id` ON DELETE SET NULL, NULL | Null = shared event |
| `title` | `TEXT` | NOT NULL | Synthesized neutral event headline |
| `summary` | `TEXT` | NULL | AI-synthesized multi-source summary |
| `category` | `VARCHAR(80)` | NULL | e.g. `TECHNOLOGY`, `FINANCE`, `POLICY` |
| `entities` | `JSONB` | NOT NULL DEFAULT `'[]'` | `[{name, type, salience}]` |
| `first_detected_at` | `TIMESTAMPTZ` | NOT NULL | |
| `latest_updated_at` | `TIMESTAMPTZ` | NOT NULL | |
| `trend_score` | `NUMERIC(8,4)` | NOT NULL DEFAULT 0 | Composite velocity/diversity score |
| `trend_history` | `JSONB` | NOT NULL DEFAULT `'[]'` | Time-series snapshots `[{ts, score, count}]` |
| `verification_status` | `VARCHAR(30)` | NOT NULL DEFAULT `'UNVERIFIED'` | `UNVERIFIED`, `CORROBORATED`, `CONFIRMED`, `DISPUTED` |
| `centroid_embedding` | `vector(1536)` | NULL | Cluster centroid for incremental matching |
| `article_count` | `INTEGER` | NOT NULL DEFAULT 0 | Denormalized counter |
| `social_post_count` | `INTEGER` | NOT NULL DEFAULT 0 | Denormalized counter |
| `created_at`, `updated_at` | `TIMESTAMPTZ` | NOT NULL | |
- **Indexes:** `(trend_score DESC)`, `(verification_status, latest_updated_at DESC)`, `HNSW (centroid_embedding vector_cosine_ops)`.

#### `event_articles` & `event_social_posts`
| Table | Columns | Constraints |
| :--- | :--- | :--- |
| `event_articles` | `event_id` (PK, FK), `article_id` (PK, FK), `similarity_score` (`NUMERIC(5,4)`), `added_at` (`TIMESTAMPTZ`) | Composite PK `(event_id, article_id)` |
| `event_social_posts` | `event_id` (PK, FK), `social_post_id` (PK, FK), `similarity_score` (`NUMERIC(5,4)`), `added_at` (`TIMESTAMPTZ`) | Composite PK `(event_id, social_post_id)` |

---

### 3.3 Module 3: Research & Content Lifecycle

#### `research_notes`
| Column | Type | Constraints | Notes |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | PK | |
| `event_id` | `UUID` | FK → `events.id` ON DELETE CASCADE, NOT NULL | |
| `author_id` | `UUID` | FK → `users.id` ON DELETE SET NULL, NULL | Null when system AI draft |
| `is_ai_generated` | `BOOLEAN` | NOT NULL DEFAULT false | Explicit attribution flag |
| `claim_summary` | `TEXT` | NOT NULL | |
| `supporting_sources` | `JSONB` | NOT NULL DEFAULT `'[]'` | `[{url, title, article_id?, quote_excerpt}]` |
| `conflicting_claims` | `JSONB` | NOT NULL DEFAULT `'[]'` | `[{claim, source_url, notes}]` |
| `confidence_score` | `NUMERIC(4,3)` | NULL | `0.000` to `1.000` |
| `note_body` | `TEXT` | NOT NULL | |
| `created_at`, `updated_at` | `TIMESTAMPTZ` | NOT NULL | |

#### `content_items`
Central production aggregate tracking an editorial item from selection to publication.

| Column | Type | Constraints | Notes |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | PK | |
| `project_id` | `UUID` | FK → `projects.id` ON DELETE RESTRICT, NOT NULL | |
| `channel_id` | `UUID` | FK → `channels.id` ON DELETE RESTRICT, NOT NULL | |
| `event_id` | `UUID` | FK → `events.id` ON DELETE SET NULL, NULL | |
| `title` | `VARCHAR(255)` | NOT NULL | Working production title |
| `workflow_state` | `VARCHAR(30)` | NOT NULL DEFAULT `'DISCOVERED'` | Validated state machine |
| `last_stable_state` | `VARCHAR(30)` | NULL | Enables clean return from `REVISION_REQUIRED` / `FAILED` |
| `assigned_to_id` | `UUID` | FK → `users.id` ON DELETE SET NULL, NULL | Current assignee |
| `priority` | `SMALLINT` | NOT NULL DEFAULT 3 | `1` (urgent) – `5` (low) |
| `target_publish_at` | `TIMESTAMPTZ` | NULL | |
| `created_by_id` | `UUID` | FK → `users.id` ON DELETE RESTRICT, NOT NULL | |
| `deleted_at` | `TIMESTAMPTZ` | NULL | Soft delete |
| `created_at`, `updated_at` | `TIMESTAMPTZ` | NOT NULL | |
- **Indexes:** `(project_id, workflow_state)`, `(channel_id, workflow_state)`, `(assigned_to_id, workflow_state)`.

---

### 3.4 Module 4, 5 & 6: Scripts, Voices & Video Production

#### `scripts`
| Column | Type | Constraints | Notes |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | PK | |
| `content_item_id` | `UUID` | FK → `content_items.id` ON DELETE CASCADE, NOT NULL | |
| `title` | `VARCHAR(255)` | NOT NULL | |
| `format_type` | `VARCHAR(40)` | NOT NULL | `SHORT_VERTICAL`, `EXPLAINER`, `NEWS_BULLETIN`, `DEEP_DIVE` |
| `target_duration_sec` | `INTEGER` | NOT NULL | |
| `current_version_id` | `UUID` | FK → `script_versions.id` (deferrable), NULL | |
| `approved_version_id` | `UUID` | FK → `script_versions.id` (deferrable), NULL | Locked on `SCRIPT_APPROVED` |
| `created_by_id` | `UUID` | FK → `users.id` ON DELETE RESTRICT, NOT NULL | |
| `created_at`, `updated_at` | `TIMESTAMPTZ` | NOT NULL | |

#### `script_versions`
| Column | Type | Constraints | Notes |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | PK | |
| `script_id` | `UUID` | FK → `scripts.id` ON DELETE CASCADE, NOT NULL | |
| `version_number` | `INTEGER` | NOT NULL | Monotonic per `script_id` |
| `structured_content` | `JSONB` | NOT NULL | `{hook, introduction, main_content: [...], supporting_evidence: [...], conclusion, call_to_action}` |
| `plain_text` | `TEXT` | NOT NULL | Rendered narration text for TTS & search |
| `word_count` | `INTEGER` | NOT NULL | |
| `estimated_duration_sec` | `INTEGER` | NOT NULL | |
| `generation_metadata` | `JSONB` | NOT NULL DEFAULT `'{}'` | `{provider, model, prompt_tokens, completion_tokens}` |
| `created_by_id` | `UUID` | FK → `users.id` ON DELETE SET NULL, NULL | |
| `change_summary` | `VARCHAR(255)` | NULL | |
| `created_at` | `TIMESTAMPTZ` | NOT NULL | Immutable snapshot |
- **Unique Constraint:** `(script_id, version_number)`.

#### `voice_assets`
| Column | Type | Constraints | Notes |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | PK | |
| `content_item_id` | `UUID` | FK → `content_items.id` ON DELETE CASCADE, NOT NULL | |
| `script_version_id` | `UUID` | FK → `script_versions.id` ON DELETE RESTRICT, NOT NULL | |
| `provider` | `VARCHAR(50)` | NOT NULL | `openai`, `elevenlabs`, `google` |
| `voice_id` | `VARCHAR(120)` | NOT NULL | |
| `voice_name` | `VARCHAR(120)` | NULL | |
| `settings` | `JSONB` | NOT NULL DEFAULT `'{}'` | `{speed, pitch, stability, format}` |
| `storage_key` | `TEXT` | NULL | Object storage key (`voices/...mp3`) |
| `duration_ms` | `INTEGER` | NULL | |
| `file_size_bytes` | `BIGINT` | NULL | |
| `status` | `VARCHAR(30)` | NOT NULL DEFAULT `'PENDING'` | `PENDING`, `PROCESSING`, `READY`, `FAILED` |
| `is_selected` | `BOOLEAN` | NOT NULL DEFAULT false | Active voiceover for video |
| `error_message` | `TEXT` | NULL | |
| `celery_task_id` | `VARCHAR(100)` | NULL | |
| `created_by_id` | `UUID` | FK → `users.id` ON DELETE RESTRICT, NOT NULL | |
| `created_at`, `updated_at` | `TIMESTAMPTZ` | NOT NULL | |

#### `media_assets`
| Column | Type | Constraints | Notes |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | PK | |
| `project_id` | `UUID` | FK → `projects.id` ON DELETE CASCADE, NOT NULL | |
| `asset_type` | `VARCHAR(30)` | NOT NULL | `IMAGE`, `VIDEO`, `AUDIO`, `SUBTITLE`, `FONT`, `WATERMARK` |
| `source_origin` | `VARCHAR(30)` | NOT NULL | `UPLOAD`, `ARTICLE_MEDIA`, `STOCK_LICENSED`, `GENERATED` |
| `attribution` | `TEXT` | NULL | License / credit string |
| `storage_key` | `TEXT` | NOT NULL | |
| `mime_type` | `VARCHAR(100)` | NOT NULL | |
| `file_size_bytes` | `BIGINT` | NOT NULL | |
| `width`, `height`, `duration_ms` | `INTEGER` | NULL | |
| `metadata` | `JSONB` | NOT NULL DEFAULT `'{}'` | |
| `uploaded_by_id` | `UUID` | FK → `users.id` ON DELETE SET NULL, NULL | |
| `deleted_at` | `TIMESTAMPTZ` | NULL | |
| `created_at`, `updated_at` | `TIMESTAMPTZ` | NOT NULL | |

#### `video_templates`
| Column | Type | Constraints | Notes |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | PK | |
| `project_id` | `UUID` | FK → `projects.id` ON DELETE CASCADE, NULL | Null = global template |
| `name` | `VARCHAR(120)` | NOT NULL | |
| `renderer_type` | `VARCHAR(30)` | NOT NULL | `FFMPEG`, `REMOTION` |
| `aspect_ratio` | `VARCHAR(16)` | NOT NULL | `9:16`, `16:9`, `1:1` |
| `resolution` | `VARCHAR(20)` | NOT NULL | e.g. `1080x1920`, `1920x1080` |
| `template_spec` | `JSONB` | NOT NULL | Layout zones, subtitle styling, transition rules |
| `is_active` | `BOOLEAN` | NOT NULL DEFAULT true | |
| `deleted_at` | `TIMESTAMPTZ` | NULL | |
| `created_at`, `updated_at` | `TIMESTAMPTZ` | NOT NULL | |

#### `video_projects`
| Column | Type | Constraints | Notes |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | PK | |
| `content_item_id` | `UUID` | UNIQUE, FK → `content_items.id` ON DELETE CASCADE, NOT NULL | |
| `template_id` | `UUID` | FK → `video_templates.id` ON DELETE RESTRICT, NOT NULL | |
| `voice_asset_id` | `UUID` | FK → `voice_assets.id` ON DELETE SET NULL, NULL | |
| `aspect_ratio` | `VARCHAR(16)` | NOT NULL | |
| `timeline_spec` | `JSONB` | NOT NULL | Declarative tracks (`video`, `image`, `audio`, `subtitles`) extensible for NLE UI |
| `approved_render_job_id` | `UUID` | NULL | Reference to approved output render |
| `created_by_id` | `UUID` | FK → `users.id` ON DELETE RESTRICT, NOT NULL | |
| `created_at`, `updated_at` | `TIMESTAMPTZ` | NOT NULL | |

#### `render_jobs`
| Column | Type | Constraints | Notes |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | PK | |
| `video_project_id` | `UUID` | FK → `video_projects.id` ON DELETE CASCADE, NOT NULL | |
| `render_type` | `VARCHAR(20)` | NOT NULL | `PREVIEW`, `FINAL` |
| `renderer_type` | `VARCHAR(30)` | NOT NULL | `FFMPEG`, `REMOTION` |
| `status` | `VARCHAR(30)` | NOT NULL DEFAULT `'QUEUED'` | `QUEUED`, `RUNNING`, `COMPLETED`, `FAILED`, `CANCELLED` |
| `progress_pct` | `SMALLINT` | NOT NULL DEFAULT 0 | `0` – `100` |
| `output_storage_key` | `TEXT` | NULL | |
| `thumbnail_storage_key` | `TEXT` | NULL | |
| `duration_ms` | `INTEGER` | NULL | |
| `file_size_bytes` | `BIGINT` | NULL | |
| `timeline_snapshot` | `JSONB` | NOT NULL | Snapshot at render submission |
| `error_message` | `TEXT` | NULL | |
| `celery_task_id` | `VARCHAR(100)` | NULL | |
| `started_at`, `finished_at` | `TIMESTAMPTZ` | NULL | |
| `requested_by_id` | `UUID` | FK → `users.id` ON DELETE RESTRICT, NOT NULL | |
| `created_at`, `updated_at` | `TIMESTAMPTZ` | NOT NULL | |

---

### 3.5 Module 7 & 8: Reviews, Workflow History, Publishing & Audit

#### `reviews`
| Column | Type | Constraints | Notes |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | PK | |
| `content_item_id` | `UUID` | FK → `content_items.id` ON DELETE CASCADE, NOT NULL | |
| `stage` | `VARCHAR(30)` | NOT NULL | `RESEARCH_REVIEW`, `SCRIPT_REVIEW`, `VOICE_REVIEW`, `VIDEO_REVIEW`, `FINAL_APPROVAL` |
| `target_entity_type` | `VARCHAR(40)` | NOT NULL | `EVENT`, `SCRIPT_VERSION`, `VOICE_ASSET`, `RENDER_JOB`, `CONTENT_ITEM` |
| `target_entity_id` | `UUID` | NOT NULL | Exact version/asset ID reviewed |
| `assigned_reviewer_id` | `UUID` | FK → `users.id` ON DELETE SET NULL, NULL | |
| `decided_by_id` | `UUID` | FK → `users.id` ON DELETE SET NULL, NULL | |
| `decision` | `VARCHAR(30)` | NOT NULL DEFAULT `'PENDING'` | `PENDING`, `APPROVED`, `REJECTED`, `REVISION_REQUESTED` |
| `decision_notes` | `TEXT` | NULL | |
| `decided_at` | `TIMESTAMPTZ` | NULL | |
| `created_at`, `updated_at` | `TIMESTAMPTZ` | NOT NULL | |
- **Index:** `(decision, stage, assigned_reviewer_id)`.

#### `comments`
| Column | Type | Constraints | Notes |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | PK | |
| `content_item_id` | `UUID` | FK → `content_items.id` ON DELETE CASCADE, NOT NULL | |
| `review_id` | `UUID` | FK → `reviews.id` ON DELETE SET NULL, NULL | |
| `author_id` | `UUID` | FK → `users.id` ON DELETE RESTRICT, NOT NULL | |
| `parent_comment_id` | `UUID` | FK → `comments.id` ON DELETE CASCADE, NULL | Threaded replies |
| `anchor_ref` | `JSONB` | NULL | e.g. `{scene_index: 2}` or `{timestamp_ms: 14500}` |
| `body` | `TEXT` | NOT NULL | |
| `is_resolved` | `BOOLEAN` | NOT NULL DEFAULT false | |
| `created_at`, `updated_at` | `TIMESTAMPTZ` | NOT NULL | |

#### `workflow_history`
| Column | Type | Constraints | Notes |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | PK | |
| `content_item_id` | `UUID` | FK → `content_items.id` ON DELETE CASCADE, NOT NULL | |
| `from_state` | `VARCHAR(30)` | NULL | Null on initial creation (`DISCOVERED`) |
| `to_state` | `VARCHAR(30)` | NOT NULL | |
| `actor_id` | `UUID` | FK → `users.id` ON DELETE SET NULL, NULL | Null when system worker |
| `actor_type` | `VARCHAR(20)` | NOT NULL | `USER`, `WORKER`, `SYSTEM` |
| `reason` | `TEXT` | NULL | |
| `metadata` | `JSONB` | NOT NULL DEFAULT `'{}'` | Related `review_id`, `job_id`, etc. |
| `created_at` | `TIMESTAMPTZ` | NOT NULL | Append-only |
- **Index:** `(content_item_id, created_at DESC)`.

#### `publishing_targets`
| Column | Type | Constraints | Notes |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | PK | |
| `channel_id` | `UUID` | FK → `channels.id` ON DELETE CASCADE, NOT NULL | |
| `platform` | `VARCHAR(40)` | NOT NULL | `YOUTUBE`, `WEBHOOK`, `EXPORT_BUNDLE`, `TIKTOK`, `FACEBOOK` |
| `name` | `VARCHAR(120)` | NOT NULL | |
| `credentials_encrypted` | `TEXT` | NULL | Encrypted OAuth/API tokens |
| `config` | `JSONB` | NOT NULL DEFAULT `'{}'` | Privacy default, category ID, webhook URL |
| `is_enabled` | `BOOLEAN` | NOT NULL DEFAULT true | |
| `created_at`, `updated_at` | `TIMESTAMPTZ` | NOT NULL | |

#### `publishing_jobs`
| Column | Type | Constraints | Notes |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | PK | |
| `content_item_id` | `UUID` | FK → `content_items.id` ON DELETE RESTRICT, NOT NULL | |
| `publishing_target_id` | `UUID` | FK → `publishing_targets.id` ON DELETE RESTRICT, NOT NULL | |
| `render_job_id` | `UUID` | FK → `render_jobs.id` ON DELETE RESTRICT, NOT NULL | |
| `idempotency_key` | `VARCHAR(128)` | UNIQUE, NOT NULL | Prevents double-publishing |
| `status` | `VARCHAR(30)` | NOT NULL DEFAULT `'SCHEDULED'` | `SCHEDULED`, `UPLOADING`, `PUBLISHED`, `FAILED`, `CANCELLED` |
| `scheduled_for` | `TIMESTAMPTZ` | NOT NULL | |
| `published_at` | `TIMESTAMPTZ` | NULL | |
| `external_post_id` | `VARCHAR(255)` | NULL | Platform-returned ID |
| `published_url` | `TEXT` | NULL | |
| `payload_metadata` | `JSONB` | NOT NULL DEFAULT `'{}'` | Title, description, tags, thumbnail key |
| `attempt_count` | `SMALLINT` | NOT NULL DEFAULT 0 | |
| `last_error` | `TEXT` | NULL | |
| `celery_task_id` | `VARCHAR(100)` | NULL | |
| `created_by_id` | `UUID` | FK → `users.id` ON DELETE RESTRICT, NOT NULL | |
| `created_at`, `updated_at` | `TIMESTAMPTZ` | NOT NULL | |

#### `audit_logs`
| Column | Type | Constraints | Notes |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | PK | |
| `actor_id` | `UUID` | FK → `users.id` ON DELETE SET NULL, NULL | |
| `project_id` | `UUID` | FK → `projects.id` ON DELETE SET NULL, NULL | |
| `action` | `VARCHAR(100)` | NOT NULL | e.g. `user.login`, `source.create`, `review.decide` |
| `resource_type` | `VARCHAR(60)` | NOT NULL | |
| `resource_id` | `UUID` | NULL | |
| `ip_address` | `INET` | NULL | |
| `request_id` | `VARCHAR(64)` | NULL | |
| `details` | `JSONB` | NOT NULL DEFAULT `'{}'` | Sanitized before/after summary |
| `created_at` | `TIMESTAMPTZ` | NOT NULL | Append-only |

---

## 4. Alembic Migration Strategy

1. **Single Initial Extension Migration:** Enable `pgcrypto` and `vector` (`CREATE EXTENSION IF NOT EXISTS vector;`).
2. **Modular Migrations per Phase:**
   - Phase 1: Identity, RBAC, Projects, Channels, Audit Logs.
   - Phase 2: Sources, Collection Runs, Articles, Social Posts, Events & HNSW indexes.
   - Phase 3: Research Notes, Content Items, Scripts, Script Versions, Reviews, Comments, Workflow History.
   - Phase 4: Voice Assets, Media Assets, Video Templates, Video Projects, Render Jobs.
   - Phase 5: Publishing Targets, Publishing Jobs.
3. **Zero-Downtime Discipline:** Always write explicit `upgrade()` and `downgrade()`, inspect autogenerated diffs before committing, and avoid blocking full-table rewrites once live.

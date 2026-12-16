# Product Requirements Document (PRD): AI Newsroom Platform

**Document Status:** Draft v1.0 (Phase 0 – Architecture & Planning)  
**Date:** 2026-12-15  
**Target Repository:** `news-team`

---

## 1. Executive Summary & Vision

The **AI Newsroom Platform** is a centralized, human-in-the-loop web application that orchestrates the end-to-end news-to-video production lifecycle for multi-channel editorial teams:

```text
News Collection → News Analysis → Trend Detection → Research & Fact-Checking
  → Script Writing → Voice Generation → Video Production → Review & Approval → Publishing
```

The platform accelerates editorial discovery, clustering, research synthesis, script drafting, voice synthesis, and template-based video generation while enforcing **strict human accountability**, **source attribution**, **copyright-safe metadata storage**, and **role-based approval gates** before any content reaches public channels.

---

## 2. Goals & Non-Goals

### 2.1 Goals
1. **End-to-End Editorial Pipeline:** Unify source ingestion, semantic event clustering, fact verification, structured scripting, TTS voiceover, programmatic video rendering, multi-stage review, and scheduled publishing in one modular monolith.
2. **Multi-Project & Multi-Channel Operations:** Support multiple independent newsroom brands/verticals (`Projects`) and platform-specific output streams (`Channels` with distinct aspect ratios, formats, and publishing targets).
3. **Human-in-the-Loop Safety:** Enforce backend-validated workflow state transitions and mandatory human approvals at critical stages (Research, Script, Voice, Video, Final Publishing).
4. **Provider Agnosticism:** Abstract LLM, embedding, TTS, object storage, and publishing adapters so providers can be swapped or fall back cleanly without rewriting domain logic.
5. **Auditability & Attribution:** Preserve immutable workflow history, review decisions, script revisions, and verifiable evidence links; never fabricate citations or equate social virality with factual truth.

### 2.2 Non-Goals (Initial Release)
- **Full Browser-Based NLE Timeline Editor:** Initial video production uses AI-assisted draft generation over reusable templates (FFmpeg / Remotion). The schema and data model remain extensible for a future timeline UI.
- **Unauthorized Web Scraping / ToS Bypass:** Collection uses RSS feeds, official APIs, and authorized/licensed integrations only.
- **Autonomous Unreviewed Publishing:** Zero-touch auto-publish without human approval is explicitly disallowed for production channels.
- **Premature Microservices:** Starts as a clean Modular Monolith with background Celery workers.

---

## 3. User Personas & Role-Based Access Control (RBAC)

Permissions are enforced at the **FastAPI backend** (per-endpoint and per-project dependency guards), not merely hidden in the Next.js UI.

| Role | Primary Responsibilities | Key Capabilities |
| :--- | :--- | :--- |
| **`ADMIN`** | Platform governance & security | Manage global users, roles, system integrations, provider configs, CORS/rate limits, audit logs, and all projects. |
| **`MANAGER`** | Editorial operations & capacity | Create/configure projects & channels, manage team assignments, configure sources, approve final publishing, archive items. |
| **`RESEARCHER`** | Source verification & fact-checking | Triage discovered events, attach supporting/conflicting evidence, update verification status, write research notes, submit for Research Review. |
| **`WRITER`** | Narrative & script authoring | Select researched events, generate AI script drafts, edit structured scene-by-scene scripts, manage revisions, submit for Script Review. |
| **`EDITOR`** | Voice & video production | Select voices/TTS settings, generate audio assets, configure video templates/media/subtitles, trigger preview & final renders, submit for Video Review. |
| **`REVIEWER`** | Quality, compliance & editorial gates | Review Research, Script, Voice, Video, or Final outputs; leave timestamped/field comments; approve, reject, or request revisions. |
| **`PUBLISHER`** | Distribution & scheduling | Manage authorized publishing targets, schedule approved content, monitor delivery status, trigger retries on failed jobs. |

> **Multi-Project Scoping:** A user may hold different roles across different `Projects` (e.g., `EDITOR` in *Tech Daily*, `REVIEWER` in *Finance Watch*), while `ADMIN` can hold organization-wide privileges.

---

## 4. Functional Requirements by Module

### 4.1 Module 1: News Intelligence
- **Source Management:** CRUD for sources with `name`, `url`, `platform`, `source_type` (who the source is: `NEWS_WEBSITE`, `TIKTOK_ACCOUNT`, `FACEBOOK_PAGE`, `PUBLIC_FIGURE`, `KOL_KOC_ACCOUNT`), `collection_method` (how it is collected: `RSS`, `SITEMAP`, `OFFICIAL_API`, `AUTHORIZED_INTEGRATION`, `MANUAL_IMPORT`), `enabled`, `polling_interval_seconds`, `access_status`, and `reliability_score`.
- **Ingestion & Normalization:** Periodic Celery Beat polling for RSS feeds and permitted APIs/social integrations; normalize fields (`title`, `canonical_url`, `author`, `published_at`, `language`, `excerpt`, `content_hash`, metadata).
- **Deduplication:** URL canonicalization + content/title hashing + semantic near-duplicate checks to avoid redundant records.
- **Copyright Guardrail:** Do not persist full copyrighted article bodies without explicit permission/license; store metadata, canonical links, permitted short excerpts, and original AI summaries.
- **Observability:** Track each collection run (`collection_runs`) with status, items fetched/created/deduplicated, latency, HTTP/API errors, and automatic backoff on repeated failures.

### 4.2 Module 2: Trend Discovery
- **Semantic Event Clustering:** Generate vector embeddings (`pgvector`) for ingested articles and social posts; cluster items discussing the same underlying real-world event into `events`.
- **Trend Scoring:** Compute composite `trend_score` from velocity, cross-source diversity, temporal decay, and engagement signals; store historical score snapshots to track evolution over time.
- **Entity Extraction & Categorization:** Extract key entities (people, organizations, locations, topics), summary, and category.
- **Factuality Separation:** Every event carries an explicit `verification_status` (`UNVERIFIED`, `CORROBORATED`, `CONFIRMED`, `DISPUTED`). Social virality/engagement metrics must never automatically promote verification status.

### 4.3 Module 3: Research & Fact-Checking
- **Evidence Workspace:** Present clustered articles, social posts, and external supporting sources with preserved attribution and canonical URLs.
- **Conflict & Confidence Tracking:** Surface conflicting claims across sources, track factual confidence score/rationale, and prevent unsupported citations.
- **Editorial Research Notes:** Structured notes (`research_notes`) authored by researchers/AI assistants (clearly labeled as AI-assisted vs human-verified) with attached source references.
- **Content Item Creation:** Promote an event into a `content_item` targeted at a specific `project` and `channel` (`DISCOVERED → SELECTED → RESEARCHED`).

### 4.4 Module 4: AI Script Studio
- **Structured Script Generation:** Generate scripts from researched events tailored to channel format, target duration (e.g., 45s Short, 3m Explainer, 8m Deep Dive), tone, and audience.
- **Mandatory Script Structure:** Structured JSON payload supporting:
  - `hook`
  - `introduction`
  - `main_content` (scene-by-scene array with narration, visual cues, on-screen text, estimated duration)
  - `supporting_evidence` (linked to verified research citations)
  - `conclusion`
  - `call_to_action`
- **Versioning & Manual Editing:** Generate multiple candidate versions; support rich manual editing; save immutable `script_versions` snapshots with diff/author metadata.

### 4.5 Module 5: Voice Studio
- **TTS Provider Abstraction:** Support multiple pluggable providers (e.g., ElevenLabs, OpenAI TTS, Google Cloud TTS) via unified adapter interface.
- **Voice & Prosody Controls:** List available voices per provider/language; configure speed, pitch (when supported by provider), and pronunciation overrides.
- **Asset Generation & Storage:** Generate audio asynchronously from an approved script (`SCRIPT_APPROVED`), store audio files in S3/R2 object storage (`voice_assets`), record duration/codec/provider metadata, and track job status.

### 4.6 Module 6: Video Studio
- **Video Projects & Templates:** Manage reusable video templates (`video_projects` referencing template specs, aspect ratios `9:16`, `16:9`, `1:1`, safe zones, caption styles, brand kits).
- **Multi-Track Composition:** Support image, video clip, voiceover audio, background music/SFX, and synchronized subtitle tracks (`SRT`/`ASS` or structured caption segments).
- **Preview & Final Rendering:** Trigger asynchronous preview (low-res/fast) and final (high-res) renders via FFmpeg and/or Remotion workers (`render_jobs`).
- **Progress & Extensibility:** Track progress percentage, logs, output asset URI, and errors; represent scenes/tracks as declarative JSON timelines so a future browser-based NLE editor can manipulate them directly.

### 4.7 Module 7: Review & Approval
- **Dedicated Review Center:** Filterable queue across 5 explicit review stages:
  1. `RESEARCH_REVIEW`
  2. `SCRIPT_REVIEW`
  3. `VOICE_REVIEW`
  4. `VIDEO_REVIEW`
  5. `FINAL_APPROVAL`
- **Assignments & Feedback:** Assign items to reviewers; support threaded `comments` (anchored to script scene, audio timestamp, or video timestamp where applicable).
- **Decision Audit:** Every decision (`APPROVED`, `REJECTED`, `REVISION_REQUESTED`) immutably records `reviewer_id`, `timestamp`, `target_version_id`, `decision`, and rationale, and drives validated workflow transitions.

### 4.8 Module 8: Publishing
- **Authorized Targets:** Configure channel publishing targets using official APIs / OAuth credentials stored securely (encrypted at rest).
- **Scheduling & Execution:** Schedule approved content (`VIDEO_APPROVED`) for future or immediate publishing (`publishing_jobs`).
- **Tracking & Retries:** Store external `platform_post_id` and `published_url`, track delivery states, handle transient failures with bounded exponential backoff, and expose manual retry/export-bundle fallback for platforms without automated posting access.

---

## 5. UI / UX & Navigation Requirements

Professional, high-information-density newsroom interface built with Next.js, TypeScript, Tailwind CSS, and shadcn/ui:

- **Primary Navigation (Role-Aware):**
  1. `Dashboard` (pipeline throughput, active alerts, pending reviews, render queue)
  2. `News Feed` (searchable/filterable normalized articles & social posts)
  3. `Trending` (clustered events, trend velocity charts, verification badges)
  4. `Competitor Intelligence` (monitored KOL/KOC, public figures, Facebook/TikTok channel activity & topic overlap)
  5. `Research` (event workspace, evidence matrix, conflict tracker, research notes)
  6. `Script Studio` (structured scene editor, AI draft generator, version history)
  7. `Voice Studio` (TTS provider/voice selector, prosody controls, waveform playback)
  8. `Video Studio` (template selector, media track assignment, render job monitor & video preview)
  9. `Review Center` (assigned reviews, side-by-side diff/preview, decision actions)
  10. `Publishing` (calendar/schedule queue, target status, published URLs)
  11. `Projects` (project & channel management, team roster)
  12. `Sources` (source registry, polling health, reliability & error logs)
  13. `Settings` (users/RBAC, API provider status, storage, audit logs)
- **UX Standards:** Responsive layout, explicit status pills, server-side search/filter/pagination, skeleton loading states, empty states with clear next actions, structured error banners.

---

## 6. Non-Functional Requirements

| Category | Requirement |
| :--- | :--- |
| **Security** | JWT auth (access + refresh rotation), Argon2id password hashing, backend RBAC enforcement, Pydantic input validation, Redis-backed rate limiting, strict CORS, encrypted integration secrets, full `audit_logs`. |
| **Reliability** | Transactional DB writes, idempotent background jobs, bounded retries with dead-letter visibility, graceful degradation on external AI/API outages. |
| **Performance** | API P95 < 300ms for standard reads; pgvector HNSW/IVFFlat indexing for sub-100ms similarity queries; async offloading for all I/O-heavy or CPU-heavy AI/media jobs. |
| **Compliance** | No unpermitted full-text storage of copyrighted articles; no fabricated citations; explicit AI vs human attribution. |
| **Operability** | Structured JSON logging with correlation/request IDs, `/health/live` & `/health/ready` endpoints, Docker Compose local & staging parity. |

---

## 7. Identified Ambiguities & Decisions Needed Before Implementation

The following requirements contain product or technical ambiguities that should be confirmed (or accepted with our proposed defaults) before Phase 2/4/5 implementation:

1. **Scope of `news_sources` & `events` (Global vs Project-Scoped):**
   - *Ambiguity:* Should sources, ingested articles, and detected trend events belong to a specific `Project`, or live in a shared organization pool from which any `Project` can select events?
   - *Proposed Default:* `news_sources` and `events` support an optional `project_id` (nullable = shared org-wide intelligence pool, non-null = project-private source/event), while `content_items` and everything downstream are strictly `project_id` + `channel_id` scoped. Ingestion deduplicates globally by canonical URL/provider feed so shared feeds aren't polled redundantly.
2. **Social Media & Competitor Ingestion Mechanism (TikTok / Facebook / KOLs):**
   - *Ambiguity:* Official Meta Graph API and TikTok APIs do not provide unrestricted read access to arbitrary public pages, competitor accounts, or KOL feeds without strict platform approval or account ownership.
   - *Proposed Default:* Phase 2 implements RSS + permitted Website APIs + a clean `SocialSourceAdapter` interface + manual/webhook JSON import for competitor posts, leaving third-party licensed aggregators (e.g., Apify/Data365) or official OAuth page connections as configurable plugins requiring explicit API credentials.
3. **Default AI & TTS Providers + Embedding Vector Dimension:**
   - *Ambiguity:* No specific LLM, embedding model, or TTS vendor is named. Furthermore, `pgvector` column dimensions (`vector(N)`) are fixed per schema migration (e.g., `1536` for OpenAI `text-embedding-3-small` vs `768` for `bge-base` vs `3072`).
   - *Proposed Default:* Standardize on `1536`-dimension embeddings (supporting OpenAI `text-embedding-3-small` or compatible projections) with an adapter interface supporting OpenAI, Anthropic, Google Gemini, and local OpenAI-compatible endpoints (e.g., Ollama/vLLM); implement OpenAI TTS + ElevenLabs adapters for Voice Studio.
4. **Video Rendering Engine Balance (FFmpeg vs Remotion):**
   - *Ambiguity:* Remotion requires a Node.js + headless Chromium runtime alongside Python/Celery, increasing container memory/CPU requirements significantly, whereas FFmpeg alone handles slide/clip/audio/subtitle assembly efficiently.
   - *Proposed Default:* Phase 4 builds a unified `VideoRenderer` abstraction: start with an FFmpeg composition engine for fast deterministic rendering (`9:16`, `16:9`, `1:1`, ken-burns/clips + audio + burned-in ASS subtitles) and run Remotion in a dedicated optional Node render worker container invoked by Celery for rich React motion-graphic templates.
5. **Automated Publishing Targets in Phase 5:**
   - *Ambiguity:* Different platforms enforce strict API review (YouTube Data API v3, TikTok Content Posting API, Meta Reels API).
   - *Proposed Default:* Implement an `ExportBundlePublisher` (ready-to-upload video + metadata + captions) and `WebhookPublisher` out-of-the-box, plus official YouTube Data API v3 adapter gated behind OAuth client credentials.
6. **Copyright Excerpt Limit:**
   - *Ambiguity:* Exact retention policy for third-party article text.
   - *Proposed Default:* Persist only headline, canonical URL, author, publish timestamp, image URL, up to 500-character permitted excerpt/RSS summary, and original platform-generated analysis.

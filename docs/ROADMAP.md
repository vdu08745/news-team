# Implementation Roadmap: AI Newsroom Platform

**Document Status:** Draft v1.0 (Phase 0 – Architecture & Planning)  
**Date:** 2026-12-15

---

## Phase Overview

```text
Phase 0: Architecture & Planning (Current)
   └─▶ Phase 1: Foundation (Infra, Auth, RBAC, Projects/Channels, App Shell)
          └─▶ Phase 2: News Intelligence & Trend Discovery
                 └─▶ Phase 3: Research, Script Studio & Review Workflow Engine
                        └─▶ Phase 4: Voice Studio & Video Studio (TTS + FFmpeg/Remotion)
                               └─▶ Phase 5: Review Center Completion & Publishing
```

Every phase ends with **automated unit & integration tests**, **Docker Compose smoke verification**, and **human review** before advancing.

---

## Phase 0 – Architecture & Planning *(Current Phase)*
- **Deliverables:**
  - `docs/PRD.md`, `docs/ARCHITECTURE.md`, `docs/DATABASE.md`, `docs/WORKFLOWS.md`, `docs/ROADMAP.md`
  - Open questions / technical risk sign-off
- **Exit Gate:** User approval of architecture, schema, provider defaults, and roadmap.

---

## Phase 1 – Foundation
- **Goal:** Runnable local stack with authentication, backend-enforced RBAC, projects/channels, audit logging, and Next.js newsroom shell.
- **Backend Deliverables:**
  - `docker-compose.yml` (`postgres` w/ `pgvector`, `redis`, `minio`, `api`, `worker-default`, `beat`, `frontend`) + `.env.example` + `README.md`
  - FastAPI core (`config`, `database`, `logging`, `security`, `rbac`, `rate_limit`, `storage`, `/health/live`, `/health/ready`)
  - Alembic migration #1: `users`, `roles`, `permissions`, `role_permissions`, `projects`, `project_members`, `channels`, `refresh_tokens`, `audit_logs` + seed script for 7 default roles & permissions
  - Auth endpoints (`/auth/login`, `/refresh`, `/logout`, `/me`), User CRUD, Project & Channel CRUD, Member role assignment
- **Frontend Deliverables:**
  - Next.js App Router + Tailwind + shadcn/ui + TanStack Query + Zustand
  - Login flow, JWT refresh handling, Project switcher, role-aware Sidebar navigation (all 13 routes scaffolded cleanly)
  - Working pages for `Projects`, `Settings` (Users/Roles/Audit Logs), and `Dashboard` skeleton
- **Verification Gate:**
  - Pytest unit tests for Argon2id/JWT + RBAC permission matrix across all 7 roles
  - Integration tests verifying backend rejects unauthorized role access (`403`)
  - `docker compose up` boots cleanly; health checks pass; login + project creation works end-to-end.

---

## Phase 2 – News Intelligence & Trend Discovery
- **Goal:** Automated RSS/API source ingestion, deduplication, embedding generation, semantic event clustering, trend scoring, and newsroom feeds.
- **Backend Deliverables:**
  - Alembic migration #2: `news_sources`, `collection_runs`, `articles`, `social_posts`, `events`, `event_articles`, `event_social_posts` + HNSW indexes
  - SSRF-safe HTTP client + RSS/Atom feed adapter + `SocialSourceAdapter` (official/manual import)
  - Copyright guardrail (excerpt truncation `<= 500` chars, hash-based deduplication)
  - `EmbeddingProvider` + `LLMProvider` abstractions (with mock/test providers + real provider adapters)
  - Celery Beat schedules & tasks: source polling, embedding, incremental event clustering, trend score computation
  - APIs for `Sources`, `News Feed` (`articles`), `Competitor Intelligence` (`social_posts`), and `Trending` (`events`)
- **Frontend Deliverables:**
  - `Sources` management UI (CRUD, enable/disable, manual poll trigger, run history & error logs)
  - `News Feed` & `Competitor Intelligence` searchable/paginated tables
  - `Trending` dashboard with verification badges, trend score evolution, and clustered source drawer
- **Verification Gate:**
  - Unit tests for URL canonicalization, SSRF blocker, deduplication, and trend scoring math
  - Integration tests for RSS ingestion → article creation → embedding → event clustering (using fixture feeds & mock embedding/LLM providers)
  - Verified Celery worker execution in Docker Compose.

---

## Phase 3 – Research, Script Studio & Core Workflow Engine
- **Goal:** Complete editorial research workspace, structured AI script studio with revisions, and the backend-enforced `WorkflowService` state machine.
- **Backend Deliverables:**
  - Alembic migration #3: `research_notes`, `content_items`, `scripts`, `script_versions`, `reviews`, `comments`, `workflow_history`
  - `WorkflowService` enforcing exact transition matrix & recording `workflow_history`
  - Research module: verification status updates (`UNVERIFIED`..`DISPUTED`), supporting/conflicting claims, promoting Event → `content_item`
  - Script module: structured JSON schema (`hook`, `introduction`, `main_content`, `supporting_evidence`, `conclusion`, `call_to_action`), AI script generation task, manual editing, immutable `script_versions`, restore revision
  - Review endpoints for `RESEARCH_REVIEW` and `SCRIPT_REVIEW` + threaded `comments`
- **Frontend Deliverables:**
  - `Research` workspace (evidence matrix, conflict notes, promote to channel)
  - `Script Studio` (structured scene editor, AI generator controls, version diff/history)
  - `Review Center` (v1 covering Research & Script review queues + comments)
- **Verification Gate:**
  - Exhaustive unit tests for `WorkflowService` (valid transitions, forbidden transitions, role enforcement, `REVISION_REQUIRED` round-trip)
  - Integration tests for Research → Script Generation → Revision → Approval lock (`approved_version_id`).

---

## Phase 4 – Voice Studio & Video Studio
- **Goal:** Multi-provider TTS audio generation and template-driven preview/final video rendering via FFmpeg & Remotion.
- **Backend Deliverables:**
  - Alembic migration #4: `voice_assets`, `media_assets`, `video_templates`, `video_projects`, `render_jobs`
  - `TTSProvider` adapters (`OpenAI`, `ElevenLabs`, `Google` + mock) + voice listing & async synthesis task storing MP3/WAV in S3/R2
  - `media_assets` presigned upload/download flow
  - `VideoRenderer` abstraction: `FFmpegRenderer` (subtitles + images/clips + voiceover + watermark) and `RemotionRenderer` bridge for React templates
  - `worker-media` service in Docker Compose with FFmpeg installed; render progress tracking & failure recovery (`FAILED` ↔ retry)
- **Frontend Deliverables:**
  - `Voice Studio` (provider/voice picker, speed/pitch controls, audio player, select active voice)
  - `Video Studio` (template selector, declarative scene/media assignment, subtitle preview, trigger preview/final render, job progress poller & video playback)
- **Verification Gate:**
  - Unit tests for `timeline_spec` validation and FFmpeg command builder
  - Integration test rendering a real short sample MP4 (audio + image + ASS captions) inside `worker-media` and verifying S3/R2 upload + `VIDEO_RENDERED` transition.

---

## Phase 5 – Review Center Completion & Publishing
- **Goal:** Complete `VOICE_REVIEW`, `VIDEO_REVIEW`, `FINAL_APPROVAL`, scheduled publishing, retries, and full production hardening.
- **Backend Deliverables:**
  - Alembic migration #5: `publishing_targets`, `publishing_jobs`
  - Complete Review Center flows (`VOICE_REVIEW`, `VIDEO_REVIEW`, `FINAL_APPROVAL` with self-approval guard)
  - `PublisherAdapter` implementations (`ExportBundlePublisher`, `WebhookPublisher`, `YouTubePublisher` behind OAuth credentials)
  - Scheduled publishing Beat dispatcher with Redis idempotency lock, retry backoff, and `PUBLISHED` state lock
  - Full `Dashboard` aggregation endpoints (pipeline funnel, SLA bottlenecks, worker health)
- **Frontend Deliverables:**
  - Full `Review Center` with side-by-side script/audio/video review & timestamped comments
  - `Publishing` calendar/queue, target setup, manual retry, published URL links & export bundle download
  - Live `Dashboard` metrics
- **Verification Gate:**
  - End-to-end integration test from `DISCOVERED` → `PUBLISHED` (using export/webhook test target)
  - Security checklist review (rate limiting, SSRF, RBAC coverage, secret encryption, no leaked tokens in logs).

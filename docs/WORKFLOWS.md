# Workflows & Background Processing: AI Newsroom Platform

**Document Status:** Draft v1.0 (Phase 0 – Architecture & Planning)  
**Date:** 2026-12-15

---

## 1. Content Production State Machine

All state changes on `content_items.workflow_state` are executed exclusively through `WorkflowService.transition(...)` inside a database transaction (`SELECT ... FOR UPDATE`). Neither HTTP handlers nor background workers may directly assign `workflow_state`.

### 1.1 State Diagram

```mermaid
stateDiagram-v2
    [*] --> DISCOVERED
    DISCOVERED --> SELECTED: Select for Channel
    SELECTED --> RESEARCHED: Research Verified
    RESEARCHED --> SCRIPT_DRAFT: Create/Generate Script
    SCRIPT_DRAFT --> SCRIPT_APPROVED: Script Review Approved
    SCRIPT_APPROVED --> VOICE_READY: TTS Ready & Voice Approved
    VOICE_READY --> VIDEO_RENDERED: Final Render Completed
    VIDEO_RENDERED --> VIDEO_APPROVED: Video + Final Approval
    VIDEO_APPROVED --> PUBLISHED: Publish Succeeded

    SELECTED --> REVISION_REQUIRED: Research Revision Requested
    RESEARCHED --> REVISION_REQUIRED: Script/Research Revision
    SCRIPT_DRAFT --> REVISION_REQUIRED: Script Revision Requested
    VOICE_READY --> REVISION_REQUIRED: Voice Revision Requested
    VIDEO_RENDERED --> REVISION_REQUIRED: Video Revision Requested
    REVISION_REQUIRED --> SELECTED: Resubmit (from Research)
    REVISION_REQUIRED --> RESEARCHED: Resubmit (to Scripting)
    REVISION_REQUIRED --> SCRIPT_DRAFT: Resubmit Script
    REVISION_REQUIRED --> SCRIPT_APPROVED: Re-generate Voice
    REVISION_REQUIRED --> VOICE_READY: Re-render Video

    SCRIPT_APPROVED --> FAILED: TTS Job Failed
    VOICE_READY --> FAILED: Render Job Failed
    VIDEO_APPROVED --> FAILED: Publish Job Failed
    FAILED --> SCRIPT_APPROVED: Retry Voice
    FAILED --> VOICE_READY: Retry Render
    FAILED --> VIDEO_APPROVED: Retry Publish

    DISCOVERED --> REJECTED
    SELECTED --> REJECTED
    RESEARCHED --> REJECTED
    SCRIPT_DRAFT --> REJECTED
    VIDEO_RENDERED --> REJECTED

    PUBLISHED --> ARCHIVED
    REJECTED --> ARCHIVED
```

### 1.2 Explicit Transition Matrix & Backend Guards

| From State | To State | Allowed Actors | Mandatory Preconditions |
| :--- | :--- | :--- | :--- |
| *(none)* | `DISCOVERED` | `RESEARCHER`, `MANAGER`, `ADMIN`, `SYSTEM` | Valid `project_id`, `channel_id`, optional `event_id`. |
| `DISCOVERED` | `SELECTED` | `RESEARCHER`, `WRITER`, `MANAGER`, `ADMIN` | Event assigned to channel; assignee optional. |
| `SELECTED` | `RESEARCHED` | `RESEARCHER`, `REVIEWER`, `MANAGER`, `ADMIN` | At least 1 `research_note` with `supporting_sources`; if `RESEARCH_REVIEW` required, latest review decision is `APPROVED`. |
| `RESEARCHED` | `SCRIPT_DRAFT` | `WRITER`, `MANAGER`, `ADMIN` | `scripts` record exists with at least 1 `script_versions` snapshot. |
| `SCRIPT_DRAFT` | `SCRIPT_APPROVED` | `REVIEWER`, `MANAGER`, `ADMIN` | Active `SCRIPT_REVIEW` decided `APPROVED`; `scripts.approved_version_id` locked to reviewed version. |
| `SCRIPT_APPROVED` | `VOICE_READY` | `EDITOR`, `REVIEWER`, `MANAGER`, `ADMIN` | Selected `voice_assets` record has `status == 'READY'` and `storage_key IS NOT NULL`; `VOICE_REVIEW` approved (if enabled on project). |
| `VOICE_READY` | `VIDEO_RENDERED` | `WORKER` (media), `EDITOR`, `ADMIN` | Latest `render_jobs` (`FINAL`) has `status == 'COMPLETED'` and valid `output_storage_key`. |
| `VIDEO_RENDERED` | `VIDEO_APPROVED` | `REVIEWER`, `MANAGER`, `ADMIN` | `VIDEO_REVIEW` and `FINAL_APPROVAL` decided `APPROVED`; `video_projects.approved_render_job_id` locked. |
| `VIDEO_APPROVED` | `PUBLISHED` | `WORKER` (publish), `PUBLISHER`, `ADMIN` | `publishing_jobs` record `status == 'PUBLISHED'` with `external_post_id` or `published_url` (or `EXPORT_BUNDLE` receipt). |
| Any active stage (`SELECTED`..`VIDEO_RENDERED`) | `REVISION_REQUIRED` | `REVIEWER`, `MANAGER`, `ADMIN` | Review decision `REVISION_REQUESTED` + non-empty `decision_notes`; sets `last_stable_state = from_state`. |
| `REVISION_REQUIRED` | `last_stable_state` (or prior editable stage) | `RESEARCHER`, `WRITER`, `EDITOR`, `MANAGER`, `ADMIN` | Role matches stage owner; new version/asset or research update recorded. |
| `SCRIPT_APPROVED`, `VOICE_READY`, `VIDEO_APPROVED` | `FAILED` | `WORKER` | Bounded retries exhausted; sets `last_stable_state = from_state` + error recorded in `workflow_history`. |
| `FAILED` | `last_stable_state` | `EDITOR`, `PUBLISHER`, `MANAGER`, `ADMIN` | Triggered on explicit retry action. |
| Non-published active states | `REJECTED` | `REVIEWER`, `MANAGER`, `ADMIN` | Reason required; terminal unless restored by `ADMIN`/`MANAGER` to `ARCHIVED`. |
| `PUBLISHED`, `REJECTED` | `ARCHIVED` | `MANAGER`, `ADMIN` | Cleanup/archival only. |

> **Immutability Rule:** Every successful transition inserts a `workflow_history` row (`from_state`, `to_state`, `actor_id`, `actor_type`, `reason`, `metadata`, `created_at`) in the same DB transaction.

---

## 2. Review & Approval Gates

Five explicit review stages map cleanly onto the pipeline:

| Stage | Target Entity | Triggering State | On `APPROVED` | On `REVISION_REQUESTED` |
| :--- | :--- | :--- | :--- | :--- |
| `RESEARCH_REVIEW` | `EVENT` / `CONTENT_ITEM` | `SELECTED` | Transitions to `RESEARCHED` | Transitions to `REVISION_REQUIRED` (`last_stable_state=SELECTED`) |
| `SCRIPT_REVIEW` | `SCRIPT_VERSION` | `SCRIPT_DRAFT` | Locks `approved_version_id`, transitions to `SCRIPT_APPROVED` | Transitions to `REVISION_REQUIRED` (`last_stable_state=SCRIPT_DRAFT`) |
| `VOICE_REVIEW` | `VOICE_ASSET` | `VOICE_READY` (optional gate or pre-video check) | Marks `voice_asset` verified for video assembly | Returns to `SCRIPT_APPROVED` / `REVISION_REQUIRED` |
| `VIDEO_REVIEW` | `RENDER_JOB` | `VIDEO_RENDERED` | Advances to `FINAL_APPROVAL` queue | Transitions to `REVISION_REQUIRED` (`last_stable_state=VOICE_READY`) |
| `FINAL_APPROVAL` | `CONTENT_ITEM` + `RENDER_JOB` | `VIDEO_RENDERED` | Locks `approved_render_job_id`, transitions to `VIDEO_APPROVED` | Transitions to `REVISION_REQUIRED` (`last_stable_state=VOICE_READY`) |

- **Self-Approval Prevention (Configurable):** By default in production projects, the user who authored the `script_version` or triggered the `render_job` cannot be the sole `FINAL_APPROVAL` reviewer unless overridden by `ADMIN` for small teams.

---

## 3. Event Verification Status Rules (Module 2 & 3)

Event factual verification is **strictly decoupled** from `trend_score` and social engagement:

- `UNVERIFIED`: Default on automatic clustering; single source or social-only chatter.
- `CORROBORATED`: Multiple independent high-reliability sources report consistent core facts (can be suggested by AI, confirmed by `RESEARCHER`).
- `CONFIRMED`: Manually verified by `RESEARCHER`/`REVIEWER` with primary/authoritative citations attached in `research_notes`.
- `DISPUTED`: Conflicting credible sources or official denials recorded in `research_notes.conflicting_claims`.

Workers are **never** allowed to set `CONFIRMED`.

---

## 4. Background Worker Pipelines (Celery + Celery Beat)

### 4.1 Queue Topology
| Queue | Tasks | Concurrency / SLA |
| :--- | :--- | :--- |
| `ingest` | `poll_due_sources`, `poll_single_source`, `normalize_and_dedupe` | I/O bound; moderate concurrency, 30s HTTP timeout |
| `ai` | `embed_items`, `cluster_events`, `recompute_trends`, `generate_script_draft`, `synthesize_voice` | Rate-limited per provider; 120s soft timeout |
| `media` | `render_video_job`, `extract_media_metadata` | CPU/RAM bound; low concurrency (`2`), 900s soft timeout |
| `publish` | `execute_publishing_job` | External API bound; strict idempotency lock, 300s timeout |

### 4.2 Scheduled Tasks (Celery Beat)
1. **`dispatch_due_source_polls` (every 60s):** Queries `news_sources` where `enabled = true AND access_status IN ('ACTIVE', 'RATE_LIMITED') AND (next_poll_at IS NULL OR next_poll_at <= now())` and enqueues `poll_single_source(source_id)`.
2. **`cluster_unassigned_items` (every 5 min):** Clusters newly embedded `articles` and `social_posts` against recent `events` (cosine similarity threshold ≥ `0.82` within 72h window) or creates new `events`.
3. **`recompute_trend_scores` (every 15 min):** Updates `events.trend_score` using time-decayed source velocity, unique source diversity, and social engagement delta, appending snapshots to `trend_history`.
4. **`dispatch_scheduled_publishing` (every 60s):** Finds `publishing_jobs` where `status = 'SCHEDULED' AND scheduled_for <= now()` and enqueues `execute_publishing_job(job_id)`.

### 4.3 Reliability Controls
- **Idempotency & Distributed Locks:** Redis lock `lock:task:{name}:{entity_id}` prevents concurrent execution of the same poll, render, or publish job.
- **Bounded Retries:**
  - Network/rate-limit errors (`429`, `5xx`, `Timeout`): Exponential backoff (`30s`, `120s`, `480s`), max 3 retries.
  - Validation/auth errors (`401`, `403`, bad payload): Fail fast, mark source `AUTH_REQUIRED` or job `FAILED`, surface error in UI.
- **Atomic State Updates:** Workers transition `content_items` via `WorkflowService.transition(..., actor_type=ActorType.WORKER)` only after verifying the object storage artifact exists.

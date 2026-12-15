# AI Newsroom Platform

Centralized, human-in-the-loop news-to-video production platform built as a Modular Monolith (`FastAPI` + `SQLAlchemy 2.0` + `Celery` + `PostgreSQL/pgvector` + `Redis` + `S3/MinIO` + `Next.js`).

## Architecture & Planning Docs

- [Product Requirements (PRD)](./docs/PRD.md)
- [System Architecture](./docs/ARCHITECTURE.md)
- [Database Design](./docs/DATABASE.md)
- [Workflows & Workers](./docs/WORKFLOWS.md)
- [Implementation Roadmap](./docs/ROADMAP.md)

## Quick Start (Docker Compose)

1. Copy environment defaults (optional — Compose includes dev defaults):
   ```bash
   cp .env.example .env
   ```
2. Start all Phase 1 services (`postgres`, `redis`, `minio`, `api`, `worker-default`, `beat`, `frontend`):
   ```bash
   docker compose up -d --build
   ```
3. Verify service health:
   - API liveness: `GET http://localhost:8000/health/live`
   - API readiness (Postgres + Redis + MinIO): `GET http://localhost:8000/health/ready`
   - OpenAPI docs: `http://localhost:8000/docs`
   - Web app: `http://localhost:3000`
   - MinIO Console: `http://localhost:9001` (`minioadmin` / `minioadmin`)

### Default Bootstrap Credentials (Development Only)

- **Email:** `admin@newsroom.local`
- **Password:** `ChangeMe123!`

Override via `BOOTSTRAP_ADMIN_EMAIL` and `BOOTSTRAP_ADMIN_PASSWORD` in `.env` before first run.

## Local Backend Development & Tests

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -e ".[dev]"
pytest
```

## Local Frontend Development

```bash
cd frontend
npm install
npm run dev
```

## Implemented Scope

- **Phase 1 – Foundation:**
  - Docker Compose stack (`postgres` w/ `pgvector`, `redis`, `minio`, `api`, `worker-default`, `beat`, `frontend`)
  - FastAPI core (`config`, `database`, `logging`, `security`, `rbac`, `rate_limit`, `storage`, `/health/live`, `/health/ready`)
  - Alembic migration #1 (`users`, `roles`, `permissions`, `role_permissions`, `projects`, `project_members`, `channels`, `refresh_tokens`, `audit_logs`)
  - Idempotent RBAC & bootstrap admin seeder for all 7 roles (`ADMIN`, `MANAGER`, `RESEARCHER`, `WRITER`, `EDITOR`, `REVIEWER`, `PUBLISHER`)
  - Auth (`/auth/login`, `/auth/refresh`, `/auth/logout`, `/auth/me`), Users CRUD, Roles, Audit Logs, Projects, Project Members, and Channels APIs
  - Next.js App Router newsroom shell with JWT refresh, project switcher, role-aware sidebar (all 13 routes), Projects/Channels/Members UI, and Settings (Users/Roles/Audit Logs) UI.

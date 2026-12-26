# ExecPath — Visual Workflow Automation Platform

ExecPath is a full-stack visual workflow automation platform built from `docs/requirement.md`, `docs/PRD.md`, and `docs/TRD.md`. Design validated DAG workflows on an interactive canvas, execute them asynchronously through a background worker, manage workspace-isolated integrations and AES-256-GCM encrypted credentials, inspect realtime node-level diagnostics, and generate schema-validated workflow proposals with AI.

## Architecture

```text
React Web Client (client/)       ── REST + Socket.IO ──▶ Node.js API (server/)
                                                               │
                                                  ┌────────────┴────────────┐
                                                  ▼                         ▼
                                               MongoDB            Queue (Redis/BullMQ
                                                                  or durable MongoDB)
                                                                            │
                                                                            ▼
                                                                  Workflow Worker
                                                              (DAG Planner + Registry)
                                                                            │
                                                                            ▼
                                                               Python FastAPI AI Service
                                                                 (services/ai/) + RAG
```

## Implemented Modules

- **Auth & Isolated Workspaces** — Register, sign in, refresh tokens (HTTP-only cookies + Bearer), profile settings, workspace creation & switching, RBAC roles (`owner`, `admin`, `editor`, `operator`, `viewer`), team management, audit logs.
- **Dashboard & Analytics** — Time-range selector (`24h`/`7d`/`30d`), workflow/execution counts, success rate, avg duration & queue wait, Recharts execution chart, failing workflows panel, recent executions.
- **Visual Workflow Builder (`@xyflow/react`)** — Searchable categorized node palette (click or drag-and-drop), snap-to-grid canvas, MiniMap, undo/redo, dynamic schema-driven configuration panel, optimistic concurrency revision checks, live validation errors, immutable version publishing & restore, Test Run modal, Webhook URL + secret rotation modal, realtime node execution status overlays.
- **12 Registered Node Types (Zero Arbitrary Code Execution)** — `manual_trigger`, `webhook_trigger`, `set_data`, `validate_data`, `if_else` (True/False branch routing), `filter`, `http_request` (SSRF-protected), `send_email`, `google_sheets`, `ai_classify`, `ai_extract`, `ai_summarize`.
- **Execution Engine & Worker** — 12-step server-side DAG validator, topological planner, branch gating, timeouts, cancellation, bounded exponential-backoff retries for transient/safe failures, AES-256-GCM secret decryption strictly inside worker, secret redaction, output size caps, Socket.IO realtime events.
  - Uses **Redis + BullMQ** automatically when `REDIS_URL` is configured.
  - Uses a **durable MongoDB job queue** automatically out of the box when running locally without Redis.
- **Execution Monitoring** — Filterable history, node-level timeline, redacted input/output JSON summaries, transient vs permanent error badges, retry/rerun with confirmation modal, cancellation, and **AI Explain Failure**.
- **AI Workflow Assistant & FastAPI RAG Service (`services/ai/`)** — Natural-language workflow generation grounded in approved node docs, strict server-side Zod/DAG re-validation, explicit human approval before saving as draft, node recommendations, failure diagnostics, and AI node execution. Works with FastAPI online or via a deterministic local grounded fallback.
- **Integrations & Encrypted Credentials Vault** — Webhook, HTTP, Email, Google Sheets, and AI integrations; AES-256-GCM encrypted credentials with key versioning, hint masking, rotation, and revocation (raw secrets are never returned by APIs).

## Quickstart (Local Development)

### Prerequisites
- Node.js 20+ and pnpm
- MongoDB running locally (e.g. `mongodb://127.0.0.1:27017`)
- Python 3.11+ (optional, for running `services/ai`)

### 1. Start the Backend API + Worker
```bash
cd server
pnpm install
pnpm start
# API runs at http://localhost:5000 (OpenAPI spec: /api/v1/openapi.json)
```

> To run the worker as a separate process, set `EMBED_WORKER=false` in `server/.env` and run `pnpm worker` in another terminal.

### 2. Start the React Web App
```bash
cd client
pnpm install
pnpm dev
# Web app runs at http://localhost:5173
```

### 3. Optional: Start the FastAPI AI & RAG Service
```bash
cd services/ai
pip install -e .
uvicorn app.main:app --host 127.0.0.1 --port 8001
```

### Optional: Full Stack via Docker Compose
```bash
docker compose up -d
```

## Testing

```bash
# Backend engine, validator, expressions, encryption, SSRF & RBAC unit tests
cd server
pnpm test

# Frontend TypeScript check & production build
cd client
pnpm build
```

## Key Security Controls
- Passwords hashed with Node `crypto.scrypt` and constant-time verification.
- Workspace-scoped authorization enforced server-side on every resource query and Socket.IO room subscription.
- AES-256-GCM credential encryption at rest; zero secret leakage in API responses, logs, or AI prompts.
- Outbound HTTP SSRF protection blocking loopback, RFC1918 private ranges, link-local, and cloud metadata IPs (`169.254.169.254`), plus redirect re-validation.
- Inbound webhook constant-time token verification, payload size caps, and rate limiting.
- Safe dot-path `{{template}}` evaluator with prototype-traversal blocking (no `eval` or arbitrary code execution).

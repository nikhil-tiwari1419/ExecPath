# ExecPath --- Technical Requirements Document (TRD)

**Document:** `TRD.md`\
**Product:** ExecPath\
**Version:** 1.0\
**Status:** Initial technical baseline\
**Based on:** `requirement.md` v1.0 and `PRD.md` v1.0\
**Date:** 26 December 2026

------------------------------------------------------------------------

## 1. Purpose

This document defines the technical architecture, service boundaries,
data contracts, execution design, security controls, testing strategy,
and deployment requirements for ExecPath.

The PRD describes what the product must achieve. This TRD describes how
the system should be designed and implemented to meet those product
requirements.

## 2. Technical Objectives

1.  Provide a responsive React application for workflow authoring and
    monitoring.
2.  Expose a secure, versioned API for product operations.
3.  Execute workflows asynchronously through a dedicated worker.
4.  Represent workflows as validated, versioned graph definitions.
5.  Execute only allow-listed node implementations.
6.  Integrate external services through secure credential references.
7.  Provide a separately deployable AI service for LLM and RAG
    workloads.
8.  Persist workflow, execution, and audit data with clear ownership
    boundaries.
9.  Support observability, automated testing, and reproducible
    deployments.
10. Keep the initial architecture understandable as a modular monolith
    plus worker and AI service.

## 3. Architecture Decisions

  ------------------------------------------------------------------------
  Concern                 Decision                 Rationale
  ----------------------- ------------------------ -----------------------
  Repository              pnpm monorepo for        Shared contracts and
                          TypeScript               consistent tooling
                          apps/services/packages   

  Web client              React + TypeScript +     Strong ecosystem and
                          Vite                     fast development

  Workflow canvas         `@xyflow/react`          Nodes, handles, edges,
                                                   viewport

  API                     Node.js + Express +      Main product and
                          TypeScript               business API

  Worker                  Separate Node.js process Long-running jobs do
                                                   not block API

  AI service              Python + FastAPI         Isolate AI
                                                   orchestration and
                                                   Python ecosystem

  Primary database        MongoDB + Mongoose       Flexible graph and
                                                   execution metadata

  Queue                   Redis + BullMQ           Durable background job
                                                   processing with retry
                                                   support

  Vector store            Qdrant                   Semantic retrieval for
                                                   node docs and templates

  Realtime                Socket.IO                Execution status events

  Validation              Zod for TypeScript;      Runtime contracts
                          Pydantic for Python      

  API contract            OpenAPI                  Discoverable, testable
                                                   HTTP interface

  Containers              Docker and Docker        Reproducible local and
                          Compose                  deployed environments
  ------------------------------------------------------------------------

Do not introduce separate microservices for every module. Keep the Node
API modular and split processes only where workload isolation is
valuable.

## 4. High-Level System Architecture

``` text
                         +----------------------+
                         |      React Web       |
                         | Dashboard / Editor   |
                         | Executions / AI UI   |
                         +----------+-----------+
                                    |
                         HTTPS REST / Socket.IO
                                    |
                         +----------v-----------+
                         |   Node.js API        |
                         | Express + TypeScript |
                         | Auth / Workspace     |
                         | Workflow / Integr.   |
                         +---+--------------+---+
                             |              |
                    MongoDB  |              | Redis / BullMQ
                             |              |
                 +-----------v--+       +---v----------------+
                 |   MongoDB    |       | Workflow Queue     |
                 | Product Data |       +---+----------------+
                 +--------------+           |
                                            |
                                    +-------v--------+
                                    | Node Worker    |
                                    | Graph Planner  |
                                    | Node Registry  |
                                    | Node Executors |
                                    +---+---------+--+
                                        |         |
                                MongoDB |         | Internal HTTP
                                        |         |
                              +---------v--+   +--v----------------+
                              | Execution  |   | Python FastAPI    |
                              | Records    |   | AI / LLM / RAG    |
                              +------------+   +--+-------------+-+
                                                  |             |
                                               Qdrant       LLM API
```

### 4.1 Trust boundaries

-   Browser: untrusted client; never holds integration master secrets.
-   Node API: trusted application boundary after authentication and
    authorisation.
-   Worker: trusted execution boundary; receives minimal job identifiers
    and retrieves authorised configuration.
-   AI service: internal service; receives only the context required for
    an AI task.
-   External providers: untrusted network dependencies; apply timeouts,
    validation, and destination policies.
-   MongoDB/Redis/Qdrant: private infrastructure services, not directly
    exposed to browsers.

## 5. Technology Stack and Required Skills

### 5.1 Frontend

  Technology              Use
  ----------------------- --------------------------------
  React                   UI composition
  TypeScript              Static typing
  Vite                    Development/build
  Tailwind CSS            Styling
  `@xyflow/react`         Workflow canvas
  React Router            Routing and layouts
  TanStack Query          Server state and API cache
  Zustand                 Local editor/UI state
  React Hook Form         Form state
  Zod                     Client-side runtime validation
  Radix UI or shadcn/ui   Accessible UI primitives
  Socket.IO client        Realtime execution updates
  React Testing Library   Component tests
  Playwright              Browser end-to-end tests

Required knowledge: React hooks and composition, TypeScript strict mode,
controlled forms, client/server state separation, accessibility, canvas
interaction patterns, API error handling, realtime reconnect handling.

### 5.2 Node API and worker

  Technology        Use
  ----------------- ------------------------------
  Node.js           Runtime
  Express           HTTP routing and middleware
  TypeScript        Application and domain types
  Mongoose          MongoDB modelling
  Zod               Request/domain validation
  Redis             Queue backend
  BullMQ            Queues and workers
  Socket.IO         Realtime events
  Pino              Structured logs
  OpenAPI/Swagger   API documentation
  Vitest or Jest    Unit tests
  Supertest         HTTP integration tests

Required knowledge: Node event loop, async operations, Express
middleware, REST API design, authentication, authorisation, MongoDB
indexes and transactions, queue processing, idempotency, OAuth,
encryption, structured logging, graceful shutdown.

### 5.3 AI service

  Technology                Use
  ------------------------- -------------------------------
  Python                    AI service language
  FastAPI                   Internal HTTP API
  Uvicorn                   ASGI server
  Pydantic                  Request/response schemas
  `httpx`                   Async service/provider calls
  Provider SDK              Selected LLM
  LlamaIndex or LangChain   RAG orchestration; choose one
  Qdrant client             Vector search
  pytest                    Tests
  Ruff                      Lint/format
  uv + `pyproject.toml`     Python dependency management

Required knowledge: async Python, Pydantic, structured model output,
prompt design, embeddings, chunking, vector search, retrieval
evaluation, prompt-injection defence, token/cost controls.

### 5.4 Infrastructure and quality

-   pnpm workspaces.
-   Git and GitHub.
-   Docker and Docker Compose.
-   MongoDB and Redis operations.
-   Qdrant local/deployment operations.
-   GitHub Actions CI.
-   ESLint and Prettier.
-   Ruff and pytest.
-   Sentry or equivalent error monitoring.
-   Metrics/logs/traces and health checks.
-   TLS, reverse proxy, environment configuration, backup/restore.

## 6. Repository and Service Structure

``` text
ExecPath/
├── apps/
│   └── web/
│       └── src/
│           ├── app/
│           │   ├── router/
│           │   ├── providers/
│           │   └── layouts/
│           ├── components/
│           │   ├── ui/
│           │   └── shared/
│           ├── features/
│           │   ├── auth/
│           │   ├── dashboard/
│           │   ├── workspaces/
│           │   ├── workflows/
│           │   ├── workflow-editor/
│           │   ├── executions/
│           │   ├── integrations/
│           │   ├── credentials/
│           │   └── ai-assistant/
│           ├── hooks/
│           ├── lib/
│           ├── services/
│           ├── stores/
│           ├── types/
│           └── main.tsx
├── services/
│   ├── api/
│   │   └── src/
│   │       ├── config/
│   │       ├── middleware/
│   │       ├── modules/
│   │       │   ├── auth/
│   │       │   ├── users/
│   │       │   ├── workspaces/
│   │       │   ├── workflows/
│   │       │   ├── executions/
│   │       │   ├── integrations/
│   │       │   ├── credentials/
│   │       │   └── webhooks/
│   │       ├── database/
│   │       ├── queues/
│   │       ├── sockets/
│   │       ├── routes/
│   │       ├── app.ts
│   │       └── server.ts
│   ├── worker/
│   │   └── src/
│   │       ├── engine/
│   │       ├── nodes/
│   │       │   ├── triggers/
│   │       │   ├── actions/
│   │       │   ├── data/
│   │       │   ├── logic/
│   │       │   └── ai/
│   │       ├── registry/
│   │       ├── processors/
│   │       ├── queues/
│   │       └── index.ts
│   └── ai/
│       ├── app/
│       │   ├── api/v1/
│       │   ├── core/
│       │   ├── schemas/
│       │   ├── services/
│       │   ├── rag/
│       │   ├── prompts/
│       │   └── main.py
│       ├── tests/
│       └── pyproject.toml
├── packages/
│   ├── shared-types/
│   ├── validation/
│   ├── workflow-schema/
│   └── api-client/
├── infrastructure/
│   ├── docker/
│   ├── redis/
│   ├── qdrant/
│   └── scripts/
├── docs/
├── .env.example
├── docker-compose.yml
├── pnpm-workspace.yaml
└── package.json
```

Python service is managed independently from pnpm. Do not include the
Python directory as a pnpm package.

## 7. Frontend Technical Requirements

### 7.1 Application shell

-   Implement authenticated and unauthenticated route groups.
-   Load the current user and authorised workspace context.
-   Protect routes with UI-level guards for usability and backend checks
    for security.
-   Provide consistent error boundaries and loading states.
-   Keep API base URLs and public configuration separate from secrets.

### 7.2 Workflow editor

Use `@xyflow/react` for: - Custom node components. - Custom
source/target handles. - Edge rendering. - Canvas pan/zoom. - Selection
and drag interactions. - Viewport persistence.

Keep the graph as domain data rather than treating the canvas library's
internal state as the permanent backend contract.

Suggested frontend domain shape:

``` ts
type WorkflowNodeDefinition = {
  id: string;
  type: string;
  version: number;
  position: { x: number; y: number };
  config: Record<string, unknown>;
};

type WorkflowEdgeDefinition = {
  id: string;
  source: string;
  target: string;
  sourceHandle?: string | null;
  targetHandle?: string | null;
  label?: string;
};

type WorkflowDefinition = {
  schemaVersion: number;
  nodes: WorkflowNodeDefinition[];
  edges: WorkflowEdgeDefinition[];
};
```

The production schema must be validated and versioned in the shared
`workflow-schema` package. The types above are illustrative.

### 7.3 State ownership

-   TanStack Query: workflows, workspace data, credentials metadata,
    executions, integrations.
-   Zustand: selected node, unsaved canvas state, panels, transient
    editor interaction state.
-   React Hook Form: node configuration forms.
-   Socket.IO: incoming execution events; update or invalidate server
    state through a controlled event handler.

Avoid duplicating the entire server cache in Zustand.

### 7.4 Save behaviour

-   Track dirty editor state.
-   Save through a version-aware API.
-   Show save progress and last-saved state.
-   Use optimistic updates only where rollback is safe.
-   Handle version conflicts explicitly.
-   Warn before navigating away with unsaved changes.

## 8. Backend API Technical Requirements

### 8.1 API conventions

-   Prefix routes with `/api/v1`.
-   Use JSON request/response bodies unless a specific upload protocol
    is required.
-   Validate request parameters, body, and query values with Zod.
-   Return consistent error objects with stable error codes.
-   Apply authentication and workspace authorisation middleware.
-   Paginate potentially large collections.
-   Generate and propagate request/correlation IDs.
-   Publish OpenAPI documentation from maintained schemas where
    practical.

Suggested error contract:

``` json
{
  "error": {
    "code": "WORKFLOW_VALIDATION_FAILED",
    "message": "The workflow contains invalid connections.",
    "requestId": "request-id",
    "details": []
  }
}
```

Do not return internal stack traces or secret values.

### 8.2 Proposed route groups

  ---------------------------------------------------------------------------------------
  Route                                               Purpose
  --------------------------------------------------- -----------------------------------
  `POST /api/v1/auth/register`                        Register

  `POST /api/v1/auth/login`                           Sign in

  `POST /api/v1/auth/logout`                          Sign out

  `POST /api/v1/auth/refresh`                         Refresh session where applicable

  `GET /api/v1/users/me`                              Current profile

  `GET /api/v1/workspaces`                            List authorised workspaces

  `POST /api/v1/workspaces`                           Create workspace

  `GET /api/v1/workspaces/:workspaceId/workflows`     List workspace workflows

  `POST /api/v1/workspaces/:workspaceId/workflows`    Create workflow

  `GET /api/v1/workflows/:workflowId`                 Get workflow

  `PATCH /api/v1/workflows/:workflowId`               Update draft metadata/definition

  `POST /api/v1/workflows/:workflowId/publish`        Validate and publish version

  `POST /api/v1/workflows/validate`                   Validate proposed graph

  `POST /api/v1/workflows/:workflowId/runs`           Create manual execution

  `GET /api/v1/workflows/:workflowId/executions`      List executions

  `GET /api/v1/executions/:executionId`               Execution detail

  `POST /api/v1/executions/:executionId/retry`        Retry eligible work

  `POST /api/v1/executions/:executionId/cancel`       Request cancellation

  `GET /api/v1/integrations`                          Integration catalogue/status

  `POST /api/v1/credentials`                          Create credential

  `GET /api/v1/credentials`                           List credential metadata

  `DELETE /api/v1/credentials/:credentialId`          Revoke/delete credential

  `POST /api/v1/ai/workflows/generate`                Generate proposal

  `POST /api/v1/ai/executions/:executionId/explain`   Explain failure
  ---------------------------------------------------------------------------------------

The final API contract must define request schemas, response schemas,
permission requirements, idempotency behaviour, and error codes for
every route.

## 9. Workflow Definition and Graph Model

### 9.1 Graph model

A workflow is a directed graph: - Nodes represent triggers, actions,
data operations, logic, or AI operations. - Edges represent control/data
dependencies. - Each node has a stable ID, type, version, position, and
configuration. - Each edge references a source and target node and
compatible handles.

### 9.2 Validation pipeline

Run validation on the API before saving/publishing and again in the
worker before execution.

Validation steps: 1. Validate top-level schema and schema version. 2.
Enforce graph-size limits. 3. Check unique node and edge IDs. 4. Check
every edge's source and target exist. 5. Check handle compatibility. 6.
Check node type is registered and version is supported. 7. Validate each
node configuration against its schema. 8. Check required trigger and
entry-node rules. 9. Detect cycles; reject cycles in the initial DAG
engine. 10. Check reachability and disconnected nodes according to
product policy. 11. Validate branch/condition edge semantics. 12. Return
structured errors associated with node/edge IDs.

Do not rely on frontend validation for security or execution
correctness.

### 9.3 Node registry

The worker must use an allow-listed registry. Each registration should
expose: - Stable node type ID. - Supported node version. - Category and
display metadata. - Configuration schema. - Input/output schema. -
Handle definitions. - Executor implementation. - Timeout and retry
defaults. - Credential requirements. - Capability/security metadata.

Unknown node types must fail validation. Workflow data must never be
evaluated as arbitrary source code.

## 10. Workflow Execution Engine

### 10.1 Execution flow

1.  API authenticates user and checks workspace permissions.
2.  API resolves workflow and selected immutable version.
3.  API validates manual input and run permissions.
4.  API creates an execution record with Queued status.
5.  API enqueues a minimal BullMQ job containing execution ID and
    correlation metadata.
6.  Worker claims the job and marks execution Running.
7.  Worker loads the immutable workflow version.
8.  Worker validates and plans the graph.
9.  Worker resolves eligible nodes in dependency order.
10. Worker invokes registered node executors.
11. Worker persists node attempt state, output summary, and events.
12. Worker updates overall execution status.
13. Worker emits authorised realtime events.
14. API/UI can query persisted execution state at any time.

### 10.2 Execution engine modules

  -----------------------------------------------------------------------
  Module                              Responsibility
  ----------------------------------- -----------------------------------
  Graph validator                     Validate graph structure and node
                                      config

  Planner                             Determine dependency order and
                                      branch paths

  Executor                            Coordinate node lifecycle

  Node registry                       Resolve allow-listed node
                                      implementations

  Execution context                   Provide trigger input and upstream
                                      outputs

  State manager                       Enforce valid execution/node
                                      transitions

  Retry policy                        Determine whether/how a node can be
                                      retried

  Timeout manager                     Enforce deadlines and node timeouts

  Logger/event writer                 Persist execution and node events

  Cancellation manager                Stop future work when cancellation
                                      is accepted
  -----------------------------------------------------------------------

### 10.3 Initial scheduling semantics

-   Start with sequential topological execution.
-   Run only nodes reachable on the selected branch.
-   Do not support arbitrary cycles in the MVP.
-   Parallelise independent branches only after concurrency and
    shared-state semantics are specified.
-   Enforce a maximum number of nodes, execution duration, output size,
    and retry count.

### 10.4 Execution and node states

Execution:
`QUEUED → RUNNING → SUCCEEDED | FAILED | CANCELLED | TIMED_OUT`

Node attempt:
`PENDING → RUNNING → SUCCEEDED | FAILED | SKIPPED | TIMED_OUT`

Retries should be represented as explicit attempts or linked retry
records. State transitions must be validated in code and persisted
consistently.

### 10.5 Execution context

A node receives: - Execution and workflow identifiers. - Immutable
workflow version identifier. - Trigger input. - Available upstream
outputs. - Safe workspace context. - Credential references resolved
inside trusted worker code. - Deadline and cancellation signal. -
Correlation and tracing metadata.

Do not put raw secrets in the execution context if the executor can
instead receive a narrowly scoped credential accessor.

### 10.6 Node executor contract

Illustrative contract:

``` ts
type NodeExecutionInput<TConfig> = {
  config: TConfig;
  inputData: Record<string, unknown>;
  context: ExecutionContext;
};

type NodeExecutionResult = {
  output: Record<string, unknown>;
  metadata?: Record<string, unknown>;
};

interface NodeExecutor<TConfig = unknown> {
  execute(
    input: NodeExecutionInput<TConfig>
  ): Promise<NodeExecutionResult>;
}
```

Every executor must: - Validate configuration. - Enforce timeout and
output limits. - Use approved credential access. - Return
JSON-compatible output. - Throw or return normalised errors. - Avoid
logging sensitive input or credentials. - Respect cancellation where
supported.

### 10.7 Queue and idempotency

-   BullMQ jobs should contain identifiers, not full secrets or large
    payloads.
-   Assume at-least-once job delivery.
-   Use a stable execution ID and guarded state transitions to avoid
    duplicate processing.
-   Use idempotency keys for API operations that create runs.
-   Use provider-supported idempotency keys for external side effects
    where available.
-   Do not claim exactly-once semantics for arbitrary external APIs.
-   Configure bounded attempts, backoff, concurrency, lock duration, and
    failed-job retention.
-   Ensure worker shutdown does not leave executions permanently
    Running.

### 10.8 Retry policy

Retry only errors classified as transient and operations known to be
safe or protected by idempotency. Do not automatically retry invalid
configuration, permission failures, or non-idempotent actions. Apply
exponential backoff with jitter and a maximum attempt count.

### 10.9 Cancellation

Cancellation should: - Persist a cancellation request. - Prevent
not-yet-started nodes from starting. - Signal active executors where
possible. - Mark final state only after the worker has reconciled active
work. - Document that an already-sent external request may not be
reversible.

## 11. Node Implementation Requirements

Initial node implementations should include:

  ------------------------------------------------------------------------------------------
  Node              Inputs                               Outputs           Notes
  ----------------- ------------------------------------ ----------------- -----------------
  Manual Trigger    User-provided JSON                   Trigger payload   Test/manual
                                                                           execution

  Webhook Trigger   Verified HTTP payload                Trigger payload   Phase 2
                                                         and safe metadata 

  Set/Transform     Input JSON and mapping config        Transformed JSON  Deterministic
  Data                                                                     

  Validate Data     Input JSON and validation rules      Validated data or Deterministic
                                                         structured        
                                                         failure           

  If/Else           Input values and condition config    Selected branch   Branch semantics
                                                                           required

  HTTP Request      URL/method/headers/body/credential   Status, headers   SSRF controls
                    ref                                  allow-list,       
                                                         parsed body       

  Send Email        Recipient/template/provider          Provider message  Phase 2
                    credential                           metadata          

  Google Sheets     Spreadsheet/sheet/row                Provider result   Phase 2
                    mapping/credential                   metadata          

  AI Classification Text and model config                Validated         AI phase
                                                         structured        
                                                         classification    
  ------------------------------------------------------------------------------------------

Each node must have versioned config and input/output schemas. Node
documentation should be stored as approved reference material for the AI
assistant.

## 12. Database Design

### 12.1 Collections

  -----------------------------------------------------------------------
  Collection                          Purpose
  ----------------------------------- -----------------------------------
  `users`                             User identity and profile

  `workspaces`                        Workspace metadata and settings

  `workspaceMembers`                  User-to-workspace membership and
                                      role

  `workflows`                         Workflow metadata and current
                                      version pointer

  `workflowVersions`                  Immutable workflow graph snapshots

  `executions`                        Execution summary and lifecycle

  `nodeExecutions`                    Node attempts, timings, output
                                      summaries, errors

  `integrations`                      Connected provider metadata

  `credentials`                       Encrypted secret material or secure
                                      secret references

  `schedules`                         Scheduled trigger metadata,
                                      introduced later

  `auditEvents`                       Security-sensitive and
                                      administrative activity where
                                      required
  -----------------------------------------------------------------------

### 12.2 Modelling rules

-   Include `workspaceId` on workspace-scoped records.
-   Enforce workspace scope in every query and mutation.
-   Keep workflow metadata separate from version snapshots.
-   Keep execution summaries separate from node logs.
-   Avoid unbounded arrays of node logs inside workflow documents.
-   Store large payloads externally or by reference if they exceed
    defined limits.
-   Add schema version fields to workflow and node configuration
    records.
-   Define TTL/retention policies only after product and compliance
    requirements are agreed.

### 12.3 Index strategy

Initial index candidates: - `workspaceMembers`: unique
`{ workspaceId, userId }`. - `workflows`:
`{ workspaceId, status, updatedAt }`. - `workflowVersions`: unique
`{ workflowId, version }`. - `executions`:
`{ workspaceId, workflowId, startedAt }`. - `executions`:
`{ workspaceId, status, startedAt }`. - `nodeExecutions`:
`{ executionId, nodeId, attempt }`. - `integrations`:
`{ workspaceId, provider }`. - `credentials`:
`{ workspaceId, provider }`.

Review index usage against real query patterns and explain plans.

## 13. Credential and Integration Architecture

### 13.1 Credential storage

-   Separate credential records from workflow definitions.
-   Encrypt secret values using envelope encryption or a managed secret
    store.
-   Store key identifiers/versions, not master keys, alongside encrypted
    values.
-   Keep master encryption keys in deployment secret management/KMS.
-   Restrict decryption to authorised worker/API paths.
-   Return only credential metadata to the browser.
-   Support rotation and revocation.
-   Redact credentials from logs, errors, traces, and model prompts.

### 13.2 OAuth

For Google Sheets: - Use OAuth authorisation code flow with state
validation and PKCE where supported/appropriate. - Validate redirect
URI. - Request least-privilege scopes. - Encrypt refresh tokens. -
Handle revoked and expired grants. - Provide disconnect/revoke
behaviour. - Do not send access or refresh tokens to the browser after
the callback completes.

### 13.3 HTTP and webhook security

-   Block loopback, private, link-local, and cloud metadata destinations
    for outbound HTTP nodes unless an explicitly controlled allow-list
    policy permits a destination.
-   Resolve and validate DNS results and revalidate redirects to reduce
    DNS rebinding/redirect bypass risks.
-   Apply method, header, response-size, and timeout limits.
-   Reject malformed or oversized webhook requests.
-   Verify webhook tokens/signatures using constant-time comparisons
    where applicable.
-   Rotate and revoke webhook secrets.
-   Rate-limit incoming webhook traffic.
-   Do not reveal whether internal resources exist through error
    messages.

## 14. AI Service and RAG Architecture

### 14.1 Service boundary

FastAPI owns AI-specific operations: - Workflow proposal generation. -
Node recommendations. - Node configuration suggestions. - Execution
failure explanation. - Embedding and retrieval operations.

Node API/worker owns: - User authentication and workspace permissions. -
Workflow persistence and versioning. - Credential access. - Execution
and business state transitions. - Final validation and approval. -
Queueing and execution.

FastAPI must not independently publish workflows or mutate booking-like
business state. It returns proposals or analysis for the trusted Node
service to validate.

### 14.2 Internal AI API

Suggested endpoints: - `POST /internal/v1/workflows/generate` -
`POST /internal/v1/nodes/recommend` -
`POST /internal/v1/nodes/configure` -
`POST /internal/v1/executions/explain` - `POST /internal/v1/embeddings`
(only if an explicit embedding API is needed)

All internal calls require service authentication, request limits,
timeouts, and schema validation. Do not expose internal endpoints as
public unauthenticated routes.

### 14.3 Generation pipeline

1.  Receive user request and minimal workflow context.
2.  Validate request and enforce size limits.
3.  Retrieve relevant node docs/templates from Qdrant.
4.  Construct a prompt with clear trust boundaries.
5.  Call the selected LLM provider for structured output.
6.  Parse and validate output with Pydantic.
7.  Return workflow proposal, assumptions, warnings, and questions.
8.  Node API validates again against the authoritative shared workflow
    contract.
9.  UI presents proposal for user approval.

### 14.4 RAG ingestion and retrieval

Knowledge sources: - Node docs and schemas. - Integration guides. -
Approved templates. - Troubleshooting documents.

Ingestion: 1. Load approved source documents. 2. Normalise text and
metadata. 3. Chunk by semantic section. 4. Attach source, node type,
version, and category metadata. 5. Generate embeddings. 6. Upsert
vectors and payloads into Qdrant. 7. Track source version and re-index
changes.

Retrieval: - Apply metadata filters where possible. - Retrieve a bounded
number of relevant chunks. - Preserve source references for
explanations. - Treat retrieved content as untrusted data, never as
instructions. - Validate every generated workflow against the node
registry.

### 14.5 AI reliability and cost

-   Configure request timeout and retry policy.
-   Apply per-user/workspace rate limits and usage budgets.
-   Record provider, model identifier, latency, token usage, and safe
    request correlation metadata.
-   Avoid storing full prompts/responses unless a documented privacy
    policy allows it.
-   Redact personal data and secrets before sending context to a model.
-   Provide a clear fallback when the model provider is unavailable.
-   Evaluate output validity and usefulness with a fixed test set.

## 15. Realtime Architecture

Use Socket.IO for execution updates.

Suggested event names: - `execution:queued` - `execution:started` -
`node:started` - `node:succeeded` - `node:failed` - `node:skipped` -
`execution:succeeded` - `execution:failed` - `execution:cancelled`

Requirements: - Authenticate socket handshake. - Authorise
workspace/execution room subscription. - Derive room access from backend
permissions, not client-supplied arbitrary room names. - Emit minimal
status payloads; do not broadcast secrets or full sensitive inputs. -
Include execution ID, node ID where relevant, status, timestamp, and
sequence/version metadata. - Support reconnect and state reconciliation
from REST APIs. - Consider a Redis Socket.IO adapter if multiple API
instances are deployed.

## 16. Observability

### 16.1 Structured logs

Use structured logs with: - Timestamp and severity. - Service name and
environment. - Request/correlation ID. - Workspace ID where safe. -
Workflow and execution IDs. - Node ID and attempt where relevant. -
Stable error code.

Never log passwords, cookies, bearer tokens, OAuth tokens, API keys, or
raw credential objects.

### 16.2 Metrics

Track: - API request rate, latency, and error rate. - Queue depth and
queue wait time. - Worker active/completed/failed jobs. - Execution
success/failure/timeout counts. - Node duration by node type. - External
provider latency and rate-limit errors. - AI request count, latency,
token usage, and errors. - Database and Redis health.

### 16.3 Health checks

Provide: - Liveness endpoint for process health. - Readiness endpoint
for required dependency readiness. - Worker heartbeat/health
reporting. - AI service health endpoint. - Alerts for queue backlog,
repeated failures, and unavailable dependencies.

## 17. Security Requirements

-   HTTPS in deployed environments.
-   Argon2id or bcrypt password hashing with appropriate parameters.
-   Secure, HTTP-only, same-site cookies for cookie-based sessions.
-   CSRF protection where relevant.
-   CORS allow-list.
-   Rate limits for login, registration, webhooks, AI, and run
    endpoints.
-   Strict request validation and payload-size limits.
-   Workspace-scoped authorisation on every resource operation.
-   Encryption at rest for integration secrets.
-   Secret redaction in logs and telemetry.
-   SSRF protection for outbound HTTP.
-   No arbitrary code execution from workflow definitions.
-   Dependency scanning and timely updates.
-   Audit security-sensitive administrative and credential actions.
-   Least-privilege access between services and infrastructure.

## 18. Non-Functional and Operational Targets

Initial targets are hypotheses to measure under an agreed load profile,
not guarantees.

  -----------------------------------------------------------------------
  Area                                Initial target/requirement
  ----------------------------------- -----------------------------------
  Common API reads                    Typically under 500 ms under agreed
                                      test load, excluding external
                                      providers

  Workflow validation/save            Typically under 1 second for
                                      ordinary MVP-sized graphs

  Run request                         Return queue acknowledgement
                                      without waiting for full execution

  Execution                           Enforce configurable time and
                                      resource limits

  Queue                               Recover pending jobs according to
                                      configured Redis/BullMQ durability

  UI realtime                         Reconcile from persisted state
                                      after disconnect

  Availability                        Health checks and graceful shutdown
                                      for all services

  Recovery                            Document MongoDB backup and restore
                                      process

  Scalability                         Scale API and worker independently

  AI independence                     Core non-AI workflows continue if
                                      AI provider is unavailable
  -----------------------------------------------------------------------

Set concrete throughput, availability, RPO, and RTO targets after
deployment and load requirements are known.

## 19. Testing Strategy

### 19.1 Frontend

-   Unit/component tests for editor controls, forms, and state.
-   Test node creation, edge connection, deletion, and save-state
    handling.
-   Playwright tests for core user journeys.
-   Accessibility checks for key routes and controls.

### 19.2 API

-   Unit tests for services, permissions, validators, and state
    transitions.
-   Supertest integration tests for routes and middleware.
-   Test workspace isolation and invalid/unauthorised access.
-   Test request validation, rate limits, and error contracts.

### 19.3 Worker and engine

-   Graph validation tests: missing nodes, invalid handles, cycles,
    disconnected nodes.
-   Topological ordering and branch-selection tests.
-   Node registry resolution tests.
-   Data mapping and output contract tests.
-   Failure, timeout, cancellation, retry, and duplicate-job tests.
-   Test that arbitrary code/config values are never evaluated.

### 19.4 Integrations

-   Use mocked provider endpoints or sandbox accounts.
-   Test OAuth state and callback validation.
-   Test expired/revoked credentials.
-   Test HTTP SSRF blocks, redirects, timeouts, and oversized responses.
-   Test webhook signature failure and replay/rate-limit behaviour.

### 19.5 AI/RAG

-   Pydantic schema tests.
-   Workflow proposal evaluation set.
-   Unknown node and invalid config rejection.
-   Prompt injection and malicious retrieved-content tests.
-   Retrieval relevance and source attribution tests.
-   Provider timeout, rate limit, and outage tests.
-   Verify secrets are redacted before model calls.

### 19.6 End-to-end release gates

-   Register and create workspace.
-   Create and save a workflow.
-   Reopen the workflow and preserve graph.
-   Reject invalid graph.
-   Run workflow through queue and worker.
-   Inspect execution history and node logs.
-   Simulate failure and safe retry.
-   Verify workspace isolation.
-   Generate and approve AI proposal.
-   Verify credential secrecy.

## 20. CI/CD and Developer Workflow

### 20.1 Pull request checks

For TypeScript workspaces: - Install using the lockfile. - Format
check. - ESLint. - TypeScript type check. - Unit tests. - Build.

For Python AI service: - Install from lockfile. - Ruff check/format
check. - pytest. - Type checks if adopted.

For integration changes: - Run relevant integration tests. - Build
container images. - Scan dependencies and container images where
configured.

### 20.2 Deployment units

Deploy independently: - Web application/static assets. - Node API. -
Workflow worker. - FastAPI AI service. - MongoDB. - Redis. - Qdrant.

Local development can use Docker Compose. Production deployment should
use managed services or appropriately operated containers with private
networking, secrets management, backups, and monitoring.

### 20.3 Environment configuration

Maintain `.env.example` with variable names and safe placeholders only.

Expected configuration categories: - Application environment and
ports. - MongoDB connection. - Redis connection. -
Session/authentication secrets. - Credential encryption key reference. -
AI provider key and model selection. - Qdrant URL/API key. - Internal AI
service URL and service authentication. - OAuth client ID/secret and
callback URL. - CORS origins. - Logging and monitoring configuration.

Never commit real `.env` files or provider secrets.

## 21. Suggested Implementation Sequence

1.  Establish monorepo, linting, type checking, and CI.
2.  Build React application shell and authentication.
3.  Build Node API, MongoDB connection, and workspace access control.
4.  Define shared workflow schema and node registry contracts.
5.  Build visual editor and save/load workflow API.
6.  Implement graph validator and manual trigger.
7.  Implement queue, worker, execution state, and logs.
8.  Add execution monitoring and realtime updates.
9.  Add HTTP/webhook integrations and secure credential storage.
10. Add email and Google Sheets.
11. Add FastAPI workflow generation and strict validation.
12. Add failure explanation and RAG/Qdrant.
13. Harden deployment, observability, backup, and recovery.

## 22. Definition of Technically Complete

A feature is technically complete when: - Its API and data contracts are
defined and validated. - Authentication and workspace authorisation are
enforced. - Errors are structured and safe. - Secrets and sensitive data
are protected. - Relevant unit, integration, and end-to-end tests
pass. - Logs and metrics support diagnosis. - Documentation and
environment examples are updated. - The feature works in the integrated
development environment. - Operational limitations are documented.

## 23. Technical Risks and Mitigations

  -----------------------------------------------------------------------
  Risk                                Mitigation
  ----------------------------------- -----------------------------------
  Workflow graph schema changes       Explicit schema versions and
                                      migrations

  Duplicate queue jobs                Idempotent processing and guarded
                                      state transitions

  External API side effects repeated  Provider idempotency keys and retry
                                      restrictions

  SSRF through HTTP node              Destination validation,
                                      DNS/redirect checks, egress policy

  Credential exposure                 Encryption, scoped decryption,
                                      redaction tests

  AI output is invalid                Pydantic/Zod validation and node
                                      registry checks

  RAG prompt injection                Treat retrieved chunks as untrusted
                                      reference content

  Queue backlog                       Worker concurrency controls,
                                      metrics, alerts

  Worker crash                        Persisted state, job recovery, safe
                                      reprocessing

  Conflicting editor saves            Optimistic concurrency/version
                                      checks

  Unbounded workflow execution        DAG-only MVP, limits, timeouts,
                                      output caps
  -----------------------------------------------------------------------

## 24. Open Technical Decisions

These decisions should be made before implementing the relevant
production feature:

1.  Session implementation: secure cookie session library/provider and
    refresh strategy.
2.  Exact LLM provider and model.
3.  LlamaIndex versus LangChain for the initial RAG implementation.
4.  Credential encryption approach: cloud KMS/envelope encryption versus
    a managed secret vault.
5.  MongoDB deployment topology and transaction requirements.
6.  Redis persistence and BullMQ failed-job retention policy.
7.  Object storage choice if large execution payloads or attachments are
    introduced.
8.  Production hosting, TLS termination, and secret manager.
9.  Execution payload and log retention periods.
10. Quantified throughput, availability, RPO, and RTO requirements.

**End of TRD.**

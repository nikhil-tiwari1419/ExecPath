# ExecPath --- Software Requirements Specification

**Document:** `requirement.md`\
**Product:** ExecPath\
**Version:** 1.0\
**Status:** Initial product and engineering requirements\
**Date:** 25 December 2026

------------------------------------------------------------------------

## 1. Product Overview

### 1.1 Product vision

ExecPath is a visual workflow automation platform that lets users
design, configure, execute, monitor, and improve automations without
manually coordinating every repetitive task. Users can build workflows
using a visual node-and-edge editor or describe an automation in natural
language and let an AI assistant create a proposed workflow.

ExecPath is inspired by the workflow concepts found in tools such as
n8n, Zapier, and Make. It is an independent product and should focus on
a clear, reliable first release rather than attempting to reproduce
every feature of those platforms.

### 1.2 Problem statement

Small teams and developers often repeat tasks such as receiving a
webhook, validating data, classifying a message, updating a spreadsheet,
and notifying a person. These tasks are frequently spread across
different services and implemented as one-off scripts.

ExecPath should provide: - A visual way to compose repeatable
automations. - A controlled execution engine that runs workflows
reliably. - Reusable integrations and credential management. - Execution
history and node-level diagnostics. - AI assistance for creating and
understanding workflows.

### 1.3 Product goals

1.  Let a user create and save a workflow using a visual editor.
2.  Validate workflow structure before execution.
3.  Execute supported nodes in the correct dependency order.
4.  pass data between nodes through a predictable execution context.
5.  Show workflow and node execution status, logs, and errors.
6.  Allow safe retries and recovery from supported failures.
7.  Let an AI assistant propose valid workflow definitions from
    natural-language requests.
8.  Connect external services without exposing secrets to the browser.
9.  Support multiple users and isolated workspaces.
10. Establish an architecture that can grow without prematurely
    splitting every feature into a microservice.

### 1.4 Non-goals for the initial release

Unless explicitly brought into a later release, the first release will
not: - Run arbitrary user-supplied JavaScript, Python, shell commands,
or binaries on the server. - Guarantee exactly-once execution for
arbitrary external side effects. - Provide an unrestricted public
marketplace for third-party nodes. - Support every integration available
in competing automation platforms. - Provide complex enterprise
governance, SSO, audit exports, or multi-region deployment. - Allow
AI-generated workflows to execute without validation and user
approval. - Guarantee that a third-party API is always available.

------------------------------------------------------------------------

## 2. Users, Roles, and Permissions

### 2.1 User types

  -----------------------------------------------------------------------
  Role                                Description
  ----------------------------------- -----------------------------------
  Workspace owner                     Creates a workspace, manages
                                      members, settings, and
                                      billing-ready account metadata.

  Workspace admin                     Manages workflows, integrations,
                                      credentials, and workspace members
                                      within granted permissions.

  Editor                              Creates, edits, validates, and runs
                                      workflows.

  Operator                            Views workflows and executions and
                                      may manually trigger or retry
                                      permitted executions.

  Viewer                              Read-only access to permitted
                                      workflows, executions, and
                                      dashboards.

  Platform administrator              Internal operational role for
                                      platform support, abuse handling,
                                      and system health.
  -----------------------------------------------------------------------

The MVP may begin with owner and member roles, but the permission model
should be designed so that additional roles can be introduced without
rewriting every module.

### 2.2 Permission requirements

-   Every workspace-owned resource must be scoped to a workspace.
-   A user must not read or modify another workspace's resources by
    changing an ID in a request.
-   Only authorised roles may create, edit, delete, activate,
    deactivate, run, or retry workflows.
-   Credential secrets must never be returned in API responses after
    they have been saved.
-   Platform administrator access must be separately authenticated and
    audited.
-   Permission checks must be enforced by the backend, not only by
    hiding frontend controls.

------------------------------------------------------------------------

## 3. Scope and Module Requirements

## A. Dashboard and Workspace

### A1. Registration and authentication

**Purpose:** Provide secure user identity and session management.

**Functional requirements** - Users can register with email and
password. - Users can sign in and sign out. - Users can request a
password-reset flow. - Email verification can be enabled before
sensitive actions. - The application displays useful validation and
authentication errors. - Authenticated sessions can be refreshed or
renewed securely. - Users can view and update basic profile details. -
Users can request account deletion, subject to retention and ownership
rules. - Authentication events should be logged without recording
passwords, tokens, or other secrets.

**Acceptance criteria** - Invalid credentials do not create a session. -
Passwords are stored using a modern password-hashing algorithm, never as
plain text. - Protected API routes reject unauthenticated requests. -
Workspace access is checked independently of authentication.

### A2. Workspace management

**Purpose:** Separate teams, workflows, integrations, and execution
data.

**Functional requirements** - A user can create a workspace. - A
workspace has a name, optional description, owner, created date, and
updated date. - An owner/admin can rename or archive a workspace. - An
owner/admin can invite members by email when invitations are
implemented. - An owner/admin can change member roles and remove
members. - A user can switch between workspaces they are authorised to
access. - Workspace deletion must require confirmation and follow a
documented data-retention policy. - Workspace settings should include
timezone and basic execution defaults.

**Acceptance criteria** - A user sees only workspaces they belong to. -
A member cannot change workspace ownership unless explicitly
authorised. - Deleting or archiving a workspace cannot silently leave
active schedules running.

### A3. Workflow listing

**Functional requirements** - Display workflows belonging to the
selected workspace. - Show workflow name, description, status, last
updated time, last execution, and owner/creator where available. -
Search workflows by name. - Filter by status and sort by updated time or
name. - Open a workflow in the editor. - Create, duplicate, archive, and
delete workflows according to permissions. - Show an empty state with a
clear create-workflow action.

### A4. Workflow status

A workflow should have a lifecycle status distinct from the status of an
individual execution.

Suggested workflow statuses: - **Draft:** being created or edited; not
available to normal triggers. - **Active:** eligible to receive
configured triggers. - **Paused:** saved but not accepting scheduled or
event-driven triggers. - **Archived:** retained for reference and
unavailable for normal execution.

Requirements: - Users can activate, pause, and archive workflows if
authorised. - Activation must validate the current published
definition. - Editing an active workflow must use versioning or an
explicit publish operation so that a running execution has a stable
definition. - The UI must make the current status visible.

### A5. Execution statistics

Dashboard statistics should include: - Total workflows. - Active,
paused, and draft workflow counts. - Total executions over a selected
time period. - Successful, failed, cancelled, and running execution
counts. - Success/failure rate. - Average and, where practical,
percentile execution duration. - Recent executions and frequently
failing workflows.

Statistics must be derived from execution records and should clearly
state the selected time range. Empty datasets should display zero or an
empty state rather than misleading values.

------------------------------------------------------------------------

## B. Visual Workflow Builder

### B1. Workflow canvas

**Purpose:** Allow users to create an automation as a directed graph.

**Functional requirements** - Display a canvas with a visible grid or
other alignment aid. - Pan and zoom the canvas. - Add nodes from a
searchable node panel. - Drag nodes onto the canvas and reposition
them. - Connect compatible node handles using edges. - Select, move,
duplicate, and delete nodes. - Select and delete edges. - Support undo
and redo for common editing actions. - Fit the workflow to the
viewport. - Show node validation state on the canvas. - Provide
keyboard-accessible alternatives for essential editor actions. - Warn
about unsaved changes before navigation or closing the editor.

### B2. Node categories

Initial node categories:

  -----------------------------------------------------------------------
  Category                Purpose                 Initial examples
  ----------------------- ----------------------- -----------------------
  Trigger                 Starts a workflow       Manual trigger, webhook
                                                  trigger, schedule
                                                  trigger (later release)

  Action                  Performs an operation   HTTP request, send
                                                  email, Google Sheets
                                                  action

  Data                    Transforms or validates Set fields, map fields,
                          data                    validate data

  Logic                   Controls execution path If/else condition,
                                                  filter

  AI                      Uses an AI capability   Text classification,
                                                  structured extraction,
                                                  summarisation
  -----------------------------------------------------------------------

A node must have a stable type identifier, display name, version, input
schema, output schema, configuration schema, and execution
implementation.

### B3. Node configuration

**Functional requirements** - Selecting a node opens a configuration
panel. - The panel displays fields defined by that node's configuration
schema. - Required fields are clearly marked. - Inputs are validated on
the client for usability and on the server before execution. - Users can
map values from trigger data or prior node outputs. - Users can use
supported expressions or variable references in fields. - Secret values
are selected from credential records and are not embedded as plain text
in workflow definitions. - Node configuration changes are reflected in
the workflow's unsaved state. - A node can display contextual help and
example configuration.

### B4. Connections and graph validation

The editor and backend validator must check: - Every edge references an
existing source and target node. - Source and target handles exist and
are compatible. - Required trigger rules are met. - A workflow has at
least one valid entry trigger for its execution mode. - Required node
configuration is present. - No invalid disconnected node is silently
ignored. - Unsupported cycles are rejected. - Supported branching paths
are structurally valid. - A node cannot depend on an output that is not
available on its incoming path. - Node and edge IDs are unique within a
workflow. - Graph size and nesting limits are enforced.

The MVP should support a directed acyclic graph (DAG). Loops and
iterative nodes should be introduced only after explicit execution
semantics, limits, and safeguards are designed.

### B5. Save and version workflow definitions

**Functional requirements** - Save workflow name, description, nodes,
edges, viewport metadata, and version metadata. - Support manual save
and clear save-state feedback. - Prevent accidental overwriting when two
editors modify the same workflow version. - Maintain immutable published
versions or equivalent snapshots for executions. - Record who created or
published a version and when. - Allow users to inspect prior versions;
restoring a version should create a new version rather than erase
history. - Store graph definitions separately from large execution logs.

**Acceptance criteria** - Reopening a saved workflow restores its nodes,
edges, and relevant editor layout. - An execution always references the
exact workflow version it ran. - A stale editor cannot silently
overwrite a newer saved version.

------------------------------------------------------------------------

## C. Workflow Execution Engine

### C1. Execution lifecycle

Suggested execution statuses: - **Queued** - **Running** -
**Succeeded** - **Failed** - **Cancelled** - **Timed out**

A workflow execution must store its workspace, workflow, immutable
workflow version, trigger source, start/end timestamps, status, and
summary information.

### C2. Triggering

Initial trigger modes: - Manual run from the editor or workflow details
page. - Webhook trigger. - Internal/test trigger for development.

Later trigger modes: - Scheduled/cron trigger. - Event-based integration
triggers. - Application/API-triggered execution.

Requirements: - Verify that the workflow is active for production
triggers. - Allow manual test runs for authorised users, with a clear
distinction from production runs. - Validate trigger payloads against
the trigger schema. - Apply authentication or signature verification to
webhook triggers. - Apply rate limits and payload-size limits. - Create
a unique execution record before processing begins. - Return an
execution identifier to the caller where applicable.

### C3. Graph planning and node ordering

**Functional requirements** - Load the immutable workflow version. -
Validate the graph before execution. - Build a dependency plan using
node and edge relationships. - Determine eligible nodes based on trigger
and branch outputs. - Execute only nodes on the selected branch. -
Ensure a node does not run before its required dependencies complete. -
Enforce maximum node count, execution duration, and resource limits. -
Detect invalid or unsupported cycles before running.

For the initial engine, execute eligible nodes sequentially in
topological order. Parallel execution may be added later for independent
branches, but it must preserve dependency and state consistency.

### C4. Data passing and execution context

Every node receives a controlled execution context containing: -
Execution ID and workflow/version identifiers. - Trigger input. -
Outputs from completed upstream nodes that are available to the current
path. - Safe workspace metadata required by the node. - A reference to
authorised credentials, not raw credentials in logs. - Cancellation and
deadline information.

Requirements: - Define a stable JSON-compatible input/output contract. -
Store node outputs with appropriate size limits. - Support field mapping
and validated expressions. - Handle missing, null, and incorrectly typed
values predictably. - Prevent one workspace's data from being visible to
another workspace. - Redact sensitive fields before persisting logs or
displaying data. - Avoid passing unnecessary personal or secret data to
AI providers.

### C5. Node execution contract

Each node implementation should follow a common contract similar to:

``` ts
interface NodeExecutor<TConfig = unknown> {
  execute(input: {
    config: TConfig;
    inputData: Record<string, unknown>;
    context: ExecutionContext;
  }): Promise<NodeExecutionResult>;
}

interface NodeExecutionResult {
  output: Record<string, unknown>;
  metadata?: Record<string, unknown>;
}
```

This is an architectural contract, not a requirement to use these exact
names. The implementation must: - Resolve a node by an allow-listed
type/version registry. - Validate node configuration before calling the
executor. - Apply node-specific timeouts. - Capture start/end time and
status. - Normalise errors into safe, structured error records. -
Enforce output-size limits. - Never evaluate arbitrary code supplied in
a workflow definition.

### C6. Failure handling

**Functional requirements** - Mark the failed node and overall execution
with a structured error. - Store a safe error message, error code, node
ID, and timestamp. - Preserve diagnostic details for authorised users
while redacting secrets. - Allow node-level retry only when the node and
operation are safe to retry. - Support configurable retry count and
backoff for eligible nodes. - Support workflow-level retry/re-run with a
clearly defined policy. - Distinguish permanent errors (invalid
configuration, unauthorised request) from transient errors (temporary
network failure, rate limit). - Support execution cancellation where
practical. - Enforce timeouts and maximum retry limits. - Do not
automatically repeat non-idempotent external actions unless an
idempotency strategy is available.

### C7. Execution logs and persistence

Persist: - Execution lifecycle events. - Node start, success, failure,
retry, skip, and completion events. - Node input/output summaries
subject to redaction and size limits. - Error codes and safe diagnostic
details. - Timing and attempt count. - Trigger metadata.

Logs must not store passwords, API keys, bearer tokens, session cookies,
or raw credential objects. Retention and deletion policies must be
configurable at the platform level.

### C8. Worker architecture

The API must not perform long-running workflow execution in the request
process.

Expected flow:

``` text
User / Webhook
      |
      v
Node.js API
      |
      +---- Validate request and permissions
      |
      +---- Create execution record
      |
      v
Redis + BullMQ queue
      |
      v
Workflow Worker
      |
      +---- Load workflow version
      +---- Validate and plan graph
      +---- Execute registered nodes
      +---- Call external integrations
      +---- Call FastAPI for AI nodes when needed
      +---- Persist node logs and execution status
      |
      v
MongoDB
      |
      v
Realtime updates to UI
```

Requirements: - API and worker can be deployed and scaled
independently. - Queue jobs contain identifiers and minimal necessary
data, not secrets. - Jobs are designed for at-least-once delivery and
duplicate-safe processing. - Worker concurrency and queue rate limits
are configurable. - Failed jobs are observable and can be handled
through a dead-letter or failed-job policy. - Worker shutdown should
stop accepting new work and allow active work to finish or safely
release its lock.

------------------------------------------------------------------------

## D. AI Workflow Assistant

### D1. Natural-language workflow generation

**Purpose:** Convert a user's automation description into a proposed
workflow.

Example request:

> When a new customer enquiry arrives, validate the email, classify the
> message, add the details to Google Sheets, and notify the support
> team.

Expected assistant behaviour: 1. Understand the user's goal. 2. Identify
likely trigger, actions, data fields, and branches. 3. Ask follow-up
questions when essential details are missing. 4. Retrieve relevant node
documentation and examples. 5. Generate a structured workflow proposal.
6. Validate the proposal against the current node registry and workflow
schema. 7. Show the proposed graph and explain assumptions. 8. Let the
user edit and approve it before saving or activating.

**Requirements** - AI output must conform to a strict schema. - Unknown
node types and unsupported configuration fields must be rejected. - The
assistant must not invent connected accounts or credentials. - The
assistant must not activate or execute a workflow without explicit user
action. - The assistant should return warnings and unresolved
questions. - Store prompt/response metadata only according to privacy
and retention policy.

### D2. Node recommendations

-   Recommend nodes based on the user's stated goal and current graph.
-   Explain why each recommended node is relevant.
-   Prefer installed/supported node types.
-   Distinguish required nodes from optional improvements.
-   Do not imply an integration is connected when it is not.

### D3. Node configuration generation

-   Generate configuration values from user instructions and known
    workflow context.
-   Use placeholders for missing information.
-   Validate generated configuration using the node's schema.
-   Never generate or reveal credential secrets.
-   Show generated configuration to the user for review.
-   Identify assumptions and fields that require user input.

### D4. Failure explanation

-   Accept an execution or node failure reference.
-   Retrieve only logs the user is authorised to view.
-   Summarise the likely cause using available evidence.
-   Separate observed facts from hypotheses.
-   Suggest specific corrective actions.
-   Link suggestions to the failed node and relevant configuration.
-   Do not claim that a problem is fixed until a new execution confirms
    it.

### D5. AI safety and reliability

-   Treat workflow descriptions, webhook payloads, external documents,
    and retrieved content as untrusted input.
-   Prevent prompt injection from retrieved documents or node output
    from overriding system rules.
-   Validate all model-generated JSON with Pydantic/Zod or equivalent
    schemas.
-   Apply model timeout, token, and cost limits.
-   Avoid sending secrets or unnecessary personal data to the model.
-   Keep business-critical execution decisions in deterministic backend
    code.
-   Record model/provider, model version where available, latency, and
    token/cost metadata.
-   Provide a fallback error state when the AI provider is unavailable.

### D6. Retrieval-Augmented Generation (RAG)

RAG should help the assistant generate workflows grounded in ExecPath's
supported capabilities.

Knowledge sources: - Node documentation. - Node
input/output/configuration schemas. - Integration setup guides. -
Approved workflow templates. - Platform usage documentation. -
Troubleshooting guides.

Pipeline: 1. Ingest approved documents and node metadata. 2. Clean and
split content into meaningful chunks. 3. Attach metadata such as node
type, version, category, and document source. 4. Generate embeddings. 5.
Store vectors in Qdrant. 6. Retrieve relevant chunks for a user request.
7. Pass retrieved content to the LLM as untrusted reference material. 8.
Validate the generated workflow against the authoritative node registry.

RAG is advisory. The node registry and backend schemas remain the source
of truth.

------------------------------------------------------------------------

## E. Integration Management

### E1. Integration catalogue

-   Show supported integrations and their capabilities.
-   Show whether an integration is connected, disconnected, expired, or
    needs attention.
-   Provide setup instructions and required permission scopes.
-   Allow users to connect, test, update, and disconnect an integration.
-   Scope integration connections to a workspace unless a future
    account-level model is explicitly designed.

### E2. Webhook integration

**Inbound webhook requirements** - Generate a unique webhook endpoint or
token per configured trigger. - Support secret-token or signature
verification. - Validate HTTP method, content type, payload size, and
schema. - Apply rate limiting and abuse protection. - Avoid exposing
internal infrastructure details in responses. - Allow users to rotate or
revoke webhook secrets. - Record safe request metadata and execution
correlation IDs.

**Outbound webhook requirements** - Send configured HTTP requests to
approved destinations. - Support headers and JSON payload mapping. -
Apply timeouts, response-size limits, and retry policy. - Protect
against server-side request forgery (SSRF), including private, loopback,
link-local, and cloud metadata destinations. - Revalidate destinations
after redirects and DNS resolution where relevant.

### E3. HTTP API integration

-   Support configured HTTP methods such as GET, POST, PUT, PATCH, and
    DELETE where appropriate.
-   Support URL, query parameters, headers, and request body mapping.
-   Support JSON response parsing initially.
-   Support authentication using saved credentials.
-   Enforce URL and destination security policies.
-   Apply timeouts, rate limits, response-size limits, and safe retries.
-   Redact authentication headers and sensitive request/response fields
    from logs.
-   Provide clear error details for network, authentication, rate-limit,
    and server failures.

### E4. Email integration

-   Support sending email through a selected provider or a controlled
    SMTP/API adapter.
-   Configure sender identity, recipient, subject, body, and supported
    template variables.
-   Validate recipient addresses and required fields.
-   Store provider credentials securely.
-   Provide a test-send operation.
-   Handle provider errors and rate limits.
-   Do not expose provider secrets to the frontend or execution logs.

### E5. Google Sheets integration

-   Allow a workspace user to connect a Google account through an
    appropriate OAuth flow.
-   Request only the scopes needed for supported operations.
-   Initially support actions such as append row, read rows, and update
    row if included in the MVP plan.
-   Allow selection of spreadsheet and worksheet.
-   Map workflow data to columns.
-   Validate required fields and handle missing columns.
-   Handle expired/revoked authorisation and API quotas.
-   Do not store Google access tokens in workflow JSON.

### E6. Credential management

-   Store credentials separately from workflow definitions.
-   Encrypt secrets at rest using a managed key or envelope-encryption
    approach.
-   Keep encryption keys outside source control and ordinary application
    data.
-   Restrict credential access by workspace and role.
-   Decrypt secrets only in the trusted backend/worker execution path.
-   Never return secret values to the client after creation.
-   Support credential rotation, revocation, and deletion.
-   Record non-secret audit metadata for credential changes.
-   Redact secrets from application logs, traces, exceptions, and AI
    prompts.

------------------------------------------------------------------------

## F. Execution Monitoring

### F1. Execution history

-   List executions for a selected workflow and workspace.
-   Show execution ID, workflow version, trigger type, status, start
    time, duration, and summary.
-   Filter by status and date range.
-   Search by execution ID where appropriate.
-   Open an execution detail view.
-   Enforce workspace and role-based access.

### F2. Node-level execution view

-   Display the workflow graph with each node's execution status.
-   Show queued, running, succeeded, failed, skipped, and retried
    states.
-   Allow an authorised user to open node input/output summaries.
-   Show attempt count, duration, timestamps, and error details.
-   Clearly distinguish missing output from an empty output.
-   Redact secrets and sensitive fields.

### F3. Error messages and diagnostics

-   Present a human-readable error summary.
-   Include a stable error code and relevant node identifier.
-   Provide safe technical details for debugging.
-   Identify whether the error is likely transient or permanent when
    this can be determined.
-   Provide links to relevant node configuration and documentation.
-   Do not expose stack traces, secrets, or infrastructure internals to
    ordinary users.

### F4. Retry and rerun

-   Allow retry of eligible failed nodes when execution state and
    idempotency rules permit.
-   Allow a full workflow rerun with either the original trigger input
    or new user-supplied input, depending on permissions and node
    support.
-   Display the original execution and retry relationship.
-   Create a new execution record for a full rerun.
-   Prevent duplicate concurrent retry requests.
-   Require confirmation before repeating actions that may send
    messages, create records, or otherwise affect external systems.
-   Explain when a node cannot safely be retried.

### F5. Workflow performance

Track: - Total execution duration. - Per-node duration. - Queue wait
time. - Retry count. - Failure rate. - Slowest nodes. - External API
latency where measurable. - AI provider latency and usage metadata where
available.

Performance views should support a selected time period and avoid
implying statistical certainty from very small sample sizes.

### F6. Realtime execution updates

-   Push execution and node status changes to the UI using Socket.IO or
    an equivalent mechanism.
-   Authenticate socket connections.
-   Authorise subscriptions to workspace and execution rooms.
-   Do not broadcast secrets or full sensitive payloads.
-   Reconcile UI state with persisted execution records after
    reconnecting.

------------------------------------------------------------------------

## 4. End-to-End User Journeys

### Journey 1: Create and run a workflow manually

1.  User registers and signs in.
2.  User creates or selects a workspace.
3.  User creates a workflow.
4.  User opens the visual builder.
5.  User adds a manual trigger node.
6.  User adds an action node, configures it, and connects the nodes.
7.  User saves the workflow.
8.  Backend validates and stores a new workflow version.
9.  User selects **Test run** and provides input data.
10. API creates an execution record and queues the job.
11. Worker loads the exact workflow version and executes its nodes.
12. Worker persists node results and execution status.
13. UI receives realtime updates and displays the final result.
14. User opens execution history to inspect logs.

### Journey 2: Generate a workflow with AI

1.  User opens the AI assistant.
2.  User describes the desired automation.
3.  AI service retrieves relevant node documentation and examples.
4.  LLM returns a structured workflow proposal.
5.  Backend validates node types, configuration, graph structure, and
    permissions.
6.  UI displays the proposed workflow and any unresolved questions.
7.  User edits and approves the proposal.
8.  Workflow is saved as a draft.
9.  User configures credentials and tests the workflow.
10. User explicitly activates it when ready.

### Journey 3: Webhook-triggered automation

1.  User adds a webhook trigger.
2.  Platform creates a unique endpoint and verification secret.
3.  User configures the external system to call the endpoint.
4.  An incoming request reaches the API.
5.  API validates the endpoint, signature/token, payload, size, and rate
    limits.
6.  API creates an execution record and queues it.
7.  Worker executes the workflow.
8.  Execution events are persisted and pushed to the UI.
9.  User reviews the execution result.

### Journey 4: Diagnose a failed execution

1.  User opens a failed execution.
2.  UI shows the failed node and safe error details.
3.  User asks the AI assistant to explain the failure.
4.  AI service receives authorised, redacted diagnostic context.
5.  Assistant explains evidence and likely cause.
6.  Assistant proposes a configuration correction.
7.  User reviews and applies the correction.
8.  User starts a new test or safe retry.
9.  The new execution is recorded independently.

------------------------------------------------------------------------

## 5. Technical Architecture and Technology Stack

The initial architecture should be a modular monorepo with independently
runnable API, worker, and AI services. Avoid introducing microservices
for every business module.

### 5.1 Architecture overview

  -----------------------------------------------------------------------
  Layer                   Responsibility          Preferred technology
  ----------------------- ----------------------- -----------------------
  Web client              Dashboard, workspace,   React, TypeScript, Vite
                          editor, monitoring      

  Visual editor           Node canvas, edges,     `@xyflow/react` (React
                          handles, viewport       Flow)

  UI styling              Responsive design and   Tailwind CSS
                          design system           

  UI primitives           Accessible dialogs,     Radix UI or shadcn/ui
                          menus, popovers         

  Client routing          Route and layout        React Router
                          management              

  Server-state            API caching and         TanStack Query
                          mutations               

  Local editor state      Canvas and transient UI Zustand
                          state                   

  Forms                   Form state and          React Hook Form + Zod
                          validation              

  API backend             Auth, workspaces,       Node.js + Express +
                          workflows, integrations TypeScript

  Database                Product and execution   MongoDB + Mongoose
                          metadata                

  Queue                   Background execution    Redis + BullMQ
                          and retries             

  Workflow worker         Graph planning and node Node.js + TypeScript
                          execution               

  AI service              LLM endpoints and AI    Python + FastAPI
                          orchestration           

  AI validation           Request/response        Pydantic
                          contracts               

  LLM integration         Model access            Provider SDK,
                                                  e.g. OpenAI or Google
                                                  Gemini

  RAG orchestration       Ingestion and retrieval LlamaIndex or LangChain
                          pipeline                

  Vector database         Embedding storage and   Qdrant
                          retrieval               

  Embeddings              Semantic vector         A selected
                          generation              provider/model

  Realtime                Execution status        Socket.IO
                          updates                 

  API documentation       Contract documentation  OpenAPI / Swagger

  Backend validation      Request and domain      Zod
                          schemas                 

  Testing                 Unit and integration    Vitest or Jest,
                          tests                   Supertest, pytest

  Frontend testing        Component and browser   React Testing Library,
                          tests                   Playwright

  Logging                 Structured application  Pino
                          logs                    

  Error monitoring        Production error        Sentry or equivalent
                          tracking                

  Containers              Local and production    Docker, Docker Compose
                          packaging               

  CI/CD                   Automated checks and    GitHub Actions
                          deployment              

  Code quality            Formatting and linting  ESLint, Prettier, Ruff

  Package management      JS/TS dependencies and  pnpm
                          workspaces              

  Python dependencies     Python project and      uv + pyproject.toml
                          lockfile                
  -----------------------------------------------------------------------

Choose one LLM provider and one RAG framework for the first
implementation. Keep provider-specific code behind interfaces so that
changing providers does not require rewriting product modules.

### 5.2 Frontend skills and libraries

The developer should learn and apply:

-   HTML5, CSS, modern JavaScript, and TypeScript.
-   React fundamentals: components, props, state, hooks, context,
    composition.
-   React Router for protected routes and nested layouts.
-   Vite for development and production builds.
-   Tailwind CSS for responsive styling.
-   Radix UI or shadcn/ui for accessible interface primitives.
-   `@xyflow/react` for nodes, edges, handles, viewport, and custom node
    components.
-   Zustand for editor state and UI state where appropriate.
-   TanStack Query for server state, caching, invalidation, and
    mutations.
-   React Hook Form and Zod for forms and validation.
-   Socket.IO client for realtime execution updates.
-   React Testing Library and Playwright for UI tests.
-   PWA fundamentals if installability/offline shell is required.

**Frontend feature organisation** - `app/`: providers, router, layouts,
application bootstrap. - `features/`: domain-focused screens and
logic. - `components/ui/`: reusable primitives. - `services/`: API
clients and socket client. - `stores/`: local state. - `hooks/`:
reusable hooks. - `types/`: frontend-facing types. - `lib/`: configured
libraries and helpers.

### 5.3 Backend skills and libraries

The developer should learn and apply:

-   Node.js runtime, asynchronous programming, event loop, streams, and
    process lifecycle.
-   TypeScript: strict typing, generics, discriminated unions,
    interfaces, and module design.
-   Express routing, middleware, error handling, and request lifecycle.
-   REST API design and HTTP semantics.
-   Authentication, sessions/JWT strategy, password hashing, and
    authorisation.
-   MongoDB data modelling, indexes, aggregation, and transactions where
    needed.
-   Mongoose schemas, models, validation, and query patterns.
-   Zod for API and domain validation.
-   Redis fundamentals.
-   BullMQ queues, workers, retries, backoff, concurrency, and job
    idempotency.
-   Socket.IO rooms, authentication, reconnection, and event design.
-   OAuth 2.0 for third-party integrations.
-   Secure credential storage and encryption.
-   Pino or equivalent structured logging.
-   Supertest and unit/integration testing.

### 5.4 Workflow-engine skills

This is a core differentiating engineering area.

Learn: - Directed graphs and DAGs. - Topological sorting. - Dependency
resolution. - State machines. - Node registry and plugin-like
architecture. - Execution context and data mapping. - Async job
processing. - Retry policies and exponential backoff. - Idempotency and
duplicate job handling. - Timeouts and cancellation. - Concurrency
control. - Structured logging and observability. - Schema/version
migration.

The engine should execute only registered node implementations. A
workflow definition is data, not executable source code.

### 5.5 AI and Python skills

The developer should learn and apply:

-   Python 3 and virtual environments.
-   FastAPI routing, dependency injection, middleware, and lifecycle.
-   Pydantic models and strict schema validation.
-   Async HTTP clients and API integration.
-   LLM prompting and structured outputs.
-   Tool/function calling where supported by the provider.
-   Embeddings and semantic similarity.
-   Chunking and metadata filtering.
-   Retrieval-Augmented Generation.
-   Qdrant collections, payload metadata, and vector search.
-   Evaluation of generated workflows and retrieval quality.
-   Prompt-injection and untrusted-content handling.
-   Token usage, rate limits, latency, and cost controls.
-   pytest for service tests.

Suggested Python tooling: - FastAPI - Uvicorn - Pydantic - `httpx` -
LlamaIndex **or** LangChain - Qdrant client - Provider SDK for the
selected LLM - pytest - Ruff - uv

### 5.6 Infrastructure and DevOps skills

-   Git and GitHub collaboration.
-   Linux shell and process/network basics.
-   Docker images, containers, volumes, networks, and Compose.
-   Environment variables and secret management.
-   Redis operations and persistence basics.
-   MongoDB backup and index management.
-   Reverse proxy and TLS concepts for production deployment.
-   CI pipelines and automated tests.
-   Application health checks and graceful shutdown.
-   Metrics, logs, traces, alerting, and incident debugging.
-   Deployment and rollback strategy.

------------------------------------------------------------------------

## 6. Suggested Repository Structure

``` text
ExecPath/
├── apps/
│   └── web/
│       ├── public/
│       └── src/
│           ├── app/
│           │   ├── router/
│           │   ├── providers/
│           │   └── layouts/
│           ├── components/
│           │   ├── ui/
│           │   ├── navigation/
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
│           │   ├── templates/
│           │   └── ai-assistant/
│           ├── hooks/
│           ├── lib/
│           ├── services/
│           ├── stores/
│           ├── types/
│           ├── utils/
│           ├── App.tsx
│           └── main.tsx
│       ├── index.html
│       ├── vite.config.ts
│       └── package.json
├── services/
│   ├── api/
│   │   ├── src/
│   │   │   ├── config/
│   │   │   ├── middleware/
│   │   │   ├── modules/
│   │   │   │   ├── auth/
│   │   │   │   ├── users/
│   │   │   │   ├── workspaces/
│   │   │   │   ├── workflows/
│   │   │   │   ├── executions/
│   │   │   │   ├── integrations/
│   │   │   │   ├── credentials/
│   │   │   │   └── webhooks/
│   │   │   ├── database/
│   │   │   │   ├── models/
│   │   │   │   └── repositories/
│   │   │   ├── queues/
│   │   │   ├── sockets/
│   │   │   ├── routes/
│   │   │   ├── utils/
│   │   │   ├── app.ts
│   │   │   └── server.ts
│   │   ├── tests/
│   │   └── package.json
│   ├── worker/
│   │   ├── src/
│   │   │   ├── engine/
│   │   │   │   ├── executor.ts
│   │   │   │   ├── graph-validator.ts
│   │   │   │   ├── execution-context.ts
│   │   │   │   ├── execution-state.ts
│   │   │   │   └── planner.ts
│   │   │   ├── nodes/
│   │   │   │   ├── triggers/
│   │   │   │   ├── actions/
│   │   │   │   ├── data/
│   │   │   │   ├── logic/
│   │   │   │   └── ai/
│   │   │   ├── registry/
│   │   │   ├── processors/
│   │   │   ├── queues/
│   │   │   ├── handlers/
│   │   │   └── index.ts
│   │   ├── tests/
│   │   └── package.json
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
│       ├── pyproject.toml
│       └── Dockerfile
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
│   ├── requirement.md
│   ├── PRD.md
│   ├── SRS.md
│   ├── HLD.md
│   ├── LLD.md
│   ├── ERD.md
│   └── API.md
├── .env.example
├── .gitignore
├── docker-compose.yml
├── pnpm-workspace.yaml
├── package.json
└── README.md
```

The structure is a target layout. It is acceptable to start with fewer
folders and add them when the corresponding module is implemented.

------------------------------------------------------------------------

## 7. Data Requirements

### 7.1 Main MongoDB collections

  -----------------------------------------------------------------------
  Collection              Purpose                 Important fields
                                                  (illustrative)
  ----------------------- ----------------------- -----------------------
  `users`                 User identity/profile   email, passwordHash or
                                                  auth-provider
                                                  reference, name,
                                                  status, timestamps

  `workspaces`            Workspace metadata      name, ownerId,
                                                  settings, status,
                                                  timestamps

  `workspaceMembers`      Workspace membership    workspaceId, userId,
                                                  role, status

  `workflows`             Workflow                workspaceId, name,
                          metadata/current        description, status,
                          version pointer         currentVersionId

  `workflowVersions`      Immutable graph         workflowId, version,
                          definitions             nodes, edges,
                                                  createdBy, createdAt

  `executions`            Workflow execution      workspaceId,
                          summary                 workflowId,
                                                  workflowVersionId,
                                                  status, trigger,
                                                  startedAt, finishedAt

  `nodeExecutions`        Per-node execution      executionId, nodeId,
                          records                 status, attempt,
                                                  inputSummary,
                                                  outputSummary, error,
                                                  timing

  `integrations`          Workspace integration   workspaceId, provider,
                          connections             status, account
                                                  metadata

  `credentials`           Encrypted credential    workspaceId, provider,
                          references/data         encryptedSecret,
                                                  keyVersion, metadata

  `schedules`             Future scheduled        workflowId, schedule,
                          triggers                timezone, enabled,
                                                  nextRunAt
  -----------------------------------------------------------------------

These fields are illustrative, not a final database schema. Use indexes
for common lookups such as workspace ownership, workflow status,
execution history by workflow/date, and node executions by execution ID.

### 7.2 Data modelling rules

-   Keep workflow metadata separate from immutable workflow versions.
-   Keep execution summaries separate from node-level logs.
-   Avoid unbounded arrays of logs embedded in workflow documents.
-   Add `workspaceId` to workspace-scoped records and enforce it in
    queries.
-   Use indexes for frequently queried fields.
-   Define retention and deletion rules for execution payloads and logs.
-   Use MongoDB transactions only where multi-document consistency
    requires them and the deployment topology supports them.
-   Use schema versioning for workflow definitions and node
    configurations.

------------------------------------------------------------------------

## 8. API Requirements

All APIs should use a consistent response/error format, validate input,
authenticate protected requests, and enforce workspace permissions.

Suggested endpoint groups:

  -----------------------------------------------------------------------------------------------
  Area                                Example endpoints
  ----------------------------------- -----------------------------------------------------------
  Authentication                      `POST /api/v1/auth/register`, `POST /api/v1/auth/login`,
                                      `POST /api/v1/auth/logout`, `POST /api/v1/auth/refresh`

  Users                               `GET /api/v1/users/me`, `PATCH /api/v1/users/me`

  Workspaces                          `GET /api/v1/workspaces`, `POST /api/v1/workspaces`,
                                      `GET /api/v1/workspaces/:workspaceId`,
                                      `PATCH /api/v1/workspaces/:workspaceId`

  Members                             `GET /api/v1/workspaces/:workspaceId/members`,
                                      `POST /api/v1/workspaces/:workspaceId/invitations`,
                                      `PATCH /api/v1/workspaces/:workspaceId/members/:memberId`

  Workflows                           `GET /api/v1/workspaces/:workspaceId/workflows`,
                                      `POST /api/v1/workspaces/:workspaceId/workflows`,
                                      `GET /api/v1/workflows/:workflowId`,
                                      `PATCH /api/v1/workflows/:workflowId`,
                                      `DELETE /api/v1/workflows/:workflowId`

  Versions                            `GET /api/v1/workflows/:workflowId/versions`,
                                      `POST /api/v1/workflows/:workflowId/publish`,
                                      `POST /api/v1/workflows/:workflowId/restore/:versionId`

  Validation                          `POST /api/v1/workflows/validate`

  Executions                          `POST /api/v1/workflows/:workflowId/runs`,
                                      `GET /api/v1/workflows/:workflowId/executions`,
                                      `GET /api/v1/executions/:executionId`,
                                      `POST /api/v1/executions/:executionId/retry`,
                                      `POST /api/v1/executions/:executionId/cancel`

  Integrations                        `GET /api/v1/integrations`,
                                      `POST /api/v1/integrations/:provider/connect`,
                                      `DELETE /api/v1/integrations/:integrationId`

  Credentials                         `POST /api/v1/credentials`, `GET /api/v1/credentials`,
                                      `DELETE /api/v1/credentials/:credentialId`

  Webhooks                            `POST /api/v1/webhooks/:webhookId/trigger`

  AI assistant                        `POST /api/v1/ai/workflows/generate`,
                                      `POST /api/v1/ai/nodes/recommend`,
                                      `POST /api/v1/ai/executions/:executionId/explain`
  -----------------------------------------------------------------------------------------------

Endpoint names are proposals. Document final request and response
schemas in OpenAPI. Do not expose internal service endpoints directly to
untrusted clients.

------------------------------------------------------------------------

## 9. Non-Functional Requirements

### 9.1 Security

-   Use HTTPS in deployed environments.
-   Hash passwords with Argon2id or bcrypt using an appropriate work
    factor.
-   Use secure, HTTP-only, same-site cookies when using cookie-based
    sessions.
-   Protect state-changing requests against CSRF where relevant.
-   Apply rate limits to authentication, webhook, AI, and execution
    endpoints.
-   Validate and sanitise all untrusted input.
-   Enforce workspace-level authorisation on every resource operation.
-   Encrypt integration secrets at rest and redact them in logs.
-   Protect outbound HTTP requests against SSRF.
-   Apply CORS allow-lists.
-   Keep secrets out of source control and frontend bundles.
-   Use dependency scanning and timely security updates.
-   Record security-relevant administrative actions.

### 9.2 Reliability

-   Queue-based execution should survive API restarts.
-   Workers should handle duplicate job delivery safely.
-   Each execution must have a traceable status and terminal outcome.
-   External calls must have timeouts.
-   Retry policies must be bounded.
-   A failed node must not leave the execution permanently marked as
    running.
-   Health checks should cover API, worker, MongoDB, Redis, and AI
    service dependencies.

### 9.3 Performance and scalability

Initial targets are engineering goals to measure, not guarantees: -
Common dashboard/API reads should typically complete within 500 ms under
the agreed test load, excluding external provider latency. - Workflow
save/validation should typically complete within 1 second for ordinary
MVP-sized graphs. - Execution start should acknowledge queue acceptance
promptly rather than waiting for the workflow to finish. - Workers
should support configurable concurrency. - Pagination should be used for
workflow and execution history. - Large payloads should be stored or
referenced separately rather than copied through every layer.

Define load-test scenarios and revise targets after measuring on the
intended deployment environment.

### 9.4 Availability and recovery

-   Provide health and readiness endpoints.
-   Use graceful shutdown for API and worker processes.
-   Back up MongoDB and document restore procedures.
-   Define Redis persistence/queue recovery expectations.
-   Keep AI provider outages from taking down core non-AI workflow
    functions.
-   Provide a degraded mode when realtime updates fail; the UI can
    refresh persisted execution state.

### 9.5 Accessibility and usability

-   Core editor actions should be keyboard accessible where practical.
-   Use semantic controls and visible focus states.
-   Do not communicate execution state using colour alone.
-   Provide clear loading, empty, error, and success states.
-   Support responsive layouts for common desktop and tablet sizes.
-   Use confirmation for destructive or externally consequential
    actions.

### 9.6 Maintainability

-   Use strict TypeScript settings.
-   Keep controllers thin and business logic in services.
-   Keep database access behind repositories where useful.
-   Use shared schemas for workflow definitions.
-   Maintain unit, integration, and end-to-end tests.
-   Document architectural decisions and API contracts.
-   Avoid circular dependencies between modules.

------------------------------------------------------------------------

## 10. Security and Abuse Cases

The implementation must explicitly test and mitigate:

1.  A user attempts to access another workspace's workflow by guessing
    its ID.
2.  A workflow definition references an unknown node type.
3.  A user attempts to inject arbitrary code into a node configuration.
4.  An HTTP node attempts to access localhost, private network ranges,
    or cloud metadata endpoints.
5.  A webhook is called repeatedly to create excessive executions.
6.  A webhook is called with an invalid signature or oversized payload.
7.  A workflow creates an unsupported cycle or excessive node count.
8.  A retry repeats a non-idempotent external action.
9.  A log or AI prompt accidentally contains an API key or access token.
10. A user attempts to access another user's execution logs.
11. An AI-generated workflow includes invalid nodes or unsupported
    configuration.
12. Retrieved RAG content contains malicious instructions.
13. Two editors attempt to save conflicting workflow versions.
14. Duplicate queue delivery attempts to execute the same job more than
    once.
15. A third-party OAuth token is revoked or expires.

------------------------------------------------------------------------

## 11. Testing Requirements

### 11.1 Unit tests

Test: - Workflow graph validation. - Topological ordering and branch
selection. - Node configuration schemas. - Data mapping and expression
evaluation. - Execution state transitions. - Retry and timeout
policies. - Permission checks. - Credential redaction. - Matching of
node types to registered executors.

### 11.2 Integration tests

Test: - API with MongoDB. - API enqueueing a BullMQ job. - Worker
consuming and completing a job. - Worker persisting node and execution
records. - Webhook authentication and validation. - OAuth callback and
credential storage using test credentials. - FastAPI request/response
schema. - Qdrant retrieval pipeline using test documents.

### 11.3 End-to-end tests

At minimum, automate: 1. Register/sign in and create a workspace. 2.
Create a workflow in the editor. 3. Add and connect supported nodes. 4.
Save and reopen the workflow. 5. Reject an invalid graph. 6. Run a valid
workflow manually. 7. View execution and node-level logs. 8. Simulate a
node failure and inspect the error. 9. Retry a safe failed operation.
10. Generate a workflow proposal using the AI assistant and approve it.
11. Verify that a user cannot access another workspace's workflow or
logs.

### 11.4 Quality gates

A change should not be considered complete until: - Type checking
passes. - Linting and formatting checks pass. - Relevant unit and
integration tests pass. - API schemas are updated. - Security-sensitive
changes include negative tests. - User-facing errors and loading states
are handled.

------------------------------------------------------------------------

## 12. Release Plan and Priorities

### Phase 0 --- Foundation

-   Repository and pnpm workspace setup.
-   React + TypeScript + Vite application.
-   Express + TypeScript API.
-   FastAPI service skeleton.
-   MongoDB and Redis local development environment.
-   Environment configuration and health checks.
-   CI checks, linting, formatting, and test setup.
-   Basic documentation.

### Phase 1 --- Core platform MVP

-   Registration, login, and protected routes.
-   Workspace creation and switching.
-   Workflow listing and CRUD.
-   Visual canvas with node creation and edges.
-   Initial node types: Manual Trigger, Set/Transform Data, HTTP
    Request, and If/Else.
-   Node configuration panel.
-   Workflow graph validation.
-   Save and load workflow definitions.
-   Manual execution.
-   Basic worker and execution logs.
-   Execution history and node-level status view.

**MVP completion condition:** A user can create a workspace, build a
workflow with at least three supported node types, save it, run it, and
inspect its execution history.

### Phase 2 --- Reliable execution and integrations

-   Redis + BullMQ worker processing.
-   Webhook trigger.
-   Email integration.
-   Google Sheets integration.
-   Credential management and encryption.
-   Retry, timeout, cancellation, and idempotency controls.
-   Workflow versioning and publishing.
-   Realtime execution updates.
-   Performance metrics and operational logging.

### Phase 3 --- AI workflow assistant

-   FastAPI AI endpoints.
-   Natural-language workflow proposal.
-   Node recommendation.
-   Node configuration generation.
-   Structured output validation.
-   Human review and approval.
-   Execution failure explanation.
-   AI usage limits and telemetry.

### Phase 4 --- RAG and product maturity

-   Node/integration documentation ingestion.
-   Embeddings and Qdrant retrieval.
-   Grounded workflow generation.
-   Templates and reusable workflow patterns.
-   Scheduled triggers.
-   Improved analytics and performance dashboards.
-   Collaboration and expanded permissions.
-   Deployment hardening, backups, alerting, and security review.

Priorities may change based on user testing. Do not delay a usable core
workflow engine merely to build advanced AI features.

------------------------------------------------------------------------

## 13. Definition of Done

A feature is done when: - Its user story and acceptance criteria are
satisfied. - Frontend and backend validation are both implemented where
applicable. - Authorisation and workspace scoping are tested. - Loading,
empty, success, and error states are implemented. - Logs do not expose
secrets. - Relevant automated tests pass. - API documentation and
relevant technical docs are updated. - The feature has been tested in
the integrated local environment. - Any known limitation is documented.

------------------------------------------------------------------------

## 14. Open Product Decisions

These decisions should be confirmed before implementation reaches the
affected area:

  -----------------------------------------------------------------------
  Decision                            Recommended starting point
  ----------------------------------- -----------------------------------
  Authentication method               Email/password with secure
                                      sessions; add OAuth later if
                                      needed.

  LLM provider                        Select one provider for MVP and
                                      wrap it behind an adapter.

  RAG framework                       Choose either LlamaIndex or
                                      LangChain; do not adopt both
                                      initially.

  First integrations                  Webhook, HTTP Request, email, then
                                      Google Sheets.

  Execution model                     Sequential DAG execution first;
                                      controlled parallelism later.

  Workflow publishing                 Immutable workflow versions with
                                      explicit publish.

  Retry semantics                     Bounded retries for safe/idempotent
                                      operations only.

  Mobile application                  Defer until the desktop workflow
                                      editor and core product are
                                      validated.

  Billing and plans                   Defer until usage patterns and
                                      operating costs are understood.

  Multi-region deployment             Out of MVP scope.
  -----------------------------------------------------------------------

------------------------------------------------------------------------

## 15. Glossary

  -----------------------------------------------------------------------
  Term                                Meaning
  ----------------------------------- -----------------------------------
  Workflow                            A saved automation definition made
                                      of nodes and edges.

  Node                                A single trigger, action, data
                                      transformation, logic step, or AI
                                      operation.

  Edge                                A directed connection that
                                      describes data/control flow between
                                      nodes.

  Trigger                             An event or action that starts a
                                      workflow execution.

  Execution                           One run of a specific workflow
                                      version.

  Node execution                      One node's activity during an
                                      execution, including attempts and
                                      result.

  Worker                              A background process that consumes
                                      queued workflow jobs.

  Credential                          A securely stored authorisation
                                      secret used by an integration.

  Integration                         A connector that lets a workflow
                                      communicate with an external
                                      service.

  DAG                                 Directed acyclic graph; a directed
                                      graph with no cycles.

  Idempotency                         A property that makes repeating an
                                      operation safe from duplicate
                                      effects.

  RAG                                 Retrieval-Augmented Generation;
                                      grounding model responses in
                                      retrieved reference content.

  Node registry                       An allow-list mapping supported
                                      node types and versions to
                                      implementations.
  -----------------------------------------------------------------------

------------------------------------------------------------------------

## 16. Final Product Acceptance Checklist

-   [ ] User registration, login, logout, and protected routes work.
-   [ ] Workspace creation, switching, and access control work.
-   [ ] Dashboard shows workflow status and execution statistics.
-   [ ] User can create, edit, save, reopen, duplicate, and archive
    workflows.
-   [ ] Visual builder supports drag/drop nodes and edge connections.
-   [ ] Node configuration is schema-driven and validated.
-   [ ] Invalid graph connections and unsupported cycles are rejected.
-   [ ] Workflow versions are stable and executions reference a version.
-   [ ] Manual trigger starts a queued execution.
-   [ ] Worker executes registered nodes in dependency order.
-   [ ] Data is passed between nodes using a defined context.
-   [ ] Failures, retries, timeouts, and cancellation are handled
    safely.
-   [ ] Webhook, HTTP, email, and Google Sheets integrations work within
    supported scope.
-   [ ] Credentials are encrypted and never exposed to the browser or
    logs.
-   [ ] AI can propose a structured workflow and explain failures.
-   [ ] AI-generated definitions are validated and require user
    approval.
-   [ ] RAG retrieves approved node and integration documentation.
-   [ ] Execution history and node-level logs are available.
-   [ ] Realtime status updates are authenticated and workspace-scoped.
-   [ ] Security, integration, and end-to-end tests pass.
-   [ ] Deployment, backup, monitoring, and recovery instructions exist.

**End of document.**

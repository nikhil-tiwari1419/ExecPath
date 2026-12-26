# ExecPath --- Product Requirements Document (PRD)

**Document:** `PRD.md`\
**Product:** ExecPath\
**Version:** 1.0\
**Status:** Product baseline\
**Based on:** `requirement.md` v1.0\
**Date:** 26 December 2026

------------------------------------------------------------------------

## 1. Executive Summary

ExecPath is a visual workflow automation platform for developers and
small teams. It enables users to create, configure, execute, and monitor
repeatable automations through a node-based visual builder. Users may
also describe an automation in natural language and receive an
AI-generated workflow proposal that they can review, edit, validate, and
approve.

ExecPath addresses the friction of connecting multiple tools and
manually repeating operational tasks. Its core value is not simply
drawing workflow diagrams: it is reliably executing those workflows,
safely managing integrations and credentials, and making every execution
observable.

The initial product will focus on a dependable workflow-building and
execution experience. AI-assisted generation and retrieval-augmented
guidance will be introduced after the core workflow model and execution
engine are established.

## 2. Product Vision

Make workflow automation understandable, configurable, and reliable for
developers and small teams by combining a visual workflow editor, a safe
execution engine, practical integrations, and AI assistance.

## 3. Problem and Opportunity

### 3.1 Problem

Teams repeatedly perform multi-step processes across different
applications. For example:

1.  Receive a customer enquiry through a webhook.
2.  Validate the incoming data.
3.  Classify the enquiry.
4.  Store its details in a spreadsheet.
5.  Notify the relevant team.

These tasks may currently require manual work, separate scripts, or
custom integrations. Scripts are often difficult for non-specialists to
inspect, while disconnected tools make failures hard to diagnose.

### 3.2 Opportunity

ExecPath can bring these tasks into one product where users can: - See
the process as a visual graph. - Configure each operation through
structured node settings. - Reuse integrations and credentials. - Run
workflows through a controlled background engine. - Inspect execution
and node-level results. - Use AI to accelerate workflow creation and
troubleshooting.

## 4. Product Goals

1.  Make it possible to create a useful workflow without writing a
    custom backend script.
2.  Make workflow definitions understandable and reusable.
3.  Execute workflows through a predictable, validated engine.
4.  Make failures visible and diagnosable.
5.  Protect workspace data and third-party credentials.
6.  Reduce the time required to create common automations with AI
    assistance.
7.  Build a foundation that can support additional nodes, integrations,
    and teams.

## 5. Non-Goals

The initial product is not intended to: - Replicate every feature of
n8n, Zapier, or Make. - Execute arbitrary user-supplied code on the
platform. - Support every possible third-party service. - Guarantee
exactly-once external side effects. - Provide a public node marketplace
in the MVP. - Provide enterprise SSO, complex governance, or
multi-region deployment in the MVP. - Allow AI to publish or run a
workflow without user approval. - Build a mobile workflow editor before
validating the desktop experience.

## 6. Target Users and Personas

### 6.1 Primary persona --- Developer / technical builder

**Needs** - Connect APIs and services. - Build repeatable processes
without maintaining one-off scripts. - Inspect inputs, outputs, and
errors. - Control workflow behaviour and credentials.

**Success** - Can build, test, and debug an automation without manually
stitching together multiple services.

### 6.2 Secondary persona --- Small-team operator

**Needs** - Automate repetitive operational tasks. - Understand workflow
status without reading application logs. - Reuse approved workflows. -
Receive clear failure messages.

**Success** - Can operate an existing workflow and identify when help is
needed.

### 6.3 Workspace owner / administrator

**Needs** - Manage workspace membership and access. - Control
integrations and credentials. - Understand usage and execution health. -
Prevent unauthorised access to workspace resources.

**Success** - Can confidently manage the workspace and its automation
assets.

## 7. Product Principles

-   **Reliable before clever:** execution correctness comes before
    advanced AI.
-   **Visible by default:** users can inspect workflow state and
    execution history.
-   **Human approval for AI changes:** generated workflows are
    proposals, not automatic production changes.
-   **Secure by design:** credentials and workspace boundaries are
    enforced server-side.
-   **Composable:** nodes have explicit schemas and predictable
    contracts.
-   **Progressive complexity:** the MVP supports a small, useful node
    set before expanding.

## 8. Product Scope

### 8.1 Module A --- Dashboard and workspace

**User value:** A central place to manage workflows and understand
workspace activity.

**Requirements** - Register, sign in, sign out, and manage basic profile
details. - Create and switch between workspaces. - Provide workspace
ownership and member roles. - List, search, filter, sort, create,
duplicate, archive, and delete workflows subject to permissions. - Show
workflow lifecycle status: Draft, Active, Paused, Archived. - Show
dashboard statistics for workflows and executions. - Show recent
executions and commonly failing workflows. - Scope every resource to the
selected workspace.

**User stories** - As a new user, I want to create an account so that I
can use ExecPath. - As a workspace owner, I want to create a workspace
so that I can keep my team's workflows separate. - As a user, I want to
see workflow status and recent runs so that I can understand what is
happening. - As an administrator, I want to manage members and roles so
that access is controlled.

**Acceptance criteria** - An unauthenticated user cannot access
protected workspace pages or APIs. - A user sees only workspaces they
are authorised to access. - Dashboard statistics reflect the selected
workspace and time range. - Workflow actions are available only to
permitted roles.

### 8.2 Module B --- Visual workflow builder

**User value:** Create and edit automations visually.

**Requirements** - Provide a canvas with pan, zoom, fit-to-view, node
selection, and edge selection. - Add nodes from a searchable node
panel. - Drag, move, duplicate, configure, and delete nodes. - Connect
compatible node handles. - Provide undo/redo for common edits. - Display
validation errors on relevant nodes and connections. - Save and reopen
workflow definitions. - Warn about unsaved changes. - Support immutable
published workflow versions.

**Initial node families** - Trigger: Manual Trigger, Webhook Trigger. -
Action: HTTP Request, Send Email, Google Sheets action. - Data:
Set/Transform Data, Validate Data. - Logic: If/Else, Filter. - AI:
classification or structured extraction in a later phase.

**Acceptance criteria** - A user can create a graph containing supported
nodes and edges. - Invalid handles, missing required configuration, and
unsupported cycles are rejected. - A saved workflow reopens with its
graph restored. - A published execution references a stable workflow
version.

### 8.3 Module C --- Workflow execution engine

**User value:** Execute saved workflows predictably and safely.

**Requirements** - Start manual test runs and configured production
triggers. - Validate a workflow before execution. - Plan node order from
graph dependencies. - Execute eligible nodes using registered
implementations. - Pass structured data between nodes. - Record
execution and node-level statuses. - Handle timeouts, cancellation,
failures, and bounded retries. - Preserve the exact workflow version
used by each execution. - Execute jobs in background workers rather than
blocking API requests.

**Acceptance criteria** - A valid manual run creates an execution record
and is queued. - The worker executes nodes in dependency order. - A node
failure is reflected in both node and overall execution state. -
Execution history remains available after the worker finishes. -
Unregistered node types and arbitrary user code are never executed.

### 8.4 Module D --- AI workflow assistant

**User value:** Reduce the effort required to create and understand
workflows.

**Requirements** - Convert natural-language requests into structured
workflow proposals. - Recommend suitable supported nodes. - Generate
draft node configurations. - Ask clarifying questions when essential
details are missing. - Explain workflow and node failures using
authorised, redacted diagnostic context. - Ground recommendations in
approved node and integration documentation using RAG. - Validate model
output against authoritative schemas. - Require user review and approval
before saving, publishing, or running generated workflows.

**Acceptance criteria** - AI output conforms to the workflow schema or
is rejected with a useful validation report. - Unsupported nodes and
invented credentials are not accepted. - The user can edit the proposal
before saving it. - AI failure does not prevent non-AI workflows from
running.

### 8.5 Module E --- Integration management

**User value:** Connect workflows to external services without exposing
credentials.

**Initial integrations** - Inbound and outbound webhooks. - Generic HTTP
API request. - Email provider adapter. - Google Sheets.

**Requirements** - Show available integrations and connection state. -
Connect, test, rotate, revoke, and disconnect credentials where
supported. - Use OAuth for Google account connection. - Keep credentials
separate from workflow JSON. - Encrypt secrets at rest and redact them
from logs. - Apply timeouts, rate limits, response-size limits, and
destination security checks.

**Acceptance criteria** - A workflow can use an authorised integration
without receiving raw secrets in the browser. - Revoked or expired
credentials produce a clear, safe error. - HTTP destinations are checked
against SSRF protections.

### 8.6 Module F --- Execution monitoring

**User value:** Understand what happened during every workflow run.

**Requirements** - List and filter execution history. - Show status,
trigger type, workflow version, timestamps, duration, and summary. -
Display node-level status on the workflow graph. - Show safe
input/output summaries, attempt count, duration, and errors. - Support
eligible node retries and workflow reruns. - Display performance
measures such as node duration, queue wait, retry count, and failure
rate. - Push authenticated realtime status updates to the UI.

**Acceptance criteria** - A user can open an execution and identify the
failed node. - Sensitive values are redacted. - Retry creates an
auditable attempt or execution relationship. - UI state can recover from
a socket disconnect by reloading persisted execution state.

## 9. Core User Journeys

### Journey A --- Build and run a workflow manually

1.  User registers and creates a workspace.
2.  User creates a workflow.
3.  User adds a manual trigger and action/data/logic nodes.
4.  User configures nodes and connects them.
5.  ExecPath validates the graph.
6.  User saves and tests the workflow.
7.  API creates an execution and queues it.
8.  Worker executes the selected workflow version.
9.  UI displays node progress and final status.
10. User opens execution history and inspects results.

**Outcome:** A workflow can be created, saved, run, and diagnosed.

### Journey B --- Generate a workflow with AI

1.  User describes an automation in natural language.
2.  AI service retrieves relevant node documentation and templates.
3.  AI returns a structured workflow proposal and assumptions.
4.  Backend validates graph and node configuration.
5.  User reviews, edits, and approves the proposal.
6.  Workflow is saved as a draft.
7.  User connects credentials and tests it.
8.  User explicitly activates it.

**Outcome:** AI accelerates creation without bypassing user control.

### Journey C --- Webhook-triggered workflow

1.  User adds a webhook trigger and obtains an endpoint.
2.  User configures the external service.
3.  External service sends a request.
4.  API validates endpoint, signature/token, payload, and rate limits.
5.  API creates an execution and queues it.
6.  Worker processes the workflow.
7.  UI receives status updates.
8.  User reviews the result.

**Outcome:** External events can safely initiate workflows.

### Journey D --- Diagnose a failure

1.  User opens a failed execution.
2.  ExecPath highlights the failed node and safe error details.
3.  User requests an AI explanation.
4.  AI receives only authorised, redacted context.
5.  Assistant explains observed evidence and likely cause.
6.  User reviews a suggested correction.
7.  User applies the change and runs a new test or safe retry.

**Outcome:** The user can move from failure to a verified new execution.

## 10. Information Architecture

Primary navigation: - Dashboard - Workflows - Executions -
Integrations - Credentials (permission controlled) - Templates (later
phase) - Workspace settings - Profile/account

Workflow editor areas: - Node library - Canvas - Node configuration
panel - Workflow toolbar (save, validate, test, publish/activate) -
Execution/debug panel - AI assistant panel

## 11. Workflow and Execution Lifecycle

### Workflow lifecycle

-   Draft: being created or edited.
-   Active: eligible for configured production triggers.
-   Paused: saved but production triggers are not accepted.
-   Archived: retained but unavailable for normal execution.

### Execution lifecycle

-   Queued
-   Running
-   Succeeded
-   Failed
-   Cancelled
-   Timed out

The workflow lifecycle and execution lifecycle are separate. Editing a
workflow must not mutate the immutable version already used by an
execution.

## 12. MVP and Release Priorities

### Phase 0 --- Foundation

-   Monorepo and development environment.
-   Web application and API skeleton.
-   Database and Redis setup.
-   FastAPI service skeleton.
-   CI, linting, formatting, tests, and health checks.

### Phase 1 --- Core MVP (P0)

-   Authentication and protected routes.
-   Workspace creation and switching.
-   Workflow CRUD and listing.
-   Visual editor with nodes and edges.
-   Node configuration and graph validation.
-   Save/load workflow definitions.
-   Manual trigger.
-   Initial nodes: Manual Trigger, Set/Transform Data, HTTP Request,
    If/Else.
-   Background worker and basic execution engine.
-   Execution history and node-level logs.

**MVP exit criterion:** A user can create a workspace, build a workflow
with at least three supported node types, save it, execute it, and
inspect its execution history.

### Phase 2 --- Reliability and integrations (P1)

-   BullMQ worker reliability.
-   Webhook trigger.
-   Email and Google Sheets integrations.
-   Encrypted credential management.
-   Workflow versioning and publishing.
-   Timeouts, cancellation, safe retries, and idempotency controls.
-   Realtime updates.
-   Performance metrics.

### Phase 3 --- AI assistant (P1/P2)

-   Natural-language workflow proposals.
-   Node recommendations.
-   Configuration generation.
-   Structured output validation.
-   Human approval flow.
-   Failure explanation.
-   Usage and cost controls.

### Phase 4 --- RAG and maturity (P2)

-   Documentation ingestion and Qdrant retrieval.
-   Grounded generation.
-   Templates and scheduled triggers.
-   Collaboration and expanded permissions.
-   Advanced analytics, backups, alerting, and security hardening.

P0/P1/P2 are proposed priority labels and should be revisited after user
testing.

## 13. Product Success Metrics

Measure these metrics after instrumenting the product. Establish
baselines before setting hard targets.

  -----------------------------------------------------------------------
  Metric                  Definition              Why it matters
  ----------------------- ----------------------- -----------------------
  Workflow creation       Percentage of started   Measures builder
  completion              workflows that are      usability
                          saved                   

  First successful        Time from workspace     Measures time-to-value
  execution               creation to first       
                          successful run          

  Execution success rate  Successful executions / Measures reliability
                          completed executions    

  Workflow activation     Draft workflows that    Measures workflow
  rate                    become active           usefulness

  Failure recovery rate   Failed executions       Measures debuggability
                          followed by a           
                          successful corrected    
                          run                     

  Node failure            Failure frequency by    Identifies unreliable
  concentration           node type               integrations

  AI proposal acceptance  AI proposals saved      Measures assistant
                          after user review       usefulness

  AI correction rate      Proposals requiring     Measures generation
                          substantial user        quality
                          correction              

  Integration connection  Successful connections  Measures integration
  success                 / attempted connections usability

  Weekly active           Workspaces with         Measures ongoing value
  workspaces              meaningful activity in  
                          a week                  
  -----------------------------------------------------------------------

Do not optimise AI acceptance at the expense of safety or correctness.

## 14. UX and Accessibility Requirements

-   Provide loading, empty, error, and success states.
-   Use clear language for statuses and errors.
-   Do not communicate state by colour alone.
-   Provide visible keyboard focus and accessible labels.
-   Support keyboard access for essential editor actions where
    practical.
-   Confirm destructive actions and externally consequential retries.
-   Warn before leaving an editor with unsaved changes.
-   Make workspace and execution context visible to avoid accidental
    actions in the wrong workspace.

## 15. Product Risks and Mitigations

  -----------------------------------------------------------------------
  Risk                    Impact                  Mitigation
  ----------------------- ----------------------- -----------------------
  Building too many       Delayed MVP             Limit initial node
  integrations before the                         catalogue
  engine is stable                                

  Complex visual editor   Delayed usability       Start with a small node
  scope                                           set and DAG

  Duplicate queue         Repeated effects        Idempotent job
  delivery                                        processing and
                                                  execution state checks

  External API            Failed workflows        Timeouts, bounded
  instability                                     retries, clear
                                                  diagnostics

  Credential leakage      Severe security         Encryption, redaction,
                          incident                scoped access, tests

  AI hallucination        Invalid workflows       RAG grounding, strict
                                                  schema validation,
                                                  human approval

  Uncontrolled workflow   Resource exhaustion     Reject cycles in MVP
  loops                                           and enforce limits

  Scope expansion         Incomplete product      Phase gates and MVP
                                                  exit criterion
  -----------------------------------------------------------------------

## 16. Assumptions and Open Decisions

  -----------------------------------------------------------------------
  Topic                               Current assumption / decision
                                      needed
  ----------------------------------- -----------------------------------
  Initial audience                    Developers and small teams

  Initial client                      Desktop-first responsive web
                                      application

  Authentication                      Email/password and secure sessions
                                      initially

  LLM provider                        Select one provider behind an
                                      adapter

  RAG framework                       Choose either LlamaIndex or
                                      LangChain, not both initially

  Execution model                     Sequential DAG execution first

  First integrations                  Webhook, HTTP, email, Google Sheets

  Mobile app                          Deferred until core product
                                      validation

  Billing                             Out of initial scope

  Enterprise SSO                      Out of initial scope
  -----------------------------------------------------------------------

## 17. Release Readiness Checklist

-   [ ] A user can register, sign in, and create a workspace.
-   [ ] Workspace data is isolated by backend authorisation.
-   [ ] A user can create, edit, save, and reopen a workflow.
-   [ ] The visual builder validates nodes and edges.
-   [ ] A manual run is queued and executed by a worker.
-   [ ] Data flows between supported nodes.
-   [ ] Execution history and node logs are visible.
-   [ ] Failures are reported without exposing secrets.
-   [ ] Safe retry and rerun behaviour is documented.
-   [ ] Integrations use securely stored credentials.
-   [ ] AI-generated workflows are schema-validated and user-approved.
-   [ ] Core security and end-to-end tests pass.
-   [ ] Deployment and recovery procedures are documented.

**End of PRD.**

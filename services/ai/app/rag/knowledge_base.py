"""Approved ExecPath node, integration, and troubleshooting knowledge base for RAG grounding."""

from __future__ import annotations

import math
import re
from dataclasses import dataclass


@dataclass(frozen=True)
class KnowledgeChunk:
    chunk_id: str
    source: str
    node_type: str | None
    category: str
    title: str
    content: str


APPROVED_CHUNKS: list[KnowledgeChunk] = [
    KnowledgeChunk(
        chunk_id="doc-manual-trigger",
        source="docs://nodes/manual_trigger",
        node_type="manual_trigger",
        category="trigger",
        title="Manual Trigger Node",
        content="Starts a workflow manually with a custom JSON test payload. Downstream nodes access payload fields via {{trigger.fieldName}}. Use for testing and ad-hoc runs.",
    ),
    KnowledgeChunk(
        chunk_id="doc-webhook-trigger",
        source="docs://nodes/webhook_trigger",
        node_type="webhook_trigger",
        category="trigger",
        title="Webhook Trigger Node",
        content="Starts a workflow when an external service sends an authenticated HTTP POST request to the generated endpoint. Supports constant-time secret verification and rate limits.",
    ),
    KnowledgeChunk(
        chunk_id="doc-set-data",
        source="docs://nodes/set_data",
        node_type="set_data",
        category="data",
        title="Set / Transform Data Node",
        content="Maps, renames, or enriches JSON fields using deterministic {{trigger.*}} and {{nodes.id.*}} templates. Never executes arbitrary JavaScript.",
    ),
    KnowledgeChunk(
        chunk_id="doc-validate-data",
        source="docs://nodes/validate_data",
        node_type="validate_data",
        category="data",
        title="Validate Data Node",
        content="Checks required fields, email format, URL format, numbers, strings, min/max length, and regex rules. Set failOnError=false to route invalid records down an If/Else false branch.",
    ),
    KnowledgeChunk(
        chunk_id="doc-if-else",
        source="docs://nodes/if_else",
        node_type="if_else",
        category="logic",
        title="If / Else Logic Node",
        content="Evaluates AND/OR conditions and emits either the 'true' or 'false' sourceHandle. Downstream edges connected to the unselected branch are skipped cleanly.",
    ),
    KnowledgeChunk(
        chunk_id="doc-filter",
        source="docs://nodes/filter",
        node_type="filter",
        category="logic",
        title="Filter Node",
        content="Stops downstream execution cleanly on this path when the configured field condition does not match.",
    ),
    KnowledgeChunk(
        chunk_id="doc-http-request",
        source="docs://nodes/http_request",
        node_type="http_request",
        category="action",
        title="HTTP Request Node",
        content="Calls REST APIs with GET/POST/PUT/PATCH/DELETE, headers, JSON body, saved credentials, and bounded retries. Enforces SSRF protection blocking localhost, private RFC1918 IPs, and cloud metadata endpoints.",
    ),
    KnowledgeChunk(
        chunk_id="doc-send-email",
        source="docs://nodes/send_email",
        node_type="send_email",
        category="action",
        title="Send Email Node",
        content="Sends notification emails with templated subject and body using saved SMTP credentials or preview outbox mode. Non-idempotent: automatic retries are disabled.",
    ),
    KnowledgeChunk(
        chunk_id="doc-google-sheets",
        source="docs://nodes/google_sheets",
        node_type="google_sheets",
        category="action",
        title="Google Sheets Node",
        content="Appends, reads, or updates rows in a Google Spreadsheet using workspace OAuth credentials. Tokens remain encrypted and never appear in workflow JSON.",
    ),
    KnowledgeChunk(
        chunk_id="doc-ai-classify",
        source="docs://nodes/ai_classify",
        node_type="ai_classify",
        category="ai",
        title="AI Classify Node",
        content="Classifies incoming text messages (like customer enquiries or support tickets) into configured labels with confidence and reasoning.",
    ),
    KnowledgeChunk(
        chunk_id="doc-ai-extract",
        source="docs://nodes/ai_extract",
        node_type="ai_extract",
        category="ai",
        title="AI Extract Fields Node",
        content="Extracts structured JSON fields (name, email, intent, urgency, company) from unstructured free-form text.",
    ),
    KnowledgeChunk(
        chunk_id="doc-ai-summarize",
        source="docs://nodes/ai_summarize",
        node_type="ai_summarize",
        category="ai",
        title="AI Summarize Node",
        content="Produces a concise summary of long messages, notes, or API responses in a bounded number of sentences.",
    ),
    KnowledgeChunk(
        chunk_id="doc-troubleshoot-ssrf",
        source="docs://troubleshooting/ssrf",
        node_type="http_request",
        category="troubleshooting",
        title="SSRF Blocked Error Troubleshooting",
        content="SSRF_BLOCKED occurs when an HTTP Request node targets localhost, 127.0.0.1, private LAN ranges (10.x, 192.168.x, 172.16-31.x), or cloud metadata 169.254.169.254. Use a public HTTPS endpoint instead.",
    ),
]


def _tokenize(text: str) -> list[str]:
    return [t for t in re.findall(r"[a-z0-9_]+", text.lower()) if len(t) > 1]


def retrieve_relevant_chunks(query: str, limit: int = 5) -> list[dict]:
    """Deterministic TF-IDF/overlap retrieval over approved node documentation chunks."""
    q_tokens = set(_tokenize(query))
    if not q_tokens:
        return []

    scored: list[tuple[float, KnowledgeChunk]] = []
    for chunk in APPROVED_CHUNKS:
        doc_tokens = _tokenize(f"{chunk.title} {chunk.node_type or ''} {chunk.category} {chunk.content}")
        if not doc_tokens:
            continue
        doc_set = set(doc_tokens)
        overlap = q_tokens & doc_set
        if not overlap:
            continue
        score = sum(1.0 + (0.6 if tok in (chunk.node_type or "") else 0.0) for tok in overlap)
        score /= math.log(len(doc_tokens) + 2)
        scored.append((round(score, 4), chunk))

    scored.sort(key=lambda item: item[0], reverse=True)
    return [
        {
            "source": chunk.source,
            "title": chunk.title,
            "nodeType": chunk.node_type,
            "category": chunk.category,
            "snippet": chunk.content,
            "score": score,
        }
        for score, chunk in scored[:limit]
    ]

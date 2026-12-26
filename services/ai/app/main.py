"""ExecPath Internal FastAPI AI & RAG Service."""

from __future__ import annotations

import hmac
import os
import re
import time
from typing import Any

from fastapi import Depends, FastAPI, Header, HTTPException, status
from pydantic import BaseModel, Field

from app.rag.knowledge_base import retrieve_relevant_chunks

app = FastAPI(
    title="ExecPath AI Service",
    version="1.0.0",
    description="Internal AI workflow generation, RAG retrieval, failure explanation, and AI node execution service.",
)

INTERNAL_TOKEN = os.getenv("INTERNAL_AI_TOKEN", "")


def verify_internal_token(x_internal_service_token: str | None = Header(default=None)) -> None:
    if not INTERNAL_TOKEN:
        return
    if not x_internal_service_token or not hmac.compare_digest(x_internal_service_token, INTERNAL_TOKEN):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid internal service token")


class GenerateWorkflowRequest(BaseModel):
    prompt: str = Field(..., min_length=5, max_length=2000)
    currentWorkflow: dict[str, Any] | None = None
    nodeCatalog: list[dict[str, Any]] = Field(default_factory=list)


class RecommendNodesRequest(BaseModel):
    prompt: str = Field(..., min_length=3, max_length=1000)
    currentNodeTypes: list[str] = Field(default_factory=list)
    nodeCatalog: list[dict[str, Any]] = Field(default_factory=list)


class ExplainExecutionRequest(BaseModel):
    executionId: str
    status: str
    error: dict[str, Any] | None = None
    nodeExecutions: list[dict[str, Any]] = Field(default_factory=list)


class ClassifyRequest(BaseModel):
    text: str = Field(..., max_length=8000)
    categories: list[str] = Field(..., min_length=1, max_length=30)


class ExtractRequest(BaseModel):
    text: str = Field(..., max_length=8000)
    fields: list[str] = Field(..., min_length=1, max_length=30)


class SummarizeRequest(BaseModel):
    text: str = Field(..., max_length=12000)
    maxSentences: int = Field(default=2, ge=1, le=10)


@app.get("/health")
def health() -> dict[str, Any]:
    return {
        "status": "ok",
        "service": "execpath-ai",
        "qdrantConfigured": bool(os.getenv("QDRANT_URL")),
        "llmConfigured": bool(os.getenv("OPENAI_API_KEY") or os.getenv("GEMINI_API_KEY")),
    }


@app.post("/internal/v1/workflows/generate", dependencies=[Depends(verify_internal_token)])
def generate_workflow(req: GenerateWorkflowRequest) -> dict[str, Any]:
    started = time.perf_counter()
    sources = retrieve_relevant_chunks(req.prompt, limit=6)
    lower = req.prompt.lower()

    nodes: list[dict[str, Any]] = []
    edges: list[dict[str, Any]] = []
    assumptions: list[str] = []
    questions: list[str] = []
    x = 80

    def add_node(node_id: str, node_type: str, cfg: dict[str, Any], y: int = 180) -> str:
        nonlocal x
        nodes.append({"id": node_id, "type": node_type, "version": 1, "position": {"x": x, "y": y}, "config": cfg})
        x += 270
        return node_id

    is_webhook = bool(re.search(r"webhook|incoming|form submit|enquiry arrives|http event", lower))
    last_id = add_node(
        "trigger_1",
        "webhook_trigger" if is_webhook else "manual_trigger",
        (
            {"label": "Webhook Trigger", "requireSignature": True, "allowedMethod": "POST"}
            if is_webhook
            else {
                "label": "Manual Trigger",
                "samplePayload": '{\n  "name": "Ada Lovelace",\n  "email": "ada@example.com",\n  "message": "Need help setting up enterprise billing."\n}',
            }
        ),
    )
    assumptions.append(
        "Selected Webhook Trigger with verification enabled." if is_webhook else "Selected Manual Trigger for immediate test execution."
    )

    if re.search(r"validat|check email|verify|schema|required", lower):
        nid = add_node(
            "validate_1",
            "validate_data",
            {
                "label": "Validate Email & Payload",
                "failOnError": False,
                "rules": [{"field": "trigger.email", "rule": "email", "message": "Valid email required"}],
            },
        )
        edges.append({"id": f"e_{last_id}_{nid}", "source": last_id, "target": nid, "sourceHandle": "out", "targetHandle": "in"})
        last_id = nid

    if re.search(r"classif|categoriz|intent|sentiment|triage|route", lower):
        nid = add_node(
            "ai_classify_1",
            "ai_classify",
            {"label": "Classify Message", "text": "{{trigger.message}}", "categories": "sales, support, billing, general"},
        )
        edges.append({"id": f"e_{last_id}_{nid}", "source": last_id, "target": nid, "sourceHandle": "out", "targetHandle": "in"})
        last_id = nid
    elif re.search(r"extract|parse|pull out", lower):
        nid = add_node(
            "ai_extract_1",
            "ai_extract",
            {"label": "Extract Fields", "text": "{{trigger.message}}", "fields": "name, email, intent, urgency"},
        )
        edges.append({"id": f"e_{last_id}_{nid}", "source": last_id, "target": nid, "sourceHandle": "out", "targetHandle": "in"})
        last_id = nid
    elif re.search(r"summar", lower):
        nid = add_node(
            "ai_sum_1",
            "ai_summarize",
            {"label": "Summarize Content", "text": "{{trigger.message}}", "maxSentences": 2},
        )
        edges.append({"id": f"e_{last_id}_{nid}", "source": last_id, "target": nid, "sourceHandle": "out", "targetHandle": "in"})
        last_id = nid

    if re.search(r"transform|map|format|enrich", lower) or len(nodes) == 1:
        nid = add_node(
            "set_1",
            "set_data",
            {
                "label": "Normalize Data",
                "keepExisting": True,
                "mappings": [{"key": "email", "value": "{{trigger.email}}"}],
            },
        )
        edges.append({"id": f"e_{last_id}_{nid}", "source": last_id, "target": nid, "sourceHandle": "out", "targetHandle": "in"})
        last_id = nid

    branch_id: str | None = None
    if re.search(r"\bif\b|else|branch|condition|when valid", lower):
        has_val = any(n["type"] == "validate_data" for n in nodes)
        branch_id = add_node(
            "if_1",
            "if_else",
            {
                "label": "Check Condition",
                "combinator": "AND",
                "conditions": [
                    {
                        "field": "nodes.validate_1.isValid" if has_val else "trigger.email",
                        "operator": "is_true" if has_val else "is_not_empty",
                        "value": "",
                    }
                ],
            },
        )
        edges.append({"id": f"e_{last_id}_{branch_id}", "source": last_id, "target": branch_id, "sourceHandle": "out", "targetHandle": "in"})
        last_id = branch_id

    if re.search(r"sheet|spreadsheet|crm|log row", lower):
        nid = add_node(
            "sheets_1",
            "google_sheets",
            {
                "label": "Append Row to Sheets",
                "operation": "append_row",
                "spreadsheetId": "REPLACE_WITH_SPREADSHEET_ID",
                "sheetName": "Leads",
                "columns": [
                    {"key": "Email", "value": "{{trigger.email}}"},
                    {"key": "Message", "value": "{{trigger.message}}"},
                ],
                "credentialId": "",
            },
            y=100 if branch_id else 180,
        )
        edges.append({
            "id": f"e_{last_id}_{nid}",
            "source": last_id,
            "target": nid,
            "sourceHandle": "true" if branch_id and last_id == branch_id else "out",
            "targetHandle": "in",
        })
        last_id = nid
        questions.append("Provide your Google Spreadsheet ID and target worksheet name.")

    if re.search(r"http|api|slack|discord|webhook out|sync", lower):
        nid = add_node(
            "http_1",
            "http_request",
            {
                "label": "Call External API",
                "method": "POST",
                "url": "https://httpbin.org/post",
                "headers": [],
                "body": '{"email": "{{trigger.email}}", "message": "{{trigger.message}}"}',
                "retries": 1,
                "timeoutMs": 10000,
            },
        )
        edges.append({
            "id": f"e_{last_id}_{nid}",
            "source": last_id,
            "target": nid,
            "sourceHandle": "true" if branch_id and last_id == branch_id else "out",
            "targetHandle": "in",
        })
        last_id = nid
        questions.append("Confirm the HTTPS endpoint URL for the HTTP Request node.")

    if re.search(r"email|notify|mail|support team|alert", lower):
        nid = add_node(
            "email_1",
            "send_email",
            {
                "label": "Notify Support Team",
                "to": "support@example.com",
                "subject": "New Enquiry from {{trigger.name}}",
                "body": "Email: {{trigger.email}}\nMessage: {{trigger.message}}",
                "credentialId": "",
            },
        )
        edges.append({
            "id": f"e_{last_id}_{nid}",
            "source": last_id,
            "target": nid,
            "sourceHandle": "true" if branch_id and last_id == branch_id else "out",
            "targetHandle": "in",
        })
        questions.append("Confirm the recipient email address for notifications.")

    latency_ms = round((time.perf_counter() - started) * 1000, 2)
    title = req.prompt.strip()[:56]
    return {
        "name": title[0].upper() + title[1:] if title else "AI Workflow Proposal",
        "description": f"RAG-grounded proposal generated from: {req.prompt.strip()[:180]}",
        "definition": {"schemaVersion": 1, "nodes": nodes, "edges": edges},
        "assumptions": assumptions,
        "warnings": [
            "No credentials were auto-attached; review and configure integrations before activating."
        ],
        "questions": questions,
        "sources": [{"source": s["source"], "title": s["title"]} for s in sources],
        "provider": "fastapi-rag-planner",
        "model": "grounded-v1",
        "latencyMs": latency_ms,
    }


@app.post("/internal/v1/nodes/recommend", dependencies=[Depends(verify_internal_token)])
def recommend_nodes(req: RecommendNodesRequest) -> dict[str, Any]:
    hits = retrieve_relevant_chunks(req.prompt, limit=5)
    recs = []
    seen: set[str] = set()
    for h in hits:
        nt = h.get("nodeType")
        if not nt or nt in seen:
            continue
        seen.add(nt)
        recs.append({
            "type": nt,
            "displayName": h["title"],
            "category": h["category"],
            "reason": h["snippet"],
            "required": nt not in req.currentNodeTypes,
        })
    return {"recommendations": recs, "provider": "fastapi-rag-planner"}


@app.post("/internal/v1/executions/explain", dependencies=[Depends(verify_internal_token)])
def explain_execution(req: ExplainExecutionRequest) -> dict[str, Any]:
    failed = next((n for n in req.nodeExecutions if n.get("status") in {"failed", "timed_out"}), None)
    err = (failed or {}).get("error") or req.error or {}
    code = str(err.get("code") or "ERROR")
    msg = str(err.get("message") or "Unknown execution error.")

    docs = retrieve_relevant_chunks(f"{code} {msg} {(failed or {}).get('nodeType', '')}", limit=2)
    facts = []
    if failed:
        facts.append(f"Node '{failed.get('nodeLabel') or failed.get('nodeId')}' ({failed.get('nodeType')}) ended with status '{failed.get('status')}' on attempt {failed.get('attempt')}.")
    facts.append(f"Error code: {code}.")
    facts.append(f"Message: {msg}")

    suggestions = [
        "Inspect the failed node configuration and upstream input payload.",
        "Run a fresh Test Run after applying your fix to confirm resolution.",
    ]
    if code == "SSRF_BLOCKED":
        suggestions.insert(0, "Replace localhost/private/metadata IP destinations with a public HTTPS API URL.")
    elif code == "DATA_VALIDATION_FAILED":
        suggestions.insert(0, "Ensure the trigger payload matches the Validate Data node rules or disable failOnError.")

    return {
        "summary": f"Execution failed at '{(failed or {}).get('nodeLabel') or 'workflow'}' ({code}).",
        "failedNodeId": (failed or {}).get("nodeId") or err.get("nodeId"),
        "facts": facts,
        "hypothesis": docs[0]["snippet"] if docs else "Review configuration and upstream inputs for the failed node.",
        "suggestions": suggestions,
        "sources": [{"source": d["source"], "title": d["title"]} for d in docs],
        "provider": "fastapi-rag-diagnostics",
        "note": "Suggested fixes must be verified with a new execution.",
    }


@app.post("/internal/v1/ai/classify", dependencies=[Depends(verify_internal_token)])
def classify_text(req: ClassifyRequest) -> dict[str, Any]:
    started = time.perf_counter()
    lower = req.text.lower()
    hints = {
        "billing": ["invoice", "charge", "refund", "payment", "bill", "price", "subscription"],
        "support": ["help", "error", "issue", "bug", "broken", "fail", "crash", "problem"],
        "sales": ["buy", "demo", "enterprise", "quote", "pricing", "interested", "trial", "lead"],
        "spam": ["winner", "lottery", "crypto", "free money", "click here"],
    }
    best = req.categories[0]
    best_score = 0
    for cat in req.categories:
        k = cat.lower().strip()
        s = 2 if k in lower else 0
        s += sum(1 for kw in hints.get(k, []) if kw in lower)
        if s > best_score:
            best_score = s
            best = cat
    return {
        "category": best,
        "confidence": min(0.95, 0.65 + best_score * 0.1 if best_score > 0 else 0.45),
        "reasoning": f"Classified as '{best}' using FastAPI AI classification pipeline.",
        "provider": "fastapi-ai",
        "latencyMs": round((time.perf_counter() - started) * 1000, 2),
    }


@app.post("/internal/v1/ai/extract", dependencies=[Depends(verify_internal_token)])
def extract_fields(req: ExtractRequest) -> dict[str, Any]:
    started = time.perf_counter()
    extracted: dict[str, Any] = {}
    for field in req.fields:
        k = field.strip()
        if not k:
            continue
        low = k.lower()
        if "email" in low:
            m = re.search(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}", req.text)
            extracted[k] = m.group(0) if m else None
        elif "urgency" in low or "priority" in low:
            extracted[k] = "high" if re.search(r"urgent|asap|critical|immediately", req.text, re.I) else "normal"
        elif "phone" in low:
            m = re.search(r"\+?[\d\s()-]{8,16}", req.text)
            extracted[k] = m.group(0).strip() if m else None
        else:
            m = re.search(rf"{re.escape(k)}\s*[:=-]\s*([^\n,;]+)", req.text, re.I)
            extracted[k] = m.group(1).strip() if m else None
    return {
        "extracted": extracted,
        "provider": "fastapi-ai",
        "latencyMs": round((time.perf_counter() - started) * 1000, 2),
    }


@app.post("/internal/v1/ai/summarize", dependencies=[Depends(verify_internal_token)])
def summarize_text(req: SummarizeRequest) -> dict[str, Any]:
    started = time.perf_counter()
    cleaned = re.sub(r"\s+", " ", req.text).strip()
    sentences = [s for s in re.split(r"(?<=[.!?])\s+", cleaned) if s]
    summary = " ".join(sentences[: req.maxSentences]) if sentences else cleaned[:240]
    return {
        "summary": summary,
        "sentenceCount": min(len(sentences), req.maxSentences),
        "provider": "fastapi-ai",
        "latencyMs": round((time.perf_counter() - started) * 1000, 2),
    }

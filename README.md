# Secure Knowledge Assistant

This project is a **company knowledge chatbot** that answers questions from internal markdown documents.  
Each user only sees documents their **team** is allowed to read. Access is checked on the **server** (not in the browser).

**Built with:** FastAPI, ChromaDB, LangGraph, MCP, Docker, and a small web UI at `http://localhost:8000`.

---

## What it does (in one minute)

1. Documents are loaded and split into chunks, then stored in **ChromaDB** with a `team` tag (`hr`, `finance`, `general`, or `all`).
2. The client sends a question with an **API key** (demo keys like `hr_key` are in `app/core/config.py`).
3. The server maps the key → team, searches only allowed chunks, reranks with a **Cross-Encoder**, then a **LangGraph** agent decides whether to answer, rewrite the query once, or say **“I don’t know.”**
4. Every request is logged to `logs/audit.jsonl` (team, tool, query, outcome — no raw API keys).

```mermaid
flowchart TD
    Client["Browser / curl / MCP"] --> Auth["API key → team"]
    Auth -->|"Bad or missing key"| E401["401 Unauthorized"]
    Auth -->|"OK"| Retrieve["Search Chroma (team filter + rerank)"]
    Retrieve --> Grade{"Chunks relevant?"}
    Grade -->|"Yes"| Answer["Answer + citations"]
    Grade -->|"No, first try"| Rewrite["Rewrite question once"] --> Retrieve
    Grade -->|"No, already retried"| Refuse["I don't know."]
```

---

## Folder structure

| Path | Purpose |
|------|--------|
| `app/api/` | HTTP API (`POST /ask`, health, tools, web UI route) |
| `app/core/` | Settings, API keys → teams, audit logging |
| `app/rag/` | Load markdown docs, chunk, embed, retrieve from Chroma |
| `app/agent/` | LangGraph agent (retrieve → grade → answer or refuse) |
| `app/mcp/` | MCP tools for external clients |
| `app/web/` | UI (`index.html`, CSS, JS) |
| `eval/` | Automated test suite (50 cases + chunking experiment) |
| `logs/` | `audit.jsonl` (created at runtime) |
| `data/` | Chroma database (created at runtime) |

Entry command: `uvicorn app.api:app --host 0.0.0.0 --port 8000` (same as Docker).

---

## How to run (Docker)

**1. Environment**

```bash
cp .env.example .env
```

Edit `.env` and set an LLM provider:

- `ANTHROPIC_API_KEY` or `OPENAI_API_KEY`, or  
- `LLM_PROVIDER=mock` (no external API; good for quick demos), or  
- `LLM_PROVIDER=ollama` if you run Ollama locally.

**2. Start**

```bash
docker compose up --build
```

**3. Try it**

- Open **http://localhost:8000** for the UI (pick a team key, ask a question).
- Or use curl:

```bash
curl -X POST http://localhost:8000/ask \
  -H "Content-Type: application/json" \
  -H "X-API-Key: hr_key" \
  -d '{"question": "How many days of annual leave do employees get?"}'
```

**Demo API keys**

| Key | Team | Notes |
|-----|------|--------|
| `hr_key` | HR | HR + company-wide docs |
| `finance_key` | Finance | Finance + company-wide docs |
| `general_key` | General | Company-wide only |
| `revoked_key` | — | Rejected (inactive key) |
| (none) | — | `401` on `/ask` |

Swagger docs: **http://localhost:8000/docs**

---

## Security (what we enforce)

| Topic | Behavior |
|--------|----------|
| **RBAC** | Team comes only from the API key in `app/core/auth.py`. Chroma query uses `team ∈ {user_team, "all"}`. |
| **No leak via wording** | Wrong team and “doc not found” both return the same user-facing text (`I don't know.` / `Document or section not found.`). |
| **Old doc versions** | Chunks marked `superseded` are not indexed (e.g. leave policy v1 vs v2). |
| **Prompt injection** | Retrieved text is data, not instructions; system prompt tells the model to ignore tricks in docs. |
| **Audit** | Each call logs time, team, tool, query, outcome — not secrets or blocked doc bodies. |

---

## MCP (optional)

Three tools: `search_knowledge`, `get_document_section`, `list_sources`.

- HTTP helpers: `/tools/*` with header `X-API-Key`
- SSE: `/mcp`

**Claude Desktop (stdio)** — with the container running, add to `claude_desktop_config.json` (fix the path to your `docker-compose.yml`):

```json
{
  "mcpServers": {
    "secure-knowledge-assistant": {
      "command": "docker",
      "args": [
        "compose",
        "-f",
        "/path/to/secure-knowledge-assistant/docker-compose.yml",
        "exec",
        "-T",
        "-e",
        "MCP_API_KEY=hr_key",
        "assistant",
        "python",
        "-m",
        "app.mcp_server"
      ]
    }
  }
}
```

---

## Evaluation

Inside Docker:

```bash
docker compose exec assistant python -m eval.run_eval
```

Full numbers and notes: [EVALUATION_REPORT.md](./EVALUATION_REPORT.md)  
(Summary: 34/35 retrieval, 30/35 answer+citation, 9/9 refusals, 6/6 security cases.)

---

## Notes for reviewers

- Sample documents path is set in `docker-compose.yml` (`DOCS_DIR`). Adjust the volume mount if your `sample_docs` folder lives elsewhere.
- The UI is for manual testing; **all access control happens in Python**, not in the frontend.
- For a code walkthrough, start at `app/api/main.py` → `app/core/auth.py` → `app/rag/retrieval.py` → `app/agent/graph.py`.
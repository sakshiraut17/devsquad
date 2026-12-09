# DevSquad — ECC Project Guide (`CLAUDE.md`)

> Configured using **Everything Claude Code (ECC)** (`https://github.com/affaan-m/ECC`) engineering standards.

## Architecture Overview

DevSquad is an AI multi-agent software engineering platform powered by a 7-stage LangGraph pipeline:

`Context Ranker → Planner → Coder → Security Guardian → Tester → Reviewer → Human Approval Gate`

### Key Directories

- **`backend/app/api/routes/`**: FastAPI REST & SSE endpoints (`auth.py`, `github.py`, `health.py`, `issues.py`, `overview.py`, `repositories.py`, `runs.py`).
- **`backend/app/orchestration/`**: LangGraph state machine (`graph.py`, `nodes.py`, `routing.py`, `checkpointer.py`, `service.py`).
- **`backend/app/services/agents/`**: Autonomous agents (`planner.py`, `coder.py`, `tester.py`, `reviewer.py`, `repair.py`, `diff_utils.py`, `evidence_verifier.py`).
- **`backend/app/services/security_guardian/`**: Mandatory fail-closed security scanners (`secret_scanner.py`, `source_scanner.py`, `dependency_scanner.py`, `regression_scanner.py`, `policy_engine.py`).
- **`backend/app/services/ecc_playbook.py`**: Runtime ECC engineering, security, and code-review playbooks injected into DevSquad agents.
- **`backend/app/services/quick_solver.py`**: Instant GitHub repository/issue analyzer powered by Groq/Gemini/OpenAI + ECC standards.
- **`frontend/app/`**: Next.js 14 App Router pages (Command Center `/`, Repositories, Issues, Agent Runs, Patch Laboratory, Activity Stream, System Diagnostics, Settings).

## Development Commands

```powershell
# Backend tests (226+ tests)
.venv\Scripts\pytest backend/tests -v

# Frontend tests & lint
cd frontend; npm test; npm run lint

# Run locally (two terminals)
.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --app-dir backend --reload
cd frontend; npm run dev

# Run via Docker
docker compose up -d --build
```

## ECC Engineering Rules (Mandatory)

1. **Immutability & Purity**: Prefer returning new objects over in-place mutation.
2. **KISS / DRY / YAGNI**: Keep fixes surgical and minimal; avoid speculative abstractions.
3. **Boundary Validation & Error Handling**: Validate all external inputs with Pydantic V2 schemas; never silently swallow errors.
4. **Security-First (Fail Closed)**: Never hardcode secrets, use parameterized SQLAlchemy queries, validate relative paths (`is_safe_relative_path`), and enforce AI Security Guardian gates before approval.
5. **TDD & Verification**: Follow Red → Green → Refactor with AAA test structure and verify all unit/integration tests pass before committing.

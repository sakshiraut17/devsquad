"""ECC (Everything Claude Code) Engineering Playbooks for DevSquad Agents.

Integrates core engineering, security, testing, and code-review standards from
https://github.com/affaan-m/ECC directly into DevSquad's autonomous agents.
"""

from typing import Dict

ECC_SOURCE_REPO = "https://github.com/affaan-m/ECC"

ECC_CODING_STANDARDS = """[ECC Coding & Architecture Standards]
- Immutability: Prefer creating new objects/copies over mutating state in place.
- KISS & YAGNI: Choose the simplest, minimal fix that solves the root cause; avoid speculative abstractions.
- DRY: Reuse existing project utilities rather than duplicating logic.
- Error Handling: Handle errors explicitly at boundaries; never silently swallow exceptions.
- Input Validation: Validate all external/untrusted inputs at system boundaries.
- Structure: Keep functions small, focused (<50 lines), and shallowly nested using early returns."""

ECC_SECURITY_STANDARDS = """[ECC Mandatory Security Checklist]
- Secrets: Never hardcode API keys, tokens, or passwords; rely on environment variables or secret managers.
- Injection Safety: Use parameterized queries (SQLAlchemy) and avoid unsafe shell/eval calls.
- Path & Web Safety: Reject '..' path traversal, sanitize HTML/XSS vectors, and verify authz/authn boundaries.
- Fail Closed: Block changes that introduce HIGH/CRITICAL security findings or leak sensitive error details."""

ECC_TESTING_STANDARDS = """[ECC Testing & Verification Standards]
- AAA Pattern: Structure tests as Arrange, Act, Assert with descriptive behavior-based names.
- Regression Coverage: Every bug fix must include or specify a regression test covering the failing edge case.
- Isolation: Keep tests deterministic and independent of external mutable state."""

ECC_PLAYBOOKS: Dict[str, str] = {
    "planner": (
        f"ECC Engineering Guidelines ({ECC_SOURCE_REPO}):\n"
        f"{ECC_CODING_STANDARDS}\n"
        f"{ECC_TESTING_STANDARDS}"
    ),
    "coder": (
        f"ECC Engineering & Security Guidelines ({ECC_SOURCE_REPO}):\n"
        f"{ECC_CODING_STANDARDS}\n"
        f"{ECC_SECURITY_STANDARDS}"
    ),
    "reviewer": (
        f"ECC Code Review & Security Checklist ({ECC_SOURCE_REPO}):\n"
        f"{ECC_CODING_STANDARDS}\n"
        f"{ECC_SECURITY_STANDARDS}\n"
        f"{ECC_TESTING_STANDARDS}"
    ),
    "quick_solver": (
        f"ECC Engineering & Security Guidelines ({ECC_SOURCE_REPO}):\n"
        f"{ECC_CODING_STANDARDS}\n"
        f"{ECC_SECURITY_STANDARDS}"
    ),
}


def get_ecc_playbook(role: str) -> str:
    """Return the ECC engineering playbook for a given DevSquad agent role."""
    normalized = role.strip().lower()
    return ECC_PLAYBOOKS.get(normalized, ECC_PLAYBOOKS["coder"])


def get_ecc_metadata() -> Dict[str, object]:
    """Return metadata describing the active ECC integration."""
    return {
        "source": ECC_SOURCE_REPO,
        "enabled": True,
        "roles": sorted(ECC_PLAYBOOKS.keys()),
    }

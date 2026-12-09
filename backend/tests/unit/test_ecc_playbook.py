"""Unit tests for the ECC (Everything Claude Code) playbook integration."""

from app.services.agents.coder import CODER_SYSTEM_PROMPT
from app.services.agents.planner import PLANNER_SYSTEM_PROMPT
from app.services.agents.reviewer import REVIEWER_SYSTEM_PROMPT
from app.services.ecc_playbook import ECC_SOURCE_REPO, get_ecc_metadata, get_ecc_playbook


def test_ecc_metadata_lists_supported_roles():
    """Verify ECC metadata exposes source repository and configured agent roles."""
    meta = get_ecc_metadata()
    assert meta["enabled"] is True
    assert meta["source"] == ECC_SOURCE_REPO
    assert set(meta["roles"]) == {"planner", "coder", "reviewer", "quick_solver"}


def test_ecc_playbooks_injected_into_agent_prompts():
    """Verify Planner, Coder, and Reviewer system prompts embed ECC standards."""
    assert ECC_SOURCE_REPO in PLANNER_SYSTEM_PROMPT
    assert "ECC Testing & Verification Standards" in PLANNER_SYSTEM_PROMPT

    assert ECC_SOURCE_REPO in CODER_SYSTEM_PROMPT
    assert "ECC Mandatory Security Checklist" in CODER_SYSTEM_PROMPT

    assert ECC_SOURCE_REPO in REVIEWER_SYSTEM_PROMPT
    assert "ECC Code Review & Security Checklist" in REVIEWER_SYSTEM_PROMPT


def test_get_ecc_playbook_fallback():
    """Unknown role names safely fall back to the coder playbook."""
    assert get_ecc_playbook("unknown-role") == get_ecc_playbook("coder")

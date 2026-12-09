"""Authentication and session management endpoints."""
from pathlib import Path
from typing import Any, Optional
import httpx
from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, ConfigDict, EmailStr, Field, SecretStr
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies import get_current_user
from app.core.config import settings
from app.core.security import create_access_token
from app.db.models.user import User
from app.db.session import get_db
from app.schemas.user import UserResponse
from app.services.github_service import GitHubAuthError, GitHubService

router = APIRouter(prefix="/auth", tags=["Auth"])


class SessionRequest(BaseModel):
    """Payload to establish maintainer session."""
    model_config = ConfigDict(extra="forbid")

    email: EmailStr = Field(default="maintainer@devsquad.ai", description="Maintainer email")
    display_name: str = Field(default="DevSquad Maintainer", description="Display name")


class TokenResponse(BaseModel):
    """Access token response schema."""
    access_token: str
    token_type: str = "bearer"
    user: UserResponse


@router.get("/me", response_model=UserResponse)
async def get_me(current_user: User = Depends(get_current_user)) -> User:
    """Retrieve currently authenticated maintainer profile."""
    return current_user


@router.post("/session", response_model=TokenResponse)
async def create_session(
    payload: SessionRequest,
    db: AsyncSession = Depends(get_db),
) -> TokenResponse:
    """Authenticate or auto-provision maintainer session and issue signed Bearer token."""
    result = await db.execute(select(User).where(User.email == payload.email))
    user = result.scalar_one_or_none()
    if not user:
        from app.core.config import settings
        if settings.env == "production":
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Demo self-provisioning via /auth/session is disabled in production.",
            )
        user = User(
            email=payload.email,
            display_name=payload.display_name,
            is_active=True,
        )
        db.add(user)
        await db.commit()
        await db.refresh(user)

    token = create_access_token(user_id=user.id, email=user.email)
    return TokenResponse(
        access_token=token,
        token_type="bearer",
        user=UserResponse.model_validate(user),
    )


class GitHubOAuthCallbackRequest(BaseModel):
    """Payload containing GitHub OAuth authorization code."""
    model_config = ConfigDict(extra="forbid")

    code: str = Field(..., min_length=1)
    redirect_uri: Optional[str] = None


class GitHubDirectLoginRequest(BaseModel):
    """Payload to sign in to DevSquad using a GitHub token or username."""
    model_config = ConfigDict(extra="forbid")

    token: Optional[str] = None
    username: Optional[str] = None


class GitHubAuthResponse(BaseModel):
    """Combined DevSquad session + GitHub profile response."""
    access_token: str
    token_type: str = "bearer"
    user: UserResponse
    github_token: Optional[str] = None
    github_profile: dict[str, Any]
    github_permissions: Optional[dict[str, Any]] = None


async def _get_or_create_github_user(
    db: AsyncSession,
    login: str,
    display_name: Optional[str],
    email: Optional[str],
) -> User:
    resolved_email = email or f"{login}@users.noreply.github.com"
    result = await db.execute(select(User).where(User.email == resolved_email))
    user = result.scalar_one_or_none()
    if not user:
        user = User(
            email=resolved_email,
            display_name=display_name or login,
            is_active=True,
        )
        db.add(user)
        await db.commit()
        await db.refresh(user)
    return user


@router.get("/github/config")
async def get_github_oauth_config() -> dict[str, Any]:
    """Return whether GitHub OAuth 2.0 Web Flow is configured on the server."""
    client_id = settings.github_client_id.strip()
    has_secret = bool(settings.github_client_secret.get_secret_value().strip())
    configured = bool(client_id and has_secret)
    authorize_url = None
    if configured:
        redirect = settings.github_oauth_redirect_uri
        authorize_url = (
            f"https://github.com/login/oauth/authorize"
            f"?client_id={client_id}"
            f"&redirect_uri={redirect}"
            f"&scope=repo%20read:user%20user:email"
        )
    return {
        "oauth_configured": configured,
        "client_id": client_id if configured else None,
        "authorize_url": authorize_url,
        "redirect_uri": settings.github_oauth_redirect_uri,
    }


class GitHubOAuthConfigureRequest(BaseModel):
    """Development-only payload to save GitHub OAuth App credentials."""
    model_config = ConfigDict(extra="forbid")

    client_id: str = Field(..., min_length=4)
    client_secret: str = Field(..., min_length=8)
    redirect_uri: Optional[str] = None


@router.post("/github/configure")
async def configure_github_oauth(payload: GitHubOAuthConfigureRequest) -> dict[str, Any]:
    """Configure GitHub OAuth Client ID and Secret in development and return authorize_url."""
    if settings.env == "production":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Runtime OAuth configuration is disabled in production.",
        )

    cid = payload.client_id.strip()
    csec = payload.client_secret.strip()
    redir = (payload.redirect_uri or settings.github_oauth_redirect_uri).strip()

    settings.github_client_id = cid
    settings.github_client_secret = SecretStr(csec)
    settings.github_oauth_redirect_uri = redir

    # Persist to backend/.env if present
    env_path = Path(__file__).resolve().parents[3] / ".env"
    if env_path.exists():
        lines = env_path.read_text(encoding="utf-8").splitlines()
        updates = {
            "DEVSQUAD_GITHUB_CLIENT_ID": cid,
            "DEVSQUAD_GITHUB_CLIENT_SECRET": csec,
            "DEVSQUAD_GITHUB_OAUTH_REDIRECT_URI": redir,
        }
        seen = set()
        new_lines = []
        for line in lines:
            replaced = False
            for k, v in updates.items():
                if line.startswith(f"{k}="):
                    new_lines.append(f"{k}={v}")
                    seen.add(k)
                    replaced = True
                    break
            if not replaced:
                new_lines.append(line)
        for k, v in updates.items():
            if k not in seen:
                new_lines.append(f"{k}={v}")
        env_path.write_text("\n".join(new_lines) + "\n", encoding="utf-8")

    authorize_url = (
        f"https://github.com/login/oauth/authorize"
        f"?client_id={cid}"
        f"&redirect_uri={redir}"
        f"&scope=repo%20read:user%20user:email"
    )
    return {
        "oauth_configured": True,
        "client_id": cid,
        "authorize_url": authorize_url,
    }


@router.post("/github/callback", response_model=GitHubAuthResponse)
async def github_oauth_callback(
    payload: GitHubOAuthCallbackRequest,
    db: AsyncSession = Depends(get_db),
) -> GitHubAuthResponse:
    """Exchange GitHub OAuth code for an access token and establish DevSquad session."""
    client_id = settings.github_client_id.strip()
    client_secret = settings.github_client_secret.get_secret_value().strip()
    if not client_id or not client_secret:
        raise HTTPException(
            status_code=status.HTTP_501_NOT_IMPLEMENTED,
            detail="GitHub OAuth Client ID/Secret are not configured on the server.",
        )

    async with httpx.AsyncClient(timeout=15.0) as client:
        token_resp = await client.post(
            "https://github.com/login/oauth/access_token",
            headers={"Accept": "application/json"},
            json={
                "client_id": client_id,
                "client_secret": client_secret,
                "code": payload.code,
                "redirect_uri": payload.redirect_uri or settings.github_oauth_redirect_uri,
            },
        )
        try:
            token_data = token_resp.json()
        except ValueError as exc:
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail=f"GitHub OAuth token endpoint returned non-JSON response (HTTP {token_resp.status_code}).",
            ) from exc

    gh_token = token_data.get("access_token")
    if not gh_token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=token_data.get("error_description") or "Failed to exchange GitHub OAuth code.",
        )

    async with GitHubService(token=gh_token) as gh:
        profile = await gh.get_user_profile()
        perms = await gh.get_token_permissions()

    user = await _get_or_create_github_user(
        db=db,
        login=profile.get("login") or "github-user",
        display_name=profile.get("name") or profile.get("login"),
        email=profile.get("email"),
    )
    jwt_token = create_access_token(user_id=user.id, email=user.email)
    return GitHubAuthResponse(
        access_token=jwt_token,
        token_type="bearer",
        user=UserResponse.model_validate(user),
        github_token=gh_token,
        github_profile=profile,
        github_permissions=perms,
    )


@router.post("/github-login", response_model=GitHubAuthResponse)
async def github_direct_login(
    payload: GitHubDirectLoginRequest,
    db: AsyncSession = Depends(get_db),
) -> GitHubAuthResponse:
    """Authenticate a user via their GitHub account (PAT or public username) and issue DevSquad session."""
    clean_token = payload.token.strip() if payload.token else None
    clean_username = payload.username.strip() if payload.username else None

    if not clean_token and not clean_username:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Provide a GitHub Personal Access Token or GitHub username.",
        )

    try:
        async with GitHubService(token=clean_token) as gh:
            profile = await gh.get_user_profile(username=None if clean_token else clean_username)
            perms = await gh.get_token_permissions() if clean_token else None
    except GitHubAuthError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=f"GitHub authentication failed: {exc}",
        ) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Could not verify GitHub account: {exc}",
        ) from exc

    user = await _get_or_create_github_user(
        db=db,
        login=profile.get("login") or clean_username or "github-user",
        display_name=profile.get("name") or profile.get("login"),
        email=profile.get("email"),
    )
    jwt_token = create_access_token(user_id=user.id, email=user.email)
    return GitHubAuthResponse(
        access_token=jwt_token,
        token_type="bearer",
        user=UserResponse.model_validate(user),
        github_token=clean_token,
        github_profile=profile,
        github_permissions=perms,
    )

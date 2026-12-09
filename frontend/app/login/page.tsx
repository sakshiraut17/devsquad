"use client";

import React, { useState, useEffect, Suspense, useCallback } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ShieldCheck,
  Server,
  Terminal,
  ArrowRight,
  AlertCircle,
  Loader2,
  Lock,
  User,
  Sparkles,
  CheckCircle2,
  RefreshCw,
  AlertTriangle,
  ShieldAlert,
  Github,
  KeyRound,
  ExternalLink,
} from "lucide-react";
import { api } from "@/lib/api/client";
import { setSession, getSessionUser } from "@/lib/auth/session";
import { setStoredGitHubSession } from "@/lib/auth/githubSession";
import { DevSquadLogo } from "@/components/layout/DevSquadLogo";

interface DemoProfile {
  title: string;
  email: string;
  displayName: string;
  role: string;
}

const DEMO_PROFILES: DemoProfile[] = [
  {
    title: "Lead Maintainer",
    email: "maintainer@devsquad.ai",
    displayName: "DevSquad Lead Maintainer",
    role: "Full System & Approval Authority",
  },
  {
    title: "Principal AI Architect",
    email: "architect@devsquad.ai",
    displayName: "Principal AI Architect",
    role: "Agent Orchestration & Tuning",
  },
  {
    title: "Security & QA Lead",
    email: "qa-lead@devsquad.ai",
    displayName: "QA & Verification Lead",
    role: "Patch Verification & Sandbox Gate",
  },
];

type HealthStatus = "checking" | "operational" | "degraded" | "offline";

// Deduplicate single-use GitHub OAuth code exchanges across React StrictMode double-mounts
const inflightOAuthExchanges = new Map<string, Promise<any>>();

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const returnUrl = searchParams.get("from") || "/repositories";
  const oauthCode = searchParams.get("code");

  const [authTab, setAuthTab] = useState<"github" | "maintainer">("github");
  const [githubTokenInput, setGithubTokenInput] = useState("");
  const [githubUsernameInput, setGithubUsernameInput] = useState("");
  const [oauthUrl, setOauthUrl] = useState<string | null>(null);
  const [oauthConfigured, setOauthConfigured] = useState(false);
  const [showOAuthSetup, setShowOAuthSetup] = useState(false);
  const [oauthClientId, setOauthClientId] = useState("");
  const [oauthClientSecret, setOauthClientSecret] = useState("");
  const [savingOAuth, setSavingOAuth] = useState(false);

  const [email, setEmail] = useState("maintainer@devsquad.ai");
  const [displayName, setDisplayName] = useState("DevSquad Lead Maintainer");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [healthStatus, setHealthStatus] = useState<HealthStatus>("checking");
  const [isRetryingHealth, setIsRetryingHealth] = useState(false);

  const verifyBackendHealth = useCallback(async () => {
    setIsRetryingHealth(true);
    setHealthStatus("checking");
    try {
      const res = await api.getHealth();
      if (res?.status === "operational" || res?.status === "healthy") {
        setHealthStatus("operational");
      } else if (res?.status === "degraded") {
        setHealthStatus("degraded");
      } else {
        setHealthStatus("offline");
      }
    } catch {
      setHealthStatus("offline");
    } finally {
      setIsRetryingHealth(false);
    }
  }, []);

  // Handle GitHub OAuth callback code if returned from GitHub
  useEffect(() => {
    if (!oauthCode) return;
    const exchangeCode = async () => {
      setLoading(true);
      setError(null);
      try {
        let promise = inflightOAuthExchanges.get(oauthCode);
        if (!promise) {
          promise = api.githubOAuthCallback(oauthCode, `${window.location.origin}/login`);
          inflightOAuthExchanges.set(oauthCode, promise);
        }
        const res = await promise;
        setSession(res.access_token, res.user);
        setStoredGitHubSession(
          res.github_token || null,
          res.github_profile?.login || null,
          res.github_profile || null,
          res.github_permissions || null
        );
        router.replace("/repositories?scan=true");
      } catch (err: any) {
        inflightOAuthExchanges.delete(oauthCode);
        setError(err?.message || "GitHub OAuth callback failed. Please click 'Login with GitHub' again.");
        setLoading(false);
      }
    };
    exchangeCode();
  }, [oauthCode, router]);

  useEffect(() => {
    if (oauthCode) return;
    const existing = getSessionUser();
    if (existing && !searchParams.get("switch")) {
      router.push(returnUrl);
      return;
    }

    verifyBackendHealth();
    api
      .getGitHubOAuthConfig()
      .then((cfg) => {
        setOauthConfigured(Boolean(cfg?.oauth_configured));
        setOauthUrl(cfg?.authorize_url || null);
      })
      .catch(() => {});
  }, [router, returnUrl, verifyBackendHealth, oauthCode, searchParams]);

  const handleGitHubRedirectClick = () => {
    setError(null);
    if (oauthConfigured && oauthUrl) {
      window.location.href = oauthUrl;
      return;
    }
    setShowOAuthSetup((prev) => !prev);
  };

  const handleSaveOAuthAndRedirect = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!oauthClientId.trim() || !oauthClientSecret.trim()) {
      setError("Please enter both GitHub OAuth Client ID and Client Secret.");
      return;
    }
    setSavingOAuth(true);
    setError(null);
    try {
      const res = await api.configureGitHubOAuth(
        oauthClientId.trim(),
        oauthClientSecret.trim(),
        `${window.location.origin}/login`
      );
      setOauthConfigured(true);
      setOauthUrl(res.authorize_url);
      window.location.href = res.authorize_url;
    } catch (err: any) {
      setError(err?.message || "Failed to save GitHub OAuth configuration.");
      setSavingOAuth(false);
    }
  };

  const handleGitHubDirectLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!githubTokenInput.trim() && !githubUsernameInput.trim()) {
      setError("Enter your GitHub username or Personal Access Token to sign in.");
      return;
    }
    setLoading(true);
    setError(null);

    try {
      const res = await api.githubDirectLogin(
        githubTokenInput.trim() || undefined,
        githubUsernameInput.trim() || undefined
      );
      setSession(res.access_token, res.user);
      setStoredGitHubSession(
        res.github_token || null,
        res.github_profile?.login || githubUsernameInput.trim() || null,
        res.github_profile || null,
        res.github_permissions || null
      );
      router.push("/repositories?scan=true");
    } catch (err: any) {
      setError(err?.message || "GitHub sign-in failed. Check your username or token.");
    } finally {
      setLoading(false);
    }
  };

  const handleMaintainerSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!email || !displayName) {
      setError("Please specify both maintainer email and display name.");
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const session = await api.createSession(email.trim(), displayName.trim());
      setSession(session.access_token, session.user);
      router.push(returnUrl);
    } catch (err: any) {
      setError(
        err?.message ||
          "Authentication failed. Ensure FastAPI backend is running on http://127.0.0.1:8000."
      );
    } finally {
      setLoading(false);
    }
  };

  const handleSelectProfile = (profile: DemoProfile) => {
    setEmail(profile.email);
    setDisplayName(profile.displayName);
    setError(null);
  };

  return (
    <div className="min-h-screen w-full bg-[#0A0B10] text-foreground flex flex-col justify-center items-center px-4 py-12 relative overflow-hidden font-sans">
      {/* Background Ambience */}
      <div className="absolute inset-0 pointer-events-none">
        <div className="absolute top-1/4 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[600px] h-[350px] bg-cyan-500/10 rounded-full blur-[140px]" />
        <div className="absolute bottom-10 left-10 w-72 h-72 bg-emerald-500/10 rounded-full blur-[100px]" />
      </div>

      <div className="relative z-10 w-full max-w-md space-y-6">
        {/* Brand Header */}
        <div className="text-center space-y-2">
          <div className="flex justify-center mb-3">
            <DevSquadLogo size="lg" showWordmark={true} />
          </div>
          <p className="text-sm text-text-secondary">
            Autonomous Multi-Agent Software Engineering Platform
          </p>
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-surface border border-border-subtle text-xs text-text-secondary font-mono">
            <Server className="w-3.5 h-3.5 text-text-muted" />
            <span>FastAPI Engine:</span>
            {healthStatus === "operational" && (
              <span className="text-emerald-400 flex items-center gap-1 font-semibold">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                ONLINE (8000)
              </span>
            )}
            {healthStatus === "degraded" && (
              <span className="text-amber-400 flex items-center gap-1 font-semibold" title="Docker unavailable, AST fallback active">
                <AlertTriangle className="w-3 h-3 text-amber-400" />
                DEGRADED (AST Fallback)
              </span>
            )}
            {healthStatus === "offline" && (
              <span className="text-rose-400 font-semibold flex items-center gap-1">
                <ShieldAlert className="w-3 h-3" />
                OFFLINE
              </span>
            )}
            {healthStatus === "checking" && (
              <span className="text-amber-400 flex items-center gap-1">
                <Loader2 className="w-3 h-3 animate-spin" />
                CHECKING...
              </span>
            )}
            <button
              type="button"
              onClick={verifyBackendHealth}
              disabled={isRetryingHealth}
              className="ml-1 p-0.5 rounded text-text-muted hover:text-text-primary hover:bg-surface-elevated transition-colors disabled:opacity-50"
              title="Re-check backend health"
            >
              <RefreshCw className={`w-3 h-3 ${isRetryingHealth ? "animate-spin text-cyan-400" : ""}`} />
            </button>
          </div>
        </div>

        {/* Main Authentication Card */}
        <div className="p-6 rounded-2xl bg-surface/90 backdrop-blur-xl border border-border-subtle shadow-2xl space-y-5">
          {/* Auth Mode Switcher */}
          <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-surface-elevated border border-border-subtle">
            <button
              type="button"
              onClick={() => {
                setAuthTab("github");
                setError(null);
              }}
              className={`py-2 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-2 transition-all ${
                authTab === "github"
                  ? "bg-gradient-to-r from-cyan-400 to-emerald-400 text-black shadow-md"
                  : "text-text-secondary hover:text-text-primary"
              }`}
            >
              <Github className="w-4 h-4" />
              <span>GitHub Account</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setAuthTab("maintainer");
                setError(null);
              }}
              className={`py-2 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-2 transition-all ${
                authTab === "maintainer"
                  ? "bg-surface text-text-primary border border-border-subtle shadow-sm"
                  : "text-text-secondary hover:text-text-primary"
              }`}
            >
              <Lock className="w-3.5 h-3.5" />
              <span>Maintainer Console</span>
            </button>
          </div>

          {error && (
            <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
              <span>{error}</span>
            </div>
          )}

          {authTab === "github" ? (
            <div className="space-y-4">
              <div className="p-3.5 rounded-xl bg-cyan-500/10 border border-cyan-500/20 text-xs text-cyan-200 leading-relaxed">
                Sign in with your GitHub account to automatically fetch your repositories, detect{" "}
                <strong className="text-rose-300">failing CI checks (red cross ❌)</strong> and open issues, and apply AI fixes with your explicit permission.
              </div>

              <button
                type="button"
                onClick={handleGitHubRedirectClick}
                disabled={loading}
                className="w-full py-3 px-4 rounded-xl bg-white hover:bg-gray-100 text-black font-bold text-sm flex items-center justify-center gap-2.5 transition-all shadow-lg disabled:opacity-50"
              >
                <Github className="w-5 h-5" />
                <span>Login with GitHub</span>
                <ArrowRight className="w-4 h-4" />
              </button>

              {!oauthConfigured && showOAuthSetup && (
                <form
                  onSubmit={handleSaveOAuthAndRedirect}
                  className="p-4 rounded-xl bg-surface-elevated/90 border border-cyan-500/30 space-y-3 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-cyan-300">One-Time GitHub OAuth App Setup</span>
                    <a
                      href="https://github.com/settings/applications/new"
                      target="_blank"
                      rel="noreferrer"
                      className="text-[11px] text-emerald-400 hover:underline flex items-center gap-1 font-mono"
                    >
                      <span>Create OAuth App</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                  <p className="text-[11px] text-text-secondary leading-relaxed">
                    Set Homepage URL to <code className="text-cyan-300">http://localhost:3000</code> and Authorization callback URL to{" "}
                    <code className="text-cyan-300">http://localhost:3000/login</code>, then paste your credentials below:
                  </p>
                  <input
                    type="text"
                    value={oauthClientId}
                    onChange={(e) => setOauthClientId(e.target.value)}
                    placeholder="GitHub Client ID (e.g. Ov23li...)"
                    className="w-full px-3 py-2 rounded-lg bg-surface border border-border-subtle text-xs text-text-primary font-mono focus:outline-none focus:border-cyan-400"
                  />
                  <input
                    type="password"
                    value={oauthClientSecret}
                    onChange={(e) => setOauthClientSecret(e.target.value)}
                    placeholder="GitHub Client Secret"
                    className="w-full px-3 py-2 rounded-lg bg-surface border border-border-subtle text-xs text-text-primary font-mono focus:outline-none focus:border-cyan-400"
                  />
                  <button
                    type="submit"
                    disabled={savingOAuth}
                    className="w-full py-2.5 px-3 rounded-lg bg-gradient-to-r from-cyan-400 to-emerald-400 text-black font-bold text-xs flex items-center justify-center gap-2 disabled:opacity-50"
                  >
                    {savingOAuth ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>Saving &amp; Redirecting to GitHub...</span>
                      </>
                    ) : (
                      <>
                        <Github className="w-3.5 h-3.5" />
                        <span>Save &amp; Redirect to GitHub</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </>
                    )}
                  </button>
                </form>
              )}

              <form onSubmit={handleGitHubDirectLogin} autoComplete="off" className="space-y-3.5">
                <div className="relative flex py-1 items-center">
                  <div className="flex-grow border-t border-border-subtle" />
                  <span className="flex-shrink mx-3 text-[11px] uppercase tracking-wider text-text-muted font-mono">
                    Or sign in with username / token
                  </span>
                  <div className="flex-grow border-t border-border-subtle" />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-text-secondary flex items-center gap-1.5">
                    <User className="w-3.5 h-3.5 text-cyan-400" />
                    GitHub Username
                  </label>
                  <input
                    type="text"
                    name="gh_user_handle"
                    autoComplete="off"
                    value={githubUsernameInput}
                    onChange={(e) => setGithubUsernameInput(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-surface-elevated border border-border-subtle text-sm text-text-primary focus:outline-none focus:border-cyan-400 transition-colors font-mono"
                    placeholder="e.g. your-github-username"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-text-secondary flex items-center justify-between">
                    <span className="flex items-center gap-1.5">
                      <KeyRound className="w-3.5 h-3.5 text-emerald-400" />
                      Personal Access Token
                    </span>
                    <span className="text-[11px] text-text-muted">Optional for public repos; needed to commit fixes</span>
                  </label>
                  <input
                    type="password"
                    name="gh_pat_token"
                    autoComplete="new-password"
                    value={githubTokenInput}
                    onChange={(e) => setGithubTokenInput(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-surface-elevated border border-border-subtle text-sm text-text-primary focus:outline-none focus:border-cyan-400 transition-colors font-mono"
                    placeholder="ghp_xxxxxxxxxxxxxxxxxxxx"
                  />
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-3 px-4 rounded-xl bg-gradient-to-r from-cyan-400 to-emerald-400 hover:from-cyan-300 hover:to-emerald-300 text-black font-bold text-sm flex items-center justify-center gap-2 transition-all shadow-lg shadow-cyan-500/20 disabled:opacity-50"
                >
                  {loading ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Signing in &amp; scanning GitHub...</span>
                    </>
                  ) : (
                    <>
                      <Github className="w-4 h-4" />
                      <span>Sign in &amp; Scan Repositories</span>
                      <ArrowRight className="w-4 h-4" />
                    </>
                  )}
                </button>
              </form>
            </div>
          ) : (
            <>
              <form onSubmit={handleMaintainerSubmit} className="space-y-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-text-secondary flex items-center gap-1.5">
                    <User className="w-3.5 h-3.5 text-text-muted" />
                    Email Address
                  </label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                    className="w-full px-3.5 py-2.5 rounded-xl bg-surface-elevated border border-border-subtle text-sm text-text-primary focus:outline-none focus:border-cyan-400 transition-colors font-mono"
                    placeholder="maintainer@devsquad.ai"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-text-secondary flex items-center gap-1.5">
                    <Terminal className="w-3.5 h-3.5 text-text-muted" />
                    Display Name / Role
                  </label>
                  <input
                    type="text"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    required
                    className="w-full px-3.5 py-2.5 rounded-xl bg-surface-elevated border border-border-subtle text-sm text-text-primary focus:outline-none focus:border-cyan-400 transition-colors font-mono"
                    placeholder="DevSquad Maintainer"
                  />
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-cyan-400 to-emerald-400 hover:from-cyan-300 hover:to-emerald-300 text-black font-bold text-xs flex items-center justify-center gap-2 transition-all shadow-md disabled:opacity-50"
                >
                  {loading ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Authenticating...</span>
                    </>
                  ) : (
                    <>
                      <span>Authenticate &amp; Enter Control Room</span>
                      <ArrowRight className="w-4 h-4" />
                    </>
                  )}
                </button>
              </form>

              {/* Quick Select Demo Profiles */}
              <div className="pt-3 border-t border-border-subtle space-y-2">
                <div className="text-[11px] uppercase tracking-wider text-text-muted flex items-center gap-1.5 font-mono">
                  <Sparkles className="w-3 h-3 text-amber-400" />
                  <span>Demo Quick Switch:</span>
                </div>
                <div className="grid grid-cols-1 gap-2">
                  {DEMO_PROFILES.map((profile) => (
                    <button
                      key={profile.email}
                      type="button"
                      onClick={() => handleSelectProfile(profile)}
                      className={`p-2.5 rounded-xl text-left transition-all border text-xs flex items-center justify-between ${
                        email === profile.email
                          ? "bg-surface-elevated border-cyan-400 text-text-primary"
                          : "bg-surface-elevated/40 border-border-subtle text-text-secondary hover:border-text-muted"
                      }`}
                    >
                      <div className="min-w-0 pr-2">
                        <div className="font-semibold text-text-primary text-xs truncate flex items-center gap-1.5">
                          {profile.title}
                          {email === profile.email && (
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                          )}
                        </div>
                        <div className="text-[11px] text-text-muted truncate font-mono">
                          {profile.email} • {profile.role}
                        </div>
                      </div>
                      <span className="text-[11px] text-text-muted font-mono uppercase shrink-0">
                        Select
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>

        {/* Security and Guarantee Badge */}
        <div className="p-3.5 rounded-xl bg-surface/80 border border-border-subtle text-xs text-text-muted flex items-center justify-between font-mono">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
            <span>Strict Verification • Permission-Gated Writes</span>
          </div>
          <span className="text-[11px] text-text-secondary">JWT + GitHub</span>
        </div>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen w-full bg-[#0A0B10] flex items-center justify-center font-mono text-xs text-text-muted">
          <Loader2 className="w-5 h-5 animate-spin text-cyan-400 mr-2" />
          Initializing DevSquad Sign-In...
        </div>
      }
    >
      <LoginForm />
    </Suspense>
  );
}

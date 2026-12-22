"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Check,
  Layers3,
  ShieldCheck,
  Construction,
  LoaderCircle,
} from "lucide-react";
import { Brand, api } from "./ui";
export function AuthScreen({
  setup,
  production = false,
}: {
  setup: boolean;
  production?: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [mfa, setMfa] = useState(false);
  async function submit(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    setError("");
    try {
      const result = await api("/api/system", {
        ...data,
        action: setup ? "setup" : "login",
        sample: data.sample === "on",
      });
      if (result.mfaRequired) setMfa(true);
      else {
        router.refresh();
        router.push("/");
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="auth-page">
      <aside className="auth-story">
        <Brand />
        <div className="auth-story-content">
          <span className="eyebrow">
            <span className="live-dot" /> BUILT FOR THE WORK ON SITE
          </span>
          <h1>
            Great projects.
            <br />
            Grounded in detail.
          </h1>
          <p>
            Your people, progress, materials, and money.
            <br />
            One connected workspace for everything you build.
          </p>
          <div className="auth-illustration">
            <div className="building b1" />
            <div className="building b2" />
            <div className="building b3" />
            <div className="crane">
              <i />
              <i />
              <i />
            </div>
            <div className="ground" />
            <span className="illustration-label">
              A clearer view. From the ground up.
            </span>
          </div>
          <div className="auth-benefits">
            <span>
              <Layers3 size={16} />
              Connected operations
            </span>
            <span>
              <ShieldCheck size={16} />
              Controlled access
            </span>
            <span>
              <Construction size={16} />
              Made for construction
            </span>
          </div>
        </div>
        <small>
          © {new Date().getFullYear()} E-Tecton. Build with clarity.
        </small>
      </aside>
      <main className="auth-form-wrap">
        <div className="auth-form">
          <span className="eyebrow">YOUR PROJECT, IN FOCUS</span>
          <h2>{setup ? "Let’s lay the foundation." : "Welcome back."}</h2>
          <p>
            {setup
              ? "Set up your company’s first project workspace."
              : "Sign in to pick up where your team left off."}
          </p>
          <form onSubmit={submit}>
            {setup && (
              <>
                <label>
                  Your full name
                  <input
                    name="name"
                    autoComplete="name"
                    required
                    placeholder="e.g. Abdulrahman Dauda"
                  />
                </label>
                <div className="form-grid">
                  <label>
                    Company name
                    <input
                      name="company"
                      required
                      placeholder="Your construction company"
                    />
                  </label>
                  <label>
                    Project name
                    <input
                      name="project"
                      required
                      placeholder="e.g. Dutse–Kiyawa Road"
                    />
                  </label>
                </div>
              </>
            )}
            <label>
              Email address
              <input
                name="email"
                type="email"
                autoComplete="email"
                required
                placeholder="you@company.com"
              />
            </label>
            <label>
              Password
              <input
                name="password"
                type="password"
                autoComplete={setup ? "new-password" : "current-password"}
                minLength={setup ? 12 : 1}
                maxLength={128}
                required
                placeholder={
                  setup ? "At least 12 characters" : "Enter your password"
                }
              />
            </label>
            {mfa && (
              <label>
                Authenticator or recovery code
                <input
                  name="code"
                  autoComplete="one-time-code"
                  maxLength={20}
                  required
                  placeholder="6-digit code or saved recovery code"
                  autoFocus
                />
              </label>
            )}
            {setup && production && (
              <label>
                Bootstrap token
                <input
                  name="bootstrapToken"
                  type="password"
                  required
                  placeholder="The token from your Vercel environment"
                />
              </label>
            )}
            {setup && (
              <label className="check-label">
                <input name="sample" type="checkbox" />
                <span>
                  Add a sample project dataset
                  <small>
                    Explore with clearly marked demo records. Leave unchecked
                    for a clean workspace.
                  </small>
                </span>
              </label>
            )}
            {error && (
              <p role="alert" className="form-error">
                {error}
              </p>
            )}
            <button className="button primary auth-submit" disabled={busy}>
              {busy ? (
                <LoaderCircle className="spin" size={17} />
              ) : (
                <>
                  {setup ? "Create workspace" : "Sign in to workspace"}
                  <ArrowRight size={17} />
                </>
              )}
            </button>
          </form>
          <div className="auth-security">
            <Check size={14} />
            {setup
              ? "You’ll be the company administrator."
              : "Secure access. Your permissions follow you."}
          </div>
        </div>
        <div className="auth-footer">
          Site operations, thoughtfully connected.
          <span>NGN · Africa/Lagos</span>
        </div>
      </main>
    </div>
  );
}

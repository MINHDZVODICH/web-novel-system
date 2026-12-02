"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { validatePassword } from "@/lib/local-account";
import { apiRequest, ApiError } from "@/shared/api/client";
import { sessionClient } from "@/shared/auth/session-client";
import { Bell, Bookmark, BookOpen, Eye, EyeOff, MessageSquare } from "lucide-react";
import { Logo } from "./site-shell";

export function AuthView({ signup = false }: {
    signup?: boolean;
}) {
    const [feedback, setFeedback] = useState("");
    useEffect(() => {
      const result = new URLSearchParams(window.location.search).get("google");
      if (result === "unavailable") {
        setFeedback("Google sign-in is not configured for this local environment.");
      } else if (result === "failed") {
        setFeedback("Google sign-in could not be completed. Try again or use email and password.");
      }
    }, []);
    const [busy, setBusy] = useState(false);
    const [showPassword, setShowPassword] = useState(false);
    const [fieldErrors, setFieldErrors] = useState<{
      username?: string;
      email?: string;
      password?: string;
      confirmPassword?: string;
    }>({});
    const router = useRouter();
    const features = [[BookOpen, "Explore novels", "Web novels, light novels & original stories"], [MessageSquare, "Join the community", "Reviews, lists and discussion"], [Bell, "Get instant updates", "New chapters as they land"], [Bookmark, "Pick up where you left off", "Bookmarks synced to your account"]] as const;

    return <main className="auth-page" id="main-content"><section className="auth-intro"><div className="auth-logo"><Logo /></div><h1>{signup ? "Your next story" : "Welcome back,"}<br /><span>{signup ? "starts here." : "reader."}</span></h1><p>{signup ? "A whole world of stories, all in one place." : "Pick up right where you left off."}</p>
    <div className="auth-features">{features.map(([Icon, title, description]) => <div className="auth-feature" key={title}><Icon size={20}/><div><strong>{title}</strong><small>{description}</small></div></div>)}</div>
    <div className="auth-stats"><div><strong>3.6K+</strong><span>Series</span></div><div><strong>383.9K+</strong><span>Chapters</span></div></div>
    </section><section className="auth-form-area"><div className="auth-form-wrap"><div className="auth-tabs"><Link className={!signup ? "active" : ""} href="/login">Log In</Link><Link className={signup ? "active" : ""} href="/signup">Sign Up</Link></div>
      <a className="button google-button" href="/api/v1/auth/google/start"><span className="google-g">G</span>Continue with Google</a>
      <div className="auth-divider">OR CONTINUE WITH EMAIL</div>
      <form className="auth-form" noValidate={signup} onSubmit={async e => {
        e.preventDefault();

        const form = new FormData(e.currentTarget);
        setBusy(true); setFeedback("");
        try {
          if (signup) {
            const username = String(form.get("username") || "").trim();
            const email = String(form.get("email") || "").trim().toLowerCase();
            const password = String(form.get("password") || "");
            const confirmPassword = String(form.get("confirmPassword") || "");

            const errors: { username?: string; email?: string; password?: string; confirmPassword?: string } = {};

            if (!username) {
              errors.username = "Username is required.";
            } else if (username.length > 22) {
              errors.username = "Username cannot exceed 22 characters.";
            } else if (username.length < 3 || !/^(?!.*_.*_)[A-Za-z0-9_]{3,22}$/.test(username)) {
              errors.username = "Use 3–22 letters/numbers and at most one underscore.";
            }

            if (!email) {
              errors.email = "Email is required.";
            } else if (email.length > 254) {
              errors.email = "Email cannot exceed 254 characters.";
            } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
              errors.email = "Enter a valid email.";
            }

            const pwdErr = validatePassword(password);
            if (pwdErr) {
              errors.password = pwdErr;
            }

            if (confirmPassword !== password) {
              errors.confirmPassword = "Passwords do not match.";
            }

            if (Object.keys(errors).length > 0) {
              setFieldErrors(errors);
              setBusy(false);
              return;
            }

            setFieldErrors({});
            await apiRequest("/auth/register", {
              method: "POST",
              body: { username, email, password },
            });
            setFeedback("Account created successfully. Please log in to start reading or enable My novels.");
            return;
          }

          const identifier = String(form.get("email") || "").trim();
          const password = String(form.get("password") || "");
          if (!identifier || !password) {
            setFeedback("Invalid username or password.");
            return;
          }

          const session = await sessionClient.login({ login: identifier, password });
          const defaultPath = session.user?.role === "admin" ? "/admin/users" : "/";
          const next = new URLSearchParams(location.search).get("next") || defaultPath;
          let redirect = defaultPath;
          try {
            const destination = new URL(next, location.origin);
            if (destination.origin === location.origin && !["/login", "/signup"].includes(destination.pathname)) redirect = destination.pathname + destination.search + destination.hash;
          } catch { /* An invalid return URL falls back to default. */ }
          router.push(redirect);
        } catch (error) {
          if (error instanceof ApiError) {
            if (error.status === 401) {
              setFeedback("Invalid username or password.");
            } else if (error.status === 403) {
              setFeedback(
                error.message ||
                  "This account has been locked. Please contact an administrator.",
              );
            } else if (error.status === 409) {
              setFeedback("That username or email is already registered.");
            } else if (error.status === 429) {
              setFeedback("Too many attempts. Please wait a moment and try again.");
            } else if (error.status === 503) {
              setFeedback("Authentication service is currently unavailable. Please try again later.");
            } else if (error.details?.fields && typeof error.details.fields === "object") {
              const serverFields = error.details.fields as Record<string, string>;
              setFieldErrors(serverFields);
              setFeedback(error.message || "Please check the highlighted fields.");
            } else {
              setFeedback(error.message || "An error occurred.");
            }
          } else {
            setFeedback(error instanceof Error ? error.message : "Could not sign in. Please try again.");
          }
        }
        finally { setBusy(false); }
      }}>
        {signup && (
          <div className="field">
            <label htmlFor="username">Username</label>
            <input
              id="username"
              name="username"
              required
              minLength={3}
              maxLength={22}
              pattern="(?!.*_.*_)[A-Za-z0-9_]{3,22}"
              autoComplete="username"
              aria-invalid={!!fieldErrors.username}
              aria-describedby={fieldErrors.username ? "username-error" : undefined}
            />
            {fieldErrors.username ? (
              <span id="username-error" className="field-error">{fieldErrors.username}</span>
            ) : (
              <small className="muted">3–22 chars · letters, numbers, one underscore.</small>
            )}
          </div>
        )}
        <div className="field">
          <label htmlFor="email">{signup ? "Email" : "Username or email"}</label>
          <input
            id="email"
            name="email"
            type={signup ? "email" : "text"}
            required
            maxLength={signup ? 300 : undefined}
            autoComplete={signup ? "email" : "username"}
            aria-invalid={signup ? !!fieldErrors.email : undefined}
            aria-describedby={signup && fieldErrors.email ? "email-error" : undefined}
          />
          {signup && fieldErrors.email && (
            <span id="email-error" className="field-error">{fieldErrors.email}</span>
          )}
        </div>
        <div className="field">
          <label htmlFor="password">
            <span>Password</span>
            {!signup && <Link href="/login/reset">Forgot?</Link>}
          </label>
          <div className="password-input-wrap">
            <input
              id="password"
              aria-label="Password"
              name="password"
              type={showPassword ? "text" : "password"}
              required
              minLength={signup ? 8 : 1}
              maxLength={signup ? 300 : undefined}
              autoComplete={signup ? "new-password" : "current-password"}
              aria-invalid={signup ? !!fieldErrors.password : undefined}
              aria-describedby={signup && fieldErrors.password ? "password-error" : undefined}
            />
            <button
              type="button"
              className="password-toggle-btn"
              aria-label={showPassword ? "Hide password" : "Show password"}
              aria-pressed={showPassword}
              onClick={() => setShowPassword(!showPassword)}
            >
              {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
          </div>
          {signup && fieldErrors.password && (
            <span id="password-error" className="field-error">{fieldErrors.password}</span>
          )}
        </div>
        {signup && (
          <div className="field">
            <label htmlFor="confirmPassword">Confirm password</label>
            <input
              id="confirmPassword"
              name="confirmPassword"
              type="password"
              required
              maxLength={300}
              autoComplete="new-password"
              aria-invalid={!!fieldErrors.confirmPassword}
              aria-describedby={fieldErrors.confirmPassword ? "confirmPassword-error" : undefined}
            />
            {fieldErrors.confirmPassword && (
              <span id="confirmPassword-error" className="field-error">{fieldErrors.confirmPassword}</span>
            )}
          </div>
        )}
        {signup && <p className="muted" style={{ fontSize: 11 }}>By signing up, you agree to the <Link href="/rules" style={{ textDecoration: "underline" }}>rules</Link> and <Link href="/privacy" style={{ textDecoration: "underline" }}>privacy policy</Link>.</p>}
        <button type="submit" className="button primary" disabled={busy}>{signup ? "Create account" : "Log in"}</button>
        {feedback && (
          <div role="status" className="form-feedback">
            <p>{feedback}</p>
            {signup && feedback.includes("Account created successfully") && (
              <p style={{ marginTop: "8px" }}>
                <Link href="/login" style={{ textDecoration: "underline", fontWeight: 600 }}>Log in</Link>
              </p>
            )}
          </div>
        )}
      </form>
      <p className="auth-footnote">{signup ? <>Already have an account? <Link href="/login">Log in</Link></> : <>No account? <Link href="/signup">Sign up</Link></>} or <Link href="/">browse as guest</Link></p>
      <p className="auth-copyright">{signup ? "Sign up" : "Log in"} · NovelVerse</p>
    </div></section></main>;
}

"use client";

import Link from "next/link";
import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { apiRequest, ApiError } from "@/shared/api/client";
import { validatePassword } from "@/lib/local-account";

export function ResetPasswordView() {
  const searchParams = useSearchParams();
  const token = (searchParams.get("token") || "").trim();

  const [email, setEmail] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [feedback, setFeedback] = useState("");
  const [busy, setBusy] = useState(false);
  const [success, setSuccess] = useState(false);

  const handleRequestReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback("");
    try {
      await apiRequest("/auth/password-resets", {
        method: "POST",
        body: { email: email.trim().toLowerCase() },
      });
      setSuccess(true);
      setFeedback(
        "If an account exists for that email, a password reset link has been sent. Please check your inbox.",
      );
    } catch (err: unknown) {
      if (err instanceof ApiError && err.status === 429) {
        setFeedback("Too many requests. Please wait a moment and try again.");
      } else if (err instanceof ApiError) {
        setFeedback(err.message || "Unable to send reset link.");
      } else {
        setFeedback("Network error. Please try again.");
      }
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback("");

    if (newPassword !== confirmPassword) {
      setFeedback("Passwords do not match.");
      setBusy(false);
      return;
    }

    const pwdErr = validatePassword(newPassword);
    if (pwdErr) {
      setFeedback(pwdErr);
      setBusy(false);
      return;
    }

    try {
      await apiRequest("/auth/password-reset-confirmations", {
        method: "POST",
        body: { token, newPassword },
      });
      setSuccess(true);
      setFeedback("Your password has been reset successfully. Please log in with your new password.");
    } catch (err: unknown) {
      if (err instanceof ApiError) {
        setFeedback(err.message || "Invalid or expired password reset token.");
      } else {
        setFeedback("Failed to reset password. Please try requesting a new link.");
      }
    } finally {
      setBusy(false);
    }
  };

  if (token) {
    return (
      <main id="main-content" className="reset-page">
        <Link href="/" className="logo">
          Novel<span>Verse</span>
        </Link>
        <h1>Set new password</h1>
        <p className="muted">Enter and confirm your new password below.</p>
        <form className="public-form" onSubmit={handleConfirmReset}>
          <label>
            New password
            <input
              type="password"
              name="newPassword"
              required
              minLength={8}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="At least 8 characters"
            />
          </label>
          <label>
            Confirm new password
            <input
              type="password"
              name="confirmPassword"
              required
              minLength={8}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Re-enter new password"
            />
          </label>
          <button className="button primary" type="submit" disabled={busy || success}>
            {busy ? "Updating…" : "Reset password"}
          </button>
          {feedback && (
            <div role="status" className="form-feedback">
              <p>{feedback}</p>
              {success && (
                <p style={{ marginTop: "8px" }}>
                  <Link href="/login" style={{ textDecoration: "underline", fontWeight: 600 }}>
                    Log in
                  </Link>
                </p>
              )}
            </div>
          )}
        </form>
        <p className="auth-footnote">
          Remembered it? <Link href="/login">Log in</Link>
        </p>
      </main>
    );
  }

  return (
    <main id="main-content" className="reset-page">
      <Link href="/" className="logo">
        Novel<span>Verse</span>
      </Link>
      <h1>Reset your password</h1>
      <p className="muted">Enter your account email and we&apos;ll send you a reset link.</p>
      <form className="public-form" onSubmit={handleRequestReset}>
        <label>
          Email
          <input
            type="email"
            name="email"
            required
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </label>
        <button className="button primary" type="submit" disabled={busy || success}>
          {busy ? "Sending…" : "Send reset link"}
        </button>
        {feedback && (
          <div role="status" className="form-feedback">
            <p>{feedback}</p>
          </div>
        )}
      </form>
      <p className="auth-footnote">
        Remembered it? <Link href="/login">Log in</Link>
      </p>
    </main>
  );
}

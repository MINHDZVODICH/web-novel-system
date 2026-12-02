"use client";
import { useEffect, useRef, useState } from "react";
import { Dialog } from "../dialog";
import { validatePassword } from "@/lib/local-account";
import { apiRequest, ApiError } from "@/shared/api/client";
import { sessionClient } from "@/shared/auth/session-client";

export function ChangePasswordDialog({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [busy, setBusy] = useState(false);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    };
  }, []);

  const handleClose = () => {
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    setError("");
    setSuccess("");
    setCurrentPassword("");
    setNewPassword("");
    setConfirmPassword("");
    onClose();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSuccess("");
    if (newPassword !== confirmPassword) {
      setError("New passwords do not match.");
      return;
    }
    const pwdError = validatePassword(newPassword);
    if (pwdError) {
      setError(pwdError);
      return;
    }
    setBusy(true);
    try {
      await apiRequest("/me/password", {
        method: "PATCH",
        body: { currentPassword, newPassword },
      });
      // Server revokes all refresh families and clears the refresh cookie on password change.
      sessionClient.clearLocalSession("logout");
      setSuccess("Password updated successfully. You have been signed out — please log in again.");
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      closeTimerRef.current = setTimeout(() => {
        closeTimerRef.current = null;
        onClose();
      }, 1500);
    } catch (err: unknown) {
      if (err instanceof ApiError) {
        setError(
          err.message ||
            (err.status === 401 ? "Current password is incorrect." : "Failed to update password."),
        );
      } else {
        setError(err instanceof Error ? err.message : "Failed to update password.");
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onClose={handleClose} title="Change password" className="password-dialog">
      <h2>Change password</h2>
      <form className="member-form" onSubmit={handleSubmit}>
        <label>
          Current password
          <input
            type="password"
            required
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            placeholder="Enter current password"
          />
        </label>
        <label>
          New password
          <input
            type="password"
            required
            minLength={8}
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            placeholder="At least 8 characters"
          />
          <small className="muted">8–128 characters · letters, numbers.</small>
        </label>
        <label>
          Confirm new password
          <input
            type="password"
            required
            minLength={8}
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            placeholder="Re-enter new password"
          />
        </label>
        {error && <p className="field-error" role="alert">{error}</p>}
        {success && (
          <p className="form-success" role="status" style={{ color: "var(--success, #16a34a)" }}>
            {success}
          </p>
        )}
        <div className="member-form-actions">
          <button type="submit" className="button primary" disabled={busy}>
            {busy ? "Updating…" : "Update password"}
          </button>
          <button type="button" className="button secondary" onClick={handleClose}>
            Cancel
          </button>
        </div>
      </form>
    </Dialog>
  );
}

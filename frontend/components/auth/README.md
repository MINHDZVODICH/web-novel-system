# `frontend/components/auth`

Authentication-specific client components outside the main login/signup screen.

| File | Key Exports | Purpose |
| --- | --- | --- |
| `reset-password-view.tsx` | `ResetPasswordView` | Handles both `/login/reset` (submitting `POST /auth/password-resets` by email) and `/login/reset-confirm?token=...` (validating password with `validatePassword` and submitting `POST /auth/password-reset-confirmations`) |

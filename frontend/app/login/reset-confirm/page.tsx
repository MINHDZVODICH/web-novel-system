import { Suspense } from "react";
import { ResetPasswordView } from "@/components/auth/reset-password-view";

export const metadata = { title: "Set new password" };

export default function Page() {
  return (
    <Suspense fallback={<main id="main-content" className="reset-page"><p role="status">Loading…</p></main>}>
      <ResetPasswordView />
    </Suspense>
  );
}

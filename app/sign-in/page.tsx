import type { Metadata } from "next"
import { Suspense } from "react"
import { AuthForm } from "@/components/auth/auth-form"
import { AuthShell } from "@/components/auth/auth-shell"

export const metadata: Metadata = {
  title: "Sign in — NextDesk",
  description: "Sign in to your NextDesk workspace with email or Google.",
}

export default function SignInPage() {
  return (
    <AuthShell>
      <Suspense
        fallback={
          <div className="h-[420px] w-full animate-pulse rounded-2xl bg-[#f7f3ec]" />
        }
      >
        <AuthForm mode="sign-in" />
      </Suspense>
    </AuthShell>
  )
}

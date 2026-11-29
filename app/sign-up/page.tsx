import type { Metadata } from "next"
import { Suspense } from "react"
import { AuthForm } from "@/components/auth/auth-form"
import { AuthShell } from "@/components/auth/auth-shell"

export const metadata: Metadata = {
  title: "Create account — NextDesk",
  description: "Create a NextDesk account with email or Google.",
}

export default function SignUpPage() {
  return (
    <AuthShell>
      <Suspense
        fallback={
          <div className="h-[460px] w-full animate-pulse rounded-2xl bg-[#f7f3ec]" />
        }
      >
        <AuthForm mode="sign-up" />
      </Suspense>
    </AuthShell>
  )
}

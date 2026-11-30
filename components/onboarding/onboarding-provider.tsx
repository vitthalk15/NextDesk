"use client"

import type { ReactNode } from "react"
import { useState } from "react"
import { useRouter } from "next/navigation"
import { OnboardingDialog } from "@/components/onboarding/onboarding-dialog"

interface OnboardingProviderProps {
  needsOnboarding: boolean
  userEmail: string
  userName?: string
  initialFailedResume?: {
    id: string
    fileName: string
    error: string | null
  } | null
  children: ReactNode
}

export function OnboardingProvider({
  needsOnboarding,
  userEmail,
  userName,
  initialFailedResume = null,
  children,
}: OnboardingProviderProps) {
  const router = useRouter()
  const [completedLocally, setCompletedLocally] = useState(false)

  const showOnboarding = needsOnboarding && !completedLocally

  function handleOnboardingComplete() {
    setCompletedLocally(true)
    router.refresh()
  }

  return (
    <>
      <div
        className={
          showOnboarding
            ? "pointer-events-none flex flex-1 flex-col select-none blur-[1px]"
            : "flex flex-1 flex-col"
        }
        aria-hidden={showOnboarding ? true : undefined}
        inert={showOnboarding ? true : undefined}
      >
        {children}
      </div>

      {showOnboarding ? (
        <OnboardingDialog
          open={true}
          userEmail={userEmail}
          userName={userName}
          initialFailedResume={initialFailedResume}
          onComplete={handleOnboardingComplete}
        />
      ) : null}
    </>
  )
}

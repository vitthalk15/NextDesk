"use client"

import { HugeiconsIcon } from "@hugeicons/react"
import {
  Alert02Icon,
  Briefcase01Icon,
  CheckmarkCircle02Icon,
  SparklesIcon,
  User02Icon,
} from "@hugeicons/core-free-icons"
import type { UploadResumeSuccessData } from "@/app/actions/resume"
import { ResumeUploadZone } from "@/components/onboarding/resume-upload-zone"
import { Badge } from "@/components/ui/badge"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { RetryRefreshButton } from "@/components/ui/retry-refresh-button"
import { useSignOut } from "@/hooks/use-sign-out"

interface OnboardingDialogProps {
  open: boolean
  userEmail: string
  userName?: string
  statusError?: string | null
  initialActivePendingResume?: {
    id: string
    fileName: string
    leaseExpiresAt: string
  } | null
  initialFailedResume?: {
    id: string
    fileName: string
    error: string | null
  } | null
  onComplete: (data: UploadResumeSuccessData) => void
}

const ONBOARDING_BENEFITS = [
  {
    icon: User02Icon,
    text: "Build your structured professional profile automatically",
  },
  {
    icon: Briefcase01Icon,
    text: "Extract your skills, work history, education, projects, and links",
  },
  {
    icon: CheckmarkCircle02Icon,
    text: "Prepare your workspace for future AI-assisted job application workflows",
  },
] as const

export function OnboardingDialog({
  open,
  userEmail,
  userName,
  statusError = null,
  initialActivePendingResume = null,
  initialFailedResume = null,
  onComplete,
}: OnboardingDialogProps) {
  const { signOut, signingOut } = useSignOut()

  return (
    <Dialog
      open={open}
      modal={true}
      disablePointerDismissal={true}
      onOpenChange={(nextOpen, eventDetails) => {
        if (!nextOpen) {
          eventDetails.cancel?.()
        }
      }}
    >
      <DialogContent
        showCloseButton={false}
        className="max-h-[calc(100dvh-2rem)] gap-5 overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 text-slate-900 shadow-2xl sm:max-w-lg"
      >
        {statusError ? (
          <>
            <DialogHeader className="gap-2">
              <div className="flex items-center gap-2 text-red-700">
                <HugeiconsIcon icon={Alert02Icon} size={18} />
                <span className="text-xs font-semibold uppercase tracking-wider">
                  Workspace Check Failed
                </span>
              </div>
              <DialogTitle className="font-heading text-2xl leading-tight font-normal tracking-tight text-slate-900">
                Unable to verify onboarding status
              </DialogTitle>
              <DialogDescription className="text-[13px] leading-relaxed text-slate-600">
                {statusError}
              </DialogDescription>
            </DialogHeader>

            <div className="flex justify-end">
              <RetryRefreshButton
                label="Retry Status Check"
                className="h-9 rounded-lg border-slate-200 px-4 text-xs"
              />
            </div>

            <DialogFooter className="items-center justify-between border-t border-slate-100 pt-3 sm:justify-between">
              <button
                type="button"
                onClick={() => void signOut()}
                disabled={signingOut}
                className="cursor-pointer text-xs font-medium text-slate-700 transition hover:text-slate-900 disabled:opacity-50"
              >
                {signingOut ? "Signing out..." : "Sign out"}
              </button>
              <span className="text-[11px] font-medium text-slate-700">
                {userEmail}
              </span>
            </DialogFooter>
          </>
        ) : (
          <>
            <DialogHeader className="gap-2">
              <div className="flex items-center justify-between gap-3">
                <Badge className="h-6 rounded-full bg-[#168BFF]/10 px-2.5 text-[11px] font-semibold text-[#168BFF]">
                  <HugeiconsIcon icon={SparklesIcon} size={12} strokeWidth={2} />
                  Welcome to NextDesk
                </Badge>
                <span className="truncate text-[11px] text-slate-700">
                  {userEmail}
                </span>
              </div>

              <DialogTitle className="font-heading text-2xl leading-tight font-normal tracking-tight text-slate-900">
                {userName
                  ? `Hi ${userName.split(" ")[0]}, upload your resume to get started`
                  : "Upload your resume to unlock your workspace"}
              </DialogTitle>

              <DialogDescription className="text-[13px] leading-relaxed text-slate-600">
                Uploading your resume lets NextDesk populate your profile in
                seconds so you can review, edit, and tailor it anytime.
              </DialogDescription>
            </DialogHeader>

            <ul className="space-y-2 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5">
              {ONBOARDING_BENEFITS.map((item) => (
                <li
                  key={item.text}
                  className="flex items-center gap-2.5 text-xs text-slate-700"
                >
                  <HugeiconsIcon
                    icon={item.icon}
                    size={15}
                    className="shrink-0 text-[#168BFF]"
                  />
                  <span>{item.text}</span>
                </li>
              ))}
            </ul>

            <ResumeUploadZone
              key={`${initialActivePendingResume?.id ?? "none"}-${initialFailedResume?.id ?? "none"}-${initialFailedResume?.error ?? ""}`}
              initialActivePendingResume={initialActivePendingResume}
              initialFailedResume={initialFailedResume}
              onSuccess={onComplete}
            />

            <DialogFooter className="items-center justify-between border-t border-slate-100 pt-3 sm:justify-between">
              <button
                type="button"
                onClick={() => void signOut()}
                disabled={signingOut}
                className="cursor-pointer text-xs font-medium text-slate-700 transition hover:text-slate-900 disabled:opacity-50"
              >
                {signingOut ? "Signing out..." : "Sign out"}
              </button>
              <span className="text-[11px] font-medium text-slate-400">
                Resume upload required before continuing
              </span>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}

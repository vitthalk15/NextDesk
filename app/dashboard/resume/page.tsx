import { Suspense } from "react"
import type { Metadata } from "next"
import { redirect } from "next/navigation"
import { HugeiconsIcon } from "@hugeicons/react"
import { Alert02Icon } from "@hugeicons/core-free-icons"
import { getProfileData } from "@/app/actions/profile"
import { getResumes } from "@/app/actions/resume"
import { ResumeList } from "@/components/resume/resume-list"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { RetryRefreshButton } from "@/components/ui/retry-refresh-button"

export const metadata: Metadata = {
  title: "Resume — NextDesk",
}

async function ResumeContent() {
  const [resumesRes, profileRes] = await Promise.all([
    getResumes(),
    getProfileData(),
  ])

  if (!resumesRes.success) {
    if (resumesRes.unauthorized) {
      redirect("/sign-in?next=/dashboard/resume")
    }

    return (
      <div className="mx-auto w-full max-w-4xl">
        <Card className="border-red-200 bg-red-50/60 shadow-none">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 font-sans text-sm font-semibold text-red-900">
              <HugeiconsIcon
                icon={Alert02Icon}
                size={16}
                className="text-red-600"
              />
              Unable to load resumes
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs text-red-700">
              {resumesRes.error ??
                "We encountered an error loading your uploaded resumes. Please retry."}
            </p>
            <RetryRefreshButton
              label="Retry"
              className="h-8 shrink-0 border-red-300 bg-white text-xs text-red-700 hover:bg-red-50"
            />
          </CardContent>
        </Card>
      </div>
    )
  }

  if (!resumesRes.data) {
    redirect("/sign-in?next=/dashboard/resume")
  }

  const activeResumeId =
    profileRes.success && profileRes.data
      ? profileRes.data.profile.active_resume_id
      : null

  return (
    <ResumeList
      resumes={resumesRes.data.resumes}
      pendingDeletions={resumesRes.data.pendingDeletions}
      activeResumeId={activeResumeId}
    />
  )
}

function ResumeSkeleton() {
  return (
    <div className="mx-auto w-full max-w-4xl space-y-6">
      <div className="h-20 animate-pulse rounded-xl bg-slate-100" />
      <div className="h-64 animate-pulse rounded-xl bg-slate-100" />
    </div>
  )
}

export default function ResumePage() {
  return (
    <div className="flex-1">
      <Suspense fallback={<ResumeSkeleton />}>
        <ResumeContent />
      </Suspense>
    </div>
  )
}

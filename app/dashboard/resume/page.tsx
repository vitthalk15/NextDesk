import { Suspense } from "react"
import type { Metadata } from "next"
import { redirect } from "next/navigation"
import { getResumes } from "@/app/actions/resume"
import { ResumeList } from "@/components/resume/resume-list"

export const metadata: Metadata = {
  title: "Resume — NextDesk",
}

async function ResumeContent() {
  const result = await getResumes()

  if (!result.success || !result.data) {
    redirect("/sign-in?next=/dashboard/resume")
  }

  return <ResumeList resumes={result.data} />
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

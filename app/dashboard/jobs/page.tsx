import { Suspense } from "react"
import type { Metadata } from "next"
import { redirect } from "next/navigation"
import { AlertCircle } from "lucide-react"
import { getJobsPageData } from "@/app/actions/jobs"
import { JobListSkeleton } from "@/components/jobs/job-list"
import { JobsDashboard } from "@/components/jobs/jobs-dashboard"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { RetryRefreshButton } from "@/components/ui/retry-refresh-button"
import { Skeleton } from "@/components/ui/skeleton"

export const metadata: Metadata = {
  title: "Jobs — NextDesk",
  description: "AI-curated job matches tailored to your NextDesk profile.",
}

async function JobsContent() {
  const result = await getJobsPageData()

  if (!result.success) {
    if (result.unauthorized) {
      redirect("/sign-in?next=/dashboard/jobs")
    }

    return (
      <div className="mx-auto w-full max-w-7xl">
        <Card className="border-red-200 bg-red-50/60 shadow-none">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 font-sans text-sm font-semibold text-red-900">
              <AlertCircle className="size-4 text-red-600" />
              Unable to load Jobs workspace
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs text-red-700">
              {result.error ??
                "We encountered an error loading your profile for job matching. Please retry."}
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

  if (!result.data) {
    redirect("/sign-in?next=/dashboard/jobs")
  }

  const pd = result.data.profileData
  const dashboardKey = [
    pd.profile.updated_at,
    pd.skills.length,
    pd.workExperiences.length,
    pd.educations.length,
    pd.projects.length,
    pd.certifications.length,
  ].join("-")

  return <JobsDashboard key={dashboardKey} initialData={result.data} />
}

function JobsPageSkeleton() {
  return (
    <div
      className="mx-auto w-full max-w-7xl space-y-6"
      aria-busy="true"
      aria-label="Loading Jobs workspace"
    >
      {/* Welcome Banner Skeleton */}
      <Skeleton className="h-36 w-full rounded-xl" />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_300px] lg:items-start">
        <div className="space-y-6">
          {/* Platform Cards Skeleton */}
          <div className="space-y-3">
            <Skeleton className="h-5 w-32" />
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {[0, 1, 2, 3].map((idx) => (
                <Skeleton key={idx} className="h-32 w-full rounded-xl" />
              ))}
            </div>
          </div>

          {/* Job List Skeleton */}
          <JobListSkeleton />
        </div>

        {/* Right Sidebar Skeleton */}
        <div className="space-y-4">
          <Skeleton className="h-72 w-full rounded-xl" />
          <Skeleton className="h-64 w-full rounded-xl" />
        </div>
      </div>
    </div>
  )
}

export default function JobsPage() {
  return (
    <div className="flex-1">
      <Suspense fallback={<JobsPageSkeleton />}>
        <JobsContent />
      </Suspense>
    </div>
  )
}

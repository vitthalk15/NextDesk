import { Suspense } from "react"
import Link from "next/link"
import type { Metadata } from "next"
import { redirect } from "next/navigation"
import { HugeiconsIcon } from "@hugeicons/react"
import {
  Alert02Icon,
  ArrowRight01Icon,
  Briefcase01Icon,
  File02Icon,
  Mortarboard01Icon,
  SparklesIcon,
  User02Icon,
} from "@hugeicons/core-free-icons"
import { getProfileData } from "@/app/actions/profile"
import { getResumes } from "@/app/actions/resume"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { RetryRefreshButton } from "@/components/ui/retry-refresh-button"
import type { WorkExperienceRecord } from "@/lib/profile/types"

export const metadata: Metadata = {
  title: "Dashboard — NextDesk",
  description: "Your NextDesk workspace.",
}

function getDateSortScore(dateStr: string): number {
  const trimmed = dateStr.trim()
  if (!trimmed) return -1
  const parsed = Date.parse(trimmed)
  if (!Number.isNaN(parsed)) return parsed
  const yearMatch = trimmed.match(/\b(19|20)\d{2}\b/)
  if (yearMatch) return Date.UTC(Number(yearMatch[0]), 0, 1)
  return -1
}

function getWorkExperienceHighlight(
  workExperiences: WorkExperienceRecord[]
): string {
  if (workExperiences.length === 0) {
    return "Add work history in Profile"
  }

  const currentRole = workExperiences.find((w) => w.is_current)
  if (currentRole) {
    return `Current role: ${currentRole.title}`
  }

  let bestByDate: WorkExperienceRecord | null = null
  let bestScore = -1
  for (const exp of workExperiences) {
    const score = Math.max(
      getDateSortScore(exp.end_date),
      getDateSortScore(exp.start_date)
    )
    if (score > bestScore) {
      bestScore = score
      bestByDate = exp
    }
  }

  if (bestByDate) {
    return `Most recent: ${bestByDate.title}`
  }

  return `Featured role: ${workExperiences[0].title}`
}

async function DashboardOverview() {
  const [profileRes, resumesRes] = await Promise.all([
    getProfileData(),
    getResumes(),
  ])

  if (profileRes.unauthorized || resumesRes.unauthorized) {
    redirect("/sign-in?next=/dashboard")
  }

  const profileData = profileRes.success ? (profileRes.data ?? null) : null
  const resumesPayload = resumesRes.success ? (resumesRes.data ?? null) : null

  const firstName =
    profileData?.profile.full_name.trim().split(/\s+/)[0] || "there"

  const activeResumeId = profileData?.profile.active_resume_id ?? null
  const resumes = resumesPayload?.resumes ?? []
  const primaryResume =
    resumes.find(
      (r) =>
        r.is_primary &&
        r.parse_status === "parsed" &&
        (!activeResumeId || activeResumeId === r.id)
    ) ?? null

  return (
    <div className="mx-auto w-full max-w-4xl space-y-6">
      <div className="flex flex-col gap-4 rounded-xl border border-slate-200/90 bg-slate-50/70 p-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <h2 className="font-heading text-2xl leading-none font-normal tracking-tight text-slate-900">
            Welcome back, {firstName}
          </h2>
          <p className="text-xs text-slate-500">
            {profileData?.profile.headline ||
              "Manage your resume and keep your career profile ready."}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            render={<Link href="/dashboard/resume" />}
            className="h-8 rounded-lg border-slate-200 bg-white text-xs text-slate-700"
          >
            <HugeiconsIcon icon={File02Icon} size={14} />
            Manage Resumes
          </Button>
          <Button
            size="sm"
            render={<Link href="/dashboard/profile" />}
            className="h-8 rounded-lg bg-[#168BFF] px-3.5 text-xs font-medium text-white hover:bg-[#0f7ae5]"
          >
            Edit Profile
            <HugeiconsIcon icon={ArrowRight01Icon} size={14} />
          </Button>
        </div>
      </div>

      {/* Profile KPI Cards */}
      {profileData ? (
        <div className="grid gap-4 sm:grid-cols-3">
          <Card className="border-slate-200/90 shadow-none">
            <CardHeader className="pb-2">
              <CardDescription className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
                <HugeiconsIcon
                  icon={Briefcase01Icon}
                  size={14}
                  className="text-[#168BFF]"
                />
                Work Experience
              </CardDescription>
              <CardTitle className="font-sans text-2xl font-semibold text-slate-900">
                {profileData.workExperiences.length}
              </CardTitle>
            </CardHeader>
            <CardContent>
              <p className="truncate text-xs text-slate-500">
                {getWorkExperienceHighlight(profileData.workExperiences)}
              </p>
            </CardContent>
          </Card>

          <Card className="border-slate-200/90 shadow-none">
            <CardHeader className="pb-2">
              <CardDescription className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
                <HugeiconsIcon
                  icon={SparklesIcon}
                  size={14}
                  className="text-[#168BFF]"
                />
                Skills & Tools
              </CardDescription>
              <CardTitle className="font-sans text-2xl font-semibold text-slate-900">
                {profileData.skills.length}
              </CardTitle>
            </CardHeader>
            <CardContent>
              <p className="truncate text-xs text-slate-500">
                {profileData.skills.length > 0
                  ? profileData.skills
                      .slice(0, 3)
                      .map((s) => s.name)
                      .join(", ")
                  : "No skills listed yet"}
              </p>
            </CardContent>
          </Card>

          <Card className="border-slate-200/90 shadow-none">
            <CardHeader className="pb-2">
              <CardDescription className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
                <HugeiconsIcon
                  icon={Mortarboard01Icon}
                  size={14}
                  className="text-[#168BFF]"
                />
                Education & Projects
              </CardDescription>
              <CardTitle className="font-sans text-2xl font-semibold text-slate-900">
                {profileData.educations.length + profileData.projects.length}
              </CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-xs text-slate-500">
                {profileData.educations.length} education ·{" "}
                {profileData.projects.length} projects
              </p>
            </CardContent>
          </Card>
        </div>
      ) : (
        <Card className="border-red-200 bg-red-50/60 shadow-none">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 font-sans text-sm font-semibold text-red-900">
              <HugeiconsIcon
                icon={Alert02Icon}
                size={15}
                className="text-red-600"
              />
              Unable to load profile summary
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs text-red-700">
              {profileRes.error ?? "Please retry loading your profile data."}
            </p>
            <RetryRefreshButton
              label="Retry"
              className="h-7 shrink-0 border-red-300 bg-white text-xs text-red-700 hover:bg-red-50"
            />
          </CardContent>
        </Card>
      )}

      {/* Snapshot & Resume Cards */}
      <div className="grid gap-4 sm:grid-cols-2">
        {profileData ? (
          <Card className="border-slate-200/90 shadow-none">
            <CardHeader>
              <div className="flex items-center justify-between gap-2">
                <CardTitle className="flex items-center gap-2 text-base font-normal">
                  <HugeiconsIcon
                    icon={User02Icon}
                    size={16}
                    className="text-[#168BFF]"
                  />
                  Profile Snapshot
                </CardTitle>
                <Link
                  href="/dashboard/profile"
                  className="text-xs font-medium text-[#168BFF] hover:underline"
                >
                  Open editor →
                </Link>
              </div>
              <CardDescription>
                {profileData.profile.professional_summary
                  ? profileData.profile.professional_summary.slice(0, 140) +
                    (profileData.profile.professional_summary.length > 140
                      ? "..."
                      : "")
                  : "Add a professional summary to introduce your background."}
              </CardDescription>
            </CardHeader>
          </Card>
        ) : null}

        <Card className="border-slate-200/90 shadow-none">
          <CardHeader>
            <div className="flex items-center justify-between gap-2">
              <CardTitle className="flex items-center gap-2 text-base font-normal">
                <HugeiconsIcon
                  icon={File02Icon}
                  size={16}
                  className="text-[#168BFF]"
                />
                Primary Resume
              </CardTitle>
              <Link
                href="/dashboard/resume"
                className="text-xs font-medium text-[#168BFF] hover:underline"
              >
                {resumesPayload
                  ? `View all (${resumes.length}) →`
                  : "Open Resumes →"}
              </Link>
            </div>

            {!resumesRes.success ? (
              <div className="flex flex-col gap-2 pt-1">
                <p className="text-xs text-red-700">
                  {resumesRes.error ??
                    "Unable to load resumes right now. Please retry."}
                </p>
                <div>
                  <RetryRefreshButton
                    label="Retry"
                    className="h-7 border-red-300 bg-white text-xs text-red-700 hover:bg-red-50"
                  />
                </div>
              </div>
            ) : (
              <CardDescription className="flex items-center gap-2 pt-1">
                {primaryResume ? (
                  <>
                    <span className="truncate font-medium text-slate-800">
                      {primaryResume.file_name}
                    </span>
                    <Badge
                      variant="outline"
                      className="border-emerald-200 bg-emerald-50 text-[10px] text-emerald-700"
                    >
                      Parsed
                    </Badge>
                  </>
                ) : resumes.length > 0 ? (
                  "No primary resume selected."
                ) : (
                  "No resume uploaded yet."
                )}
              </CardDescription>
            )}
          </CardHeader>
        </Card>
      </div>
    </div>
  )
}

function DashboardSkeleton() {
  return (
    <div className="mx-auto w-full max-w-4xl space-y-6">
      <div className="h-20 animate-pulse rounded-xl bg-slate-100" />
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="h-28 animate-pulse rounded-xl bg-slate-100" />
        <div className="h-28 animate-pulse rounded-xl bg-slate-100" />
        <div className="h-28 animate-pulse rounded-xl bg-slate-100" />
      </div>
    </div>
  )
}

export default function DashboardPage() {
  return (
    <div className="flex-1">
      <Suspense fallback={<DashboardSkeleton />}>
        <DashboardOverview />
      </Suspense>
    </div>
  )
}

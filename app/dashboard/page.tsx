import { Suspense } from "react"
import Link from "next/link"
import type { Metadata } from "next"
import { HugeiconsIcon } from "@hugeicons/react"
import {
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

export const metadata: Metadata = {
  title: "Dashboard — NextDesk",
  description: "Your NextDesk workspace.",
}

async function DashboardOverview() {
  const [profileRes, resumesRes] = await Promise.all([
    getProfileData(),
    getResumes(),
  ])

  const data = profileRes.success ? profileRes.data : null
  const resumes = resumesRes.success && resumesRes.data ? resumesRes.data : []

  if (!data) {
    return null
  }

  const { profile, workExperiences, educations, skills, projects } = data
  const primaryResume = resumes.find((r) => r.is_primary) ?? resumes[0] ?? null
  const firstName = profile.full_name.trim().split(/\s+/)[0] || "there"

  return (
    <div className="mx-auto w-full max-w-4xl space-y-6">
      <div className="flex flex-col gap-4 rounded-xl border border-slate-200/90 bg-slate-50/70 p-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <h2 className="font-heading text-2xl leading-none font-normal tracking-tight text-slate-900">
            Welcome back, {firstName}
          </h2>
          <p className="text-xs text-slate-500">
            {profile.headline ||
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
              {workExperiences.length}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="truncate text-xs text-slate-500">
              {workExperiences[0]?.title
                ? `Latest: ${workExperiences[0].title}`
                : "Add work history in Profile"}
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
              {skills.length}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="truncate text-xs text-slate-500">
              {skills.length > 0
                ? skills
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
              {educations.length + projects.length}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-xs text-slate-500">
              {educations.length} education · {projects.length} projects
            </p>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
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
              {profile.professional_summary
                ? profile.professional_summary.slice(0, 140) +
                  (profile.professional_summary.length > 140 ? "..." : "")
                : "Add a professional summary to introduce your background."}
            </CardDescription>
          </CardHeader>
        </Card>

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
                View all ({resumes.length}) →
              </Link>
            </div>
            <CardDescription className="flex items-center gap-2 pt-1">
              {primaryResume ? (
                <>
                  <span className="truncate font-medium text-slate-800">
                    {primaryResume.file_name}
                  </span>
                  <Badge variant="outline" className="text-[10px]">
                    {primaryResume.parse_status}
                  </Badge>
                </>
              ) : (
                "No resume uploaded yet."
              )}
            </CardDescription>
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

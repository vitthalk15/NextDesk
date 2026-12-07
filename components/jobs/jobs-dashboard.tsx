"use client"

import { useEffect, useRef, useState, useTransition } from "react"
import Image from "next/image"
import { CheckCircle2, ExternalLink, Search, ShieldCheck } from "lucide-react"
import {
  getJobsPageData,
  toggleSaveJob,
  updateJobAppliedStatus,
  type JobsPagePayload,
} from "@/app/actions/jobs"
import { JobList, type JobListTab } from "@/components/jobs/job-list"
import { JobsSidebar } from "@/components/jobs/jobs-sidebar"
import { JobsWelcomeBanner } from "@/components/jobs/jobs-welcome-banner"
import { PlatformSelector } from "@/components/jobs/platform-selector"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { toast } from "@/components/ui/toast"
import { PLATFORM_CONFIG } from "@/lib/jobs/platforms"
import { confirmedSearchDialogResult } from "@/lib/jobs/search-dialog"
import { JOB_PLATFORMS, type JobPlatform, type JobRecord } from "@/lib/jobs/types"
import { cn } from "@/lib/utils"

interface JobsDashboardProps {
  initialData: JobsPagePayload
}

function isSafeHttpUrl(candidate: string | null | undefined): string | null {
  if (!candidate) return null
  try {
    const parsed = new URL(candidate)
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.toString()
    }
    return null
  } catch {
    return null
  }
}

export function JobsDashboard({ initialData }: JobsDashboardProps) {
  const [data, setData] = useState<JobsPagePayload>(initialData)
  const [selectedPlatforms, setSelectedPlatforms] = useState<JobPlatform[]>(
    initialData.selectedPlatforms
  )
  const [activeTab, setActiveTab] = useState<JobListTab>("all")
  const [searchQuery, setSearchQuery] = useState("")
  const [currentPage, setCurrentPage] = useState(1)
  const [savingIds, setSavingIds] = useState<Record<string, boolean>>({})
  const [confirmApplyJob, setConfirmApplyJob] = useState<JobRecord | null>(null)
  const [isConfirmingApply, setIsConfirmingApply] = useState(false)
  const [searchDialogOpen, setSearchDialogOpen] = useState(false)
  const [searchDialogError, setSearchDialogError] = useState<string | null>(null)
  const [reviewRole, setReviewRole] = useState(initialData.signals.role)
  const [reviewLocation, setReviewLocation] = useState(
    initialData.signals.preferredLocation
  )
  const [reviewJobType, setReviewJobType] = useState(initialData.signals.jobType)
  const [isPending, startTransition] = useTransition()

  // Tracks the job opened via "Apply Now" until the user returns to this tab
  const pendingReturnJobRef = useRef<{
    job: JobRecord
    openedAt: number
    sawLeave: boolean
  } | null>(null)

  const firstName =
    data.profileData.profile.full_name.trim().split(/\s+/)[0] || "there"

  useEffect(() => {
    function handleWindowBlur() {
      if (pendingReturnJobRef.current) {
        pendingReturnJobRef.current.sawLeave = true
      }
    }

    function handleReturn() {
      const pending = pendingReturnJobRef.current
      if (!pending) return
      if (document.visibilityState !== "visible") return

      const elapsed = Date.now() - pending.openedAt
      if (pending.sawLeave || elapsed >= 400) {
        pendingReturnJobRef.current = null
        setConfirmApplyJob(pending.job)
      }
    }

    function handleVisibilityChange() {
      if (document.visibilityState === "hidden") {
        if (pendingReturnJobRef.current) {
          pendingReturnJobRef.current.sawLeave = true
        }
        return
      }
      handleReturn()
    }

    window.addEventListener("blur", handleWindowBlur)
    window.addEventListener("focus", handleReturn)
    document.addEventListener("visibilitychange", handleVisibilityChange)

    return () => {
      window.removeEventListener("blur", handleWindowBlur)
      window.removeEventListener("focus", handleReturn)
      document.removeEventListener("visibilitychange", handleVisibilityChange)
    }
  }, [])

  function runConfirmedSearch(options?: { forceRefresh?: boolean }) {
    const overrides = {
      role: reviewRole.trim() || undefined,
      location: reviewLocation.trim() || undefined,
      jobType: reviewJobType.trim() || undefined,
    }

    setSearchDialogError(null)
    startTransition(async () => {
      const res = await getJobsPageData({
        platforms: selectedPlatforms,
        overrides,
        forceRefresh: options?.forceRefresh ?? true,
        allowExternalSearch: true,
        userConfirmed: true,
      })
      const outcome = confirmedSearchDialogResult({
        success: res.success && Boolean(res.data),
        error: res.error,
        jobsError: res.data?.jobsError,
      })
      if (!outcome.closeDialog) {
        setSearchDialogError(outcome.dialogError)
        if (res.success && res.data) {
          setData(res.data)
        }
        return
      }

      if (!res.data) return
      setData(res.data)
      setCurrentPage(1)
      setSearchDialogError(null)
      setSearchDialogOpen(false)

      toast.add({
        id: "jobs-search-complete",
        type: "success",
        title: "Job search complete",
        description: `Loaded ${res.data.jobs.length} matches across ${selectedPlatforms.length} ${selectedPlatforms.length === 1 ? "platform" : "platforms"}.`,
      })
    })
  }

  function handleTogglePlatform(platform: JobPlatform) {
    const isCurrentlySelected = selectedPlatforms.includes(platform)
    if (isCurrentlySelected && selectedPlatforms.length === 1) {
      toast.add({
        id: "platform-required",
        type: "info",
        title: "At least one platform required",
        description:
          "Keep at least one job platform selected to view matches.",
      })
      return
    }

    const nextPlatforms = isCurrentlySelected
      ? selectedPlatforms.filter((p) => p !== platform)
      : [...selectedPlatforms, platform]

    setSelectedPlatforms(nextPlatforms)
    setCurrentPage(1)

    // Filter cached jobs without triggering an unconfirmed external Brave Search
    startTransition(async () => {
      const res = await getJobsPageData({
        platforms: nextPlatforms,
        allowExternalSearch: false,
      })
      if (res.success && res.data) {
        setData(res.data)
      }
    })
  }

  function handleSelectAllPlatforms() {
    const all = [...JOB_PLATFORMS]
    setSelectedPlatforms(all)
    setCurrentPage(1)
    startTransition(async () => {
      const res = await getJobsPageData({
        platforms: all,
        allowExternalSearch: false,
      })
      if (res.success && res.data) {
        setData(res.data)
      }
    })
  }

  function handleOpenSearchConsent() {
    setSearchDialogOpen(true)
  }

  async function handleToggleSave(job: JobRecord) {
    if (savingIds[job.id]) return
    const nextSaved = !job.saved_status

    setSavingIds((prev) => ({ ...prev, [job.id]: true }))
    setData((prev) => ({
      ...prev,
      jobs: prev.jobs.map((item) =>
        item.id === job.id ? { ...item, saved_status: nextSaved } : item
      ),
    }))

    const res = await toggleSaveJob(job.id, nextSaved)

    setSavingIds((prev) => {
      const next = { ...prev }
      delete next[job.id]
      return next
    })

    if (!res.success) {
      setData((prev) => ({
        ...prev,
        jobs: prev.jobs.map((item) =>
          item.id === job.id ? { ...item, saved_status: job.saved_status } : item
        ),
      }))
      toast.add({
        type: "error",
        title: "Could not save job",
        description: res.error ?? "Please try again.",
      })
      return
    }

    if (nextSaved) {
      setData((prev) => ({
        ...prev,
        recentActivity: [
          {
            id: `saved-${job.id}-${Date.now()}`,
            type: "saved" as const,
            title: `Saved ${job.title}`,
            subtitle: `${job.company} · ${job.match_score}% match`,
            timestamp: new Date().toISOString(),
          },
          ...prev.recentActivity.filter(
            (a) => !a.id.startsWith(`saved-${job.id}`)
          ),
        ].slice(0, 5),
      }))
    }

    toast.add({
      type: "success",
      title: nextSaved ? "Job saved" : "Removed from saved",
      description: `${job.title} at ${job.company}`,
    })
  }

  function handleApply(job: JobRecord) {
    const safeUrl = isSafeHttpUrl(job.job_url)
    if (!safeUrl) {
      toast.add({
        id: `invalid-url-${job.id}`,
        type: "error",
        title: "Invalid job link",
        description: "This listing does not have a valid external application URL.",
      })
      return
    }

    window.open(safeUrl, "_blank", "noopener,noreferrer")

    if (job.applied_status !== "not_applied") {
      return
    }

    pendingReturnJobRef.current = {
      job,
      openedAt: Date.now(),
      sawLeave: document.visibilityState === "hidden",
    }
  }

  async function handleConfirmApplied() {
    if (!confirmApplyJob) return
    const targetJob = confirmApplyJob
    setIsConfirmingApply(true)

    setData((prev) => ({
      ...prev,
      jobs: prev.jobs.map((item) =>
        item.id === targetJob.id ? { ...item, applied_status: "applied" } : item
      ),
      recentActivity: [
        {
          id: `applied-${targetJob.id}-${Date.now()}`,
          type: "applied" as const,
          title: `Applied to ${targetJob.company}`,
          subtitle: `${targetJob.title} · applied`,
          timestamp: new Date().toISOString(),
        },
        ...prev.recentActivity,
      ].slice(0, 5),
    }))

    const res = await updateJobAppliedStatus(targetJob.id, "applied")
    setIsConfirmingApply(false)
    setConfirmApplyJob(null)

    if (!res.success) {
      setData((prev) => ({
        ...prev,
        jobs: prev.jobs.map((item) =>
          item.id === targetJob.id
            ? { ...item, applied_status: targetJob.applied_status }
            : item
        ),
      }))
      toast.add({
        type: "error",
        title: "Could not update status",
        description: res.error ?? "Please try again.",
      })
      return
    }

    toast.add({
      type: "success",
      title: "Marked as applied",
      description: `${targetJob.title} at ${targetJob.company}`,
    })
  }

  const confirmPlatformMeta = confirmApplyJob
    ? PLATFORM_CONFIG[confirmApplyJob.platform]
    : null

  return (
    <div className="mx-auto w-full max-w-7xl space-y-6">
      <JobsWelcomeBanner
        firstName={firstName}
        signals={data.signals}
        fromCache={data.fromCache}
        lastFetchedAt={data.lastFetchedAt}
        hasCachedJobs={data.jobs.length > 0}
        isRefreshing={isPending}
        onRefresh={handleOpenSearchConsent}
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_300px] lg:items-start">
        <div className="min-w-0 space-y-6">
          <PlatformSelector
            selectedPlatforms={selectedPlatforms}
            queries={data.queries}
            disabled={isPending}
            onTogglePlatform={handleTogglePlatform}
            onSelectAll={handleSelectAllPlatforms}
          />

          {data.requiresSearchConsent && !data.jobsError && (
            <Card className="gap-0 rounded-xl border-[#168BFF]/30 bg-sky-50/40 py-0 shadow-none">
              <CardContent className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
                    <ShieldCheck className="size-4 text-[#168BFF]" />
                    {data.jobs.length === 0
                      ? "Ready to search live job boards"
                      : "Fresh job search available"}
                  </div>
                  <p className="text-xs leading-relaxed text-slate-600">
                    Review your search terms ({reviewRole}
                    {reviewLocation ? ` · ${reviewLocation}` : ""} ·{" "}
                    {reviewJobType}) before sending them to Brave Search. Your
                    full profile and resume are never transmitted.
                  </p>
                </div>
                <Button
                  type="button"
                  size="lg"
                  disabled={isPending}
                  onClick={handleOpenSearchConsent}
                  className="h-9 shrink-0 rounded-lg bg-[#168BFF] px-4 text-xs font-medium text-white hover:bg-[#0f7ae5]"
                >
                  <Search className="size-3.5" />
                  Review & Search Jobs
                </Button>
              </CardContent>
            </Card>
          )}

          <JobList
            jobs={data.jobs}
            isLoading={isPending}
            error={data.jobsError ?? null}
            warning={data.fetchWarning}
            activeTab={activeTab}
            searchQuery={searchQuery}
            currentPage={currentPage}
            savingIds={savingIds}
            onTabChange={(tab) => {
              setActiveTab(tab)
              setCurrentPage(1)
            }}
            onSearchChange={(q) => {
              setSearchQuery(q)
              setCurrentPage(1)
            }}
            onPageChange={setCurrentPage}
            onRetry={handleOpenSearchConsent}
            onResetFilters={() => {
              setActiveTab("all")
              setSearchQuery("")
              setCurrentPage(1)
            }}
            onToggleSave={handleToggleSave}
            onApply={handleApply}
          />
        </div>

        <JobsSidebar
          profileData={data.profileData}
          recentActivity={data.recentActivity}
        />
      </div>

      {/* Confirmation Popup when returning from Apply Now */}
      <Dialog
        open={Boolean(confirmApplyJob)}
        onOpenChange={(open) => {
          if (!open && !isConfirmingApply) {
            setConfirmApplyJob(null)
          }
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader className="space-y-2">
            <DialogTitle className="font-sans text-base font-semibold text-slate-900">
              Have you applied to this job?
            </DialogTitle>
            <DialogDescription className="text-xs leading-relaxed text-slate-600">
              Let us know if you completed your application so we can track it
              in your activity and application status.
            </DialogDescription>
          </DialogHeader>

          {confirmApplyJob && confirmPlatformMeta && (
            <div className="flex items-start gap-3 rounded-xl border border-slate-200/90 bg-slate-50/70 p-3.5">
              <span className="flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-white p-1.5">
                <Image
                  src={confirmPlatformMeta.logoSrc}
                  alt={`${confirmPlatformMeta.name} logo`}
                  width={22}
                  height={22}
                  className="size-full object-contain"
                />
              </span>
              <div className="min-w-0 flex-1 space-y-1">
                <p className="truncate text-sm font-semibold text-slate-900">
                  {confirmApplyJob.title}
                </p>
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
                  <span className="font-medium text-slate-800">
                    {confirmApplyJob.company}
                  </span>
                  <Badge
                    variant="outline"
                    className={cn(
                      "h-5 rounded-md px-2 text-[10px] font-semibold",
                      confirmPlatformMeta.badgeClass
                    )}
                  >
                    {confirmPlatformMeta.name}
                  </Badge>
                </div>
              </div>
              {isSafeHttpUrl(confirmApplyJob.job_url) && (
                <a
                  href={isSafeHttpUrl(confirmApplyJob.job_url) ?? "#"}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Re-open job posting"
                  className="shrink-0 rounded-md p-1.5 text-slate-400 transition-colors hover:bg-white hover:text-[#168BFF]"
                >
                  <ExternalLink className="size-3.5" />
                </a>
              )}
            </div>
          )}

          <DialogFooter className="gap-2 sm:gap-2">
            <Button
              type="button"
              variant="outline"
              size="lg"
              disabled={isConfirmingApply}
              onClick={() => setConfirmApplyJob(null)}
              className="h-9 rounded-lg border-slate-200 bg-white px-4 text-xs font-medium text-slate-700"
            >
              No, not yet
            </Button>
            <Button
              type="button"
              size="lg"
              disabled={isConfirmingApply}
              onClick={handleConfirmApplied}
              className="h-9 rounded-lg bg-[#168BFF] px-4 text-xs font-medium text-white hover:bg-[#0f7ae5]"
            >
              <CheckCircle2 className="size-3.5" />
              {isConfirmingApply ? "Saving..." : "Yes, I applied"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Explicit Search Consent & Criteria Review Dialog */}
      <Dialog
        open={searchDialogOpen}
        onOpenChange={(open) => {
          if (!isPending) {
            setSearchDialogOpen(open)
            if (!open) setSearchDialogError(null)
          }
        }}
      >
        <DialogContent className="sm:max-w-lg">
          <DialogHeader className="space-y-2">
            <DialogTitle className="flex items-center gap-2 font-sans text-base font-semibold text-slate-900">
              <ShieldCheck className="size-4 text-[#168BFF]" />
              Review & Confirm Job Search
            </DialogTitle>
            <DialogDescription className="text-xs leading-relaxed text-slate-600">
              Only the search terms below (plus your top relevant skills and
              selected platforms) will be sent to Brave Search. Your full profile
              and resume are never shared.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-1">
            <div className="space-y-1">
              <label
                htmlFor="job-search-role"
                className="text-xs font-medium text-slate-700"
              >
                Target Role
              </label>
              <Input
                id="job-search-role"
                value={reviewRole}
                onChange={(e) => setReviewRole(e.target.value)}
                placeholder="e.g. Senior Frontend Engineer"
                className="h-9 text-xs"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <label
                  htmlFor="job-search-location"
                  className="text-xs font-medium text-slate-700"
                >
                  Location / Remote
                </label>
                <Input
                  id="job-search-location"
                  value={reviewLocation}
                  onChange={(e) => setReviewLocation(e.target.value)}
                  placeholder="e.g. Remote, San Francisco"
                  className="h-9 text-xs"
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="job-search-type"
                  className="text-xs font-medium text-slate-700"
                >
                  Job Type
                </label>
                <Input
                  id="job-search-type"
                  value={reviewJobType}
                  onChange={(e) => setReviewJobType(e.target.value)}
                  placeholder="e.g. Full-time, Internship"
                  className="h-9 text-xs"
                />
              </div>
            </div>

            <div className="rounded-lg border border-slate-200/80 bg-slate-50/70 p-3 text-xs text-slate-600">
              <div className="font-medium text-slate-800">
                Selected Platforms ({selectedPlatforms.length}):{" "}
                <span className="font-normal text-slate-600">
                  {selectedPlatforms
                    .map((p) => PLATFORM_CONFIG[p].name)
                    .join(", ")}
                </span>
              </div>
              {data.signals.techStack.length > 0 && (
                <div className="mt-1.5 flex flex-wrap items-center gap-1">
                  <span className="text-[11px] text-slate-500">Skills:</span>
                  {data.signals.techStack.slice(0, 5).map((tech) => (
                    <Badge
                      key={tech}
                      variant="secondary"
                      className="rounded-md bg-white px-2 py-0.5 text-[10px] font-medium text-slate-700"
                    >
                      {tech}
                    </Badge>
                  ))}
                </div>
              )}
            </div>
            {searchDialogError ? (
              <p
                role="alert"
                className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs leading-relaxed text-red-800"
              >
                {searchDialogError}
              </p>
            ) : null}
          </div>

          <DialogFooter className="gap-2 sm:gap-2">
            <Button
              type="button"
              variant="outline"
              size="lg"
              disabled={isPending}
              onClick={() => setSearchDialogOpen(false)}
              className="h-9 rounded-lg border-slate-200 bg-white px-4 text-xs font-medium text-slate-700"
            >
              Cancel
            </Button>
            <Button
              type="button"
              size="lg"
              disabled={isPending}
              onClick={() => runConfirmedSearch({ forceRefresh: true })}
              className="h-9 rounded-lg bg-[#168BFF] px-4 text-xs font-medium text-white hover:bg-[#0f7ae5]"
            >
              <Search className="size-3.5" />
              {isPending ? "Searching..." : searchDialogError ? "Retry search" : "Confirm & Search Jobs"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

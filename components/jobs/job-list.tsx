"use client"

import { useRef } from "react"
import {
  AlertCircle,
  Bookmark,
  Briefcase,
  RefreshCw,
  Search,
  SearchX,
  Sparkles,
} from "lucide-react"
import { JobCard } from "@/components/jobs/job-card"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import { Input } from "@/components/ui/input"
import {
  Pagination,
  PaginationContent,
  PaginationEllipsis,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
} from "@/components/ui/pagination"
import { Skeleton } from "@/components/ui/skeleton"
import type { JobRecord } from "@/lib/jobs/types"
import { cn } from "@/lib/utils"

export type JobListTab = "all" | "saved"

export const JOBS_PAGE_SIZE = 10

interface JobListProps {
  jobs: JobRecord[]
  isLoading: boolean
  error: string | null
  warning?: string
  activeTab: JobListTab
  searchQuery: string
  currentPage: number
  savingIds: Record<string, boolean>
  onTabChange: (tab: JobListTab) => void
  onSearchChange: (value: string) => void
  onPageChange: (page: number) => void
  onRetry: () => void
  onResetFilters: () => void
  onToggleSave: (job: JobRecord) => void
  onApply: (job: JobRecord) => void
}

function getPageNumbers(current: number, total: number): Array<number | "ellipsis"> {
  if (total <= 5) {
    return Array.from({ length: total }, (_, i) => i + 1)
  }

  const pages: Array<number | "ellipsis"> = [1]
  if (current > 3) pages.push("ellipsis")

  const start = Math.max(2, current - 1)
  const end = Math.min(total - 1, current + 1)
  for (let p = start; p <= end; p += 1) {
    pages.push(p)
  }

  if (current < total - 2) pages.push("ellipsis")
  pages.push(total)
  return pages
}

export function JobListSkeleton() {
  return (
    <div
      className="flex flex-col gap-3"
      aria-busy="true"
      aria-label="Loading job matches"
    >
      {[0, 1, 2, 3].map((idx) => (
        <Card
          key={idx}
          className="gap-0 rounded-xl border-slate-200/90 bg-white py-0 shadow-none"
        >
          <CardContent className="flex flex-col gap-4 p-4 sm:p-5 md:flex-row md:items-center md:justify-between md:gap-6">
            <div className="flex min-w-0 flex-1 items-start gap-4">
              <Skeleton className="size-12 shrink-0 rounded-xl" />
              <div className="min-w-0 flex-1 space-y-2">
                <Skeleton className="h-4 w-52" />
                <Skeleton className="h-3.5 w-32" />
                <div className="flex flex-wrap gap-3 pt-1">
                  <Skeleton className="h-3.5 w-20" />
                  <Skeleton className="h-3.5 w-24" />
                  <Skeleton className="h-3.5 w-20" />
                  <Skeleton className="h-3.5 w-24" />
                </div>
                <div className="flex gap-1.5 pt-1">
                  <Skeleton className="h-5 w-20 rounded-md" />
                  <Skeleton className="h-5 w-20 rounded-md" />
                  <Skeleton className="h-5 w-16 rounded-md" />
                </div>
              </div>
            </div>

            <div className="flex flex-col gap-3 border-t border-slate-100 pt-3 sm:flex-row sm:items-center sm:justify-between md:shrink-0 md:gap-6 md:border-t-0 md:pt-0">
              <div className="space-y-1.5 sm:w-40 md:w-36">
                <Skeleton className="h-3.5 w-20" />
                <Skeleton className="h-1.5 w-full rounded-full" />
                <Skeleton className="h-3 w-24" />
                <Skeleton className="h-3 w-20" />
              </div>
              <div className="flex flex-row gap-2 md:w-32 md:flex-col">
                <Skeleton className="h-9 flex-1 rounded-lg md:w-full md:flex-none" />
                <Skeleton className="h-9 flex-1 rounded-lg md:w-full md:flex-none" />
              </div>
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  )
}

export function JobList({
  jobs,
  isLoading,
  error,
  warning,
  activeTab,
  searchQuery,
  currentPage,
  savingIds,
  onTabChange,
  onSearchChange,
  onPageChange,
  onRetry,
  onResetFilters,
  onToggleSave,
  onApply,
}: JobListProps) {
  const sectionRef = useRef<HTMLElement>(null)
  const savedCount = jobs.filter((j) => j.saved_status).length
  const queryLower = searchQuery.trim().toLowerCase()

  const visibleJobs = jobs.filter((job) => {
    if (activeTab === "saved" && !job.saved_status) return false
    if (!queryLower) return true
    const haystack = [
      job.title,
      job.company,
      job.location ?? "",
      job.platform,
      ...job.tags,
    ]
      .join(" ")
      .toLowerCase()
    return haystack.includes(queryLower)
  })

  const totalPages = Math.max(1, Math.ceil(visibleJobs.length / JOBS_PAGE_SIZE))
  const safePage = Math.min(Math.max(1, currentPage), totalPages)
  const startIdx = (safePage - 1) * JOBS_PAGE_SIZE
  const paginatedJobs = visibleJobs.slice(startIdx, startIdx + JOBS_PAGE_SIZE)
  const pageNumbers = getPageNumbers(safePage, totalPages)

  function handleSelectPage(nextPage: number) {
    if (nextPage < 1 || nextPage > totalPages || nextPage === safePage) return
    onPageChange(nextPage)
    sectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })
  }

  return (
    <section
      ref={sectionRef}
      aria-label="Top job matches"
      className="space-y-4"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <Sparkles className="size-4 text-[#168BFF]" />
            Top Job Matches
          </h3>
          <p className="text-xs text-slate-500">
            Ranked by match score against your skills, experience, and location
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-200/90 bg-slate-50 p-0.5">
            <button
              type="button"
              onClick={() => onTabChange("all")}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
                activeTab === "all"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              )}
            >
              <Briefcase className="size-3.5" />
              All ({jobs.length})
            </button>
            <button
              type="button"
              onClick={() => onTabChange("saved")}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
                activeTab === "saved"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              )}
            >
              <Bookmark className="size-3.5" />
              Saved ({savedCount})
            </button>
          </div>

          <div className="relative w-full sm:w-56">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-slate-400" />
            <Input
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Filter title, company, tag..."
              aria-label="Filter job matches"
              className="h-8 rounded-lg border-slate-200 bg-white pl-8 text-xs"
            />
          </div>
        </div>
      </div>

      {warning && !error && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-3 text-xs text-amber-900"
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0 text-amber-600" />
          <div className="flex-1">{warning}</div>
        </div>
      )}

      {isLoading ? (
        <JobListSkeleton />
      ) : error ? (
        <Card className="gap-0 border-red-200 bg-red-50/60 py-0 shadow-none">
          <CardContent className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <AlertCircle className="mt-0.5 size-4 shrink-0 text-red-600" />
              <div className="space-y-1">
                <p className="text-sm font-semibold text-red-900">
                  Unable to load job matches
                </p>
                <p className="text-xs text-red-700">{error}</p>
              </div>
            </div>
            <Button
              type="button"
              variant="outline"
              size="lg"
              onClick={onRetry}
              className="h-8 shrink-0 border-red-300 bg-white text-xs font-medium text-red-700 hover:bg-red-50"
            >
              <RefreshCw className="size-3.5" />
              Retry
            </Button>
          </CardContent>
        </Card>
      ) : visibleJobs.length === 0 ? (
        <Empty className="border border-slate-200/90 bg-slate-50/40 py-12">
          <EmptyHeader>
            <EmptyMedia
              variant="icon"
              className="size-10 rounded-xl bg-white ring-1 ring-slate-200"
            >
              <SearchX className="size-5 text-slate-400" />
            </EmptyMedia>
            <EmptyTitle className="font-sans text-sm font-semibold text-slate-900">
              {activeTab === "saved"
                ? "No saved jobs yet"
                : queryLower
                  ? "No matching jobs for your filter"
                  : "No job matches found"}
            </EmptyTitle>
            <EmptyDescription>
              {activeTab === "saved"
                ? "Bookmark promising roles from your matches to keep them handy here."
                : queryLower
                  ? "Try clearing your text filter or selecting more platforms."
                  : "We could not find open listings for your current platform selection. Try refreshing or broadening your profile skills."}
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent className="flex-row justify-center">
            {(activeTab === "saved" || queryLower) && (
              <Button
                type="button"
                variant="outline"
                size="lg"
                onClick={onResetFilters}
                className="h-8 rounded-lg border-slate-200 bg-white text-xs"
              >
                Show all matches
              </Button>
            )}
            <Button
              type="button"
              size="lg"
              onClick={onRetry}
              className="h-8 rounded-lg bg-[#168BFF] text-xs text-white hover:bg-[#0f7ae5]"
            >
              <RefreshCw className="size-3.5" />
              Refresh Search
            </Button>
          </EmptyContent>
        </Empty>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-col gap-3">
            {paginatedJobs.map((job) => (
              <JobCard
                key={job.id}
                job={job}
                isSaving={Boolean(savingIds[job.id])}
                onToggleSave={onToggleSave}
                onApply={onApply}
              />
            ))}
          </div>

          {/* List Pagination Footer (10 per page) */}
          <div className="flex flex-col items-center justify-between gap-3 border-t border-slate-200/80 pt-4 sm:flex-row">
            <p className="text-xs text-slate-500">
              Showing{" "}
              <span className="font-medium text-slate-700">
                {startIdx + 1}–{Math.min(startIdx + JOBS_PAGE_SIZE, visibleJobs.length)}
              </span>{" "}
              of{" "}
              <span className="font-medium text-slate-700">
                {visibleJobs.length}
              </span>{" "}
              {visibleJobs.length === 1 ? "job" : "jobs"}
            </p>

            {totalPages > 1 && (
              <Pagination className="mx-0 w-auto justify-end">
                <PaginationContent>
                  <PaginationItem>
                    <PaginationPrevious
                      href="#top-job-matches"
                      onClick={(e) => {
                        e.preventDefault()
                        handleSelectPage(safePage - 1)
                      }}
                      aria-disabled={safePage === 1}
                      className={cn(
                        "h-8 rounded-lg text-xs",
                        safePage === 1 && "pointer-events-none opacity-40"
                      )}
                    />
                  </PaginationItem>

                  {pageNumbers.map((pageEntry, index) =>
                    pageEntry === "ellipsis" ? (
                      <PaginationItem key={`ellipsis-${index}`}>
                        <PaginationEllipsis />
                      </PaginationItem>
                    ) : (
                      <PaginationItem key={pageEntry}>
                        <PaginationLink
                          href={`#page-${pageEntry}`}
                          isActive={pageEntry === safePage}
                          onClick={(e) => {
                            e.preventDefault()
                            handleSelectPage(pageEntry)
                          }}
                          className={cn(
                            "size-8 rounded-lg text-xs font-medium",
                            pageEntry === safePage &&
                              "border-[#168BFF]/40 bg-[#168BFF]/10 text-[#168BFF]"
                          )}
                        >
                          {pageEntry}
                        </PaginationLink>
                      </PaginationItem>
                    )
                  )}

                  <PaginationItem>
                    <PaginationNext
                      href="#top-job-matches"
                      onClick={(e) => {
                        e.preventDefault()
                        handleSelectPage(safePage + 1)
                      }}
                      aria-disabled={safePage === totalPages}
                      className={cn(
                        "h-8 rounded-lg text-xs",
                        safePage === totalPages &&
                          "pointer-events-none opacity-40"
                      )}
                    />
                  </PaginationItem>
                </PaginationContent>
              </Pagination>
            )}
          </div>
        </div>
      )}
    </section>
  )
}

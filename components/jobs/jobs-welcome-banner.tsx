"use client"

import Link from "next/link"
import { formatDistanceToNow } from "date-fns"
import {
  Briefcase,
  Clock,
  GraduationCap,
  MapPin,
  RefreshCw,
  SlidersHorizontal,
  Sparkles,
} from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import type { JobSearchSignals } from "@/lib/jobs/types"
import { cn } from "@/lib/utils"

interface JobsWelcomeBannerProps {
  firstName: string
  signals: JobSearchSignals
  fromCache: boolean
  lastFetchedAt: string | null
  hasCachedJobs: boolean
  isRefreshing: boolean
  onRefresh: () => void
}

export function JobsWelcomeBanner({
  firstName,
  signals,
  fromCache,
  lastFetchedAt,
  hasCachedJobs,
  isRefreshing,
  onRefresh,
}: JobsWelcomeBannerProps) {
  const parsedFetchedMs = lastFetchedAt ? Date.parse(lastFetchedAt) : Number.NaN
  const syncedLabel = !Number.isNaN(parsedFetchedMs)
    ? `Synced ${formatDistanceToNow(new Date(parsedFetchedMs), { addSuffix: true })}`
    : "Ready to search"

  return (
    <section
      aria-label="Jobs overview"
      className="rounded-xl border border-slate-200/90 bg-gradient-to-br from-slate-50/90 via-white to-sky-50/40 p-5"
    >
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <Badge
              variant="outline"
              className="border-[#168BFF]/25 bg-[#168BFF]/8 text-[11px] font-medium text-[#168BFF]"
            >
              <Sparkles className="size-3" />
              AI Job Agent
            </Badge>
            <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
              <Clock className="size-3 text-slate-400" />
              {syncedLabel}
              {fromCache ? " · Cached (6h)" : ""}
            </span>
          </div>

          <div>
            <h2 className="font-heading text-2xl leading-tight font-normal tracking-tight text-slate-900">
              Welcome back, {firstName}
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">
              Curated live job matches tailored from your profile skills,
              experience, education, and preferred location.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-0.5 text-xs text-slate-600">
            <span className="inline-flex items-center gap-1.5 rounded-md border border-slate-200/80 bg-white px-2.5 py-1 font-medium text-slate-700">
              <Briefcase className="size-3.5 text-[#168BFF]" />
              {signals.role}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-md border border-slate-200/80 bg-white px-2.5 py-1 text-slate-600">
              <MapPin className="size-3.5 text-slate-400" />
              {signals.preferredLocation || "Remote / Flexible"}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-md border border-slate-200/80 bg-white px-2.5 py-1 text-slate-600">
              <GraduationCap className="size-3.5 text-slate-400" />
              {signals.experienceLevel}
            </span>
            {signals.techStack.slice(0, 3).map((tech) => (
              <Badge
                key={tech}
                variant="secondary"
                className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700"
              >
                {tech}
              </Badge>
            ))}
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="lg"
            render={<Link href="/dashboard/profile" />}
            className="h-8 rounded-lg border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <SlidersHorizontal className="size-3.5" />
            Tune Profile
          </Button>

          <Button
            type="button"
            size="lg"
            disabled={isRefreshing}
            onClick={onRefresh}
            className="h-8 rounded-lg bg-[#168BFF] px-3.5 text-xs font-medium text-white hover:bg-[#0f7ae5]"
          >
            <RefreshCw
              className={cn("size-3.5", isRefreshing && "animate-spin")}
            />
            {isRefreshing
              ? "Searching..."
              : hasCachedJobs
                ? "Refresh Jobs"
                : "Search Jobs"}
          </Button>
        </div>
      </div>
    </section>
  )
}

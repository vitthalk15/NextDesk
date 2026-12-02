"use client"

import { useState } from "react"
import Image from "next/image"
import {
  Banknote,
  Bookmark,
  BookmarkCheck,
  Briefcase,
  Building2,
  CheckCircle2,
  ExternalLink,
  GraduationCap,
  Loader2,
  MapPin,
  Wifi,
} from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { PLATFORM_CONFIG } from "@/lib/jobs/platforms"
import type { JobRecord } from "@/lib/jobs/types"
import { cn } from "@/lib/utils"

interface JobCardProps {
  job: JobRecord
  isSaving?: boolean
  onToggleSave: (job: JobRecord) => void
  onApply: (job: JobRecord) => void
}

function safeCodePoint(code: number): string {
  if (!Number.isFinite(code) || code < 0 || code > 0x10ffff) return ""
  try {
    return String.fromCodePoint(code)
  } catch {
    return ""
  }
}

function cleanDisplayText(raw: string): string {
  return raw
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => safeCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/gi, (_, dec) => safeCodePoint(parseInt(dec, 10)))
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&nbsp;/gi, " ")
    .replace(/&ndash;/gi, "–")
    .replace(/&mdash;/gi, "—")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim()
}

const ATS_HOSTS = [
  "greenhouse.io",
  "lever.co",
  "workable.com",
  "wellfound.com",
  "angellist.com",
]

function isAtsLogoUrl(urlString: string | null): boolean {
  if (!urlString) return false
  if (urlString.includes("external_greenhouse_job_boards/logos")) {
    return false
  }
  try {
    const host = new URL(urlString).hostname.toLowerCase()
    return ATS_HOSTS.some((d) => host === d || host.endsWith(`.${d}`))
  } catch {
    return false
  }
}

function getRealCompanyLogoUrl(
  storedLogo: string | null,
  company: string
): string | null {
  if (storedLogo && !isAtsLogoUrl(storedLogo)) {
    return storedLogo
  }
  const cleaned = company
    .toLowerCase()
    .replace(/\b(inc|llc|ltd|corp|corporation|co|gmbh|plc|limited)\b/g, " ")
    .replace(/[^a-z0-9.-]+/g, " ")
    .trim()
  if (!cleaned) return null
  const domainMatch = cleaned.match(/\b([a-z0-9-]+\.(?:com|io|ai|co|org|net|dev|uk))\b/)
  const domain = domainMatch ? domainMatch[1] : `${cleaned.replace(/[\s.-]+/g, "")}.com`
  return `https://icons.duckduckgo.com/ip3/${domain}.ico`
}

function getMatchTone(score: number) {
  if (score >= 80) {
    return {
      bar: "bg-emerald-500",
      text: "text-emerald-600",
      label: "Excellent match",
    }
  }
  if (score >= 70) {
    return {
      bar: "bg-emerald-500",
      text: "text-emerald-600",
      label: "Strong match",
    }
  }
  if (score >= 50) {
    return {
      bar: "bg-[#168BFF]",
      text: "text-[#168BFF]",
      label: "Good match",
    }
  }
  return {
    bar: "bg-red-500",
    text: "text-red-600",
    label: "Fair match",
  }
}

function formatPostedRelative(dateString: string | null | undefined): string {
  if (!dateString) return "Posted recently"
  const timestamp = Date.parse(dateString)
  if (Number.isNaN(timestamp)) return "Posted recently"
  const diffMs = Math.max(0, Date.now() - timestamp)
  const diffMinutes = Math.floor(diffMs / 60_000)
  if (diffMinutes < 1) return "Posted just now"
  if (diffMinutes < 60) return `Posted ${diffMinutes}m ago`
  const diffHours = Math.floor(diffMinutes / 60)
  if (diffHours < 24) return `Posted ${diffHours}h ago`
  const diffDays = Math.floor(diffHours / 24)
  if (diffDays < 30) return `Posted ${diffDays}d ago`
  const diffMonths = Math.floor(diffDays / 30)
  return `Posted ${diffMonths}mo ago`
}

function getCompanyInitials(company: string): string {
  const words = company.trim().split(/\s+/).filter(Boolean)
  if (words.length === 0) return "JB"
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase()
  return `${words[0][0]}${words[1][0]}`.toUpperCase()
}

export function JobCard({
  job,
  isSaving = false,
  onToggleSave,
  onApply,
}: JobCardProps) {
  const [logoFailed, setLogoFailed] = useState(false)
  const platformMeta = PLATFORM_CONFIG[job.platform]
  const matchTone = getMatchTone(job.match_score)
  const isApplied = job.applied_status !== "not_applied"
  const cleanTitle = cleanDisplayText(job.title)
  const resolvedLogoUrl = getRealCompanyLogoUrl(job.company_logo, job.company)
  const clampedScore = Math.min(100, Math.max(0, job.match_score))
  const visibleTags = job.tags.slice(0, 3)
  const extraTagCount = Math.max(0, job.tags.length - 3)
  const isRemote =
    job.job_type?.toLowerCase().includes("remote") ||
    job.location?.toLowerCase().includes("remote")
  const postedLabel = formatPostedRelative(job.fetched_at || job.created_at)

  return (
    <Card className="gap-0 rounded-xl border-slate-200/90 bg-white py-0 shadow-none transition-colors hover:border-slate-300">
      <CardContent className="flex flex-col gap-4 p-4 sm:p-5 md:flex-row md:items-center md:justify-between md:gap-6">
        {/* Left: Company Logo + Title, Company, Metadata, Tags */}
        <div className="flex min-w-0 flex-1 items-start gap-3.5 sm:gap-4">
          {resolvedLogoUrl && !logoFailed ? (
            <div className="flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-slate-200/90 bg-white p-1.5">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={resolvedLogoUrl}
                alt={`${job.company} logo`}
                className="size-full object-contain"
                onError={() => setLogoFailed(true)}
              />
            </div>
          ) : (
            <div className="flex size-12 shrink-0 items-center justify-center rounded-xl border border-slate-200/90 bg-slate-50 text-sm font-bold text-slate-600">
              {getCompanyInitials(job.company) || (
                <Building2 className="size-5 text-slate-400" />
              )}
            </div>
          )}

          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <h4 className="truncate text-[15px] leading-snug font-semibold text-slate-900">
                {cleanTitle}
              </h4>
              {isApplied && (
                <Badge
                  variant="outline"
                  className="border-emerald-200 bg-emerald-50 text-[10px] font-medium text-emerald-700"
                >
                  <CheckCircle2 className="size-3" />
                  Applied
                </Badge>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600">
              <span className="truncate font-medium text-slate-700">
                {job.company}
              </span>
              <Badge
                variant="outline"
                className={cn(
                  "h-5 gap-1.5 rounded-md px-2 text-[10px] font-semibold",
                  platformMeta.badgeClass
                )}
              >
                <Image
                  src={platformMeta.logoSrc}
                  alt={`${platformMeta.name} logo`}
                  width={12}
                  height={12}
                  className="size-3 shrink-0 rounded-[2px] object-contain"
                />
                {platformMeta.name}
              </Badge>
            </div>

            {/* Inline Metadata Row */}
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-0.5 text-xs text-slate-500">
              <span className="inline-flex min-w-0 items-center gap-1.5">
                {isRemote ? (
                  <Wifi className="size-3.5 shrink-0 text-slate-400" />
                ) : (
                  <Briefcase className="size-3.5 shrink-0 text-slate-400" />
                )}
                <span className="truncate">{job.job_type || "Type unlisted"}</span>
              </span>

              <span className="inline-flex min-w-0 items-center gap-1.5">
                <Banknote className="size-3.5 shrink-0 text-slate-400" />
                <span className="truncate">{job.salary || "Salary unlisted"}</span>
              </span>

              <span className="inline-flex min-w-0 items-center gap-1.5">
                <GraduationCap className="size-3.5 shrink-0 text-slate-400" />
                <span className="truncate">
                  {job.experience_level || "Level unlisted"}
                </span>
              </span>

              <span className="inline-flex min-w-0 items-center gap-1.5">
                <MapPin className="size-3.5 shrink-0 text-slate-400" />
                <span className="truncate">
                  {job.location || "Location unlisted"}
                </span>
              </span>
            </div>

            {/* Skill Tags Row */}
            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              {visibleTags.length > 0 ? (
                <>
                  {visibleTags.map((tag) => (
                    <Badge
                      key={tag}
                      variant="secondary"
                      className="rounded-md bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-700"
                    >
                      {tag}
                    </Badge>
                  ))}
                  {extraTagCount > 0 && (
                    <Badge
                      variant="secondary"
                      className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600"
                    >
                      +{extraTagCount}
                    </Badge>
                  )}
                </>
              ) : (
                <span className="text-[11px] text-slate-400">
                  Matched via profile role & skills
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Right: Match Score + Stacked Actions */}
        <div className="flex flex-col gap-3 border-t border-slate-100 pt-3 sm:flex-row sm:items-center sm:justify-between md:w-auto md:shrink-0 md:gap-6 md:border-t-0 md:pt-0">
          {/* Match Indicator & Posted Time */}
          <div className="flex w-full flex-col gap-1.5 sm:w-40 md:w-36">
            <span className="text-xs font-semibold text-slate-900 tabular-nums">
              {clampedScore}% Match
            </span>
            <div
              className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100"
              role="progressbar"
              aria-valuenow={clampedScore}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label={`Match score ${clampedScore}%`}
            >
              <div
                className={cn("h-full rounded-full transition-all", matchTone.bar)}
                style={{ width: `${clampedScore}%` }}
              />
            </div>
            <span className={cn("text-[11px] font-medium", matchTone.text)}>
              {matchTone.label}
            </span>
            <span className="text-[11px] text-slate-400">{postedLabel}</span>
          </div>

          {/* Stacked Action Buttons */}
          <div className="flex flex-row gap-2 sm:w-auto md:w-32 md:flex-col">
            <Button
              type="button"
              size="lg"
              onClick={() => onApply(job)}
              className="h-9 flex-1 rounded-lg bg-[#168BFF] px-3.5 text-xs font-medium text-white hover:bg-[#0f7ae5] md:w-full md:flex-none"
            >
              Apply Now
              <ExternalLink className="size-3.5" />
            </Button>

            <Button
              type="button"
              variant="outline"
              size="lg"
              disabled={isSaving}
              onClick={() => onToggleSave(job)}
              className={cn(
                "h-9 flex-1 rounded-lg px-3 text-xs font-medium md:w-full md:flex-none",
                job.saved_status
                  ? "border-[#168BFF]/40 bg-[#168BFF]/8 text-[#168BFF] hover:bg-[#168BFF]/15"
                  : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
              )}
            >
              {isSaving ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : job.saved_status ? (
                <BookmarkCheck className="size-3.5" />
              ) : (
                <Bookmark className="size-3.5" />
              )}
              {job.saved_status ? "Saved" : "Save"}
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  )
}

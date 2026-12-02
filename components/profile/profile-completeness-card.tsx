"use client"

import Link from "next/link"
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react"
import {
  Briefcase01Icon,
  Certificate01Icon,
  CheckmarkCircle02Icon,
  Link01Icon,
  Mortarboard01Icon,
  MultiplicationSignCircleIcon,
  Note01Icon,
  SourceCodeIcon,
  SparklesIcon,
  User02Icon,
} from "@hugeicons/core-free-icons"
import { ArrowUpRight } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import type { AdditionalLink, FullProfileData } from "@/lib/profile/types"
import { cn } from "@/lib/utils"

export interface ProfileCompletenessInput {
  fullName: string
  phone: string
  location: string
  headline: string
  linkedinUrl: string
  githubUrl: string
  websiteUrl: string
  additionalLinks: AdditionalLink[]
  summary: string
  skillsCount: number
  workExperiencesCount: number
  hasWorkResponsibilities: boolean
  educationsCount: number
  projectsCount: number
  certificationsCount: number
}

export function buildProfileCompletenessInput(
  profileData: FullProfileData
): ProfileCompletenessInput {
  const validSkills = profileData.skills.filter(
    (s) => s.name.trim().length > 0
  )
  const validWorkExperiences = profileData.workExperiences.filter(
    (w) => w.title.trim().length > 0 && w.company.trim().length > 0
  )
  const validEducations = profileData.educations.filter(
    (e) =>
      e.institution.trim().length > 0 &&
      ((e.degree?.trim().length ?? 0) > 0 ||
        (e.field_of_study?.trim().length ?? 0) > 0)
  )
  const validProjects = profileData.projects.filter(
    (p) => p.name.trim().length > 0
  )
  const validCertifications = profileData.certifications.filter(
    (c) => c.name.trim().length > 0
  )

  return {
    fullName: profileData.profile.full_name,
    phone: profileData.profile.phone,
    location: profileData.profile.location,
    headline: profileData.profile.headline,
    linkedinUrl: profileData.profile.linkedin_url,
    githubUrl: profileData.profile.github_url,
    websiteUrl: profileData.profile.website_url,
    additionalLinks: profileData.profile.additional_links,
    summary: profileData.profile.professional_summary,
    skillsCount: validSkills.length,
    workExperiencesCount: validWorkExperiences.length,
    hasWorkResponsibilities: validWorkExperiences.some((w) =>
      w.responsibilities.some((r) => r.trim().length > 0)
    ),
    educationsCount: validEducations.length,
    projectsCount: validProjects.length,
    certificationsCount: validCertifications.length,
  }
}

export interface ProfileCompletenessSection {
  id: string
  tabId: string
  label: string
  icon: IconSvgElement
  earned: number
  max: number
  completed: boolean
}

export interface ProfileCompletenessResult {
  percentage: number
  completedSectionsCount: number
  totalSectionsCount: number
  sections: ProfileCompletenessSection[]
}

export function calculateProfileCompleteness(
  input: ProfileCompletenessInput
): ProfileCompletenessResult {
  const personalEarned =
    (input.fullName.trim() ? 5 : 0) +
    (input.headline.trim() ? 5 : 0) +
    (input.phone.trim() ? 5 : 0) +
    (input.location.trim() ? 5 : 0)

  const hasAnyLink = Boolean(
    input.linkedinUrl.trim() ||
      input.githubUrl.trim() ||
      input.websiteUrl.trim() ||
      input.additionalLinks.some((l) => l.url.trim())
  )
  const linksEarned = hasAnyLink ? 10 : 0

  const summaryLen = input.summary.trim().length
  const summaryEarned = summaryLen >= 20 ? 15 : summaryLen > 0 ? 8 : 0

  const skillsEarned =
    input.skillsCount >= 3 ? 15 : input.skillsCount > 0 ? 8 : 0

  const experienceEarned =
    input.workExperiencesCount > 0
      ? 15 + (input.hasWorkResponsibilities ? 5 : 0)
      : 0

  const educationEarned = input.educationsCount > 0 ? 10 : 0

  const projectsEarned = input.projectsCount > 0 ? 5 : 0
  const certsEarned = input.certificationsCount > 0 ? 5 : 0

  const sections: ProfileCompletenessSection[] = [
    {
      id: "personal",
      tabId: "personal",
      label: "Personal Info",
      icon: User02Icon,
      earned: personalEarned,
      max: 20,
      completed: personalEarned === 20,
    },
    {
      id: "links",
      tabId: "personal",
      label: "Links",
      icon: Link01Icon,
      earned: linksEarned,
      max: 10,
      completed: linksEarned === 10,
    },
    {
      id: "summary",
      tabId: "summary",
      label: "Summary",
      icon: Note01Icon,
      earned: summaryEarned,
      max: 15,
      completed: summaryEarned === 15,
    },
    {
      id: "skills",
      tabId: "skills",
      label: "Skills",
      icon: SparklesIcon,
      earned: skillsEarned,
      max: 15,
      completed: skillsEarned === 15,
    },
    {
      id: "experience",
      tabId: "experience",
      label: "Experience",
      icon: Briefcase01Icon,
      earned: experienceEarned,
      max: 20,
      completed: experienceEarned === 20,
    },
    {
      id: "education",
      tabId: "education",
      label: "Education",
      icon: Mortarboard01Icon,
      earned: educationEarned,
      max: 10,
      completed: educationEarned === 10,
    },
    {
      id: "projects",
      tabId: "projects",
      label: "Projects",
      icon: SourceCodeIcon,
      earned: projectsEarned,
      max: 5,
      completed: projectsEarned === 5,
    },
    {
      id: "certifications",
      tabId: "certifications",
      label: "Certifications",
      icon: Certificate01Icon,
      earned: certsEarned,
      max: 5,
      completed: certsEarned === 5,
    },
  ]

  const totalEarned = sections.reduce((sum, s) => sum + s.earned, 0)
  const totalMax = sections.reduce((sum, s) => sum + s.max, 0)
  const percentage = Math.min(
    100,
    Math.max(0, Math.round((totalEarned / totalMax) * 100))
  )

  return {
    percentage,
    completedSectionsCount: sections.filter((s) => s.completed).length,
    totalSectionsCount: sections.length,
    sections,
  }
}

interface ProfileCompletenessCardProps {
  data: ProfileCompletenessInput
  onSelectSection?: (tabId: string) => void
  variant?: "wide" | "sidebar"
  className?: string
}

export function ProfileCompletenessCard({
  data,
  onSelectSection,
  variant = "wide",
  className,
}: ProfileCompletenessCardProps) {
  const {
    percentage,
    completedSectionsCount,
    totalSectionsCount,
    sections,
  } = calculateProfileCompleteness(data)

  const isSuccess = percentage >= 70
  const isComplete = percentage === 100
  const statusLabel = isComplete
    ? "Profile Complete"
    : isSuccess
      ? "Strong Profile"
      : percentage >= 40
        ? "Incomplete"
        : "Needs Attention"

  const ringStrokeColor = isSuccess ? "#10b981" : "#ef4444"
  const statusBadgeClass = isSuccess
    ? "border-emerald-200 bg-emerald-50 text-emerald-700"
    : "border-red-200 bg-red-50 text-red-700"

  const ringSize = variant === "sidebar" ? 72 : 84
  const radius = variant === "sidebar" ? 30 : 36
  const center = variant === "sidebar" ? 36 : 44
  const viewBox = variant === "sidebar" ? "0 0 72 72" : "0 0 88 88"
  const circumference = 2 * Math.PI * radius
  const strokeDashoffset = circumference - (percentage / 100) * circumference

  if (variant === "sidebar") {
    return (
      <Card
        className={cn(
          "gap-0 overflow-hidden rounded-xl border-slate-200/90 bg-white py-0 shadow-none",
          className
        )}
      >
        <div className="flex items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/70 px-4 py-3">
          <div className="flex items-center gap-2">
            <span className="flex size-6 items-center justify-center rounded-md bg-slate-200/60 text-slate-700">
              <HugeiconsIcon icon={User02Icon} size={14} />
            </span>
            <h3 className="text-xs font-semibold tracking-tight text-slate-900">
              Profile Completeness
            </h3>
          </div>
          <Badge
            variant="outline"
            className={cn(
              "h-5 rounded-full px-2 text-[10px] font-semibold",
              statusBadgeClass
            )}
          >
            {statusLabel}
          </Badge>
        </div>

        <CardContent className="space-y-4 p-4">
          {/* Single Progress Indicator (Circular Ring Only) */}
          <div className="flex items-center gap-3.5">
            <div
              className="relative flex shrink-0 items-center justify-center"
              style={{ width: ringSize, height: ringSize }}
              role="progressbar"
              aria-valuenow={percentage}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label={`Profile completeness: ${percentage}%`}
            >
              <svg
                viewBox={viewBox}
                className="size-full -rotate-90"
                aria-hidden="true"
              >
                <circle
                  cx={center}
                  cy={center}
                  r={radius}
                  fill="none"
                  stroke="#e2e8f0"
                  strokeWidth="6"
                />
                <circle
                  cx={center}
                  cy={center}
                  r={radius}
                  fill="none"
                  stroke={ringStrokeColor}
                  strokeWidth="6"
                  strokeLinecap="round"
                  strokeDasharray={circumference}
                  strokeDashoffset={strokeDashoffset}
                  className="transition-[stroke-dashoffset,stroke] duration-500 ease-out"
                />
              </svg>
              <div className="absolute inset-0 flex items-center justify-center leading-none">
                <span
                  className={cn(
                    "font-mono text-sm font-bold tracking-tight tabular-nums",
                    isSuccess ? "text-emerald-700" : "text-red-600"
                  )}
                >
                  {percentage}%
                </span>
              </div>
            </div>

            <div className="min-w-0 flex-1 space-y-1">
              <p className="text-xs font-semibold text-slate-900">
                {completedSectionsCount} of {totalSectionsCount} categories
              </p>
              <p className="text-[11px] leading-snug text-slate-500">
                {isComplete
                  ? "Your profile is ready for AI job matching."
                  : "Complete missing sections in red to improve job matches."}
              </p>
            </div>
          </div>

          {/* Section Checklist Grid */}
          <div className="grid grid-cols-2 gap-1.5 border-t border-slate-100 pt-3">
            {sections.map((section) => (
              <Link
                key={section.id}
                href="/dashboard/profile"
                className={cn(
                  "flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition-colors",
                  section.completed
                    ? "border-emerald-200 bg-emerald-50/70 text-emerald-800 hover:bg-emerald-50"
                    : "border-red-200/80 bg-red-50/50 text-red-700 hover:bg-red-50"
                )}
              >
                <HugeiconsIcon
                  icon={
                    section.completed
                      ? CheckmarkCircle02Icon
                      : MultiplicationSignCircleIcon
                  }
                  size={13}
                  className={cn(
                    "shrink-0",
                    section.completed ? "text-emerald-600" : "text-red-500"
                  )}
                />
                <span className="truncate">{section.label}</span>
              </Link>
            ))}
          </div>

          <Button
            type="button"
            variant={isComplete ? "outline" : "default"}
            size="lg"
            render={<Link href="/dashboard/profile" />}
            className={cn(
              "h-8 w-full justify-between rounded-lg px-3 text-xs font-medium",
              isComplete
                ? "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                : "bg-[#168BFF] text-white hover:bg-[#0f7ae5]"
            )}
          >
            <span>{isComplete ? "Review Profile" : "Complete Profile"}</span>
            <ArrowUpRight className="size-3.5" />
          </Button>
        </CardContent>
      </Card>
    )
  }

  return (
    <Card
      className={cn(
        "gap-0 overflow-hidden rounded-xl border-slate-200/90 bg-white py-0 shadow-none",
        className
      )}
    >
      <CardContent className="flex flex-col gap-5 p-5 lg:flex-row lg:items-center lg:justify-between">
        {/* Single Progress Indicator (Circular Ring Only) + Headline */}
        <div className="flex items-center gap-4">
          <div
            className="relative flex size-[84px] shrink-0 items-center justify-center"
            role="progressbar"
            aria-valuenow={percentage}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label={`Profile completeness: ${percentage}%`}
          >
            <svg
              viewBox={viewBox}
              className="size-full -rotate-90"
              aria-hidden="true"
            >
              <circle
                cx={center}
                cy={center}
                r={radius}
                fill="none"
                stroke="#e2e8f0"
                strokeWidth="7"
              />
              <circle
                cx={center}
                cy={center}
                r={radius}
                fill="none"
                stroke={ringStrokeColor}
                strokeWidth="7"
                strokeLinecap="round"
                strokeDasharray={circumference}
                strokeDashoffset={strokeDashoffset}
                className="transition-[stroke-dashoffset,stroke] duration-500 ease-out"
              />
            </svg>
            <div className="absolute inset-0 flex items-center justify-center leading-none">
              <span
                className={cn(
                  "font-mono text-lg font-bold tracking-tight tabular-nums",
                  isSuccess ? "text-emerald-700" : "text-red-600"
                )}
              >
                {percentage}%
              </span>
            </div>
          </div>

          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-semibold text-slate-900">
                Profile Completeness
              </h3>
              <Badge
                variant="outline"
                className={cn(
                  "h-5 rounded-full px-2 text-[10px] font-semibold",
                  statusBadgeClass
                )}
              >
                {statusLabel}
              </Badge>
            </div>

            <p className="text-xs text-slate-500">
              {completedSectionsCount} of {totalSectionsCount} categories
              completed
              {!isComplete
                ? " — fill in missing sections marked in red to strengthen your profile."
                : " — your profile is ready for applications."}
            </p>
          </div>
        </div>

        {/* Category Checklist Grid */}
        <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4 lg:w-[410px] lg:shrink-0">
          {sections.map((section) => {
            const Tag = onSelectSection ? "button" : "span"
            return (
              <Tag
                key={section.id}
                {...(onSelectSection
                  ? {
                      type: "button" as const,
                      onClick: () => onSelectSection(section.tabId),
                    }
                  : {})}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition-colors",
                  section.completed
                    ? "border-emerald-200 bg-emerald-50/70 text-emerald-800"
                    : "border-red-200/80 bg-red-50/50 text-red-700",
                  onSelectSection &&
                    (section.completed
                      ? "cursor-pointer hover:bg-emerald-50"
                      : "cursor-pointer hover:bg-red-50")
                )}
              >
                <HugeiconsIcon
                  icon={
                    section.completed
                      ? CheckmarkCircle02Icon
                      : MultiplicationSignCircleIcon
                  }
                  size={13}
                  className={cn(
                    "shrink-0",
                    section.completed ? "text-emerald-600" : "text-red-500"
                  )}
                />
                <span className="truncate">{section.label}</span>
              </Tag>
            )
          })}
        </div>
      </CardContent>
    </Card>
  )
}

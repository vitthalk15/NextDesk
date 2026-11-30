"use client"

import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react"
import {
  Briefcase01Icon,
  Certificate01Icon,
  CheckmarkCircle02Icon,
  Link01Icon,
  Mortarboard01Icon,
  Note01Icon,
  SourceCodeIcon,
  SparklesIcon,
  User02Icon,
} from "@hugeicons/core-free-icons"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent } from "@/components/ui/card"
import type { AdditionalLink } from "@/lib/profile/types"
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
  className?: string
}

export function ProfileCompletenessCard({
  data,
  onSelectSection,
  className,
}: ProfileCompletenessCardProps) {
  const {
    percentage,
    completedSectionsCount,
    totalSectionsCount,
    sections,
  } = calculateProfileCompleteness(data)

  const radius = 36
  const circumference = 2 * Math.PI * radius
  const strokeDashoffset = circumference - (percentage / 100) * circumference

  const isComplete = percentage === 100
  const statusLabel =
    percentage === 100
      ? "Profile Complete"
      : percentage >= 75
        ? "Strong Profile"
        : percentage >= 40
          ? "Getting There"
          : "Just Started"

  return (
    <Card
      className={cn(
        "border-slate-200/90 bg-white shadow-none",
        className
      )}
    >
      <CardContent className="flex flex-col gap-5 p-5 sm:flex-row sm:items-center sm:justify-between">
        {/* Circular Ring + Headline */}
        <div className="flex items-center gap-4">
          <div
            className="relative flex size-[88px] shrink-0 items-center justify-center"
            role="progressbar"
            aria-valuenow={percentage}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label={`Profile completeness: ${percentage}%`}
          >
            <svg
              viewBox="0 0 88 88"
              className="size-full -rotate-90"
              aria-hidden="true"
            >
              <circle
                cx="44"
                cy="44"
                r={radius}
                fill="none"
                stroke="#e2e8f0"
                strokeWidth="7"
              />
              <circle
                cx="44"
                cy="44"
                r={radius}
                fill="none"
                stroke={isComplete ? "#10b981" : "#168BFF"}
                strokeWidth="7"
                strokeLinecap="round"
                strokeDasharray={circumference}
                strokeDashoffset={strokeDashoffset}
                className="transition-[stroke-dashoffset,stroke] duration-500 ease-out"
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="font-mono text-lg font-bold tracking-tight text-slate-900">
                {percentage}%
              </span>
            </div>
          </div>

          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-semibold text-slate-900">
                Profile Completeness
              </h3>
              <Badge
                className={cn(
                  "text-[10px] font-semibold",
                  isComplete
                    ? "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200"
                    : "bg-[#168BFF]/10 text-[#168BFF]"
                )}
              >
                {statusLabel}
              </Badge>
            </div>
            <p className="text-xs text-slate-500">
              {completedSectionsCount} of {totalSectionsCount} categories
              completed
              {!isComplete
                ? " — fill in remaining sections to strengthen your profile."
                : " — your profile is ready for applications."}
            </p>
          </div>
        </div>

        {/* Category Pills */}
        <div className="flex flex-wrap gap-1.5 sm:max-w-sm sm:justify-end">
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
                  "inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors",
                  section.completed
                    ? "border-emerald-200 bg-emerald-50/70 text-emerald-700"
                    : "border-slate-200 bg-slate-50 text-slate-500",
                  onSelectSection &&
                    "cursor-pointer hover:border-[#168BFF]/40 hover:text-slate-900"
                )}
              >
                <HugeiconsIcon
                  icon={
                    section.completed ? CheckmarkCircle02Icon : section.icon
                  }
                  size={12}
                  className={
                    section.completed ? "text-emerald-600" : "text-slate-400"
                  }
                />
                <span>{section.label}</span>
              </Tag>
            )
          })}
        </div>
      </CardContent>
    </Card>
  )
}

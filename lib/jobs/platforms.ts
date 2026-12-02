import type { JobPlatform } from "@/lib/jobs/types"

export interface PlatformMeta {
  id: JobPlatform
  name: string
  logoSrc: string
  sitePrefix: string
  domain: string
  tagline: string
  accentBg: string
  accentText: string
  accentBorder: string
  badgeClass: string
}

export const PLATFORM_CONFIG: Record<JobPlatform, PlatformMeta> = {
  greenhouse: {
    id: "greenhouse",
    name: "Greenhouse",
    logoSrc: "/platforms/Greenhouse.png",
    sitePrefix: "site:job-boards.greenhouse.io OR site:boards.greenhouse.io",
    domain: "greenhouse.io",
    tagline: "Growth & enterprise tech teams",
    accentBg: "bg-emerald-50",
    accentText: "text-emerald-700",
    accentBorder: "border-emerald-200",
    badgeClass: "border-emerald-200 bg-emerald-50 text-emerald-700",
  },
  lever: {
    id: "lever",
    name: "Lever",
    logoSrc: "/platforms/Lever.png",
    sitePrefix: "site:jobs.lever.co",
    domain: "lever.co",
    tagline: "Product-led engineering orgs",
    accentBg: "bg-sky-50",
    accentText: "text-sky-700",
    accentBorder: "border-sky-200",
    badgeClass: "border-sky-200 bg-sky-50 text-sky-700",
  },
  workable: {
    id: "workable",
    name: "Workable",
    logoSrc: "/platforms/Workable.png",
    sitePrefix: "site:apply.workable.com OR site:jobs.workable.com",
    domain: "workable.com",
    tagline: "Global remote & hybrid teams",
    accentBg: "bg-indigo-50",
    accentText: "text-indigo-700",
    accentBorder: "border-indigo-200",
    badgeClass: "border-indigo-200 bg-indigo-50 text-indigo-700",
  },
  wellfound: {
    id: "wellfound",
    name: "Wellfound",
    logoSrc: "/platforms/Wellfound.png",
    sitePrefix: "site:wellfound.com/jobs",
    domain: "wellfound.com",
    tagline: "Venture-backed & early startups",
    accentBg: "bg-rose-50",
    accentText: "text-rose-700",
    accentBorder: "border-rose-200",
    badgeClass: "border-rose-200 bg-rose-50 text-rose-700",
  },
}

export const PLATFORM_LIST: PlatformMeta[] = [
  PLATFORM_CONFIG.greenhouse,
  PLATFORM_CONFIG.lever,
  PLATFORM_CONFIG.workable,
  PLATFORM_CONFIG.wellfound,
]

export function isJobPlatform(value: string): value is JobPlatform {
  return (
    value === "greenhouse" ||
    value === "lever" ||
    value === "workable" ||
    value === "wellfound"
  )
}

import { PLATFORM_CONFIG } from "@/lib/jobs/platforms"
import type {
  JobPlatform,
  JobSearchOverrides,
  JobSearchSignals,
} from "@/lib/jobs/types"
import type { FullProfileData } from "@/lib/profile/types"

const STOP_ROLE_WORDS = new Set([
  "building",
  "passionate",
  "experienced",
  "seeking",
  "looking",
  "enthusiast",
  "specialist",
])

const KNOWN_TECH_KEYWORDS = [
  "React",
  "Next.js",
  "TypeScript",
  "JavaScript",
  "Node.js",
  "Python",
  "Go",
  "Rust",
  "Java",
  "GraphQL",
  "PostgreSQL",
  "Postgres",
  "Supabase",
  "AWS",
  "Docker",
  "Kubernetes",
  "Tailwind",
  "Vue",
  "Angular",
  "Swift",
  "Kotlin",
  "Ruby",
  "Rails",
  "Django",
  "FastAPI",
  "AI",
  "LLM",
  "Machine Learning",
  "TensorFlow",
  "PyTorch",
  "Figma",
  "CSS",
  "HTML",
  "SQL",
  "Redis",
  "MongoDB",
  "Terraform",
  "CI/CD",
]

function cleanHeadlineToRole(headline: string): string {
  const firstSegment = headline.split(/[|•—–@]/)[0]?.trim() ?? ""
  const words = firstSegment
    .replace(/[^\w\s.+#/-]/g, " ")
    .split(/\s+/)
    .filter((w) => w && !STOP_ROLE_WORDS.has(w.toLowerCase()))
  return words.slice(0, 5).join(" ").trim()
}

function parseYear(dateText: string): number | null {
  const match = dateText.match(/\b(19\d{2}|20\d{2})\b/)
  return match ? Number(match[1]) : null
}

function estimateYearsOfExperience(profileData: FullProfileData): number {
  const currentYear = new Date().getFullYear()
  let totalMonths = 0

  for (const exp of profileData.workExperiences) {
    const startYear = parseYear(exp.start_date)
    const endYear = exp.is_current
      ? currentYear
      : parseYear(exp.end_date) ?? startYear

    if (startYear !== null && endYear !== null && endYear >= startYear) {
      totalMonths += Math.max(6, (endYear - startYear) * 12)
    } else {
      totalMonths += 12
    }
  }

  return Math.round(totalMonths / 12)
}

function inferExperienceLevel(
  years: number,
  roleText: string
): JobSearchSignals["experienceLevel"] {
  const lower = roleText.toLowerCase()
  if (/\bintern\b|\btrainee\b/.test(lower)) return "Internship"
  if (/\bstaff\b|\bprincipal\b|\blead\b|\bhead\b|\barchitect\b/.test(lower)) {
    return "Staff / Lead"
  }
  if (/\bsenior\b|\bsr\.?\b/.test(lower) || years >= 5) return "Senior"
  if (/\bjunior\b|\bjr\.?\b|\bentry\b|\bassociate\b/.test(lower) || years <= 1) {
    return years === 0 ? "Entry-level" : "Junior / Mid"
  }
  if (years >= 2) return "Mid-level"
  return "Mid-level"
}

export function extractJobSearchSignals(
  profileData: FullProfileData,
  overrides?: JobSearchOverrides
): JobSearchSignals {
  const skills = profileData.skills
    .map((s) => s.name.trim())
    .filter(Boolean)

  const projectTech = profileData.projects.flatMap((p) =>
    p.technologies.map((t) => t.trim()).filter(Boolean)
  )

  const techSeen = new Set<string>()
  const techStack: string[] = []
  for (const item of [...skills, ...projectTech]) {
    const key = item.toLowerCase()
    if (!techSeen.has(key)) {
      techSeen.add(key)
      techStack.push(item)
    }
  }

  const latestTitle = profileData.workExperiences[0]?.title?.trim() ?? ""
  const headlineRole = cleanHeadlineToRole(profileData.profile.headline)
  const inferredRole =
    overrides?.role?.trim() ||
    headlineRole ||
    latestTitle ||
    (techStack.length > 0 ? `${techStack[0]} Developer` : "Software Engineer")

  const yearsOfExperience = estimateYearsOfExperience(profileData)
  const experienceLevel = inferExperienceLevel(yearsOfExperience, inferredRole)

  const experienceSummary =
    profileData.workExperiences.length > 0
      ? `${yearsOfExperience > 0 ? `${yearsOfExperience}+ yrs · ` : ""}${profileData.workExperiences[0].title}${profileData.workExperiences[0].company ? ` at ${profileData.workExperiences[0].company}` : ""}`
      : "No work history added"

  const topEdu = profileData.educations[0]
  const educationSummary = topEdu
    ? [topEdu.degree, topEdu.field_of_study, topEdu.institution]
        .filter((part) => Boolean(part?.trim()))
        .join(" · ")
    : "No education listed"

  const rawLocation =
    overrides?.location?.trim() || profileData.profile.location.trim() || ""

  const jobType = overrides?.jobType?.trim() || "Full-time"

  return {
    role: inferredRole,
    skills,
    techStack,
    experienceSummary,
    experienceLevel,
    educationSummary,
    preferredLocation: rawLocation,
    jobType,
    yearsOfExperience,
  }
}

function sanitizeSearchTerm(value: string): string {
  return value.replace(/["()]/g, " ").replace(/\s+/g, " ").trim()
}

function extractPrimaryLocationTerm(location: string): string {
  const cleaned = sanitizeSearchTerm(location)
  if (!cleaned) return ""
  const city = cleaned.split(",")[0]?.trim() ?? ""
  return city || cleaned
}

const QUERY_IGNORED_SKILLS = new Set([
  "vs code",
  "vscode",
  "cursor",
  "antigravity",
  "git/github",
  "postman",
  "html",
  "css",
  "linux",
  "dbms",
  "operating system",
  "computer networks",
  "data structures and algorithms",
  "object-oriented programming-design",
])

function pickHighSignalSkill(
  techStack: string[],
  roleLower: string
): string | undefined {
  const candidates = techStack
    .map(sanitizeSearchTerm)
    .filter(
      (tech) =>
        tech.length >= 2 &&
        !QUERY_IGNORED_SKILLS.has(tech.toLowerCase()) &&
        !roleLower.includes(tech.toLowerCase())
    )

  const preferred = candidates.find((tech) =>
    KNOWN_TECH_KEYWORDS.some((kw) => kw.toLowerCase() === tech.toLowerCase())
  )
  return preferred ?? candidates[0]
}

export function buildBroadRoleTerm(signals: JobSearchSignals): string {
  const lower = signals.role.toLowerCase()
  if (/\bintern\b/.test(lower)) return "Software Engineer Intern"
  if (/\bfrontend\b|\bfront-end\b|\bui\b/.test(lower)) return "Frontend Engineer"
  if (/\bbackend\b|\bback-end\b/.test(lower)) return "Backend Engineer"
  if (/\bfull[\s-]?stack\b/.test(lower)) return "Full Stack Engineer"
  if (/\bml\b|\bmachine learning\b|\bai\b/.test(lower)) return "AI Engineer"
  return "Software Engineer"
}

export function buildPlatformSearchQuery(
  platform: JobPlatform,
  signals: JobSearchSignals,
  options?: {
    includeLocation?: boolean
    includeSkills?: boolean
    quoteRole?: boolean
    broadRole?: boolean
  }
): string {
  const prefix = PLATFORM_CONFIG[platform].sitePrefix
  const includeLocation = options?.includeLocation ?? true
  const includeSkills = options?.includeSkills ?? true
  const quoteRole = options?.quoteRole ?? true
  const useBroadRole = options?.broadRole ?? false

  const cleanRole =
    (useBroadRole
      ? buildBroadRoleTerm(signals)
      : sanitizeSearchTerm(signals.role)) || "Software Engineer"
  const roleLower = cleanRole.toLowerCase()
  const roleClause = quoteRole ? `"${cleanRole}"` : cleanRole

  const parts: string[] = [prefix, roleClause]

  if (includeSkills) {
    const primarySkill = pickHighSignalSkill(signals.techStack, roleLower)
    if (primarySkill) {
      parts.push(
        primarySkill.includes(" ") ? `"${primarySkill}"` : primarySkill
      )
    }
  }

  const jobTypeClean = sanitizeSearchTerm(signals.jobType)
  if (
    jobTypeClean &&
    jobTypeClean.toLowerCase() !== "any" &&
    jobTypeClean.toLowerCase() !== "full-time" &&
    !roleLower.includes(jobTypeClean.toLowerCase())
  ) {
    parts.push(jobTypeClean)
  }

  // Only include location when explicitly provided on profile (not synthetic fallback)
  if (includeLocation) {
    const locTerm = extractPrimaryLocationTerm(signals.preferredLocation)
    if (locTerm && locTerm.toLowerCase() !== "remote") {
      parts.push(locTerm.includes(" ") ? `"${locTerm}"` : locTerm)
    }
  }

  return parts.join(" ").replace(/\s+/g, " ").trim()
}

export function extractTagsFromText(
  text: string,
  userSkills: string[]
): string[] {
  const lower = text.toLowerCase()
  const matched: string[] = []
  const seen = new Set<string>()

  const addTag = (tag: string) => {
    const clean = tag.trim()
    const key = clean.toLowerCase()
    if (!clean || seen.has(key)) return
    seen.add(key)
    matched.push(clean)
  }

  // Prioritize user's own skills when present in the job listing
  for (const skill of userSkills) {
    if (skill.length >= 2 && lower.includes(skill.toLowerCase())) {
      addTag(skill)
    }
    if (matched.length >= 4) break
  }

  for (const kw of KNOWN_TECH_KEYWORDS) {
    if (lower.includes(kw.toLowerCase())) {
      addTag(kw)
    }
    if (matched.length >= 5) break
  }

  if (/\bremote\b/i.test(text)) addTag("Remote")
  else if (/\bhybrid\b/i.test(text)) addTag("Hybrid")

  return matched.slice(0, 5)
}

export function computeJobMatchScore(
  job: {
    title: string
    description: string
    location: string | null
    jobType: string | null
    experienceLevel: string | null
    tags: string[]
  },
  signals: JobSearchSignals
): number {
  const haystack = `${job.title} ${job.description} ${job.tags.join(" ")}`.toLowerCase()
  const titleLower = job.title.toLowerCase()

  // 1. Skills & tech stack overlap (up to 45 pts)
  const techPool = signals.techStack.slice(0, 12)
  let skillScore = 18
  if (techPool.length > 0) {
    const matches = techPool.filter((skill) =>
      haystack.includes(skill.toLowerCase())
    ).length
    const ratio = matches / Math.min(techPool.length, 6)
    skillScore = Math.round(12 + Math.min(1, ratio) * 33)
  }

  // 2. Role & experience title alignment (up to 25 pts)
  const roleTokens = signals.role
    .toLowerCase()
    .split(/\s+/)
    .filter((w) => w.length > 2)
  let roleScore = 10
  if (roleTokens.length > 0) {
    const titleMatches = roleTokens.filter((token) =>
      titleLower.includes(token)
    ).length
    const bodyMatches = roleTokens.filter((token) =>
      haystack.includes(token)
    ).length
    roleScore = Math.round(
      8 +
        (titleMatches / roleTokens.length) * 12 +
        (bodyMatches / roleTokens.length) * 5
    )
  }

  // 3. Experience level alignment (up to 15 pts)
  let expScore = 10
  if (job.experienceLevel) {
    const jobExp = job.experienceLevel.toLowerCase()
    const userExp = signals.experienceLevel.toLowerCase()
    if (jobExp === userExp) {
      expScore = 15
    } else if (
      (userExp.includes("senior") && jobExp.includes("mid")) ||
      (userExp.includes("mid") && jobExp.includes("senior"))
    ) {
      expScore = 11
    } else if (userExp.includes("entry") && jobExp.includes("lead")) {
      expScore = 5
    }
  }

  // 4. Location / remote alignment (up to 10 pts)
  let locScore = 6
  const jobLoc = (job.location ?? "").toLowerCase()
  const prefLoc = signals.preferredLocation.toLowerCase()
  const prefCity = prefLoc.split(",")[0]?.trim() ?? ""
  if (jobLoc.includes("remote") && (prefLoc.includes("remote") || !prefLoc)) {
    locScore = 10
  } else if (prefCity && jobLoc.includes(prefCity)) {
    locScore = 10
  } else if (jobLoc.includes("remote")) {
    locScore = 8
  }

  // 5. Job type & education signal (up to 5 pts)
  let extraScore = 3
  if (
    job.jobType &&
    signals.jobType &&
    job.jobType.toLowerCase() === signals.jobType.toLowerCase()
  ) {
    extraScore += 2
  }

  const total = skillScore + roleScore + expScore + locScore + extraScore
  return Math.max(35, Math.min(98, total))
}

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
  const skillSeen = new Set<string>()
  const skills: string[] = []
  for (const s of profileData.skills) {
    const trimmed = s.name.trim()
    const key = trimmed.toLowerCase()
    if (trimmed && !skillSeen.has(key)) {
      skillSeen.add(key)
      skills.push(trimmed)
    }
  }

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

  const validExperiences = profileData.workExperiences.filter(
    (w) => w.title.trim().length > 0 || w.company.trim().length > 0
  )
  const latestTitle = validExperiences[0]?.title?.trim() ?? ""
  const headlineRole = cleanHeadlineToRole(profileData.profile.headline)
  const inferredRole =
    overrides?.role?.trim() ||
    headlineRole ||
    latestTitle ||
    (techStack.length > 0 ? `${techStack[0]} Developer` : "Software Engineer")

  const yearsOfExperience = estimateYearsOfExperience(profileData)
  const experienceLevel = inferExperienceLevel(yearsOfExperience, inferredRole)

  const experienceSummary =
    validExperiences.length > 0
      ? `${yearsOfExperience > 0 ? `${yearsOfExperience}+ yrs · ` : ""}${validExperiences[0].title}${validExperiences[0].company ? ` at ${validExperiences[0].company}` : ""}`
      : "No work history added"

  const validEducations = profileData.educations.filter(
    (e) =>
      e.institution.trim().length > 0 &&
      ((e.degree?.trim().length ?? 0) > 0 ||
        (e.field_of_study?.trim().length ?? 0) > 0)
  )
  const topEdu = validEducations[0]
  const educationSummary = topEdu
    ? [topEdu.degree, topEdu.field_of_study, topEdu.institution]
        .filter((part) => Boolean(part?.trim()))
        .join(" · ")
    : "No education listed"

  const educationKeywords = Array.from(
    new Set(
      validEducations
        .flatMap((e) => [e.degree ?? "", e.field_of_study ?? ""])
        .map((v) => v.trim())
        .filter((v) => v.length >= 2)
    )
  )

  const certifications = Array.from(
    new Set(
      profileData.certifications
        .map((c) => c.name.trim())
        .filter((v) => v.length >= 2)
    )
  )

  const rawLocation =
    overrides?.location?.trim() || profileData.profile.location.trim() || ""

  const jobType = overrides?.jobType?.trim() || "Full-time"
  const summary = profileData.profile.professional_summary.trim()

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
    summary: summary || undefined,
    educationKeywords,
    certifications,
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

  // Include location (including explicit Remote preference) when provided on profile
  if (includeLocation) {
    const locTerm = extractPrimaryLocationTerm(signals.preferredLocation)
    if (locTerm) {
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

  // Prioritize user's own skills when present with proper token boundaries
  for (const skill of userSkills) {
    const trimmed = skill.trim()
    if (trimmed.length >= 1 && containsTerm(lower, trimmed.toLowerCase())) {
      addTag(trimmed)
    }
    if (matched.length >= 4) break
  }

  for (const kw of KNOWN_TECH_KEYWORDS) {
    if (containsTerm(lower, kw.toLowerCase())) {
      addTag(kw)
    }
    if (matched.length >= 5) break
  }

  if (/\bremote\b/i.test(text)) addTag("Remote")
  else if (/\bhybrid\b/i.test(text)) addTag("Hybrid")

  return matched.slice(0, 5)
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
}

export function containsTerm(haystackLower: string, termLower: string): boolean {
  const clean = termLower.trim()
  if (!clean) return false
  // Hyphen is part of the token, so "go" does not match "go-to-market" or "goals",
  // "c" does not match "c-level", and "java" does not match "javascript".
  // Punctuation such as "Go." still matches. "C++", "C#", and ".NET" match themselves.
  const prefixBoundary = clean.startsWith(".")
    ? "(?:^|[^a-z0-9+#.\\-])"
    : "(?:^|[^a-z0-9+#\\-])"
  const suffixBoundary = clean.startsWith(".")
    ? "(?=$|[^a-z0-9+#.\\-])"
    : "(?=$|[^a-z0-9+#\\-])"
  const pattern = new RegExp(
    `${prefixBoundary}${escapeRegex(clean)}${suffixBoundary}`,
    "i"
  )
  return pattern.test(haystackLower)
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
  // Match strictly against original job title and description (never generated tags)
  const sourceText = `${job.title} ${job.description}`.toLowerCase()
  const titleLower = job.title.toLowerCase()

  // 1. Skills & tech stack overlap (up to 42 pts; 0 if profile has no skills)
  const techPool = signals.techStack.slice(0, 12)
  let skillScore = 0
  if (techPool.length > 0) {
    const matches = techPool.filter((skill) =>
      containsTerm(sourceText, skill.toLowerCase())
    ).length
    const ratio = matches / Math.min(techPool.length, 6)
    skillScore = Math.round(Math.min(1, ratio) * 42)
  }

  // 2. Role, title & summary alignment (up to 25 pts)
  const roleTokens = signals.role
    .toLowerCase()
    .split(/\s+/)
    .filter((w) => w.length > 2)
  let roleScore = 0
  if (roleTokens.length > 0) {
    const titleMatches = roleTokens.filter((token) =>
      containsTerm(titleLower, token)
    ).length
    const bodyMatches = roleTokens.filter((token) =>
      containsTerm(sourceText, token)
    ).length
    roleScore = Math.round(
      (titleMatches / roleTokens.length) * 16 +
        (bodyMatches / roleTokens.length) * 6
    )
  }

  if (signals.summary) {
    const summaryTokens = Array.from(
      new Set(
        signals.summary
          .toLowerCase()
          .replace(/[^a-z0-9\s+#.-]/g, " ")
          .split(/\s+/)
          .filter((w) => w.length >= 5 && !STOP_ROLE_WORDS.has(w))
      )
    ).slice(0, 15)
    if (summaryTokens.length > 0) {
      const summaryHits = summaryTokens.filter((tok) =>
        containsTerm(sourceText, tok)
      ).length
      roleScore += Math.min(3, Math.round((summaryHits / Math.min(5, summaryTokens.length)) * 3))
    }
  }

  // 3. Experience level alignment (up to 15 pts; neutral 5 if job didn't specify level)
  let expScore = 0
  if (job.experienceLevel) {
    const jobExp = job.experienceLevel.toLowerCase()
    const userExp = signals.experienceLevel.toLowerCase()
    if (jobExp === userExp) {
      expScore = 15
    } else if (
      (userExp.includes("senior") && jobExp.includes("mid")) ||
      (userExp.includes("mid") && jobExp.includes("senior")) ||
      (userExp.includes("junior") && jobExp.includes("entry"))
    ) {
      expScore = 10
    } else if (
      (userExp.includes("entry") && jobExp.includes("lead")) ||
      (userExp.includes("intern") && jobExp.includes("senior"))
    ) {
      expScore = 2
    } else {
      expScore = 6
    }
  } else if (signals.yearsOfExperience > 0) {
    expScore = 5
  }

  // 4. Location / remote alignment (up to 10 pts)
  let locScore = 0
  const jobLoc = (job.location ?? "").toLowerCase()
  const prefLoc = signals.preferredLocation.toLowerCase()
  const prefCity = prefLoc.split(",")[0]?.trim() ?? ""
  if (jobLoc) {
    if (prefCity && jobLoc.includes(prefCity)) {
      locScore = 10
    } else if (jobLoc.includes("remote") && prefLoc.includes("remote")) {
      locScore = 10
    } else if (jobLoc.includes("remote")) {
      locScore = 7
    } else if (prefLoc) {
      locScore = 2
    } else {
      locScore = 4
    }
  }

  // 5. Education, certifications & job type (up to 8 pts)
  let extraScore = 0
  if (
    job.jobType &&
    signals.jobType &&
    job.jobType.toLowerCase() === signals.jobType.toLowerCase()
  ) {
    extraScore += 3
  }

  const eduTerms = signals.educationKeywords ?? []
  if (eduTerms.length > 0) {
    const hasEduMatch =
      eduTerms.some((term) => containsTerm(sourceText, term.toLowerCase())) ||
      /\b(bachelor|master|b\.?s\.?|m\.?s\.?|degree|computer science|engineering)\b/i.test(
        sourceText
      )
    if (hasEduMatch) extraScore += 3
  }

  const certs = signals.certifications ?? []
  if (certs.length > 0) {
    const hasCertMatch = certs.some((c) =>
      containsTerm(sourceText, c.toLowerCase())
    )
    if (hasCertMatch) extraScore += 2
  }

  const total = skillScore + roleScore + expScore + locScore + extraScore
  return Math.max(0, Math.min(100, Math.round(total)))
}

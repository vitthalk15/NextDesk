import { PLATFORM_CONFIG } from "@/lib/jobs/platforms"
import {
  buildPlatformSearchQuery,
  computeJobMatchScore,
  extractTagsFromText,
} from "@/lib/jobs/profile-signals"
import type { JobPlatform, JobSearchSignals } from "@/lib/jobs/types"

const BRAVE_WEB_SEARCH_ENDPOINT = "https://api.search.brave.com/res/v1/web/search"

export class BraveSearchError extends Error {
  statusCode?: number

  constructor(message: string, statusCode?: number) {
    super(message)
    this.name = "BraveSearchError"
    this.statusCode = statusCode
  }
}

interface BraveWebResult {
  title?: string
  url?: string
  description?: string
  extra_snippets?: string[]
  age?: string
  profile?: {
    name?: string
    url?: string
    img?: string
  }
  meta_url?: {
    hostname?: string
    favicon?: string
    path?: string
  }
}

interface BraveSearchApiResponse {
  web?: {
    results?: BraveWebResult[]
  }
}

export interface NormalizedJobDraft {
  platform: JobPlatform
  title: string
  company: string
  company_logo: string | null
  location: string | null
  salary: string | null
  job_type: string | null
  experience_level: string | null
  description: string | null
  tags: string[]
  match_score: number
  job_url: string
  source_url: string | null
}

function getBraveApiKey(): string {
  const key =
    process.env.BRAVE_SEARCH_API_KEY?.trim() ||
    process.env.BRAVE_API_KEY?.trim() ||
    ""
  if (!key) {
    throw new BraveSearchError(
      "BRAVE_SEARCH_API_KEY is not configured in the server environment."
    )
  }
  return key
}

function titleCaseSlug(slug: string): string {
  const cleaned = decodeURIComponent(slug)
    .replace(/[-_]+/g, " ")
    .replace(/\b(inc|llc|ltd|corp|io|hq|jobs)\b/gi, (m) => m.toUpperCase())
    .trim()
  if (!cleaned) return ""
  return cleaned.replace(/\b\w/g, (ch) => ch.toUpperCase())
}

function extractCompanyFromUrl(urlString: string, platform: JobPlatform): string {
  try {
    const parsed = new URL(urlString)
    const segments = parsed.pathname.split("/").filter(Boolean)

    if (platform === "greenhouse") {
      // job-boards.greenhouse.io/<company>/jobs/<id> or boards.greenhouse.io/<company>/jobs/<id>
      if (segments[0] && segments[0] !== "jobs") {
        return titleCaseSlug(segments[0])
      }
    }

    if (platform === "lever") {
      // jobs.lever.co/<company>/<uuid>
      if (segments[0] && segments[0] !== "jobs") {
        return titleCaseSlug(segments[0])
      }
    }

    if (platform === "workable") {
      // apply.workable.com/<company>/j/<id> or jobs.workable.com/view/<id>/...-at-<company>
      if (segments[0] === "view" && segments[2]) {
        const atIdx = segments[2].lastIndexOf("-at-")
        if (atIdx !== -1) {
          return titleCaseSlug(segments[2].slice(atIdx + 4))
        }
      } else if (segments[0] && segments[0] !== "jobs" && segments[0] !== "j") {
        return titleCaseSlug(segments[0])
      }
    }

    if (platform === "wellfound") {
      // wellfound.com/company/<company>/jobs/...
      const companyIdx = segments.indexOf("company")
      if (companyIdx !== -1 && segments[companyIdx + 1]) {
        return titleCaseSlug(segments[companyIdx + 1])
      }
    }
  } catch {
    return ""
  }

  return ""
}

function parseTitleAndCompany(
  rawTitle: string,
  urlString: string,
  platform: JobPlatform,
  profileName?: string
): { title: string; company: string; titleHintLocation: string | null } {
  // Strip ATS suffix noise first
  const withoutSuffix = rawTitle
    .replace(/^job application for\s+/i, "")
    .replace(/\s*\|\s*jobs by workable.*$/i, "")
    .replace(/\s*\|\s*(greenhouse|lever|workable|wellfound|angellist).*$/i, "")
    .replace(/\s*[-–—]\s*(greenhouse|lever|workable|wellfound|angellist).*$/i, "")
    .trim()

  // Wellfound titles often append "• City • Remote" after the company
  const bulletParts = withoutSuffix
    .split(/\s*[•·]\s*/)
    .map((p) => p.trim())
    .filter(Boolean)
  const clean = bulletParts[0] ?? withoutSuffix
  const titleHintLocation =
    bulletParts.length > 1 ? bulletParts.slice(1).join(" · ") : null

  const urlCompany = extractCompanyFromUrl(urlString, platform)
  let title = clean
  let company = ""

  // Pattern: "<Role> at <Company>"
  const atMatch = clean.match(/^(.+?)\s+at\s+([^|–—]+)$/i)
  if (atMatch) {
    title = atMatch[1].trim()
    company = atMatch[2].trim()
  } else {
    const pipeOrDashParts = clean
      .split(/\s+(?:\||[-–—])\s+/)
      .map((p) => p.trim())
      .filter(Boolean)

    if (pipeOrDashParts.length >= 2) {
      const firstNorm = pipeOrDashParts[0].toLowerCase().replace(/[^a-z0-9]/g, "")
      const urlNorm = urlCompany.toLowerCase().replace(/[^a-z0-9]/g, "")

      // Lever & some boards format titles as "<Company> - <Role>"
      if (
        platform === "lever" ||
        (urlNorm && firstNorm && (urlNorm.startsWith(firstNorm) || firstNorm.startsWith(urlNorm)))
      ) {
        company = pipeOrDashParts[0]
        title = pipeOrDashParts.slice(1).join(" - ")
      } else {
        title = pipeOrDashParts[0]
        company = pipeOrDashParts[1]
      }
    }
  }

  if (!company) {
    company = urlCompany
  }

  if (
    !company &&
    profileName &&
    !["greenhouse", "lever", "workable", "wellfound"].includes(
      profileName.toLowerCase()
    )
  ) {
    company = profileName.trim()
  }

  if (!company) {
    company = `${PLATFORM_CONFIG[platform].name} Partner`
  }

  return {
    title: title || "Software Role",
    company,
    titleHintLocation,
  }
}

function extractLocation(text: string): string | null {
  const remoteMatch = text.match(
    /\b(Remote\s*(?:\([^)]{2,30}\))?)\b/i
  )
  const cityStateMatch = text.match(
    /\b(San Francisco|New York|Seattle|Austin|Boston|Los Angeles|Chicago|Denver|London|Berlin|Germany|Toronto|Bengaluru|Bangalore|Mumbai|Hyderabad|India|Hybrid)(?:,\s*[A-Z]{2})?\b/i
  )

  if (remoteMatch && cityStateMatch && !/remote|hybrid/i.test(cityStateMatch[0])) {
    return `${cityStateMatch[0]} · Remote`
  }
  if (remoteMatch) return remoteMatch[1].trim()
  if (cityStateMatch) return cityStateMatch[0].trim()
  return null
}

function extractSalary(text: string): string | null {
  const rangeMatch = text.match(
    /([$€£]\s?\d{2,3}(?:,\d{3}|\s?[kK])(?:\s?[-–—to]+\s?[$€£]?\s?\d{2,3}(?:,\d{3}|\s?[kK]))?(?:\s*(?:\/yr|\/year|per year|annually|\/hr|per hour))?)/
  )
  return rangeMatch ? rangeMatch[1].replace(/\s+/g, " ").trim() : null
}

function extractJobType(text: string, fallback: string): string {
  if (/\bintern(?:ship)?\b/i.test(text)) return "Internship"
  if (/\bcontract(?:or)?\b|\bfreelance\b/i.test(text)) return "Contract"
  if (/\bpart[\s-]?time\b/i.test(text)) return "Part-time"
  if (/\bfull[\s-]?time\b/i.test(text)) return "Full-time"
  return fallback || "Full-time"
}

function extractExperienceLevel(text: string, title: string): string {
  const combined = `${title} ${text}`
  if (/\bintern(?:ship)?\b/i.test(title)) return "Internship"
  if (/\bstaff\b|\bprincipal\b|\blead\b|\barchitect\b|\bdirector\b/i.test(title)) {
    return "Staff / Lead"
  }
  if (/\bsenior\b|\bsr\.?\b/i.test(combined)) return "Senior"
  if (/\bjunior\b|\bjr\.?\b|\bentry[\s-]?level\b|\bnew grad\b/i.test(combined)) {
    return "Entry-level"
  }
  return "Mid-level"
}

function sanitizeHttpUrl(candidate: string | undefined | null): string | null {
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

function isExpectedPlatformUrl(
  urlString: string,
  platform: JobPlatform
): boolean {
  try {
    const parsed = new URL(urlString)
    const host = parsed.hostname.toLowerCase()
    const domain = PLATFORM_CONFIG[platform].domain
    if (host !== domain && !host.endsWith(`.${domain}`)) {
      return false
    }

    const segments = parsed.pathname.split("/").filter(Boolean)
    // Filter out company root directory pages that are not individual job postings
    if (platform === "lever" && segments.length < 2) return false
    if (platform === "greenhouse" && !segments.includes("jobs")) return false
    if (platform === "workable" && segments.length < 2) return false
    if (platform === "wellfound" && !segments.includes("jobs")) return false

    return true
  } catch {
    return false
  }
}

const ATS_HOST_PATTERNS = [
  "greenhouse.io",
  "lever.co",
  "workable.com",
  "wellfound.com",
  "angellist.com",
  "brave.com",
]

function isAtsAssetUrl(urlString: string | null): boolean {
  if (!urlString) return false
  try {
    const host = new URL(urlString).hostname.toLowerCase()
    return ATS_HOST_PATTERNS.some(
      (domain) => host === domain || host.endsWith(`.${domain}`)
    )
  } catch {
    return false
  }
}

function inferCompanyDomain(company: string): string | null {
  const cleaned = company
    .toLowerCase()
    .replace(/\b(inc|llc|ltd|corp|corporation|co|gmbh|plc|limited)\b/g, " ")
    .replace(/[^a-z0-9.-]+/g, " ")
    .trim()

  if (!cleaned) return null

  // If company name already includes a domain TLD (e.g. "acme.io")
  const domainMatch = cleaned.match(/\b([a-z0-9-]+\.(?:com|io|ai|co|org|net|dev|uk))\b/)
  if (domainMatch) return domainMatch[1]

  const compact = cleaned.replace(/[\s.-]+/g, "")
  if (compact.length < 2) return null
  return `${compact}.com`
}

function resolveCompanyLogo(
  company: string,
  profileImg?: string,
  favicon?: string
): string | null {
  const candidateImg = sanitizeHttpUrl(profileImg)
  if (candidateImg && !isAtsAssetUrl(candidateImg)) {
    return candidateImg
  }

  const candidateFavicon = sanitizeHttpUrl(favicon)
  if (candidateFavicon && !isAtsAssetUrl(candidateFavicon)) {
    return candidateFavicon
  }

  const domain = inferCompanyDomain(company)
  if (!domain) return null
  return `https://icons.duckduckgo.com/ip3/${domain}.ico`
}

function sanitizeTextSnippet(raw: string): string {
  return raw
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) =>
      String.fromCharCode(parseInt(hex, 16))
    )
    .replace(/&#(\d+);/g, (_, dec) => String.fromCharCode(parseInt(dec, 10)))
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&nbsp;/gi, " ")
    .replace(/&ndash;/gi, "–")
    .replace(/&mdash;/gi, "—")
    .replace(/\s+/g, " ")
    .trim()
}

function normalizeBraveResult(
  result: BraveWebResult,
  platform: JobPlatform,
  signals: JobSearchSignals
): NormalizedJobDraft | null {
  const jobUrl = sanitizeHttpUrl(result.url)
  if (!jobUrl || !isExpectedPlatformUrl(jobUrl, platform)) return null

  const snippetParts = [
    result.description ?? "",
    ...(result.extra_snippets ?? []),
  ].filter(Boolean)
  const description = sanitizeTextSnippet(snippetParts.join(" "))
  const rawTitle = sanitizeTextSnippet(result.title ?? "")
  if (!rawTitle) return null

  const { title, company, titleHintLocation } = parseTitleAndCompany(
    rawTitle,
    jobUrl,
    platform,
    result.profile?.name
  )

  const combinedText = `${rawTitle} ${description}`
  const location =
    titleHintLocation ??
    extractLocation(combinedText) ??
    (signals.preferredLocation || "Remote")
  const salary = extractSalary(combinedText)
  const jobType = extractJobType(combinedText, signals.jobType)
  const experienceLevel = extractExperienceLevel(description, title)
  const tags = extractTagsFromText(combinedText, signals.techStack)
  const companyLogo = resolveCompanyLogo(
    company,
    result.profile?.img,
    result.meta_url?.favicon
  )

  const matchScore = computeJobMatchScore(
    {
      title,
      description,
      location,
      jobType,
      experienceLevel,
      tags,
    },
    signals
  )

  return {
    platform,
    title,
    company,
    company_logo: companyLogo,
    location,
    salary,
    job_type: jobType,
    experience_level: experienceLevel,
    description: description || null,
    tags,
    match_score: matchScore,
    job_url: jobUrl,
    source_url: jobUrl,
  }
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

async function executeBraveRequest(
  query: string,
  freshness: "pw" | "pm",
  count: number,
  apiKey: string
): Promise<BraveWebResult[]> {
  const params = new URLSearchParams({
    q: query,
    freshness,
    count: String(Math.min(20, Math.max(5, count))),
    search_lang: "en",
  })

  for (let attempt = 0; attempt < 2; attempt++) {
    let response: Response
    try {
      response = await fetch(`${BRAVE_WEB_SEARCH_ENDPOINT}?${params}`, {
        method: "GET",
        headers: {
          Accept: "application/json",
          "X-Subscription-Token": apiKey,
        },
        cache: "no-store",
        signal: AbortSignal.timeout(12000),
      })
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Network error contacting Brave Search"
      throw new BraveSearchError(`Brave Search request failed: ${message}`)
    }

    if (response.status === 429 && attempt === 0) {
      await sleep(1100)
      continue
    }

    if (!response.ok) {
      if (response.status === 401 || response.status === 403) {
        throw new BraveSearchError(
          "Brave Search API rejected the API key. Check BRAVE_SEARCH_API_KEY.",
          response.status
        )
      }
      if (response.status === 429) {
        throw new BraveSearchError(
          "Brave Search rate limit reached. Please wait a moment and try again.",
          429
        )
      }
      throw new BraveSearchError(
        `Brave Search API returned HTTP ${response.status}.`,
        response.status
      )
    }

    const payload = (await response.json()) as BraveSearchApiResponse
    return payload.web?.results ?? []
  }

  return []
}

export async function fetchPlatformJobsFromBrave(
  platform: JobPlatform,
  signals: JobSearchSignals,
  count = 20
): Promise<{ query: string; jobs: NormalizedJobDraft[] }> {
  const apiKey = getBraveApiKey()

  // Primary query: platform sites + quoted role + high-signal skill + location (if set), past week
  const primaryQuery = buildPlatformSearchQuery(platform, signals, {
    includeLocation: true,
    includeSkills: true,
    quoteRole: true,
  })

  const mergedByUrl = new Map<string, BraveWebResult>()
  const addResults = (items: BraveWebResult[]) => {
    for (const item of items) {
      if (item.url && !mergedByUrl.has(item.url)) {
        mergedByUrl.set(item.url, item)
      }
    }
  }

  let usedQuery = primaryQuery
  addResults(await executeBraveRequest(primaryQuery, "pw", count, apiKey))

  // Expand to past month when fewer than 10 jobs found
  if (mergedByUrl.size < 10) {
    await sleep(1100)
    addResults(await executeBraveRequest(primaryQuery, "pm", count, apiKey))
  }

  // Broaden to unquoted role without strict location/skill filter when still under 8 jobs
  if (mergedByUrl.size < 8) {
    const relaxedQuery = buildPlatformSearchQuery(platform, signals, {
      includeLocation: false,
      includeSkills: false,
      quoteRole: false,
    })
    if (relaxedQuery !== primaryQuery) {
      await sleep(1100)
      usedQuery = relaxedQuery
      addResults(await executeBraveRequest(relaxedQuery, "pm", count, apiKey))
    }
  }

  // Final fallback to broader role category (e.g. "Software Engineer Intern") when still under 6 jobs
  if (mergedByUrl.size < 6) {
    const broadQuery = buildPlatformSearchQuery(platform, signals, {
      includeLocation: false,
      includeSkills: true,
      quoteRole: false,
      broadRole: true,
    })
    if (broadQuery !== usedQuery && broadQuery !== primaryQuery) {
      await sleep(1100)
      usedQuery = broadQuery
      addResults(await executeBraveRequest(broadQuery, "pm", count, apiKey))
    }
  }

  const jobs: NormalizedJobDraft[] = []
  for (const item of mergedByUrl.values()) {
    const normalized = normalizeBraveResult(item, platform, signals)
    if (normalized) {
      jobs.push(normalized)
    }
  }

  return { query: usedQuery, jobs }
}

const GENERIC_ATS_IMAGE_PATTERNS = [
  "workable.com/assets",
  "lever-logo",
  "wellfound.com/assets",
  "greenhouse.io/assets",
  "facebook-preview",
  "default-logo",
]

function isGenericAtsImage(urlString: string): boolean {
  const lower = urlString.toLowerCase()
  return GENERIC_ATS_IMAGE_PATTERNS.some((pattern) => lower.includes(pattern))
}

async function fetchLogoFromJobPage(
  jobUrl: string,
  platform: JobPlatform
): Promise<string | null> {
  try {
    const res = await fetch(jobUrl, {
      method: "GET",
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        Accept: "text/html,application/xhtml+xml",
      },
      redirect: "follow",
      cache: "no-store",
      signal: AbortSignal.timeout(2500),
    })

    if (!res.ok) return null
    const html = await res.text()
    const headChunk = html.slice(0, 32000)

    const candidates: Array<string | undefined> = [
      headChunk.match(
        /property=["']og:image["'][^>]*content=["']([^"']+)["']/i
      )?.[1],
      headChunk.match(
        /content=["']([^"']+)["'][^>]*property=["']og:image["']/i
      )?.[1],
      headChunk.match(
        /<img[^>]+class=["'][^"']*(?:company[-_]?logo|main-header-logo)[^"']*["'][^>]*src=["']([^"']+)["']/i
      )?.[1],
      headChunk.match(
        /<img[^>]+src=["']([^"']+)["'][^>]*class=["'][^"']*(?:company[-_]?logo|main-header-logo)[^"']*["']/i
      )?.[1],
    ]

    if (platform === "lever") {
      candidates.push(
        headChunk.match(
          /class=["'][^"']*main-header-logo[^"']*["'][\s\S]{0,200}<img[^>]+src=["']([^"']+)["']/i
        )?.[1]
      )
    }

    for (const raw of candidates) {
      if (!raw) continue
      const resolved = raw.startsWith("//") ? `https:${raw}` : raw
      const valid = sanitizeHttpUrl(resolved)
      if (valid && !isGenericAtsImage(valid) && !isAtsAssetUrl(valid)) {
        return valid
      }
      // Greenhouse hosts uploaded company logos on cdn.greenhouse.io/external_greenhouse_job_boards/logos/...
      if (
        valid &&
        valid.includes("cdn.greenhouse.io/external_greenhouse_job_boards/logos")
      ) {
        return valid
      }
    }
  } catch {
    return null
  }
  return null
}

async function enrichCompanyLogos(jobs: NormalizedJobDraft[]): Promise<void> {
  const CONCURRENCY = 6
  for (let i = 0; i < jobs.length; i += CONCURRENCY) {
    const batch = jobs.slice(i, i + CONCURRENCY)
    await Promise.allSettled(
      batch.map(async (job) => {
        const pageLogo = await fetchLogoFromJobPage(job.job_url, job.platform)
        if (pageLogo) {
          job.company_logo = pageLogo
        }
      })
    )
  }
}

export async function fetchJobsAcrossPlatforms(
  platforms: JobPlatform[],
  signals: JobSearchSignals
): Promise<{
  jobs: NormalizedJobDraft[]
  queries: Record<string, string>
  platformErrors: Partial<Record<JobPlatform, string>>
}> {
  const uniquePlatforms = Array.from(new Set(platforms))
  const allJobs: NormalizedJobDraft[] = []
  const queries: Record<string, string> = {}
  const platformErrors: Partial<Record<JobPlatform, string>> = {}
  const seenUrls = new Set<string>()

  // Execute sequentially with 1.1s spacing to stay cleanly within Brave Search QPS limits
  for (let i = 0; i < uniquePlatforms.length; i += 1) {
    if (i > 0) {
      await sleep(1100)
    }
    const platform = uniquePlatforms[i]
    try {
      const outcome = await fetchPlatformJobsFromBrave(platform, signals)
      queries[platform] = outcome.query
      for (const job of outcome.jobs) {
        if (!seenUrls.has(job.job_url)) {
          seenUrls.add(job.job_url)
          allJobs.push(job)
        }
      }
    } catch (err) {
      platformErrors[platform] =
        err instanceof Error
          ? err.message
          : "Failed to fetch jobs for this platform."
    }
  }

  if (
    allJobs.length === 0 &&
    Object.keys(platformErrors).length === uniquePlatforms.length
  ) {
    const firstErr = Object.values(platformErrors)[0]
    throw new BraveSearchError(
      firstErr || "Failed to fetch jobs from Brave Search."
    )
  }

  await enrichCompanyLogos(allJobs)

  allJobs.sort((a, b) => b.match_score - a.match_score)

  return { jobs: allJobs, queries, platformErrors }
}

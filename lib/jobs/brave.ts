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

export interface BraveBudgetDecision {
  allowed: boolean
  limitScope: "user" | "global" | null
  retryAfterSeconds: number
}

export type BraveBudgetCharger = () => Promise<BraveBudgetDecision>

export class BraveBudgetExceededError extends BraveSearchError {
  limitScope: "user" | "global" | null
  retryAfterSeconds: number

  constructor(decision: BraveBudgetDecision) {
    const wait = Math.max(1, decision.retryAfterSeconds)
    const message =
      decision.limitScope === "user"
        ? `You have reached your hourly job search limit. Please try again in ${wait}s.`
        : `Shared job search capacity is temporarily full. Please try again in ${wait}s.`
    super(message, 429)
    this.name = "BraveBudgetExceededError"
    this.limitScope = decision.limitScope
    this.retryAfterSeconds = decision.retryAfterSeconds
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

function extractJobType(text: string): string | null {
  if (/\bintern(?:ship)?\b/i.test(text)) return "Internship"
  if (/\bcontract(?:or)?\b|\bfreelance\b/i.test(text)) return "Contract"
  if (/\bpart[\s-]?time\b/i.test(text)) return "Part-time"
  if (/\bfull[\s-]?time\b/i.test(text)) return "Full-time"
  return null
}

function extractExperienceLevel(text: string, title: string): string | null {
  const combined = `${title} ${text}`
  if (/\bintern(?:ship)?\b/i.test(title)) return "Internship"
  if (/\bstaff\b|\bprincipal\b|\blead\b|\barchitect\b|\bdirector\b/i.test(title)) {
    return "Staff / Lead"
  }
  if (/\bsenior\b|\bsr\.?\b/i.test(combined)) return "Senior"
  if (/\bmid[\s-]?level\b|\bintermediate\b/i.test(combined)) return "Mid-level"
  if (/\bjunior\b|\bjr\.?\b|\bentry[\s-]?level\b|\bnew grad\b/i.test(combined)) {
    return "Entry-level"
  }
  return null
}

const TRACKING_QUERY_PARAMS = new Set([
  "gh_src",
  "lever-source",
  "ref",
  "source",
  "fbclid",
  "gclid",
  "mc_cid",
  "mc_eid",
])

export function sanitizeHttpUrl(candidate: string | undefined | null): string | null {
  if (!candidate) return null
  const trimmed = candidate.trim()
  if (!trimmed) return null
  try {
    const parsed = new URL(trimmed)
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return null
    }
    return parsed.toString()
  } catch {
    return null
  }
}

export function canonicalizeJobUrl(candidate: string | undefined | null): string | null {
  const safe = sanitizeHttpUrl(candidate)
  if (!safe) return null
  try {
    const parsed = new URL(safe)
    parsed.hash = ""
    for (const key of Array.from(parsed.searchParams.keys())) {
      const lower = key.toLowerCase()
      if (lower.startsWith("utm_") || TRACKING_QUERY_PARAMS.has(lower)) {
        parsed.searchParams.delete(key)
      }
    }
    if (parsed.pathname.length > 1 && parsed.pathname.endsWith("/")) {
      parsed.pathname = parsed.pathname.slice(0, -1)
    }
    return parsed.toString()
  } catch {
    return safe
  }
}

export function isExpectedPlatformUrl(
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
    // Filter out company root/directory pages that are not individual job postings
    if (platform === "lever") {
      return segments.length >= 2 && segments[0] !== "jobs"
    }
    if (platform === "greenhouse") {
      const jobsIdx = segments.indexOf("jobs")
      return jobsIdx !== -1 && Boolean(segments[jobsIdx + 1])
    }
    if (platform === "workable") {
      if (segments[0] === "view") return segments.length >= 2
      return segments.length >= 2 && (segments.includes("j") || segments.length >= 3)
    }
    if (platform === "wellfound") {
      const jobsIdx = segments.indexOf("jobs")
      return jobsIdx !== -1 && segments.length >= 2 && Boolean(segments[jobsIdx + 1])
    }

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

function safeCodePoint(code: number): string {
  if (!Number.isFinite(code) || code < 0 || code > 0x10ffff) return ""
  try {
    return String.fromCodePoint(code)
  } catch {
    return ""
  }
}

export function sanitizeTextSnippet(raw: string, maxLength = 1000): string {
  const decoded = raw
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => safeCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => safeCodePoint(parseInt(dec, 10)))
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

  if (decoded.length <= maxLength) return decoded
  return `${decoded.slice(0, maxLength - 1).trimEnd()}…`
}

export function normalizeBraveResult(
  result: BraveWebResult,
  platform: JobPlatform,
  signals: JobSearchSignals
): NormalizedJobDraft | null {
  const jobUrl = canonicalizeJobUrl(result.url)
  if (!jobUrl || !isExpectedPlatformUrl(jobUrl, platform)) return null

  const snippetParts = [
    result.description ?? "",
    ...(Array.isArray(result.extra_snippets) ? result.extra_snippets : []),
  ].filter((part): part is string => typeof part === "string" && part.length > 0)
  const description = sanitizeTextSnippet(snippetParts.join(" "), 1000)
  const rawTitle = sanitizeTextSnippet(result.title ?? "", 240)
  if (!rawTitle) return null

  const { title, company, titleHintLocation } = parseTitleAndCompany(
    rawTitle,
    jobUrl,
    platform,
    result.profile?.name
  )

  const combinedText = `${rawTitle} ${description}`
  const location = titleHintLocation ?? extractLocation(combinedText)
  const salary = extractSalary(combinedText)
  const jobType = extractJobType(combinedText)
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

export async function executeBraveRequest(
  query: string,
  freshness: "pw" | "pm",
  count: number,
  apiKey: string,
  options?: {
    chargeBudget?: BraveBudgetCharger
    fetchImpl?: typeof fetch
  }
): Promise<BraveWebResult[]> {
  const trimmedQuery = query.trim()
  if (!trimmedQuery || trimmedQuery.length > 400) {
    throw new BraveSearchError("Invalid job search query.", 400)
  }

  const chargeBudget = options?.chargeBudget
  if (!chargeBudget) {
    throw new BraveSearchError(
      "Brave Search budget enforcement is unavailable.",
      403
    )
  }

  const fetchImpl = options?.fetchImpl ?? fetch
  const params = new URLSearchParams({
    q: trimmedQuery,
    freshness,
    count: String(Math.min(20, Math.max(5, count))),
    search_lang: "en",
  })

  for (let attempt = 0; attempt < 2; attempt++) {
    const decision = await chargeBudget()
    if (!decision.allowed) {
      throw new BraveBudgetExceededError(decision)
    }

    let response: Response
    try {
      response = await fetchImpl(`${BRAVE_WEB_SEARCH_ENDPOINT}?${params}`, {
        method: "GET",
        headers: {
          Accept: "application/json",
          "X-Subscription-Token": apiKey,
        },
        cache: "no-store",
        signal: AbortSignal.timeout(12000),
      })
    } catch (err) {
      if (
        err instanceof Error &&
        (err.name === "TimeoutError" || err.name === "AbortError")
      ) {
        throw new BraveSearchError(
          "Brave Search request timed out. Please try again.",
          504
        )
      }
      throw new BraveSearchError(
        "Unable to reach Brave Search right now. Please check your connection and try again."
      )
    }

    if ((response.status === 429 || response.status >= 500) && attempt === 0) {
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

    let payload: BraveSearchApiResponse
    try {
      payload = (await response.json()) as BraveSearchApiResponse
    } catch {
      throw new BraveSearchError(
        "Received a malformed response from Brave Search.",
        response.status
      )
    }

    const results = payload?.web?.results
    if (!Array.isArray(results)) {
      return []
    }
    return results
  }

  return []
}

export type BraveRequestExecutor = (
  query: string,
  freshness: "pw" | "pm",
  count: number,
  apiKey: string
) => Promise<BraveWebResult[]>

export async function fetchPlatformJobsFromBrave(
  platform: JobPlatform,
  signals: JobSearchSignals,
  count = 20,
  options?: {
    requestExecutor?: BraveRequestExecutor
    apiKeyOverride?: string
    spacingMs?: number
    chargeBudget?: BraveBudgetCharger
  }
): Promise<{ query: string; jobs: NormalizedJobDraft[]; incompleteReason?: string }> {
  const apiKey = options?.apiKeyOverride ?? getBraveApiKey()
  const runRequest =
    options?.requestExecutor ??
    ((query, freshness, requestCount, key) =>
      executeBraveRequest(query, freshness, requestCount, key, {
        chargeBudget: options?.chargeBudget,
      }))
  const spacingMs = options?.spacingMs ?? 1100
  let incompleteReason: string | undefined

  const runGuarded = async (
    query: string,
    freshness: "pw" | "pm"
  ): Promise<BraveWebResult[]> => {
    try {
      return await runRequest(query, freshness, count, apiKey)
    } catch (err) {
      if (err instanceof BraveBudgetExceededError) {
        incompleteReason = err.message
        return []
      }
      throw err
    }
  }

  // Primary query: platform sites + quoted role + high-signal skill + location (if set), past week
  const primaryQuery = buildPlatformSearchQuery(platform, signals, {
    includeLocation: true,
    includeSkills: true,
    quoteRole: true,
  })

  const mergedValidByUrl = new Map<string, NormalizedJobDraft>()
  const addResults = (items: BraveWebResult[]) => {
    for (const item of items) {
      const normalized = normalizeBraveResult(item, platform, signals)
      if (normalized && !mergedValidByUrl.has(normalized.job_url)) {
        mergedValidByUrl.set(normalized.job_url, normalized)
      }
    }
  }

  let usedQuery = primaryQuery
  addResults(await runGuarded(primaryQuery, "pw"))

  // Expand to past month when fewer than 8 valid job postings are found.
  // Directory pages and invalid URLs never enter mergedValidByUrl.
  if (!incompleteReason && mergedValidByUrl.size < 8) {
    if (spacingMs > 0) await sleep(spacingMs)
    addResults(await runGuarded(primaryQuery, "pm"))
  }

  // Broaden once to unquoted role without strict location/skill filter when still under 5 valid postings
  if (!incompleteReason && mergedValidByUrl.size < 5) {
    const relaxedQuery = buildPlatformSearchQuery(platform, signals, {
      includeLocation: false,
      includeSkills: false,
      quoteRole: false,
    })
    if (relaxedQuery !== primaryQuery) {
      if (spacingMs > 0) await sleep(spacingMs)
      usedQuery = relaxedQuery
      addResults(await runGuarded(relaxedQuery, "pm"))
    }
  }

  return {
    query: usedQuery,
    jobs: Array.from(mergedValidByUrl.values()),
    incompleteReason,
  }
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
  if (!jobUrl.startsWith("https://") || !isExpectedPlatformUrl(jobUrl, platform)) {
    return null
  }

  try {
    let targetUrl = jobUrl
    let res = await fetch(targetUrl, {
      method: "GET",
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        Accept: "text/html,application/xhtml+xml",
      },
      redirect: "manual",
      cache: "no-store",
      signal: AbortSignal.timeout(1500),
    })

    if (res.status >= 300 && res.status < 400) {
      const locationHeader = res.headers.get("location")
      if (!locationHeader) return null
      const resolvedRedirect = sanitizeHttpUrl(
        new URL(locationHeader, targetUrl).toString()
      )
      if (
        !resolvedRedirect ||
        !resolvedRedirect.startsWith("https://") ||
        !isExpectedPlatformUrl(resolvedRedirect, platform)
      ) {
        return null
      }
      targetUrl = resolvedRedirect
      res = await fetch(targetUrl, {
        method: "GET",
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
          Accept: "text/html,application/xhtml+xml",
        },
        redirect: "manual",
        cache: "no-store",
        signal: AbortSignal.timeout(1500),
      })
    }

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
  const MAX_ENRICH = 15
  const CONCURRENCY = 5
  const targets = jobs
    .filter(
      (job) =>
        !job.company_logo ||
        job.company_logo.includes("icons.duckduckgo.com")
    )
    .slice(0, MAX_ENRICH)

  for (let i = 0; i < targets.length; i += CONCURRENCY) {
    const batch = targets.slice(i, i + CONCURRENCY)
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
  signals: JobSearchSignals,
  options?: {
    chargeBudget?: BraveBudgetCharger
    spacingMs?: number
  }
): Promise<{
  jobs: NormalizedJobDraft[]
  queries: Record<string, string>
  platformErrors: Partial<Record<JobPlatform, string>>
  completedPlatforms: JobPlatform[]
  budgetDeniedMessage?: string
}> {
  if (!options?.chargeBudget) {
    throw new BraveSearchError(
      "Brave Search budget enforcement is unavailable.",
      403
    )
  }

  const uniquePlatforms = Array.from(new Set(platforms))
  const allJobs: NormalizedJobDraft[] = []
  const queries: Record<string, string> = {}
  const platformErrors: Partial<Record<JobPlatform, string>> = {}
  const completedPlatforms: JobPlatform[] = []
  const seenUrls = new Set<string>()
  let budgetDeniedMessage: string | undefined
  const spacingMs = options.spacingMs ?? 1100

  // Execute sequentially with spacing to stay within Brave Search QPS limits.
  // Each HTTP attempt charges budget inside executeBraveRequest.
  for (let i = 0; i < uniquePlatforms.length; i += 1) {
    if (budgetDeniedMessage) break
    if (i > 0 && spacingMs > 0) {
      await sleep(spacingMs)
    }
    const platform = uniquePlatforms[i]
    try {
      const outcome = await fetchPlatformJobsFromBrave(platform, signals, 20, {
        chargeBudget: options.chargeBudget,
        spacingMs,
      })
      queries[platform] = outcome.query
      for (const job of outcome.jobs) {
        if (!seenUrls.has(job.job_url)) {
          seenUrls.add(job.job_url)
          allJobs.push(job)
        }
      }
      if (outcome.incompleteReason) {
        budgetDeniedMessage = outcome.incompleteReason
        platformErrors[platform] = outcome.incompleteReason
        break
      }
      completedPlatforms.push(platform)
    } catch (err) {
      if (err instanceof BraveBudgetExceededError) {
        budgetDeniedMessage = err.message
        platformErrors[platform] = err.message
        break
      }
      platformErrors[platform] =
        err instanceof Error
          ? err.message
          : "Failed to fetch jobs for this platform."
    }
  }

  if (budgetDeniedMessage && allJobs.length === 0 && completedPlatforms.length === 0) {
    throw new BraveSearchError(budgetDeniedMessage, 429)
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

  return {
    jobs: allJobs,
    queries,
    platformErrors,
    completedPlatforms,
    budgetDeniedMessage,
  }
}

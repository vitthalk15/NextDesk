import { createHash } from "node:crypto"
import type { SupabaseClient } from "@supabase/supabase-js"
import type { Database, Json } from "@/lib/database.types"
import type { NormalizedJobDraft } from "@/lib/jobs/brave"
import { isJobPlatform } from "@/lib/jobs/platforms"
import type {
  AppliedStatus,
  JobPlatform,
  JobPlatformCacheRecord,
  JobRecord,
  JobSearchSignals,
  RecentActivityItem,
} from "@/lib/jobs/types"
import { APPLIED_STATUSES } from "@/lib/jobs/types"

export const JOBS_CACHE_TTL_MS = 6 * 60 * 60 * 1000 // 6 hours

function normalizeTags(value: Json | null | undefined): string[] {
  if (!Array.isArray(value)) return []
  return value
    .filter((item): item is string => typeof item === "string")
    .map((item) => item.trim())
    .filter(Boolean)
}

function normalizeAppliedStatus(value: string): AppliedStatus {
  return (APPLIED_STATUSES as readonly string[]).includes(value)
    ? (value as AppliedStatus)
    : "not_applied"
}

export function mapJobRow(
  row: Database["public"]["Tables"]["jobs"]["Row"]
): JobRecord {
  const platform: JobPlatform = isJobPlatform(row.platform)
    ? row.platform
    : "greenhouse"

  return {
    id: row.id,
    user_id: row.user_id,
    platform,
    title: row.title,
    company: row.company,
    company_logo: row.company_logo,
    location: row.location,
    salary: row.salary,
    job_type: row.job_type,
    experience_level: row.experience_level,
    description: row.description,
    tags: normalizeTags(row.tags),
    match_score: row.match_score,
    job_url: row.job_url,
    source_url: row.source_url,
    applied_status: normalizeAppliedStatus(row.applied_status),
    saved_status: row.saved_status,
    fetched_at: row.fetched_at,
    created_at: row.created_at,
  }
}

export async function getCachedUserJobs(
  supabase: SupabaseClient<Database>,
  userId: string,
  platforms?: JobPlatform[]
): Promise<{ ok: true; jobs: JobRecord[] } | { ok: false; error: string }> {
  let query = supabase
    .from("jobs")
    .select("*")
    .eq("user_id", userId)
    .order("match_score", { ascending: false })
    .order("fetched_at", { ascending: false })

  if (platforms && platforms.length > 0) {
    query = query.in("platform", platforms)
  }

  const { data, error } = await query

  if (error) {
    console.error("Failed to query cached jobs:", error.message)
    return {
      ok: false,
      error:
        error.code === "42P01" || error.message.includes("public.jobs")
          ? "The jobs table is not yet initialized in Supabase. Apply the latest jobs migration to enable job caching."
          : "Unable to load your job matches from Supabase right now.",
    }
  }

  return {
    ok: true,
    jobs: (data ?? []).map(mapJobRow),
  }
}

export function computeSearchProfileHash(
  signals: JobSearchSignals,
  profileUpdatedAt: string
): string {
  const normalizedSnapshot = {
    role: signals.role.trim().toLowerCase(),
    skills: [...signals.skills].map((s) => s.trim().toLowerCase()).sort(),
    techStack: [...signals.techStack].map((t) => t.trim().toLowerCase()).sort(),
    experienceLevel: signals.experienceLevel.trim().toLowerCase(),
    yearsOfExperience: signals.yearsOfExperience,
    experienceSummary: signals.experienceSummary.trim().toLowerCase(),
    educationSummary: signals.educationSummary.trim().toLowerCase(),
    educationKeywords: [...(signals.educationKeywords ?? [])]
      .map((e) => e.trim().toLowerCase())
      .sort(),
    certifications: [...(signals.certifications ?? [])]
      .map((c) => c.trim().toLowerCase())
      .sort(),
    preferredLocation: signals.preferredLocation.trim().toLowerCase(),
    jobType: signals.jobType.trim().toLowerCase(),
    summary: (signals.summary ?? "").trim().toLowerCase(),
    profileUpdatedAt: profileUpdatedAt.trim(),
  }

  return createHash("sha256")
    .update(JSON.stringify(normalizedSnapshot))
    .digest("hex")
    .slice(0, 24)
}

export interface BraveBudgetCheckResult {
  allowed: boolean
  limitScope: "user" | "global" | null
  retryAfterSeconds: number
  userRemaining: number
  globalRemaining: number
}

const DENIED_BUDGET: BraveBudgetCheckResult = {
  allowed: false,
  limitScope: "global",
  retryAfterSeconds: 60,
  userRemaining: 0,
  globalRemaining: 0,
}

function isVerifiedLocalDevelopment(): boolean {
  return (
    process.env.NODE_ENV === "development" &&
    process.env.NEXTDESK_VERIFIED_LOCAL === "true"
  )
}

function isMissingBudgetFunction(error: { code?: string; message?: string }): boolean {
  const message = error.message ?? ""
  return (
    error.code === "42883" ||
    error.code === "PGRST202" ||
    message.includes("consume_brave_search_budget") ||
    message.includes("Could not find the function")
  )
}

function readBudgetRow(value: unknown): BraveBudgetCheckResult | null {
  if (!value || typeof value !== "object") return null
  const row = value as Record<string, unknown>
  if (typeof row.allowed !== "boolean") return null
  if (
    row.limit_scope !== null &&
    row.limit_scope !== "user" &&
    row.limit_scope !== "global"
  ) {
    return null
  }
  const retryAfterSeconds = Number(row.retry_after_seconds)
  const userRemaining = Number(row.user_remaining)
  const globalRemaining = Number(row.global_remaining)
  if (
    !Number.isFinite(retryAfterSeconds) ||
    !Number.isFinite(userRemaining) ||
    !Number.isFinite(globalRemaining)
  ) {
    return null
  }
  return {
    allowed: row.allowed,
    limitScope:
      row.limit_scope === "user" || row.limit_scope === "global"
        ? row.limit_scope
        : null,
    retryAfterSeconds,
    userRemaining,
    globalRemaining,
  }
}

export async function consumeBraveSearchBudget(
  supabase: SupabaseClient<Database>
): Promise<BraveBudgetCheckResult> {
  const { data, error } = await supabase.rpc("consume_brave_search_budget")

  if (error) {
    if (isMissingBudgetFunction(error) && isVerifiedLocalDevelopment()) {
      console.warn(
        "consume_brave_search_budget RPC is missing in verified local development; budget check skipped."
      )
      return {
        allowed: true,
        limitScope: null,
        retryAfterSeconds: 0,
        userRemaining: 8,
        globalRemaining: 120,
      }
    }

    console.error("Failed to check Brave Search budget:", error.message)
    return DENIED_BUDGET
  }

  const row = Array.isArray(data) ? data[0] : data
  const parsed = readBudgetRow(row)
  if (!parsed) {
    console.error("Brave Search budget RPC returned an invalid result.")
    return DENIED_BUDGET
  }

  return parsed
}

export async function persistDiscoveredJobsAtomically(params: {
  supabase: SupabaseClient<Database>
  userId: string
  jobs: NormalizedJobDraft[]
  refreshedPlatforms: JobPlatform[]
  fetchedAt: string
  profileUpdatedAt: string
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const {
    supabase,
    userId,
    jobs,
    refreshedPlatforms,
    fetchedAt,
    profileUpdatedAt,
  } = params

  const rpcJobsPayload = jobs.map((draft) => ({
    platform: draft.platform,
    title: draft.title,
    company: draft.company,
    company_logo: draft.company_logo,
    location: draft.location,
    salary: draft.salary,
    job_type: draft.job_type,
    experience_level: draft.experience_level,
    description: draft.description,
    tags: draft.tags,
    match_score: draft.match_score,
    job_url: draft.job_url,
    source_url: draft.source_url,
  }))

  const { error: rpcError } = await supabase.rpc("upsert_discovered_jobs", {
    p_jobs: rpcJobsPayload as unknown as Json,
    p_refreshed_platforms: refreshedPlatforms,
    p_fetched_at: fetchedAt,
    p_profile_updated_at: profileUpdatedAt,
  })

  if (!rpcError) {
    return { ok: true }
  }

  // If the atomic RPC hasn't been applied yet, fall back safely without overwriting tracking fields
  if (
    rpcError.code !== "42883" &&
    !rpcError.message.includes("upsert_discovered_jobs")
  ) {
    console.error("Failed to persist discovered jobs via RPC:", rpcError.message)
    return {
      ok: false,
      error: "Fetched live jobs, but could not persist updates to Supabase.",
    }
  }

  if (jobs.length > 0) {
    // Omit saved_status and applied_status so ON CONFLICT DO UPDATE preserves existing tracking state
    const upsertRows = jobs.map((draft) => ({
      user_id: userId,
      platform: draft.platform,
      title: draft.title,
      company: draft.company,
      company_logo: draft.company_logo,
      location: draft.location,
      salary: draft.salary,
      job_type: draft.job_type,
      experience_level: draft.experience_level,
      description: draft.description,
      tags: draft.tags as unknown as Json,
      match_score: draft.match_score,
      job_url: draft.job_url,
      source_url: draft.source_url,
      fetched_at: fetchedAt,
    }))

    const { error: upsertError } = await supabase
      .from("jobs")
      .upsert(upsertRows, { onConflict: "user_id,job_url" })

    if (upsertError) {
      console.error("Failed to upsert fetched jobs:", upsertError.message)
      return {
        ok: false,
        error: "Fetched live jobs, but could not persist updates to Supabase.",
      }
    }
  }

  if (refreshedPlatforms.length > 0) {
    const { error: pruneError } = await supabase
      .from("jobs")
      .delete()
      .eq("user_id", userId)
      .in("platform", refreshedPlatforms)
      .eq("saved_status", false)
      .eq("applied_status", "not_applied")
      .lt("fetched_at", fetchedAt)

    if (pruneError) {
      console.error("Failed to prune stale job listings:", pruneError.message)
      return {
        ok: false,
        error:
          "Fetched live jobs, but could not clean up older listings. Refresh remains eligible to retry.",
      }
    }

    const countByPlatform = new Map<JobPlatform, number>()
    for (const job of jobs) {
      countByPlatform.set(job.platform, (countByPlatform.get(job.platform) ?? 0) + 1)
    }

    await upsertPlatformCacheMetadata(
      supabase,
      refreshedPlatforms.map((platform) => ({
        user_id: userId,
        platform,
        last_fetched_at: fetchedAt,
        profile_updated_at: profileUpdatedAt,
        result_count: countByPlatform.get(platform) ?? 0,
      }))
    )
  }

  return { ok: true }
}

export async function getPlatformCacheMetadata(
  supabase: SupabaseClient<Database>,
  userId: string
): Promise<JobPlatformCacheRecord[]> {
  const { data, error } = await supabase
    .from("job_platform_caches")
    .select("*")
    .eq("user_id", userId)

  if (error || !data) {
    return []
  }

  return data
    .filter((row) => isJobPlatform(row.platform))
    .map((row) => ({
      user_id: row.user_id,
      platform: row.platform as JobPlatform,
      last_fetched_at: row.last_fetched_at,
      profile_updated_at: row.profile_updated_at,
      result_count: row.result_count,
    }))
}

export async function upsertPlatformCacheMetadata(
  supabase: SupabaseClient<Database>,
  entries: JobPlatformCacheRecord[]
): Promise<void> {
  if (entries.length === 0) return
  const { error } = await supabase
    .from("job_platform_caches")
    .upsert(entries, { onConflict: "user_id,platform" })

  if (error) {
    console.warn("Could not persist job platform cache metadata:", error.message)
  }
}

export function partitionPlatformsByCacheFreshness(
  cachedJobs: JobRecord[],
  selectedPlatforms: JobPlatform[],
  nowMs = Date.now(),
  options?: {
    platformCaches?: JobPlatformCacheRecord[]
    profileUpdatedAt?: string
  }
): {
  freshPlatforms: JobPlatform[]
  stalePlatforms: JobPlatform[]
  lastFetchedByPlatform: Partial<Record<JobPlatform, string>>
  latestFetchedAt: string | null
} {
  const latestMsByPlatform = new Map<JobPlatform, number>()
  const lastFetchedByPlatform: Partial<Record<JobPlatform, string>> = {}
  const cacheProfileByPlatform = new Map<JobPlatform, string>()
  let latestOverallMs = 0
  let latestFetchedAt: string | null = null

  for (const job of cachedJobs) {
    const ms = Date.parse(job.fetched_at)
    if (Number.isNaN(ms)) continue

    const currentBest = latestMsByPlatform.get(job.platform) ?? 0
    if (ms > currentBest) {
      latestMsByPlatform.set(job.platform, ms)
      lastFetchedByPlatform[job.platform] = job.fetched_at
    }

    if (ms > latestOverallMs) {
      latestOverallMs = ms
      latestFetchedAt = job.fetched_at
    }
  }

  for (const cacheRow of options?.platformCaches ?? []) {
    const ms = Date.parse(cacheRow.last_fetched_at)
    if (Number.isNaN(ms)) continue
    cacheProfileByPlatform.set(cacheRow.platform, cacheRow.profile_updated_at)

    const currentBest = latestMsByPlatform.get(cacheRow.platform) ?? 0
    if (ms >= currentBest) {
      latestMsByPlatform.set(cacheRow.platform, ms)
      lastFetchedByPlatform[cacheRow.platform] = cacheRow.last_fetched_at
    }
    if (ms > latestOverallMs) {
      latestOverallMs = ms
      latestFetchedAt = cacheRow.last_fetched_at
    }
  }

  const freshPlatforms: JobPlatform[] = []
  const stalePlatforms: JobPlatform[] = []
  const currentProfileUpdatedAt = options?.profileUpdatedAt

  for (const platform of selectedPlatforms) {
    const fetchedMs = latestMsByPlatform.get(platform)
    const cachedProfileVersion = cacheProfileByPlatform.get(platform)
    const profileChanged =
      Boolean(currentProfileUpdatedAt) &&
      cachedProfileVersion !== undefined &&
      cachedProfileVersion !== currentProfileUpdatedAt

    if (fetchedMs && !profileChanged && nowMs - fetchedMs < JOBS_CACHE_TTL_MS) {
      freshPlatforms.push(platform)
    } else {
      stalePlatforms.push(platform)
    }
  }

  return {
    freshPlatforms,
    stalePlatforms,
    lastFetchedByPlatform,
    latestFetchedAt,
  }
}

export function buildRecentActivity(params: {
  jobs: JobRecord[]
  profileUpdatedAt: string
  hasResume: boolean
}): RecentActivityItem[] {
  const items: RecentActivityItem[] = []

  const savedJobs = params.jobs.filter((j) => j.saved_status).slice(0, 3)
  for (const job of savedJobs) {
    items.push({
      id: `saved-${job.id}`,
      type: "saved",
      title: `Saved ${job.title}`,
      subtitle: `${job.company} · ${job.match_score}% match`,
      timestamp: job.fetched_at,
    })
  }

  const appliedJobs = params.jobs
    .filter((j) => j.applied_status !== "not_applied")
    .slice(0, 3)
  for (const job of appliedJobs) {
    items.push({
      id: `applied-${job.id}`,
      type: "applied",
      title: `Applied to ${job.company}`,
      subtitle: `${job.title} · ${job.applied_status.replace("_", " ")}`,
      timestamp: job.fetched_at,
    })
  }

  if (params.jobs.length > 0) {
    const latestJob = params.jobs.reduce((best, cur) =>
      Date.parse(cur.fetched_at) > Date.parse(best.fetched_at) ? cur : best
    )
    items.push({
      id: `fetched-${latestJob.fetched_at}`,
      type: "fetched",
      title: `Synced ${params.jobs.length} job matches`,
      subtitle: "Brave Search · ATS job boards",
      timestamp: latestJob.fetched_at,
    })
  }

  if (params.hasResume) {
    items.push({
      id: "resume-ready",
      type: "resume",
      title: "Resume profile synced",
      subtitle: "Skills & experience active for matching",
      timestamp: params.profileUpdatedAt,
    })
  }

  items.push({
    id: `profile-${params.profileUpdatedAt}`,
    type: "profile",
    title: "Profile criteria updated",
    subtitle: "Used to personalize job search queries",
    timestamp: params.profileUpdatedAt,
  })

  return items
    .sort((a, b) => {
      const aMs = Date.parse(a.timestamp)
      const bMs = Date.parse(b.timestamp)
      return (Number.isNaN(bMs) ? 0 : bMs) - (Number.isNaN(aMs) ? 0 : aMs)
    })
    .slice(0, 5)
}

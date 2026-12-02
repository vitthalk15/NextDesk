import type { SupabaseClient } from "@supabase/supabase-js"
import type { Database, Json } from "@/lib/database.types"
import { isJobPlatform } from "@/lib/jobs/platforms"
import type {
  AppliedStatus,
  JobPlatform,
  JobPlatformCacheRecord,
  JobRecord,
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

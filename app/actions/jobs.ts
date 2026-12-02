"use server"

import { revalidatePath } from "next/cache"
import { z } from "zod"
import type { Json } from "@/lib/database.types"
import {
  BraveSearchError,
  fetchJobsAcrossPlatforms,
} from "@/lib/jobs/brave"
import {
  buildPlatformSearchQuery,
  extractJobSearchSignals,
} from "@/lib/jobs/profile-signals"
import {
  APPLIED_STATUSES,
  JOB_PLATFORMS,
  type AppliedStatus,
  type JobPlatform,
  type JobRecord,
  type JobSearchOverrides,
  type JobSearchSignals,
  type RecentActivityItem,
} from "@/lib/jobs/types"
import type { ActionResponse, FullProfileData } from "@/lib/profile/types"
import { createClient } from "@/lib/supabase/server"
import {
  buildRecentActivity,
  getCachedUserJobs,
  getPlatformCacheMetadata,
  partitionPlatformsByCacheFreshness,
  upsertPlatformCacheMetadata,
} from "@/lib/supabase/queries/jobs"
import { getUserFullProfile } from "@/lib/supabase/queries/profile"

const inFlightUserFetches = new Map<
  string,
  Promise<ActionResponse<JobsPagePayload> & { unauthorized?: boolean }>
>()

const platformsSchema = z
  .array(z.enum(JOB_PLATFORMS))
  .min(1, "Select at least one job platform.")

const overridesSchema = z
  .object({
    role: z.string().trim().max(120).optional(),
    location: z.string().trim().max(120).optional(),
    jobType: z.string().trim().max(40).optional(),
  })
  .optional()

export interface JobsPagePayload {
  jobs: JobRecord[]
  selectedPlatforms: JobPlatform[]
  signals: JobSearchSignals
  queries: Record<string, string>
  profileData: FullProfileData
  recentActivity: RecentActivityItem[]
  fromCache: boolean
  lastFetchedAt: string | null
  platformErrors: Partial<Record<JobPlatform, string>>
  fetchWarning?: string
  jobsError?: string
}

async function resolveAuthenticatedProfile() {
  const supabase = await createClient()
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser()

  if (authError || !user) {
    return { ok: false as const, unauthorized: true as const, error: "Unauthorized." }
  }

  const fallbackName =
    typeof user.user_metadata?.full_name === "string"
      ? user.user_metadata.full_name
      : typeof user.user_metadata?.name === "string"
        ? user.user_metadata.name
        : ""

  const profileRes = await getUserFullProfile(supabase, user.id, {
    email: user.email ?? "",
    fullName: fallbackName,
  })

  if (!profileRes.ok) {
    return {
      ok: false as const,
      unauthorized: false as const,
      error: profileRes.error,
    }
  }

  return {
    ok: true as const,
    supabase,
    user,
    profileData: profileRes.data,
  }
}

export async function getJobsPageData(options?: {
  platforms?: JobPlatform[]
  overrides?: JobSearchOverrides
  forceRefresh?: boolean
}): Promise<ActionResponse<JobsPagePayload> & { unauthorized?: boolean }> {
  const authResult = await resolveAuthenticatedProfile()
  if (!authResult.ok) {
    return {
      success: false,
      unauthorized: authResult.unauthorized,
      error: authResult.error,
    }
  }

  const { supabase, user, profileData } = authResult
  const parsedPlatforms = platformsSchema.safeParse(
    options?.platforms && options.platforms.length > 0
      ? options.platforms
      : [...JOB_PLATFORMS]
  )

  if (!parsedPlatforms.success) {
    return {
      success: false,
      error: parsedPlatforms.error.issues[0]?.message ?? "Invalid platform selection.",
    }
  }

  const selectedPlatforms = Array.from(new Set(parsedPlatforms.data))
  const parsedOverrides = overridesSchema.safeParse(options?.overrides)
  const overrides = parsedOverrides.success ? parsedOverrides.data : undefined
  const flightKey = `${user.id}:${[...selectedPlatforms].sort().join(",")}:${Boolean(options?.forceRefresh)}:${JSON.stringify(overrides ?? {})}`

  const existingFlight = inFlightUserFetches.get(flightKey)
  if (existingFlight) {
    return existingFlight
  }

  const workPromise = executeGetJobsPageData({
    supabase,
    userId: user.id,
    profileData,
    selectedPlatforms,
    overrides,
    forceRefresh: Boolean(options?.forceRefresh),
  }).finally(() => {
    inFlightUserFetches.delete(flightKey)
  })

  inFlightUserFetches.set(flightKey, workPromise)
  return workPromise
}

async function executeGetJobsPageData(params: {
  supabase: Awaited<ReturnType<typeof createClient>>
  userId: string
  profileData: FullProfileData
  selectedPlatforms: JobPlatform[]
  overrides?: JobSearchOverrides
  forceRefresh: boolean
}): Promise<ActionResponse<JobsPagePayload> & { unauthorized?: boolean }> {
  const {
    supabase,
    userId,
    profileData,
    selectedPlatforms,
    overrides,
    forceRefresh,
  } = params
  const signals = extractJobSearchSignals(profileData, overrides)

  const queries: Record<string, string> = {}
  for (const platform of selectedPlatforms) {
    queries[platform] = buildPlatformSearchQuery(platform, signals)
  }

  // 1. Check Supabase cache first (6-hour TTL + profile freshness)
  const [cachedRes, platformCaches] = await Promise.all([
    getCachedUserJobs(supabase, userId),
    getPlatformCacheMetadata(supabase, userId),
  ])
  const tableMissingWarning = !cachedRes.ok ? cachedRes.error : undefined
  const allCachedJobs = cachedRes.ok ? cachedRes.jobs : []
  const { stalePlatforms, latestFetchedAt } =
    partitionPlatformsByCacheFreshness(allCachedJobs, selectedPlatforms, Date.now(), {
      platformCaches,
      profileUpdatedAt: profileData.profile.updated_at,
    })

  const platformsToFetch = forceRefresh ? selectedPlatforms : stalePlatforms

  // 2. If all selected platforms have cached jobs within the last 6 hours, return cache
  if (cachedRes.ok && platformsToFetch.length === 0) {
    const filteredJobs = allCachedJobs.filter((j) =>
      selectedPlatforms.includes(j.platform)
    )
    return {
      success: true,
      data: {
        jobs: filteredJobs,
        selectedPlatforms,
        signals,
        queries,
        profileData,
        recentActivity: buildRecentActivity({
          jobs: allCachedJobs,
          profileUpdatedAt: profileData.profile.updated_at,
          hasResume: profileData.hasResume,
        }),
        fromCache: true,
        lastFetchedAt: latestFetchedAt,
        platformErrors: {},
      },
    }
  }

  // 3. Otherwise fetch stale/requested platforms from Brave Search API and upsert to Supabase
  let platformErrors: Partial<Record<JobPlatform, string>> = {}
  let fetchWarning: string | undefined = tableMissingWarning
  let ephemeralJobs: JobRecord[] = []

  try {
    const braveResult = await fetchJobsAcrossPlatforms(platformsToFetch, signals)
    Object.assign(queries, braveResult.queries)
    platformErrors = braveResult.platformErrors

    if (!cachedRes.ok) {
      const nowIso = new Date().toISOString()
      ephemeralJobs = braveResult.jobs.map((draft, idx) => ({
        id: `preview-${draft.platform}-${idx}`,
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
        tags: draft.tags,
        match_score: draft.match_score,
        job_url: draft.job_url,
        source_url: draft.source_url,
        applied_status: "not_applied",
        saved_status: false,
        fetched_at: nowIso,
        created_at: nowIso,
      }))
    } else {
      const nowIso = new Date().toISOString()
      let persistenceFailed = false

      if (braveResult.jobs.length > 0) {
        const existingByUrl = new Map(
          allCachedJobs.map((j) => [j.job_url, j] as const)
        )

        const upsertRows = braveResult.jobs.map((draft) => {
          const existing = existingByUrl.get(draft.job_url)
          return {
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
            applied_status: existing?.applied_status ?? "not_applied",
            saved_status: existing?.saved_status ?? false,
            fetched_at: nowIso,
          }
        })

        const { error: upsertError } = await supabase
          .from("jobs")
          .upsert(upsertRows, { onConflict: "user_id,job_url" })

        if (upsertError) {
          persistenceFailed = true
          console.error("Failed to upsert fetched jobs:", upsertError.message)
          fetchWarning =
            "Fetched live jobs, but could not persist updates to Supabase."
        }
      }

      if (!persistenceFailed) {
        // Prune older un-saved, un-applied listings for successfully refreshed platforms
        const refreshedPlatforms = platformsToFetch.filter(
          (p) => !platformErrors[p]
        )
        if (refreshedPlatforms.length > 0) {
          await supabase
            .from("jobs")
            .delete()
            .eq("user_id", userId)
            .in("platform", refreshedPlatforms)
            .eq("saved_status", false)
            .eq("applied_status", "not_applied")
            .lt("fetched_at", nowIso)

          const countByPlatform = new Map<JobPlatform, number>()
          for (const job of braveResult.jobs) {
            countByPlatform.set(
              job.platform,
              (countByPlatform.get(job.platform) ?? 0) + 1
            )
          }

          await upsertPlatformCacheMetadata(
            supabase,
            refreshedPlatforms.map((platform) => ({
              user_id: userId,
              platform,
              last_fetched_at: nowIso,
              profile_updated_at: profileData.profile.updated_at,
              result_count: countByPlatform.get(platform) ?? 0,
            }))
          )
        }
      }
    }
  } catch (err) {
    const message =
      err instanceof BraveSearchError
        ? err.message
        : "Failed to fetch live job matches from Brave Search."

    const fallbackJobs = allCachedJobs.filter((j) =>
      selectedPlatforms.includes(j.platform)
    )

    if (fallbackJobs.length === 0) {
      return {
        success: true,
        data: {
          jobs: [],
          selectedPlatforms,
          signals,
          queries,
          profileData,
          recentActivity: buildRecentActivity({
            jobs: allCachedJobs,
            profileUpdatedAt: profileData.profile.updated_at,
            hasResume: profileData.hasResume,
          }),
          fromCache: false,
          lastFetchedAt: latestFetchedAt,
          platformErrors,
          jobsError: tableMissingWarning
            ? `${tableMissingWarning} (${message})`
            : message,
        },
      }
    }

    fetchWarning = `${message} Showing your previously cached matches instead.`
  }

  if (!cachedRes.ok) {
    return {
      success: true,
      data: {
        jobs: ephemeralJobs,
        selectedPlatforms,
        signals,
        queries,
        profileData,
        recentActivity: buildRecentActivity({
          jobs: ephemeralJobs,
          profileUpdatedAt: profileData.profile.updated_at,
          hasResume: profileData.hasResume,
        }),
        fromCache: false,
        lastFetchedAt: new Date().toISOString(),
        platformErrors,
        fetchWarning:
          `${tableMissingWarning} Showing live Brave Search results without database caching/saving until the migration is applied.`,
      },
    }
  }

  // Re-read authoritative jobs snapshot from Supabase
  const [refreshedRes, latestPlatformCaches] = await Promise.all([
    getCachedUserJobs(supabase, userId),
    getPlatformCacheMetadata(supabase, userId),
  ])
  if (!refreshedRes.ok) {
    return { success: false, error: refreshedRes.error }
  }

  const latestAll = refreshedRes.jobs
  const filteredJobs = latestAll.filter((j) =>
    selectedPlatforms.includes(j.platform)
  )
  const latestMeta = partitionPlatformsByCacheFreshness(
    latestAll,
    selectedPlatforms,
    Date.now(),
    {
      platformCaches: latestPlatformCaches,
      profileUpdatedAt: profileData.profile.updated_at,
    }
  )

  return {
    success: true,
    data: {
      jobs: filteredJobs,
      selectedPlatforms,
      signals,
      queries,
      profileData,
      recentActivity: buildRecentActivity({
        jobs: latestAll,
        profileUpdatedAt: profileData.profile.updated_at,
        hasResume: profileData.hasResume,
      }),
      fromCache: Boolean(fetchWarning),
      lastFetchedAt: latestMeta.latestFetchedAt,
      platformErrors,
      fetchWarning,
    },
  }
}

export async function toggleSaveJob(
  jobId: string,
  saved: boolean
): Promise<ActionResponse<{ id: string; saved_status: boolean }>> {
  const idCheck = z.string().uuid("Invalid job identifier.").safeParse(jobId)
  if (!idCheck.success) {
    return { success: false, error: "Invalid job identifier." }
  }

  const supabase = await createClient()
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser()

  if (authError || !user) {
    return { success: false, error: "Your session expired. Please sign in again." }
  }

  const { data, error } = await supabase
    .from("jobs")
    .update({ saved_status: saved })
    .eq("id", idCheck.data)
    .eq("user_id", user.id)
    .select("id, saved_status")
    .maybeSingle()

  if (error) {
    console.error("Failed to toggle saved job:", error.message)
    return { success: false, error: "Could not update saved status. Please try again." }
  }

  if (!data) {
    return { success: false, error: "Job record not found." }
  }

  revalidatePath("/dashboard/jobs")
  return {
    success: true,
    data: { id: data.id, saved_status: data.saved_status },
  }
}

export async function updateJobAppliedStatus(
  jobId: string,
  status: AppliedStatus
): Promise<ActionResponse<{ id: string; applied_status: AppliedStatus }>> {
  const idCheck = z.string().uuid("Invalid job identifier.").safeParse(jobId)
  const statusCheck = z.enum(APPLIED_STATUSES).safeParse(status)

  if (!idCheck.success || !statusCheck.success) {
    return { success: false, error: "Invalid job application update." }
  }

  const supabase = await createClient()
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser()

  if (authError || !user) {
    return { success: false, error: "Unauthorized." }
  }

  const { data, error } = await supabase
    .from("jobs")
    .update({ applied_status: statusCheck.data })
    .eq("id", idCheck.data)
    .eq("user_id", user.id)
    .select("id, applied_status")
    .maybeSingle()

  if (error || !data) {
    if (error) {
      console.error("Failed to update job applied status:", error.message)
    }
    return {
      success: false,
      error: "Could not update job application status. Please try again.",
    }
  }

  revalidatePath("/dashboard/jobs")
  revalidatePath("/dashboard/application-status")

  return {
    success: true,
    data: { id: data.id, applied_status: statusCheck.data },
  }
}

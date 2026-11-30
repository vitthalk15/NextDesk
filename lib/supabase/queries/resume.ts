import type { SupabaseClient } from "@supabase/supabase-js"
import type { Database } from "@/lib/database.types"
import type { ResumeRecord } from "@/lib/profile/types"

export type OnboardingGateStatus =
  | {
      status: "completed"
      needsOnboarding: false
      resumeCount: number
    }
  | {
      status: "required"
      needsOnboarding: true
      resumeCount: number
      activePendingResume: {
        id: string
        fileName: string
        leaseExpiresAt: string
      } | null
      failedResume: {
        id: string
        fileName: string
        error: string | null
      } | null
    }
  | {
      status: "error"
      needsOnboarding: true
      error: string
    }

export type UserResumesQueryResult =
  | {
      ok: true
      resumes: ResumeRecord[]
      pendingDeletions: ResumeRecord[]
    }
  | { ok: false; error: string }

export async function getUserResumes(
  supabase: SupabaseClient<Database>,
  userId: string
): Promise<UserResumesQueryResult> {
  const [activeRes, deletingRes] = await Promise.all([
    supabase
      .from("resumes")
      .select(
        "id, file_name, storage_path, file_size, mime_type, is_primary, parse_status, parse_error, parsed_at, created_at, updated_at"
      )
      .eq("user_id", userId)
      .is("deleted_at", null)
      .order("created_at", { ascending: false }),
    supabase
      .from("resumes")
      .select(
        "id, file_name, storage_path, file_size, mime_type, is_primary, parse_status, parse_error, parsed_at, created_at, updated_at"
      )
      .eq("user_id", userId)
      .not("deleted_at", "is", null)
      .order("created_at", { ascending: false }),
  ])

  const queryError = activeRes.error ?? deletingRes.error
  if (queryError) {
    console.error("Failed to fetch resumes:", queryError.message)
    return {
      ok: false,
      error: "Unable to load your uploaded resumes right now. Please retry.",
    }
  }

  return {
    ok: true,
    resumes: activeRes.data ?? [],
    pendingDeletions: deletingRes.data ?? [],
  }
}

export async function getResumeOnboardingStatus(
  supabase: SupabaseClient<Database>,
  userId: string
): Promise<OnboardingGateStatus> {
  try {
    const [{ count, error: countError }, { data: profile, error: profileError }] =
      await Promise.all([
        supabase
          .from("resumes")
          .select("*", { count: "exact", head: true })
          .eq("user_id", userId)
          .is("deleted_at", null),
        supabase
          .from("profiles")
          .select("onboarding_completed_at")
          .eq("id", userId)
          .maybeSingle(),
      ])

    if (countError || profileError) {
      const msg =
        countError?.message ??
        profileError?.message ??
        "Unable to verify onboarding status."
      console.error("Error checking onboarding status:", msg)
      return {
        status: "error",
        needsOnboarding: true,
        error: "Could not verify your workspace onboarding status. Please retry.",
      }
    }

    const resumeCount = count ?? 0
    const onboardingCompleted = Boolean(profile?.onboarding_completed_at)

    if (onboardingCompleted && resumeCount > 0) {
      return {
        status: "completed",
        needsOnboarding: false,
        resumeCount,
      }
    }

    // Even if count > 0, check whether onboarding_completed_at is null (initial parse failed/pending)
    if (onboardingCompleted) {
      return {
        status: "completed",
        needsOnboarding: false,
        resumeCount,
      }
    }

    let activePendingResume: {
      id: string
      fileName: string
      leaseExpiresAt: string
    } | null = null
    let failedResume: {
      id: string
      fileName: string
      error: string | null
    } | null = null

    if (resumeCount > 0) {
      const { data: latestUnparsed, error: unparsedError } = await supabase
        .from("resumes")
        .select(
          "id, file_name, parse_error, parse_status, parse_attempt_token, parse_lease_expires_at"
        )
        .eq("user_id", userId)
        .is("deleted_at", null)
        .in("parse_status", ["failed", "pending"])
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle()

      if (unparsedError) {
        return {
          status: "error",
          needsOnboarding: true,
          error:
            "Could not check your resume parsing status. Please retry.",
        }
      }

      if (latestUnparsed) {
        const nowMs = Date.now()
        const leaseExpiryMs = latestUnparsed.parse_lease_expires_at
          ? Date.parse(latestUnparsed.parse_lease_expires_at)
          : 0
        const hasActiveLease =
          latestUnparsed.parse_status === "pending" &&
          Boolean(latestUnparsed.parse_attempt_token) &&
          leaseExpiryMs > nowMs

        if (hasActiveLease && latestUnparsed.parse_lease_expires_at) {
          activePendingResume = {
            id: latestUnparsed.id,
            fileName: latestUnparsed.file_name,
            leaseExpiresAt: latestUnparsed.parse_lease_expires_at,
          }
        } else {
          failedResume = {
            id: latestUnparsed.id,
            fileName: latestUnparsed.file_name,
            error:
              latestUnparsed.parse_error ??
              "The previous resume parsing attempt expired or failed. Please retry.",
          }
        }
      }
    }

    return {
      status: "required",
      needsOnboarding: true,
      resumeCount,
      activePendingResume,
      failedResume,
    }
  } catch (err) {
    console.error("Unexpected error checking onboarding status:", err)
    return {
      status: "error",
      needsOnboarding: true,
      error: "Unexpected error verifying workspace onboarding status.",
    }
  }
}

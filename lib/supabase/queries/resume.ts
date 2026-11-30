import type { SupabaseClient } from "@supabase/supabase-js"
import type { Database } from "@/lib/database.types"
import type { ResumeRecord } from "@/lib/profile/types"

export interface OnboardingGateStatus {
  needsOnboarding: boolean
  resumeCount: number
  failedResume: {
    id: string
    fileName: string
    error: string | null
  } | null
}

export async function getUserResumes(
  supabase: SupabaseClient<Database>,
  userId: string
): Promise<ResumeRecord[]> {
  const { data, error } = await supabase
    .from("resumes")
    .select(
      "id, file_name, storage_path, file_size, mime_type, is_primary, parse_status, parse_error, parsed_at, created_at, updated_at"
    )
    .eq("user_id", userId)
    .order("created_at", { ascending: false })

  if (error) {
    console.error("Failed to fetch resumes:", error.message)
    return []
  }

  return data ?? []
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
          .eq("user_id", userId),
        supabase
          .from("profiles")
          .select("onboarding_completed_at")
          .eq("id", userId)
          .maybeSingle(),
      ])

    if (countError || profileError) {
      console.error("Error checking onboarding status:", {
        countError: countError?.message,
        profileError: profileError?.message,
      })
      return {
        needsOnboarding: false,
        resumeCount: count ?? 0,
        failedResume: null,
      }
    }

    const resumeCount = count ?? 0
    const onboardingCompleted = Boolean(profile?.onboarding_completed_at)
    const needsOnboarding = !onboardingCompleted || resumeCount === 0

    if (!needsOnboarding) {
      return {
        needsOnboarding: false,
        resumeCount,
        failedResume: null,
      }
    }

    // If user already uploaded a file whose parse failed/stalled before completing onboarding,
    // surface it so they can retry parsing without re-uploading.
    let failedResume: OnboardingGateStatus["failedResume"] = null
    if (resumeCount > 0) {
      const { data: latestUnparsed } = await supabase
        .from("resumes")
        .select("id, file_name, parse_error, parse_status")
        .eq("user_id", userId)
        .in("parse_status", ["failed", "pending"])
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle()

      if (latestUnparsed) {
        failedResume = {
          id: latestUnparsed.id,
          fileName: latestUnparsed.file_name,
          error:
            latestUnparsed.parse_error ??
            "Resume parsing did not complete. Please retry parsing.",
        }
      }
    }

    return {
      needsOnboarding: !onboardingCompleted,
      resumeCount,
      failedResume,
    }
  } catch (err) {
    console.error("Unexpected error checking onboarding status:", err)
    return {
      needsOnboarding: false,
      resumeCount: 0,
      failedResume: null,
    }
  }
}

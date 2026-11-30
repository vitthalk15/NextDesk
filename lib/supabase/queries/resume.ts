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

export interface ResumeSnapshotRow extends ResumeRecord {
  deleted_at: string | null
}

export function partitionResumesSnapshot(rows: ResumeSnapshotRow[]): {
  resumes: ResumeRecord[]
  pendingDeletions: ResumeRecord[]
} {
  const resumes: ResumeRecord[] = []
  const pendingDeletions: ResumeRecord[] = []

  for (const row of rows) {
    const record: ResumeRecord = {
      id: row.id,
      file_name: row.file_name,
      storage_path: row.storage_path,
      file_size: row.file_size,
      mime_type: row.mime_type,
      is_primary: row.is_primary,
      parse_status: row.parse_status,
      parse_error: row.parse_error,
      parsed_at: row.parsed_at,
      created_at: row.created_at,
      updated_at: row.updated_at,
    }

    if (row.deleted_at === null) {
      resumes.push(record)
    } else {
      pendingDeletions.push(record)
    }
  }

  return { resumes, pendingDeletions }
}

export interface OnboardingGateRow {
  onboarding_completed: boolean
  resume_count: number
  active_pending_id: string | null
  active_pending_file_name: string | null
  active_pending_lease_expires_at: string | null
  failed_id: string | null
  failed_file_name: string | null
  failed_error: string | null
}

export function resolveOnboardingGateRow(
  row: OnboardingGateRow | null | undefined
): OnboardingGateStatus {
  if (!row) {
    return {
      status: "required",
      needsOnboarding: true,
      resumeCount: 0,
      activePendingResume: null,
      failedResume: null,
    }
  }

  if (row.onboarding_completed) {
    return {
      status: "completed",
      needsOnboarding: false,
      resumeCount: row.resume_count,
    }
  }

  const activePendingResume =
    row.active_pending_id &&
    row.active_pending_file_name &&
    row.active_pending_lease_expires_at
      ? {
          id: row.active_pending_id,
          fileName: row.active_pending_file_name,
          leaseExpiresAt: row.active_pending_lease_expires_at,
        }
      : null

  const failedResume =
    !activePendingResume && row.failed_id && row.failed_file_name
      ? {
          id: row.failed_id,
          fileName: row.failed_file_name,
          error:
            row.failed_error ??
            "The previous resume parsing attempt expired or failed. Please retry.",
        }
      : null

  return {
    status: "required",
    needsOnboarding: true,
    resumeCount: row.resume_count,
    activePendingResume,
    failedResume,
  }
}

export async function getUserResumes(
  supabase: SupabaseClient<Database>,
  userId: string
): Promise<UserResumesQueryResult> {
  // Read active and pending-deletion rows from a single consistent DB snapshot
  const { data, error } = await supabase
    .from("resumes")
    .select(
      "id, file_name, storage_path, file_size, mime_type, is_primary, parse_status, parse_error, parsed_at, deleted_at, created_at, updated_at"
    )
    .eq("user_id", userId)
    .order("created_at", { ascending: false })

  if (error) {
    console.error("Failed to fetch resumes:", error.message)
    return {
      ok: false,
      error: "Unable to load your uploaded resumes right now. Please retry.",
    }
  }

  const { resumes, pendingDeletions } = partitionResumesSnapshot(data ?? [])
  return {
    ok: true,
    resumes,
    pendingDeletions,
  }
}

export async function getResumeOnboardingStatus(
  supabase: SupabaseClient<Database>
): Promise<OnboardingGateStatus> {
  try {
    const { data, error } = await supabase.rpc("get_onboarding_gate_status")

    if (error) {
      console.error("Error checking onboarding status:", error.message)
      return {
        status: "error",
        needsOnboarding: true,
        error: "Could not verify your workspace onboarding status. Please retry.",
      }
    }

    return resolveOnboardingGateRow(data?.[0])
  } catch (err) {
    console.error("Unexpected error checking onboarding status:", err)
    return {
      status: "error",
      needsOnboarding: true,
      error: "Unexpected error verifying workspace onboarding status.",
    }
  }
}

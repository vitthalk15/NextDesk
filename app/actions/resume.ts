"use server"

import { randomUUID } from "node:crypto"
import { revalidatePath } from "next/cache"
import type { ActionResponse, ResumeRecord } from "@/lib/profile/types"
import {
  DOCX_MIME,
  PDF_MIME,
  extractTextFromResume,
  validateUploadedResumeFile,
  type SupportedResumeMime,
} from "@/lib/resume/extract-text"
import { parseResumeWithGemini, ResumeParseError } from "@/lib/resume/parse-resume"
import {
  ResumeImportError,
  saveParsedResumeData,
} from "@/lib/resume/save-parsed"
import { createClient } from "@/lib/supabase/server"
import { getUserResumes } from "@/lib/supabase/queries/resume"
import type { SupabaseClient } from "@supabase/supabase-js"
import type { Database } from "@/lib/database.types"

const PARSE_LEASE_SECONDS = 120

export interface UploadResumeSuccessData {
  resumeId: string
  fileName: string
  skillsCount: number
  workExperiencesCount: number
  educationsCount: number
  projectsCount: number
  certificationsCount: number
}

export interface UploadResumeFailureData {
  resumeId?: string
  fileName?: string
  retryable: boolean
  inProgress?: boolean
  leaseExpiresAt?: string
  stateUnconfirmed?: boolean
}

export interface ResumeParseStatusData {
  resumeId: string
  fileName: string
  parseStatus: "pending" | "parsed" | "failed"
  parseError: string | null
  leaseExpiresAt: string | null
  leaseActive: boolean
  onboardingCompleted: boolean
  parsedSummary?: UploadResumeSuccessData
}

export interface ResumesPayload {
  resumes: ResumeRecord[]
  pendingDeletions: ResumeRecord[]
}

function sanitizeFileName(name: string): string {
  const cleaned = name
    .normalize("NFKD")
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
  return cleaned || "resume.pdf"
}

function getFallbackFullName(user: {
  user_metadata?: Record<string, unknown>
}): string {
  if (typeof user.user_metadata?.full_name === "string") {
    return user.user_metadata.full_name
  }
  if (typeof user.user_metadata?.name === "string") {
    return user.user_metadata.name
  }
  return ""
}

function revalidateWorkspaceRoutes() {
  revalidatePath("/dashboard", "layout")
  revalidatePath("/dashboard")
  revalidatePath("/dashboard/profile")
  revalidatePath("/dashboard/resume")
  revalidatePath("/dashboard/jobs")
}

function isStorageNotFoundError(message: string): boolean {
  const lower = message.toLowerCase()
  return (
    lower.includes("not found") ||
    lower.includes("no such object") ||
    lower.includes("404")
  )
}

async function cleanupStagedStorageObject(
  supabase: SupabaseClient<Database>,
  storagePath: string
): Promise<string | null> {
  const { error } = await supabase.storage.from("resumes").remove([storagePath])
  if (error && !isStorageNotFoundError(error.message)) {
    console.error(
      `Failed cleaning up staged resume upload (${storagePath}):`,
      error.message
    )
    return error.message
  }
  return null
}

async function persistExtractedText({
  supabase,
  resumeId,
  attemptToken,
  rawText,
}: {
  supabase: SupabaseClient<Database>
  resumeId: string
  attemptToken: string
  rawText: string
}): Promise<void> {
  const { data, error } = await supabase.rpc("save_resume_extracted_text", {
    p_resume_id: resumeId,
    p_attempt_token: attemptToken,
    p_raw_text: rawText,
  })

  if (error) {
    throw new ResumeImportError(
      `Failed to save extracted resume text before parsing: ${error.message}`,
      true
    )
  }

  if (data !== true) {
    throw new ResumeImportError(
      "This resume parsing attempt expired or was superseded before AI parsing could start. Please refresh to check the latest status.",
      false
    )
  }
}

async function markParseAttemptFailed({
  supabase,
  resumeId,
  attemptToken,
  errorMessage,
}: {
  supabase: SupabaseClient<Database>
  resumeId: string
  attemptToken: string
  errorMessage: string
}): Promise<{ confirmed: boolean; staleOrNotPending: boolean }> {
  // Attempt once; if a transient RPC error occurs, retry once safely scoped by attemptToken
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const { data, error } = await supabase.rpc("fail_resume_parse_attempt", {
      p_resume_id: resumeId,
      p_attempt_token: attemptToken,
      p_error: errorMessage,
    })

    if (!error) {
      return {
        confirmed: data === true,
        staleOrNotPending: data !== true,
      }
    }

    console.error(
      `fail_resume_parse_attempt failed (try ${attempt + 1}) for resume ${resumeId}:`,
      error.message
    )
  }

  return {
    confirmed: false,
    staleOrNotPending: false,
  }
}

async function handleParseFailure({
  supabase,
  resumeId,
  fileName,
  attemptToken,
  err,
}: {
  supabase: SupabaseClient<Database>
  resumeId: string
  fileName: string
  attemptToken: string
  err: unknown
}): Promise<{ success: false; error: string; data: UploadResumeFailureData }> {
  const rawMessage =
    err instanceof Error ? err.message : "Resume parsing failed. Please retry."

  const rawRetryable =
    err instanceof ResumeParseError
      ? err.retryable
      : err instanceof ResumeImportError
        ? err.retryable
        : true

  const failUpdate = await markParseAttemptFailed({
    supabase,
    resumeId,
    attemptToken,
    errorMessage: rawMessage,
  })

  revalidatePath("/dashboard/resume")

  if (!failUpdate.confirmed) {
    const clarification = failUpdate.staleOrNotPending
      ? "A newer parse attempt or status update is already active. Please refresh and wait for the current status to resolve."
      : "The parse failure status could not be confirmed yet. Please refresh and wait for the existing processing lease to resolve before retrying."

    return {
      success: false,
      error: `${rawMessage} ${clarification}`,
      data: {
        resumeId,
        fileName,
        retryable: false,
        stateUnconfirmed: true,
      },
    }
  }

  return {
    success: false,
    error: rawMessage,
    data: {
      resumeId,
      fileName,
      retryable: rawRetryable,
    },
  }
}

function buildParsedSummary(
  resumeId: string,
  fileName: string,
  parsedData: unknown
): UploadResumeSuccessData {
  const record =
    parsedData && typeof parsedData === "object" && !Array.isArray(parsedData)
      ? (parsedData as Record<string, unknown>)
      : {}
  const len = (key: string) =>
    Array.isArray(record[key]) ? (record[key] as unknown[]).length : 0

  return {
    resumeId,
    fileName,
    skillsCount: len("skills"),
    workExperiencesCount: len("work_experiences"),
    educationsCount: len("educations"),
    projectsCount: len("projects"),
    certificationsCount: len("certifications"),
  }
}

export async function uploadAndParseResume(
  formData: FormData
): Promise<
  | { success: true; data: UploadResumeSuccessData }
  | { success: false; error: string; data?: UploadResumeFailureData }
> {
  const supabase = await createClient()
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser()

  if (authError || !user) {
    return {
      success: false,
      error: "Unauthorized. Please sign in and try again.",
    }
  }

  const rawFile = formData.get("file")
  if (!(rawFile instanceof File)) {
    return {
      success: false,
      error: "Please select a PDF or DOCX resume file to upload.",
    }
  }

  const validated = await validateUploadedResumeFile(rawFile)
  if (!validated.ok) {
    return { success: false, error: validated.error }
  }

  const { buffer, mimeType } = validated.data
  const sanitized = sanitizeFileName(rawFile.name)
  const storagePath = `${user.id}/${randomUUID()}-${sanitized}`

  // 1. Upload file to private Supabase Storage bucket
  const { error: uploadError } = await supabase.storage
    .from("resumes")
    .upload(storagePath, buffer, {
      contentType: mimeType,
      upsert: false,
    })

  if (uploadError) {
    return {
      success: false,
      error: `Failed to upload resume to storage: ${uploadError.message}`,
    }
  }

  // 2. Atomically admit upload and establish processing lease under per-user lock
  const attemptToken = randomUUID()
  const { data: admitRows, error: admitError } = await supabase.rpc(
    "admit_resume_upload",
    {
      p_file_name: rawFile.name,
      p_storage_path: storagePath,
      p_file_size: rawFile.size,
      p_mime_type: mimeType,
      p_attempt_token: attemptToken,
      p_lease_seconds: PARSE_LEASE_SECONDS,
    }
  )

  const admitted = admitRows?.[0]
  if (admitError || !admitted) {
    const cleanupError = await cleanupStagedStorageObject(supabase, storagePath)
    const baseError =
      admitError?.message ?? "Failed to create resume metadata record."
    return {
      success: false,
      error: cleanupError
        ? `${baseError} Temporary storage cleanup also failed: ${cleanupError}`
        : baseError,
    }
  }

  if (!admitted.admitted || !admitted.resume_id) {
    const cleanupError = await cleanupStagedStorageObject(supabase, storagePath)
    const activeName = admitted.active_file_name ?? "Another resume"
    const baseMessage = `"${activeName}" is currently being parsed. Please wait for it to finish.`
    return {
      success: false,
      error: cleanupError
        ? `${baseMessage} (Warning: temporary staged file cleanup failed: ${cleanupError})`
        : baseMessage,
      data: {
        resumeId: admitted.active_resume_id ?? undefined,
        fileName: admitted.active_file_name ?? undefined,
        retryable: false,
        inProgress: true,
        leaseExpiresAt: admitted.active_lease_expires_at ?? undefined,
      },
    }
  }

  const resumeId = admitted.resume_id
  const resumeFileName = admitted.file_name || rawFile.name

  // 3. Extract text -> Confirm DB persistence -> Parse with Gemini -> Atomic DB import
  try {
    const rawText = await extractTextFromResume(buffer, mimeType)

    await persistExtractedText({
      supabase,
      resumeId,
      attemptToken,
      rawText,
    })

    const parsed = await parseResumeWithGemini(rawText)

    await saveParsedResumeData({
      supabase,
      resumeId,
      attemptToken,
      rawText,
      parsed,
      fallbackEmail: user.email,
      fallbackFullName: getFallbackFullName(user),
    })

    revalidateWorkspaceRoutes()

    return {
      success: true,
      data: {
        resumeId,
        fileName: resumeFileName,
        skillsCount: parsed.skills.length,
        workExperiencesCount: parsed.work_experiences.length,
        educationsCount: parsed.educations.length,
        projectsCount: parsed.projects.length,
        certificationsCount: parsed.certifications.length,
      },
    }
  } catch (err) {
    return handleParseFailure({
      supabase,
      resumeId,
      fileName: resumeFileName,
      attemptToken,
      err,
    })
  }
}

export async function retryParseResume(
  resumeId: string
): Promise<
  | { success: true; data: UploadResumeSuccessData }
  | { success: false; error: string; data?: UploadResumeFailureData }
> {
  const supabase = await createClient()
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser()

  if (authError || !user) {
    return {
      success: false,
      error: "Unauthorized. Please sign in and try again.",
    }
  }

  const attemptToken = randomUUID()
  const { data: claimedRows, error: claimError } = await supabase.rpc(
    "claim_resume_parse_attempt",
    {
      p_resume_id: resumeId,
      p_attempt_token: attemptToken,
      p_lease_seconds: PARSE_LEASE_SECONDS,
    }
  )

  if (claimError) {
    const msg = claimError.message
    if (
      msg.includes("PARSE_ALREADY_IN_PROGRESS") ||
      msg.includes("USER_PARSE_LIMIT_REACHED")
    ) {
      const nowIso = new Date().toISOString()
      const { data: activeRow } = await supabase
        .from("resumes")
        .select("id, file_name, parse_lease_expires_at")
        .eq("user_id", user.id)
        .is("deleted_at", null)
        .eq("parse_status", "pending")
        .not("parse_attempt_token", "is", null)
        .gte("parse_lease_expires_at", nowIso)
        .order("parse_lease_expires_at", { ascending: false })
        .limit(1)
        .maybeSingle()

      return {
        success: false,
        error: msg.includes("PARSE_ALREADY_IN_PROGRESS")
          ? "Parsing is already in progress for this resume. Please wait."
          : "Another resume is currently parsing. Please wait for it to finish.",
        data: {
          resumeId: activeRow?.id ?? resumeId,
          fileName: activeRow?.file_name,
          retryable: false,
          inProgress: true,
          leaseExpiresAt: activeRow?.parse_lease_expires_at ?? undefined,
        },
      }
    }
    if (msg.includes("RESUME_ALREADY_PARSED")) {
      return {
        success: false,
        error: "This resume has already been parsed.",
        data: { resumeId, retryable: false },
      }
    }
    return {
      success: false,
      error: "Resume not found or cannot be retried.",
      data: { resumeId, retryable: false },
    }
  }

  const claimed = claimedRows?.[0]
  if (!claimed) {
    return {
      success: false,
      error: "Resume not found.",
      data: { resumeId, retryable: false },
    }
  }

  try {
    let rawText = claimed.raw_text?.trim() ?? ""

    if (!rawText) {
      const { data: blob, error: downloadError } = await supabase.storage
        .from("resumes")
        .download(claimed.storage_path)

      if (downloadError || !blob) {
        throw new ResumeImportError(
          downloadError?.message ??
            "Could not retrieve uploaded resume file from storage.",
          true
        )
      }

      const buffer = Buffer.from(await blob.arrayBuffer())
      const mimeType: SupportedResumeMime =
        claimed.mime_type === DOCX_MIME ? DOCX_MIME : PDF_MIME
      rawText = await extractTextFromResume(buffer, mimeType)

      await persistExtractedText({
        supabase,
        resumeId: claimed.id,
        attemptToken,
        rawText,
      })
    }

    const parsed = await parseResumeWithGemini(rawText)

    await saveParsedResumeData({
      supabase,
      resumeId: claimed.id,
      attemptToken,
      rawText,
      parsed,
      fallbackEmail: user.email,
      fallbackFullName: getFallbackFullName(user),
    })

    revalidateWorkspaceRoutes()

    return {
      success: true,
      data: {
        resumeId: claimed.id,
        fileName: claimed.file_name,
        skillsCount: parsed.skills.length,
        workExperiencesCount: parsed.work_experiences.length,
        educationsCount: parsed.educations.length,
        projectsCount: parsed.projects.length,
        certificationsCount: parsed.certifications.length,
      },
    }
  } catch (err) {
    return handleParseFailure({
      supabase,
      resumeId: claimed.id,
      fileName: claimed.file_name,
      attemptToken,
      err,
    })
  }
}

export async function getResumeParseStatus(
  resumeId: string
): Promise<ActionResponse<ResumeParseStatusData> & { notFound?: boolean }> {
  const supabase = await createClient()
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser()

  if (authError || !user) {
    return { success: false, error: "Unauthorized." }
  }

  const [resumeRes, profileRes] = await Promise.all([
    supabase
      .from("resumes")
      .select(
        "id, file_name, parse_status, parse_error, parse_attempt_token, parse_lease_expires_at, parsed_data"
      )
      .eq("id", resumeId)
      .eq("user_id", user.id)
      .is("deleted_at", null)
      .maybeSingle(),
    supabase
      .from("profiles")
      .select("onboarding_completed_at")
      .eq("id", user.id)
      .maybeSingle(),
  ])

  if (resumeRes.error || profileRes.error) {
    return {
      success: false,
      error:
        resumeRes.error?.message ??
        profileRes.error?.message ??
        "Could not fetch resume parse status.",
    }
  }

  const row = resumeRes.data
  if (!row) {
    return {
      success: false,
      notFound: true,
      error: "Resume attempt not found or no longer active.",
    }
  }

  const parseStatus =
    row.parse_status === "parsed" || row.parse_status === "failed"
      ? row.parse_status
      : "pending"

  const leaseExpiryMs = row.parse_lease_expires_at
    ? Date.parse(row.parse_lease_expires_at)
    : 0
  const leaseActive =
    parseStatus === "pending" &&
    Boolean(row.parse_attempt_token) &&
    leaseExpiryMs > Date.now()

  return {
    success: true,
    data: {
      resumeId: row.id,
      fileName: row.file_name,
      parseStatus,
      parseError: row.parse_error,
      leaseExpiresAt: row.parse_lease_expires_at,
      leaseActive,
      onboardingCompleted: Boolean(profileRes.data?.onboarding_completed_at),
      parsedSummary:
        parseStatus === "parsed"
          ? buildParsedSummary(row.id, row.file_name, row.parsed_data)
          : undefined,
    },
  }
}

export async function getResumes(): Promise<
  ActionResponse<ResumesPayload> & { unauthorized?: boolean }
> {
  const supabase = await createClient()
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser()

  if (authError || !user) {
    return { success: false, unauthorized: true, error: "Unauthorized." }
  }

  const result = await getUserResumes(supabase, user.id)
  if (!result.ok) {
    return { success: false, error: result.error }
  }

  return {
    success: true,
    data: {
      resumes: result.resumes,
      pendingDeletions: result.pendingDeletions,
    },
  }
}

export async function getResumeDownloadUrl(
  resumeId: string
): Promise<ActionResponse<{ url: string; fileName: string }>> {
  const supabase = await createClient()
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser()

  if (authError || !user) {
    return { success: false, error: "Unauthorized." }
  }

  const { data: resume, error: fetchError } = await supabase
    .from("resumes")
    .select("storage_path, file_name")
    .eq("id", resumeId)
    .eq("user_id", user.id)
    .is("deleted_at", null)
    .maybeSingle()

  if (fetchError) {
    return { success: false, error: "Failed to verify resume ownership." }
  }

  if (!resume) {
    return { success: false, error: "Resume not found or access denied." }
  }

  const { data: signed, error: signError } = await supabase.storage
    .from("resumes")
    .createSignedUrl(resume.storage_path, 300)

  if (signError || !signed?.signedUrl) {
    return {
      success: false,
      error: signError?.message ?? "Could not generate signed URL.",
    }
  }

  return {
    success: true,
    data: { url: signed.signedUrl, fileName: resume.file_name },
  }
}

export async function setPrimaryResume(
  resumeId: string
): Promise<ActionResponse> {
  const supabase = await createClient()
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser()

  if (authError || !user) {
    return { success: false, error: "Unauthorized." }
  }

  const { error } = await supabase.rpc("set_primary_resume", {
    p_resume_id: resumeId,
  })

  if (error) {
    if (error.message.includes("ONLY_PARSED_RESUME_CAN_BE_PRIMARY")) {
      return {
        success: false,
        error: "Only a successfully parsed resume can be set as primary.",
      }
    }
    return { success: false, error: error.message }
  }

  revalidateWorkspaceRoutes()
  return { success: true }
}

export async function deleteResume(resumeId: string): Promise<ActionResponse> {
  const supabase = await createClient()
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser()

  if (authError || !user) {
    return { success: false, error: "Unauthorized." }
  }

  // 1. Persist deletion state & atomically update primary/active_resume_id first
  const { data: markedRows, error: markError } = await supabase.rpc(
    "mark_resume_for_deletion",
    { p_resume_id: resumeId }
  )

  if (markError) {
    return { success: false, error: markError.message }
  }

  const marked = markedRows?.[0]
  if (!marked) {
    // Already completely deleted (idempotent success)
    revalidateWorkspaceRoutes()
    return { success: true }
  }

  // 2. Delete Storage object (treat already-absent object as idempotent success)
  const { error: storageError } = await supabase.storage
    .from("resumes")
    .remove([marked.storage_path])

  if (storageError && !isStorageNotFoundError(storageError.message)) {
    revalidateWorkspaceRoutes()
    return {
      success: false,
      error: `Failed to delete file from storage (you can retry): ${storageError.message}`,
    }
  }

  // 3. Finalize metadata row deletion
  const { error: finalizeError } = await supabase.rpc(
    "finalize_resume_deletion",
    { p_resume_id: resumeId }
  )

  if (finalizeError) {
    revalidateWorkspaceRoutes()
    return {
      success: false,
      error: `Storage file removed, but metadata cleanup failed (you can retry): ${finalizeError.message}`,
    }
  }

  revalidateWorkspaceRoutes()
  return { success: true }
}

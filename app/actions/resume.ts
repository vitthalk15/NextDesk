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
import { parseResumeWithGemini } from "@/lib/resume/parse-resume"
import { saveParsedResumeData } from "@/lib/resume/save-parsed"
import { createClient } from "@/lib/supabase/server"
import { getUserResumes } from "@/lib/supabase/queries/resume"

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
}

function isStorageNotFoundError(message: string): boolean {
  const lower = message.toLowerCase()
  return (
    lower.includes("not found") ||
    lower.includes("no such object") ||
    lower.includes("404")
  )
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

  // Prevent concurrent active parse spam per user before accepting upload
  const nowIso = new Date().toISOString()
  const { data: activeParse } = await supabase
    .from("resumes")
    .select("id, file_name")
    .eq("user_id", user.id)
    .is("deleted_at", null)
    .eq("parse_status", "pending")
    .not("parse_attempt_token", "is", null)
    .gte("parse_lease_expires_at", nowIso)
    .limit(1)
    .maybeSingle()

  if (activeParse) {
    return {
      success: false,
      error: `"${activeParse.file_name}" is currently being parsed. Please wait for it to finish.`,
      data: {
        resumeId: activeParse.id,
        fileName: activeParse.file_name,
        retryable: false,
        inProgress: true,
      },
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

  const attemptToken = randomUUID()
  const leaseExpiresAt = new Date(
    Date.now() + PARSE_LEASE_SECONDS * 1000
  ).toISOString()

  // 2. Create resume metadata record with attempt token & lease
  const { data: resumeRow, error: insertError } = await supabase
    .from("resumes")
    .insert({
      user_id: user.id,
      file_name: rawFile.name,
      storage_path: storagePath,
      file_size: rawFile.size,
      mime_type: mimeType,
      parse_status: "pending",
      parse_attempt_token: attemptToken,
      parse_lease_expires_at: leaseExpiresAt,
      is_primary: false,
    })
    .select("id, file_name")
    .single()

  if (insertError || !resumeRow) {
    await supabase.storage.from("resumes").remove([storagePath])
    return {
      success: false,
      error: insertError?.message ?? "Failed to create resume metadata record.",
    }
  }

  // 3. Extract text -> Parse with Gemini -> Atomic DB import
  try {
    const rawText = await extractTextFromResume(buffer, mimeType)

    await supabase.rpc("save_resume_extracted_text", {
      p_resume_id: resumeRow.id,
      p_attempt_token: attemptToken,
      p_raw_text: rawText,
    })

    const parsed = await parseResumeWithGemini(rawText)

    await saveParsedResumeData({
      supabase,
      resumeId: resumeRow.id,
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
        resumeId: resumeRow.id,
        fileName: resumeRow.file_name,
        skillsCount: parsed.skills.length,
        workExperiencesCount: parsed.work_experiences.length,
        educationsCount: parsed.educations.length,
        projectsCount: parsed.projects.length,
        certificationsCount: parsed.certifications.length,
      },
    }
  } catch (err) {
    const message =
      err instanceof Error
        ? err.message
        : "Resume parsing failed. Please retry."

    await supabase.rpc("fail_resume_parse_attempt", {
      p_resume_id: resumeRow.id,
      p_attempt_token: attemptToken,
      p_error: message,
    })

    revalidatePath("/dashboard/resume")

    return {
      success: false,
      error: message,
      data: {
        resumeId: resumeRow.id,
        fileName: resumeRow.file_name,
        retryable: true,
      },
    }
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
    if (msg.includes("PARSE_ALREADY_IN_PROGRESS")) {
      return {
        success: false,
        error: "Parsing is already in progress for this resume. Please wait.",
        data: { resumeId, retryable: false, inProgress: true },
      }
    }
    if (msg.includes("USER_PARSE_LIMIT_REACHED")) {
      return {
        success: false,
        error: "Another resume is currently parsing. Please wait for it to finish.",
        data: { resumeId, retryable: true },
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
        throw new Error(
          downloadError?.message ??
            "Could not retrieve uploaded resume file from storage."
        )
      }

      const buffer = Buffer.from(await blob.arrayBuffer())
      const mimeType: SupportedResumeMime =
        claimed.mime_type === DOCX_MIME ? DOCX_MIME : PDF_MIME
      rawText = await extractTextFromResume(buffer, mimeType)

      await supabase.rpc("save_resume_extracted_text", {
        p_resume_id: claimed.id,
        p_attempt_token: attemptToken,
        p_raw_text: rawText,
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
    const message =
      err instanceof Error
        ? err.message
        : "Resume parsing failed. Please retry."

    await supabase.rpc("fail_resume_parse_attempt", {
      p_resume_id: claimed.id,
      p_attempt_token: attemptToken,
      p_error: message,
    })

    revalidatePath("/dashboard/resume")

    return {
      success: false,
      error: message,
      data: {
        resumeId: claimed.id,
        fileName: claimed.file_name,
        retryable: true,
      },
    }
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

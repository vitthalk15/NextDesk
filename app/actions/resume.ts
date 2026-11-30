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

  // Validate file extension, size (<= 5 MB), and magic-byte signature BEFORE Storage upload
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

  // 2. Create resume metadata record (pending)
  const { data: resumeRow, error: insertError } = await supabase
    .from("resumes")
    .insert({
      user_id: user.id,
      file_name: rawFile.name,
      storage_path: storagePath,
      file_size: rawFile.size,
      mime_type: mimeType,
      parse_status: "pending",
      is_primary: false,
    })
    .select("id, file_name")
    .single()

  if (insertError || !resumeRow) {
    // Roll back Storage file if initial metadata creation failed
    await supabase.storage.from("resumes").remove([storagePath])
    return {
      success: false,
      error: insertError?.message ?? "Failed to create resume metadata record.",
    }
  }

  // 3. Extract text -> Parse with Gemini -> Persist profile & child records
  try {
    const rawText = await extractTextFromResume(buffer, mimeType)

    await supabase
      .from("resumes")
      .update({ raw_text: rawText })
      .eq("id", resumeRow.id)
      .eq("user_id", user.id)

    const parsed = await parseResumeWithGemini(rawText)

    await saveParsedResumeData({
      supabase,
      userId: user.id,
      resumeId: resumeRow.id,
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

    await supabase
      .from("resumes")
      .update({
        parse_status: "failed",
        parse_error: message,
      })
      .eq("id", resumeRow.id)
      .eq("user_id", user.id)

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

  const { data: resume, error: fetchError } = await supabase
    .from("resumes")
    .select("id, file_name, storage_path, mime_type, raw_text")
    .eq("id", resumeId)
    .eq("user_id", user.id)
    .maybeSingle()

  if (fetchError || !resume) {
    return {
      success: false,
      error: "Resume not found or access denied.",
    }
  }

  await supabase
    .from("resumes")
    .update({ parse_status: "pending", parse_error: null })
    .eq("id", resume.id)
    .eq("user_id", user.id)

  try {
    let rawText = resume.raw_text?.trim() ?? ""

    if (!rawText) {
      const { data: blob, error: downloadError } = await supabase.storage
        .from("resumes")
        .download(resume.storage_path)

      if (downloadError || !blob) {
        throw new Error(
          downloadError?.message ??
            "Could not retrieve uploaded resume file from storage."
        )
      }

      const buffer = Buffer.from(await blob.arrayBuffer())
      const mimeType: SupportedResumeMime =
        resume.mime_type === DOCX_MIME ? DOCX_MIME : PDF_MIME
      rawText = await extractTextFromResume(buffer, mimeType)

      await supabase
        .from("resumes")
        .update({ raw_text: rawText })
        .eq("id", resume.id)
        .eq("user_id", user.id)
    }

    const parsed = await parseResumeWithGemini(rawText)

    await saveParsedResumeData({
      supabase,
      userId: user.id,
      resumeId: resume.id,
      rawText,
      parsed,
      fallbackEmail: user.email,
      fallbackFullName: getFallbackFullName(user),
    })

    revalidateWorkspaceRoutes()

    return {
      success: true,
      data: {
        resumeId: resume.id,
        fileName: resume.file_name,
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

    await supabase
      .from("resumes")
      .update({
        parse_status: "failed",
        parse_error: message,
      })
      .eq("id", resume.id)
      .eq("user_id", user.id)

    revalidatePath("/dashboard/resume")

    return {
      success: false,
      error: message,
      data: {
        resumeId: resume.id,
        fileName: resume.file_name,
        retryable: true,
      },
    }
  }
}

export async function getResumes(): Promise<ActionResponse<ResumeRecord[]>> {
  const supabase = await createClient()
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser()

  if (authError || !user) {
    return { success: false, error: "Unauthorized." }
  }

  const resumes = await getUserResumes(supabase, user.id)
  return { success: true, data: resumes }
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
    .maybeSingle()

  if (fetchError || !resume) {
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

  const { data: resume, error: fetchError } = await supabase
    .from("resumes")
    .select("id")
    .eq("id", resumeId)
    .eq("user_id", user.id)
    .maybeSingle()

  if (fetchError || !resume) {
    return { success: false, error: "Resume not found." }
  }

  await supabase
    .from("resumes")
    .update({ is_primary: false })
    .eq("user_id", user.id)
    .neq("id", resumeId)

  const { error: updateErr } = await supabase
    .from("resumes")
    .update({ is_primary: true })
    .eq("id", resumeId)
    .eq("user_id", user.id)

  if (updateErr) {
    return { success: false, error: updateErr.message }
  }

  await supabase
    .from("profiles")
    .update({ active_resume_id: resumeId })
    .eq("id", user.id)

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

  const { data: resume, error: fetchError } = await supabase
    .from("resumes")
    .select("id, storage_path, is_primary")
    .eq("id", resumeId)
    .eq("user_id", user.id)
    .maybeSingle()

  if (fetchError || !resume) {
    return { success: false, error: "Resume not found or access denied." }
  }

  const { error: storageError } = await supabase.storage
    .from("resumes")
    .remove([resume.storage_path])

  if (storageError) {
    return {
      success: false,
      error: `Failed to delete file from storage: ${storageError.message}`,
    }
  }

  const { error: deleteError } = await supabase
    .from("resumes")
    .delete()
    .eq("id", resumeId)
    .eq("user_id", user.id)

  if (deleteError) {
    return { success: false, error: deleteError.message }
  }

  if (resume.is_primary) {
    const { data: nextResume } = await supabase
      .from("resumes")
      .select("id")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle()

    if (nextResume) {
      await supabase
        .from("resumes")
        .update({ is_primary: true })
        .eq("id", nextResume.id)
        .eq("user_id", user.id)
      await supabase
        .from("profiles")
        .update({ active_resume_id: nextResume.id })
        .eq("id", user.id)
    } else {
      await supabase
        .from("profiles")
        .update({ active_resume_id: null })
        .eq("id", user.id)
    }
  }

  revalidateWorkspaceRoutes()
  return { success: true }
}

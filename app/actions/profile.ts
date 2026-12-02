"use server"

import { revalidatePath } from "next/cache"
import { z } from "zod"
import type { Json } from "@/lib/database.types"
import type {
  ActionResponse,
  CertificationRecord,
  EducationRecord,
  FullProfileData,
  ProjectRecord,
  SkillRecord,
  WorkExperienceRecord,
} from "@/lib/profile/types"
import {
  certificationItemSchema,
  educationItemSchema,
  profileUpdateSchema,
  projectItemSchema,
  skillItemSchema,
  workExperienceItemSchema,
} from "@/lib/resume/schema"
import { createClient } from "@/lib/supabase/server"
import { getUserFullProfile } from "@/lib/supabase/queries/profile"

function cleanNullable(value: string): string | null {
  const trimmed = value.trim()
  return trimmed ? trimmed : null
}

function revalidateProfileRoutes() {
  revalidatePath("/dashboard", "layout")
  revalidatePath("/dashboard")
  revalidatePath("/dashboard/profile")
  revalidatePath("/dashboard/jobs")
}

export async function getProfileData(): Promise<
  ActionResponse<FullProfileData> & { unauthorized?: boolean }
> {
  const supabase = await createClient()
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser()

  if (authError || !user) {
    return { success: false, unauthorized: true, error: "Unauthorized." }
  }

  const fallbackName =
    typeof user.user_metadata?.full_name === "string"
      ? user.user_metadata.full_name
      : typeof user.user_metadata?.name === "string"
        ? user.user_metadata.name
        : ""

  const result = await getUserFullProfile(supabase, user.id, {
    email: user.email ?? "",
    fullName: fallbackName,
  })

  if (!result.ok) {
    return { success: false, error: result.error }
  }

  return { success: true, data: result.data }
}

export async function updateProfile(
  input: z.input<typeof profileUpdateSchema>
): Promise<ActionResponse> {
  const supabase = await createClient()
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser()

  if (authError || !user) {
    return { success: false, error: "Your session expired. Please sign in again." }
  }

  const parsed = profileUpdateSchema.safeParse(input)
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "Invalid profile data.",
    }
  }

  const data = parsed.data
  const cleanedLinks = data.additional_links
    .map((link) => ({
      label: link.label.trim(),
      url: link.url.trim(),
    }))
    .filter((link) => link.label || link.url)

  const { error } = await supabase.from("profiles").upsert(
    {
      id: user.id,
      email: user.email ?? null,
      full_name: cleanNullable(data.full_name),
      phone: cleanNullable(data.phone),
      location: cleanNullable(data.location),
      headline: cleanNullable(data.headline),
      linkedin_url: cleanNullable(data.linkedin_url),
      github_url: cleanNullable(data.github_url),
      website_url: cleanNullable(data.website_url),
      additional_links: cleanedLinks as unknown as Json,
    },
    { onConflict: "id" }
  )

  if (error) {
    return { success: false, error: error.message }
  }

  revalidateProfileRoutes()
  return { success: true }
}

export async function updateProfessionalSummary(
  summary: string
): Promise<ActionResponse> {
  const supabase = await createClient()
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser()

  if (authError || !user) {
    return { success: false, error: "Unauthorized." }
  }

  const validated = z.string().trim().max(4000).safeParse(summary)
  if (!validated.success) {
    return { success: false, error: "Summary is too long (max 4000 characters)." }
  }

  const { data: savedRow, error } = await supabase
    .from("profiles")
    .upsert(
      {
        id: user.id,
        email: user.email ?? null,
        professional_summary: cleanNullable(validated.data),
      },
      { onConflict: "id" }
    )
    .select("id")
    .single()

  if (error || !savedRow) {
    return {
      success: false,
      error: error?.message ?? "Could not save professional summary.",
    }
  }

  revalidateProfileRoutes()
  return { success: true }
}

export async function updateWorkExperiences(
  items: WorkExperienceRecord[]
): Promise<ActionResponse<WorkExperienceRecord[]>> {
  const supabase = await createClient()
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser()

  if (authError || !user) {
    return { success: false, error: "Unauthorized." }
  }

  const validated = z.array(workExperienceItemSchema).safeParse(items)
  if (!validated.success) {
    return {
      success: false,
      error:
        validated.error.issues[0]?.message ?? "Invalid work experience entry.",
    }
  }

  const payload = validated.data.map((item, idx) => ({
    company: item.company.trim(),
    title: item.title.trim(),
    start_date: cleanNullable(item.start_date),
    end_date: item.is_current ? null : cleanNullable(item.end_date),
    is_current: item.is_current,
    responsibilities: item.responsibilities.map((r) => r.trim()).filter(Boolean),
    sort_order: idx,
  }))

  const { data: inserted, error } = await supabase.rpc(
    "replace_user_work_experiences",
    { p_items: payload as unknown as Json }
  )

  if (error) {
    return { success: false, error: error.message }
  }

  revalidateProfileRoutes()
  return {
    success: true,
    data: (inserted ?? []).map((row) => ({
      id: row.id,
      company: row.company,
      title: row.title,
      start_date: row.start_date ?? "",
      end_date: row.end_date ?? "",
      is_current: row.is_current,
      responsibilities: row.responsibilities ?? [],
      sort_order: row.sort_order,
    })),
  }
}

export async function updateEducations(
  items: EducationRecord[]
): Promise<ActionResponse<EducationRecord[]>> {
  const supabase = await createClient()
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser()

  if (authError || !user) {
    return { success: false, error: "Unauthorized." }
  }

  const validated = z.array(educationItemSchema).safeParse(items)
  if (!validated.success) {
    return {
      success: false,
      error: validated.error.issues[0]?.message ?? "Invalid education entry.",
    }
  }

  const payload = validated.data.map((item, idx) => ({
    institution: item.institution.trim(),
    degree: cleanNullable(item.degree),
    field_of_study: cleanNullable(item.field_of_study),
    start_date: cleanNullable(item.start_date),
    end_date: cleanNullable(item.end_date),
    description: cleanNullable(item.description),
    sort_order: idx,
  }))

  const { data: inserted, error } = await supabase.rpc(
    "replace_user_educations",
    { p_items: payload as unknown as Json }
  )

  if (error) {
    return { success: false, error: error.message }
  }

  revalidateProfileRoutes()
  return {
    success: true,
    data: (inserted ?? []).map((row) => ({
      id: row.id,
      institution: row.institution,
      degree: row.degree ?? "",
      field_of_study: row.field_of_study ?? "",
      start_date: row.start_date ?? "",
      end_date: row.end_date ?? "",
      description: row.description ?? "",
      sort_order: row.sort_order,
    })),
  }
}

export async function updateSkills(
  items: SkillRecord[]
): Promise<ActionResponse<SkillRecord[]>> {
  const supabase = await createClient()
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser()

  if (authError || !user) {
    return { success: false, error: "Unauthorized." }
  }

  const validated = z.array(skillItemSchema).safeParse(items)
  if (!validated.success) {
    return {
      success: false,
      error: validated.error.issues[0]?.message ?? "Invalid skill entry.",
    }
  }

  const seen = new Set<string>()
  const deduped = validated.data.filter((s) => {
    const key = s.name.trim().toLowerCase()
    if (!key || seen.has(key)) return false
    seen.add(key)
    return true
  })

  const payload = deduped.map((item, idx) => ({
    name: item.name.trim(),
    category: cleanNullable(item.category),
    sort_order: idx,
  }))

  const { data: inserted, error } = await supabase.rpc("replace_user_skills", {
    p_items: payload as unknown as Json,
  })

  if (error) {
    return { success: false, error: error.message }
  }

  revalidateProfileRoutes()
  return {
    success: true,
    data: (inserted ?? []).map((row) => ({
      id: row.id,
      name: row.name,
      category: row.category ?? "",
      sort_order: row.sort_order,
    })),
  }
}

export async function updateProjects(
  items: ProjectRecord[]
): Promise<ActionResponse<ProjectRecord[]>> {
  const supabase = await createClient()
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser()

  if (authError || !user) {
    return { success: false, error: "Unauthorized." }
  }

  const validated = z.array(projectItemSchema).safeParse(items)
  if (!validated.success) {
    return {
      success: false,
      error: validated.error.issues[0]?.message ?? "Invalid project entry.",
    }
  }

  const payload = validated.data.map((item, idx) => ({
    name: item.name.trim(),
    description: cleanNullable(item.description),
    url: cleanNullable(item.url),
    start_date: cleanNullable(item.start_date),
    end_date: cleanNullable(item.end_date),
    technologies: item.technologies.map((t) => t.trim()).filter(Boolean),
    sort_order: idx,
  }))

  const { data: inserted, error } = await supabase.rpc(
    "replace_user_projects",
    { p_items: payload as unknown as Json }
  )

  if (error) {
    return { success: false, error: error.message }
  }

  revalidateProfileRoutes()
  return {
    success: true,
    data: (inserted ?? []).map((row) => ({
      id: row.id,
      name: row.name,
      description: row.description ?? "",
      url: row.url ?? "",
      start_date: row.start_date ?? "",
      end_date: row.end_date ?? "",
      technologies: row.technologies ?? [],
      sort_order: row.sort_order,
    })),
  }
}

export async function updateCertifications(
  items: CertificationRecord[]
): Promise<ActionResponse<CertificationRecord[]>> {
  const supabase = await createClient()
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser()

  if (authError || !user) {
    return { success: false, error: "Unauthorized." }
  }

  const validated = z.array(certificationItemSchema).safeParse(items)
  if (!validated.success) {
    return {
      success: false,
      error:
        validated.error.issues[0]?.message ?? "Invalid certification entry.",
    }
  }

  const payload = validated.data.map((item, idx) => ({
    name: item.name.trim(),
    issuer: cleanNullable(item.issuer),
    issue_date: cleanNullable(item.issue_date),
    expiry_date: cleanNullable(item.expiry_date),
    credential_url: cleanNullable(item.credential_url),
    sort_order: idx,
  }))

  const { data: inserted, error } = await supabase.rpc(
    "replace_user_certifications",
    { p_items: payload as unknown as Json }
  )

  if (error) {
    return { success: false, error: error.message }
  }

  revalidateProfileRoutes()
  return {
    success: true,
    data: (inserted ?? []).map((row) => ({
      id: row.id,
      name: row.name,
      issuer: row.issuer ?? "",
      issue_date: row.issue_date ?? "",
      expiry_date: row.expiry_date ?? "",
      credential_url: row.credential_url ?? "",
      sort_order: row.sort_order,
    })),
  }
}

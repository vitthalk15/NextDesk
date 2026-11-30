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
}

export async function getProfileData(): Promise<ActionResponse<FullProfileData>> {
  const supabase = await createClient()
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser()

  if (authError || !user) {
    return { success: false, error: "Unauthorized." }
  }

  const fallbackName =
    typeof user.user_metadata?.full_name === "string"
      ? user.user_metadata.full_name
      : typeof user.user_metadata?.name === "string"
        ? user.user_metadata.name
        : ""

  const data = await getUserFullProfile(supabase, user.id, {
    email: user.email ?? "",
    fullName: fallbackName,
  })

  return { success: true, data }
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
      professional_summary: cleanNullable(data.professional_summary),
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

  const { error } = await supabase
    .from("profiles")
    .update({ professional_summary: cleanNullable(validated.data) })
    .eq("id", user.id)

  if (error) {
    return { success: false, error: error.message }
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

  const { error: delError } = await supabase
    .from("work_experiences")
    .delete()
    .eq("user_id", user.id)

  if (delError) {
    return { success: false, error: delError.message }
  }

  if (validated.data.length === 0) {
    revalidateProfileRoutes()
    return { success: true, data: [] }
  }

  const rowsToInsert = validated.data.map((item, idx) => ({
    user_id: user.id,
    company: item.company.trim(),
    title: item.title.trim(),
    start_date: cleanNullable(item.start_date),
    end_date: item.is_current ? null : cleanNullable(item.end_date),
    is_current: item.is_current,
    responsibilities: item.responsibilities.map((r) => r.trim()).filter(Boolean),
    sort_order: idx,
  }))

  const { data: inserted, error: insertError } = await supabase
    .from("work_experiences")
    .insert(rowsToInsert)
    .select("*")
    .order("sort_order", { ascending: true })

  if (insertError) {
    return { success: false, error: insertError.message }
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

  const { error: delError } = await supabase
    .from("educations")
    .delete()
    .eq("user_id", user.id)

  if (delError) {
    return { success: false, error: delError.message }
  }

  if (validated.data.length === 0) {
    revalidateProfileRoutes()
    return { success: true, data: [] }
  }

  const { data: inserted, error: insertError } = await supabase
    .from("educations")
    .insert(
      validated.data.map((item, idx) => ({
        user_id: user.id,
        institution: item.institution.trim(),
        degree: cleanNullable(item.degree),
        field_of_study: cleanNullable(item.field_of_study),
        start_date: cleanNullable(item.start_date),
        end_date: cleanNullable(item.end_date),
        description: cleanNullable(item.description),
        sort_order: idx,
      }))
    )
    .select("*")
    .order("sort_order", { ascending: true })

  if (insertError) {
    return { success: false, error: insertError.message }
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

  const { error: delError } = await supabase
    .from("skills")
    .delete()
    .eq("user_id", user.id)

  if (delError) {
    return { success: false, error: delError.message }
  }

  if (deduped.length === 0) {
    revalidateProfileRoutes()
    return { success: true, data: [] }
  }

  const { data: inserted, error: insertError } = await supabase
    .from("skills")
    .insert(
      deduped.map((item, idx) => ({
        user_id: user.id,
        name: item.name.trim(),
        category: cleanNullable(item.category),
        sort_order: idx,
      }))
    )
    .select("*")
    .order("sort_order", { ascending: true })

  if (insertError) {
    return { success: false, error: insertError.message }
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

  const { error: delError } = await supabase
    .from("projects")
    .delete()
    .eq("user_id", user.id)

  if (delError) {
    return { success: false, error: delError.message }
  }

  if (validated.data.length === 0) {
    revalidateProfileRoutes()
    return { success: true, data: [] }
  }

  const { data: inserted, error: insertError } = await supabase
    .from("projects")
    .insert(
      validated.data.map((item, idx) => ({
        user_id: user.id,
        name: item.name.trim(),
        description: cleanNullable(item.description),
        url: cleanNullable(item.url),
        start_date: cleanNullable(item.start_date),
        end_date: cleanNullable(item.end_date),
        technologies: item.technologies.map((t) => t.trim()).filter(Boolean),
        sort_order: idx,
      }))
    )
    .select("*")
    .order("sort_order", { ascending: true })

  if (insertError) {
    return { success: false, error: insertError.message }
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

  const { error: delError } = await supabase
    .from("certifications")
    .delete()
    .eq("user_id", user.id)

  if (delError) {
    return { success: false, error: delError.message }
  }

  if (validated.data.length === 0) {
    revalidateProfileRoutes()
    return { success: true, data: [] }
  }

  const { data: inserted, error: insertError } = await supabase
    .from("certifications")
    .insert(
      validated.data.map((item, idx) => ({
        user_id: user.id,
        name: item.name.trim(),
        issuer: cleanNullable(item.issuer),
        issue_date: cleanNullable(item.issue_date),
        expiry_date: cleanNullable(item.expiry_date),
        credential_url: cleanNullable(item.credential_url),
        sort_order: idx,
      }))
    )
    .select("*")
    .order("sort_order", { ascending: true })

  if (insertError) {
    return { success: false, error: insertError.message }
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

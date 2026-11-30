import type { SupabaseClient } from "@supabase/supabase-js"
import type { Database, Json } from "@/lib/database.types"
import type {
  AdditionalLink,
  CertificationRecord,
  EducationRecord,
  FullProfileData,
  ProfileRecord,
  ProjectRecord,
  SkillRecord,
  WorkExperienceRecord,
} from "@/lib/profile/types"

function normalizeAdditionalLinks(
  value: Json | null | undefined
): AdditionalLink[] {
  if (!Array.isArray(value)) return []
  return value
    .map((entry) => {
      if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
        return null
      }
      const record = entry as Record<string, unknown>
      const label =
        typeof record.label === "string" ? record.label.trim() : ""
      const url = typeof record.url === "string" ? record.url.trim() : ""
      if (!label && !url) return null
      return { label, url }
    })
    .filter((item): item is AdditionalLink => Boolean(item))
}

export type FullProfileQueryResult =
  | { ok: true; data: FullProfileData }
  | { ok: false; error: string }

export async function getUserFullProfile(
  supabase: SupabaseClient<Database>,
  userId: string,
  fallback: { email: string; fullName?: string }
): Promise<FullProfileQueryResult> {
  const [
    profileRes,
    workRes,
    eduRes,
    skillsRes,
    projRes,
    certRes,
    resumeCountRes,
  ] = await Promise.all([
    supabase.from("profiles").select("*").eq("id", userId).maybeSingle(),
    supabase
      .from("work_experiences")
      .select("*")
      .eq("user_id", userId)
      .order("sort_order", { ascending: true }),
    supabase
      .from("educations")
      .select("*")
      .eq("user_id", userId)
      .order("sort_order", { ascending: true }),
    supabase
      .from("skills")
      .select("*")
      .eq("user_id", userId)
      .order("sort_order", { ascending: true }),
    supabase
      .from("projects")
      .select("*")
      .eq("user_id", userId)
      .order("sort_order", { ascending: true }),
    supabase
      .from("certifications")
      .select("*")
      .eq("user_id", userId)
      .order("sort_order", { ascending: true }),
    supabase
      .from("resumes")
      .select("*", { count: "exact", head: true })
      .eq("user_id", userId)
      .is("deleted_at", null),
  ])

  const firstError =
    profileRes.error ??
    workRes.error ??
    eduRes.error ??
    skillsRes.error ??
    projRes.error ??
    certRes.error ??
    resumeCountRes.error

  if (firstError) {
    console.error("Failed to load full profile data:", firstError.message)
    return {
      ok: false,
      error: "Unable to load your profile right now. Please retry.",
    }
  }

  const row = profileRes.data

  const profile: ProfileRecord = {
    id: row?.id ?? userId,
    email: fallback.email || row?.email || "",
    full_name: row?.full_name ?? fallback.fullName ?? "",
    avatar_url: row?.avatar_url ?? null,
    phone: row?.phone ?? "",
    location: row?.location ?? "",
    headline: row?.headline ?? "",
    // Authoritative column only: do not fall back to legacy `summary`
    professional_summary: row?.professional_summary ?? "",
    linkedin_url: row?.linkedin_url ?? "",
    github_url: row?.github_url ?? "",
    website_url: row?.website_url ?? "",
    additional_links: normalizeAdditionalLinks(row?.additional_links),
    onboarding_completed_at: row?.onboarding_completed_at ?? null,
    active_resume_id: row?.active_resume_id ?? null,
    created_at: row?.created_at ?? new Date().toISOString(),
    updated_at: row?.updated_at ?? new Date().toISOString(),
  }

  const workExperiences: WorkExperienceRecord[] = (workRes.data ?? []).map(
    (item) => ({
      id: item.id,
      company: item.company,
      title: item.title,
      start_date: item.start_date ?? "",
      end_date: item.end_date ?? "",
      is_current: item.is_current,
      responsibilities: item.responsibilities ?? [],
      sort_order: item.sort_order,
    })
  )

  const educations: EducationRecord[] = (eduRes.data ?? []).map((item) => ({
    id: item.id,
    institution: item.institution,
    degree: item.degree ?? "",
    field_of_study: item.field_of_study ?? "",
    start_date: item.start_date ?? "",
    end_date: item.end_date ?? "",
    description: item.description ?? "",
    sort_order: item.sort_order,
  }))

  const skills: SkillRecord[] = (skillsRes.data ?? []).map((item) => ({
    id: item.id,
    name: item.name,
    category: item.category ?? "",
    sort_order: item.sort_order,
  }))

  const projects: ProjectRecord[] = (projRes.data ?? []).map((item) => ({
    id: item.id,
    name: item.name,
    description: item.description ?? "",
    url: item.url ?? "",
    start_date: item.start_date ?? "",
    end_date: item.end_date ?? "",
    technologies: item.technologies ?? [],
    sort_order: item.sort_order,
  }))

  const certifications: CertificationRecord[] = (certRes.data ?? []).map(
    (item) => ({
      id: item.id,
      name: item.name,
      issuer: item.issuer ?? "",
      issue_date: item.issue_date ?? "",
      expiry_date: item.expiry_date ?? "",
      credential_url: item.credential_url ?? "",
      sort_order: item.sort_order,
    })
  )

  return {
    ok: true,
    data: {
      profile,
      workExperiences,
      educations,
      skills,
      projects,
      certifications,
      hasResume: (resumeCountRes.count ?? 0) > 0,
    },
  }
}

import type { SupabaseClient } from "@supabase/supabase-js"
import type { Database, Json } from "@/lib/database.types"
import type { ParsedResumeOutput } from "@/lib/resume/schema"

interface PersistParsedResumeParams {
  supabase: SupabaseClient<Database>
  userId: string
  resumeId: string
  rawText: string
  parsed: ParsedResumeOutput
  fallbackEmail?: string | null
  fallbackFullName?: string | null
}

function cleanText(value: string | null | undefined): string | null {
  const trimmed = value?.trim()
  return trimmed ? trimmed : null
}

export async function saveParsedResumeData({
  supabase,
  userId,
  resumeId,
  rawText,
  parsed,
  fallbackEmail,
  fallbackFullName,
}: PersistParsedResumeParams): Promise<void> {
  const nowIso = new Date().toISOString()

  // Verify resume ownership first
  const { data: ownedResume, error: ownerErr } = await supabase
    .from("resumes")
    .select("id, user_id")
    .eq("id", resumeId)
    .eq("user_id", userId)
    .maybeSingle()

  if (ownerErr || !ownedResume) {
    throw new Error("Resume record not found or access denied.")
  }

  // Fetch existing profile so we preserve onboarding_completed_at if already completed
  const { data: existingProfile } = await supabase
    .from("profiles")
    .select("full_name, email, onboarding_completed_at")
    .eq("id", userId)
    .maybeSingle()

  // 1. Replace normalized child tables strictly scoped to user_id
  const deleteTables = [
    "work_experiences",
    "educations",
    "skills",
    "projects",
    "certifications",
  ] as const

  for (const table of deleteTables) {
    const { error: delErr } = await supabase
      .from(table)
      .delete()
      .eq("user_id", userId)
    if (delErr) {
      throw new Error(`Failed clearing ${table}: ${delErr.message}`)
    }
  }

  if (parsed.work_experiences.length > 0) {
    const { error } = await supabase.from("work_experiences").insert(
      parsed.work_experiences.map((exp, index) => ({
        user_id: userId,
        company: exp.company.trim(),
        title: exp.title.trim(),
        start_date: cleanText(exp.start_date),
        end_date: exp.is_current ? null : cleanText(exp.end_date),
        is_current: exp.is_current,
        responsibilities: exp.responsibilities
          .map((r) => r.trim())
          .filter(Boolean),
        sort_order: index,
      }))
    )
    if (error) {
      throw new Error(`Failed saving work experiences: ${error.message}`)
    }
  }

  if (parsed.educations.length > 0) {
    const { error } = await supabase.from("educations").insert(
      parsed.educations.map((edu, index) => ({
        user_id: userId,
        institution: edu.institution.trim(),
        degree: cleanText(edu.degree),
        field_of_study: cleanText(edu.field_of_study),
        start_date: cleanText(edu.start_date),
        end_date: cleanText(edu.end_date),
        description: cleanText(edu.description),
        sort_order: index,
      }))
    )
    if (error) {
      throw new Error(`Failed saving educations: ${error.message}`)
    }
  }

  if (parsed.skills.length > 0) {
    const seen = new Set<string>()
    const uniqueSkills = parsed.skills.filter((skill) => {
      const key = skill.name.trim().toLowerCase()
      if (!key || seen.has(key)) return false
      seen.add(key)
      return true
    })

    if (uniqueSkills.length > 0) {
      const { error } = await supabase.from("skills").insert(
        uniqueSkills.map((skill, index) => ({
          user_id: userId,
          name: skill.name.trim(),
          category: cleanText(skill.category),
          sort_order: index,
        }))
      )
      if (error) {
        throw new Error(`Failed saving skills: ${error.message}`)
      }
    }
  }

  if (parsed.projects.length > 0) {
    const { error } = await supabase.from("projects").insert(
      parsed.projects.map((proj, index) => ({
        user_id: userId,
        name: proj.name.trim(),
        description: cleanText(proj.description),
        url: cleanText(proj.url),
        start_date: cleanText(proj.start_date),
        end_date: cleanText(proj.end_date),
        technologies: proj.technologies.map((t) => t.trim()).filter(Boolean),
        sort_order: index,
      }))
    )
    if (error) {
      throw new Error(`Failed saving projects: ${error.message}`)
    }
  }

  if (parsed.certifications.length > 0) {
    const { error } = await supabase.from("certifications").insert(
      parsed.certifications.map((cert, index) => ({
        user_id: userId,
        name: cert.name.trim(),
        issuer: cleanText(cert.issuer),
        issue_date: cleanText(cert.issue_date),
        expiry_date: cleanText(cert.expiry_date),
        credential_url: cleanText(cert.credential_url),
        sort_order: index,
      }))
    )
    if (error) {
      throw new Error(`Failed saving certifications: ${error.message}`)
    }
  }

  // 2. Update profile scalar fields & mark onboarding completed
  const { personal_info: info } = parsed
  const { error: profileError } = await supabase.from("profiles").upsert(
    {
      id: userId,
      full_name:
        cleanText(info.full_name) ??
        existingProfile?.full_name ??
        cleanText(fallbackFullName) ??
        null,
      email: existingProfile?.email ?? cleanText(fallbackEmail) ?? cleanText(info.email),
      phone: cleanText(info.phone),
      location: cleanText(info.location),
      headline: cleanText(info.headline),
      professional_summary: cleanText(parsed.professional_summary),
      linkedin_url: cleanText(info.linkedin_url),
      github_url: cleanText(info.github_url),
      website_url: cleanText(info.website_url),
      additional_links: info.additional_links as unknown as Json,
      active_resume_id: resumeId,
      onboarding_completed: true,
      onboarding_completed_at:
        existingProfile?.onboarding_completed_at ?? nowIso,
    },
    { onConflict: "id" }
  )

  if (profileError) {
    throw new Error(`Failed updating profile: ${profileError.message}`)
  }

  // 3. Mark other resumes non-primary and finalize this resume's parsed status
  await supabase
    .from("resumes")
    .update({ is_primary: false })
    .eq("user_id", userId)
    .neq("id", resumeId)

  const { error: resumeUpdateErr } = await supabase
    .from("resumes")
    .update({
      raw_text: rawText,
      parsed_data: parsed as unknown as Json,
      parse_status: "parsed",
      parse_error: null,
      parsed_at: nowIso,
      is_primary: true,
    })
    .eq("id", resumeId)
    .eq("user_id", userId)

  if (resumeUpdateErr) {
    throw new Error(
      `Failed finalizing resume metadata: ${resumeUpdateErr.message}`
    )
  }
}

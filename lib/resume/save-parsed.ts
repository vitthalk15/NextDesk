import type { SupabaseClient } from "@supabase/supabase-js"
import type { Database, Json } from "@/lib/database.types"
import {
  parsedResumeSchema,
  type ParsedResumeOutput,
} from "@/lib/resume/schema"

interface PersistParsedResumeParams {
  supabase: SupabaseClient<Database>
  resumeId: string
  attemptToken: string
  rawText: string
  parsed: ParsedResumeOutput
  fallbackEmail?: string | null
  fallbackFullName?: string | null
}

function cleanText(value: string | null | undefined): string | null {
  const trimmed = value?.trim()
  return trimmed ? trimmed : null
}

function dedupeSkills(skills: ParsedResumeOutput["skills"]) {
  const seen = new Set<string>()
  return skills
    .filter((skill) => {
      const key = skill.name.trim().toLowerCase()
      if (!key || seen.has(key)) return false
      seen.add(key)
      return true
    })
    .map((skill, index) => ({
      name: skill.name.trim(),
      category: cleanText(skill.category),
      sort_order: index,
    }))
}

export class ResumeImportError extends Error {
  readonly retryable: boolean

  constructor(message: string, retryable: boolean) {
    super(message)
    this.name = "ResumeImportError"
    this.retryable = retryable
  }
}

export async function saveParsedResumeData({
  supabase,
  resumeId,
  attemptToken,
  rawText,
  parsed,
  fallbackEmail,
  fallbackFullName,
}: PersistParsedResumeParams): Promise<void> {
  const validatedParsed = parsedResumeSchema.safeParse(parsed)
  if (!validatedParsed.success) {
    const firstIssue = validatedParsed.error.issues[0]
    throw new ResumeImportError(
      firstIssue
        ? `Resume data failed import validation (${firstIssue.path.join(".")}: ${firstIssue.message}).`
        : "Resume data failed import validation.",
      false
    )
  }

  const normalized = validatedParsed.data
  const { personal_info: info } = normalized

  const profilePayload = {
    full_name: cleanText(info.full_name) ?? cleanText(fallbackFullName),
    email: cleanText(fallbackEmail) ?? cleanText(info.email),
    phone: cleanText(info.phone),
    location: cleanText(info.location),
    headline: cleanText(info.headline),
    professional_summary: cleanText(normalized.professional_summary),
    linkedin_url: cleanText(info.linkedin_url),
    github_url: cleanText(info.github_url),
    website_url: cleanText(info.website_url),
    additional_links: info.additional_links.map((link) => ({
      label: link.label.trim(),
      url: link.url.trim(),
    })),
  }

  const skillsPayload = dedupeSkills(normalized.skills)

  const workExperiencesPayload = normalized.work_experiences.map(
    (exp, index) => ({
      company: exp.company.trim(),
      title: exp.title.trim(),
      start_date: cleanText(exp.start_date),
      end_date: exp.is_current ? null : cleanText(exp.end_date),
      is_current: exp.is_current,
      responsibilities: exp.responsibilities
        .map((r) => r.trim())
        .filter(Boolean),
      sort_order: index,
    })
  )

  const educationsPayload = normalized.educations.map((edu, index) => ({
    institution: edu.institution.trim(),
    degree: cleanText(edu.degree),
    field_of_study: cleanText(edu.field_of_study),
    start_date: cleanText(edu.start_date),
    end_date: cleanText(edu.end_date),
    description: cleanText(edu.description),
    sort_order: index,
  }))

  const projectsPayload = normalized.projects.map((proj, index) => ({
    name: proj.name.trim(),
    description: cleanText(proj.description),
    url: cleanText(proj.url),
    start_date: cleanText(proj.start_date),
    end_date: cleanText(proj.end_date),
    technologies: proj.technologies.map((t) => t.trim()).filter(Boolean),
    sort_order: index,
  }))

  const certificationsPayload = normalized.certifications.map(
    (cert, index) => ({
      name: cert.name.trim(),
      issuer: cleanText(cert.issuer),
      issue_date: cleanText(cert.issue_date),
      expiry_date: cleanText(cert.expiry_date),
      credential_url: cleanText(cert.credential_url),
      sort_order: index,
    })
  )

  const { error } = await supabase.rpc("save_parsed_resume_import", {
    p_resume_id: resumeId,
    p_attempt_token: attemptToken,
    p_raw_text: rawText,
    p_parsed_data: normalized as unknown as Json,
    p_profile: profilePayload as unknown as Json,
    p_skills: skillsPayload as unknown as Json,
    p_work_experiences: workExperiencesPayload as unknown as Json,
    p_educations: educationsPayload as unknown as Json,
    p_projects: projectsPayload as unknown as Json,
    p_certifications: certificationsPayload as unknown as Json,
  })

  if (error) {
    if (error.message.includes("STALE_PARSE_ATTEMPT")) {
      throw new ResumeImportError(
        "This resume parsing attempt expired or was superseded by a newer attempt. Please refresh to view the latest status.",
        false
      )
    }
    if (error.message.includes("PROFILE_MODIFIED_CONCURRENTLY")) {
      throw new ResumeImportError(
        "Your profile was updated manually while this resume was being parsed, so your manual edits were preserved. Retry parsing if you still want to apply the extracted resume.",
        true
      )
    }
    throw new ResumeImportError(
      `Failed saving parsed resume data: ${error.message}`,
      true
    )
  }
}

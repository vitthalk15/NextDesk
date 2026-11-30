export interface AdditionalLink {
  label: string
  url: string
}

export interface ProfileRecord {
  id: string
  email: string
  full_name: string
  avatar_url: string | null
  phone: string
  location: string
  headline: string
  professional_summary: string
  linkedin_url: string
  github_url: string
  website_url: string
  additional_links: AdditionalLink[]
  onboarding_completed_at: string | null
  active_resume_id: string | null
  created_at: string
  updated_at: string
}

export interface WorkExperienceRecord {
  id: string
  company: string
  title: string
  start_date: string
  end_date: string
  is_current: boolean
  responsibilities: string[]
  sort_order: number
}

export interface EducationRecord {
  id: string
  institution: string
  degree: string
  field_of_study: string
  start_date: string
  end_date: string
  description: string
  sort_order: number
}

export interface SkillRecord {
  id: string
  name: string
  category: string
  sort_order: number
}

export interface ProjectRecord {
  id: string
  name: string
  description: string
  url: string
  start_date: string
  end_date: string
  technologies: string[]
  sort_order: number
}

export interface CertificationRecord {
  id: string
  name: string
  issuer: string
  issue_date: string
  expiry_date: string
  credential_url: string
  sort_order: number
}

export interface FullProfileData {
  profile: ProfileRecord
  workExperiences: WorkExperienceRecord[]
  educations: EducationRecord[]
  skills: SkillRecord[]
  projects: ProjectRecord[]
  certifications: CertificationRecord[]
  hasResume: boolean
}

export interface ResumeRecord {
  id: string
  file_name: string
  storage_path: string
  file_size: number
  mime_type: string
  is_primary: boolean
  parse_status: string
  parse_error: string | null
  parsed_at: string | null
  created_at: string
  updated_at: string
}

export interface ActionResponse<T = undefined> {
  success: boolean
  error?: string
  data?: T
}

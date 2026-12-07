export const JOB_PLATFORMS = [
  "greenhouse",
  "lever",
  "workable",
  "wellfound",
] as const

export type JobPlatform = (typeof JOB_PLATFORMS)[number]

export const APPLIED_STATUSES = [
  "not_applied",
  "applied",
  "interviewing",
  "offered",
  "rejected",
] as const

export type AppliedStatus = (typeof APPLIED_STATUSES)[number]

export interface JobRecord {
  id: string
  user_id: string
  platform: JobPlatform
  title: string
  company: string
  company_logo: string | null
  location: string | null
  salary: string | null
  job_type: string | null
  experience_level: string | null
  description: string | null
  tags: string[]
  match_score: number
  job_url: string
  source_url: string | null
  applied_status: AppliedStatus
  saved_status: boolean
  fetched_at: string
  created_at: string
}

export interface JobSearchSignals {
  role: string
  skills: string[]
  techStack: string[]
  experienceSummary: string
  experienceLevel: string
  educationSummary: string
  preferredLocation: string
  jobType: string
  yearsOfExperience: number
  summary?: string
  educationKeywords?: string[]
  certifications?: string[]
}

export interface JobPlatformCacheRecord {
  user_id: string
  platform: JobPlatform
  last_fetched_at: string
  profile_updated_at: string
  result_count: number
}

export interface JobSearchOverrides {
  role?: string
  location?: string
  jobType?: string
}

export interface RecentActivityItem {
  id: string
  type: "saved" | "applied" | "fetched" | "profile" | "resume"
  title: string
  subtitle: string
  timestamp: string
}

import { z } from "zod"

export const MAX_COMPANY_NAME_LENGTH = 160
export const MAX_RESPONSIBILITY_LENGTH = 1000

export const additionalLinkSchema = z.object({
  label: z.string().trim().min(1, "Link label is required"),
  url: z.string().trim().min(1, "URL is required"),
})

export const parsedResumeSchema = z.object({
  personal_info: z.object({
    full_name: z.string().nullable(),
    email: z.string().nullable(),
    phone: z.string().nullable(),
    location: z.string().nullable(),
    headline: z.string().nullable(),
    linkedin_url: z.string().nullable(),
    github_url: z.string().nullable(),
    website_url: z.string().nullable(),
    additional_links: z.array(additionalLinkSchema),
  }),
  professional_summary: z.string().nullable(),
  skills: z.array(
    z.object({
      name: z.string().trim().min(1),
      category: z.string().nullable(),
    })
  ),
  work_experiences: z.array(
    z.object({
      company: z
        .string()
        .trim()
        .min(1)
        .max(
          MAX_COMPANY_NAME_LENGTH,
          `Company name must be ${MAX_COMPANY_NAME_LENGTH} characters or fewer`
        ),
      title: z.string().trim().min(1),
      start_date: z.string().nullable(),
      end_date: z.string().nullable(),
      is_current: z.boolean(),
      responsibilities: z.array(
        z
          .string()
          .trim()
          .min(1)
          .max(
            MAX_RESPONSIBILITY_LENGTH,
            `Each responsibility must be ${MAX_RESPONSIBILITY_LENGTH} characters or fewer`
          )
      ),
    })
  ),
  educations: z.array(
    z.object({
      institution: z.string().trim().min(1),
      degree: z.string().nullable(),
      field_of_study: z.string().nullable(),
      start_date: z.string().nullable(),
      end_date: z.string().nullable(),
      description: z.string().nullable(),
    })
  ),
  projects: z.array(
    z.object({
      name: z.string().trim().min(1),
      description: z.string().nullable(),
      url: z.string().nullable(),
      start_date: z.string().nullable(),
      end_date: z.string().nullable(),
      technologies: z.array(z.string().trim().min(1)),
    })
  ),
  certifications: z.array(
    z.object({
      name: z.string().trim().min(1),
      issuer: z.string().nullable(),
      issue_date: z.string().nullable(),
      expiry_date: z.string().nullable(),
      credential_url: z.string().nullable(),
    })
  ),
})

export type ParsedResumeOutput = z.infer<typeof parsedResumeSchema>

export const profileUpdateSchema = z.object({
  full_name: z.string().trim().max(120),
  phone: z.string().trim().max(50),
  location: z.string().trim().max(120),
  headline: z.string().trim().max(180),
  linkedin_url: z.string().trim().max(300),
  github_url: z.string().trim().max(300),
  website_url: z.string().trim().max(300),
  additional_links: z.array(
    z.object({
      label: z.string().trim().max(80),
      url: z.string().trim().max(500),
    })
  ),
})

export const workExperienceItemSchema = z.object({
  id: z.string().optional(),
  company: z
    .string()
    .trim()
    .min(1, "Company name is required")
    .max(
      MAX_COMPANY_NAME_LENGTH,
      `Company name must be ${MAX_COMPANY_NAME_LENGTH} characters or fewer`
    ),
  title: z.string().trim().min(1, "Job title is required").max(160),
  start_date: z.string().trim().max(60),
  end_date: z.string().trim().max(60),
  is_current: z.boolean(),
  responsibilities: z.array(
    z
      .string()
      .trim()
      .max(
        MAX_RESPONSIBILITY_LENGTH,
        `Each responsibility must be ${MAX_RESPONSIBILITY_LENGTH} characters or fewer`
      )
  ),
  sort_order: z.number().int().min(0).optional(),
})

export const educationItemSchema = z.object({
  id: z.string().optional(),
  institution: z.string().trim().min(1, "Institution is required").max(200),
  degree: z.string().trim().max(160),
  field_of_study: z.string().trim().max(160),
  start_date: z.string().trim().max(60),
  end_date: z.string().trim().max(60),
  description: z.string().trim().max(2000),
  sort_order: z.number().int().min(0).optional(),
})

export const skillItemSchema = z.object({
  id: z.string().optional(),
  name: z.string().trim().min(1, "Skill name is required").max(80),
  category: z.string().trim().max(80),
  sort_order: z.number().int().min(0).optional(),
})

export const projectItemSchema = z.object({
  id: z.string().optional(),
  name: z.string().trim().min(1, "Project name is required").max(160),
  description: z.string().trim().max(3000),
  url: z.string().trim().max(500),
  start_date: z.string().trim().max(60),
  end_date: z.string().trim().max(60),
  technologies: z.array(z.string().trim().max(80)),
  sort_order: z.number().int().min(0).optional(),
})

export const certificationItemSchema = z.object({
  id: z.string().optional(),
  name: z.string().trim().min(1, "Certification name is required").max(200),
  issuer: z.string().trim().max(160),
  issue_date: z.string().trim().max(60),
  expiry_date: z.string().trim().max(60),
  credential_url: z.string().trim().max(500),
  sort_order: z.number().int().min(0).optional(),
})

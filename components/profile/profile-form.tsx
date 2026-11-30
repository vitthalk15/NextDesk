"use client"

import { useRef, useState } from "react"
import Link from "next/link"
import { HugeiconsIcon } from "@hugeicons/react"
import {
  Briefcase01Icon,
  Cancel01Icon,
  Certificate01Icon,
  CheckmarkCircle02Icon,
  Delete02Icon,
  File02Icon,
  Link01Icon,
  Mortarboard01Icon,
  Note01Icon,
  PlusSignIcon,
  SourceCodeIcon,
  SparklesIcon,
  User02Icon,
} from "@hugeicons/core-free-icons"
import {
  updateCertifications,
  updateEducations,
  updateProfessionalSummary,
  updateProfile,
  updateProjects,
  updateSkills,
  updateWorkExperiences,
} from "@/app/actions/profile"
import { ProfileCompletenessCard } from "@/components/profile/profile-completeness-card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Spinner } from "@/components/ui/spinner"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Textarea } from "@/components/ui/textarea"
import { toast } from "@/components/ui/toast"
import type {
  ActionResponse,
  AdditionalLink,
  CertificationRecord,
  EducationRecord,
  FullProfileData,
  ProjectRecord,
  SkillRecord,
  WorkExperienceRecord,
} from "@/lib/profile/types"
import { MAX_RESPONSIBILITY_LENGTH } from "@/lib/resume/schema"

interface ProfileFormProps {
  initialData: FullProfileData
}

function makeTempId(prefix: string): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}-${crypto.randomUUID().slice(0, 8)}`
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
}

function isSkillRowTouched(s: SkillRecord): boolean {
  return Boolean(s.name.trim() || s.category.trim())
}

function isWorkExperienceRowTouched(w: WorkExperienceRecord): boolean {
  return Boolean(
    w.company.trim() ||
      w.title.trim() ||
      w.start_date.trim() ||
      w.end_date.trim() ||
      w.is_current ||
      w.responsibilities.some((r) => r.trim())
  )
}

function isEducationRowTouched(ed: EducationRecord): boolean {
  return Boolean(
    ed.institution.trim() ||
      ed.degree.trim() ||
      ed.field_of_study.trim() ||
      ed.start_date.trim() ||
      ed.end_date.trim() ||
      ed.description.trim()
  )
}

function isProjectRowTouched(
  proj: ProjectRecord,
  editedTechText: string | undefined
): boolean {
  return Boolean(
    proj.name.trim() ||
      proj.description.trim() ||
      proj.url.trim() ||
      proj.start_date.trim() ||
      proj.end_date.trim() ||
      (editedTechText !== undefined
        ? editedTechText.trim()
        : proj.technologies.some((t) => t.trim()))
  )
}

function isCertificationRowTouched(cert: CertificationRecord): boolean {
  return Boolean(
    cert.name.trim() ||
      cert.issuer.trim() ||
      cert.issue_date.trim() ||
      cert.expiry_date.trim() ||
      cert.credential_url.trim()
  )
}

export function ProfileForm({ initialData }: ProfileFormProps) {
  const { profile: initialProfile, hasResume } = initialData

  const [activeTab, setActiveTab] = useState("personal")

  // 1. Personal Information
  const [fullName, setFullName] = useState(initialProfile.full_name)
  const [phone, setPhone] = useState(initialProfile.phone)
  const [location, setLocation] = useState(initialProfile.location)
  const [headline, setHeadline] = useState(initialProfile.headline)
  const [linkedinUrl, setLinkedinUrl] = useState(initialProfile.linkedin_url)
  const [githubUrl, setGithubUrl] = useState(initialProfile.github_url)
  const [websiteUrl, setWebsiteUrl] = useState(initialProfile.website_url)
  const [additionalLinks, setAdditionalLinks] = useState<AdditionalLink[]>(
    initialProfile.additional_links
  )

  // 2. Professional Summary
  const [summary, setSummary] = useState(initialProfile.professional_summary)

  // 3. Skills
  const [skills, setSkills] = useState<SkillRecord[]>(initialData.skills)
  const [newSkillName, setNewSkillName] = useState("")
  const [newSkillCategory, setNewSkillCategory] = useState("")

  // 4. Work Experiences
  const [workExperiences, setWorkExperiences] = useState<
    WorkExperienceRecord[]
  >(initialData.workExperiences)

  // 5. Educations
  const [educations, setEducations] = useState<EducationRecord[]>(
    initialData.educations
  )

  // 6. Projects (only populate projectTechDrafts when user edits a project's technologies)
  const [projects, setProjects] = useState<ProjectRecord[]>(
    initialData.projects
  )
  const [projectTechDrafts, setProjectTechDrafts] = useState<
    Record<string, string>
  >({})

  // 7. Certifications
  const [certifications, setCertifications] = useState<CertificationRecord[]>(
    initialData.certifications
  )

  // Per-section saving state + revision counters so in-flight saves never overwrite newer edits
  const [savingSections, setSavingSections] = useState<Record<string, boolean>>(
    {}
  )
  const sectionRevisionRef = useRef<Record<string, number>>({})

  function bumpRevision(section: string) {
    sectionRevisionRef.current[section] =
      (sectionRevisionRef.current[section] ?? 0) + 1
  }

  function isSectionSaving(section: string): boolean {
    return Boolean(savingSections[section])
  }

  async function runSectionSave<T>(
    section: string,
    label: string,
    action: () => Promise<ActionResponse<T>>,
    onCommittedIfUnchanged?: (data: T, submittedRev: number) => void
  ) {
    if (isSectionSaving(section)) return

    const submittedRev = sectionRevisionRef.current[section] ?? 0
    setSavingSections((prev) => ({ ...prev, [section]: true }))

    try {
      const result = await action()
      if (!result.success) {
        toast.add({
          type: "error",
          title: `Failed to save ${label}`,
          description:
            result.error ?? "Please verify your inputs and try again.",
        })
        return
      }

      if (
        result.data !== undefined &&
        onCommittedIfUnchanged &&
        (sectionRevisionRef.current[section] ?? 0) === submittedRev
      ) {
        onCommittedIfUnchanged(result.data, submittedRev)
      }

      toast.add({
        type: "success",
        title: `${label} saved`,
        description: "Your profile changes have been persisted.",
      })
    } catch (err) {
      toast.add({
        type: "error",
        title: `Could not confirm ${label} save`,
        description:
          err instanceof Error
            ? err.message
            : "Network error while saving. Please check your connection and retry.",
      })
    } finally {
      setSavingSections((prev) => ({ ...prev, [section]: false }))
    }
  }

  function handleSavePersonal(e: React.FormEvent) {
    e.preventDefault()
    void runSectionSave("personal", "Personal Information", () =>
      updateProfile({
        full_name: fullName,
        phone,
        location,
        headline,
        linkedin_url: linkedinUrl,
        github_url: githubUrl,
        website_url: websiteUrl,
        additional_links: additionalLinks,
      })
    )
  }

  function handleSaveSummary(e: React.FormEvent) {
    e.preventDefault()
    void runSectionSave("summary", "Professional Summary", () =>
      updateProfessionalSummary(summary)
    )
  }

  function addSkillTag() {
    const tokens = newSkillName
      .split(/[,;\n]+/)
      .map((t) => t.trim())
      .filter(Boolean)
    if (tokens.length === 0) return

    const existingNames = new Set(skills.map((s) => s.name.toLowerCase()))
    const additions: SkillRecord[] = []
    for (const token of tokens) {
      if (existingNames.has(token.toLowerCase())) continue
      existingNames.add(token.toLowerCase())
      additions.push({
        id: makeTempId("skill"),
        name: token,
        category: newSkillCategory.trim(),
        sort_order: skills.length + additions.length,
      })
    }

    if (additions.length > 0) {
      bumpRevision("skills")
      setSkills((prev) => [...prev, ...additions])
    }
    setNewSkillName("")
  }

  function handleSaveSkills() {
    const touched = skills.filter(isSkillRowTouched)
    const missingName = touched.find((s) => !s.name.trim())
    if (missingName) {
      toast.add({
        type: "error",
        title: "Invalid skill entry",
        description: "Each skill entry must have a non-empty skill name.",
      })
      return
    }

    void runSectionSave(
      "skills",
      "Skills",
      () => updateSkills(touched),
      (saved) => setSkills(saved)
    )
  }

  function handleSaveWorkExperiences() {
    const touched = workExperiences.filter(isWorkExperienceRowTouched)
    const missingRequired = touched.find(
      (w) => !w.company.trim() || !w.title.trim()
    )
    if (missingRequired) {
      toast.add({
        type: "error",
        title: "Missing work experience details",
        description:
          "Each work experience entry requires both Company Name and Job Title.",
      })
      return
    }

    const tooLongBullet = touched.find((w) =>
      w.responsibilities.some((r) => r.trim().length > MAX_RESPONSIBILITY_LENGTH)
    )
    if (tooLongBullet) {
      toast.add({
        type: "error",
        title: "Responsibility bullet too long",
        description: `Each bullet point must be ${MAX_RESPONSIBILITY_LENGTH} characters or fewer.`,
      })
      return
    }

    void runSectionSave(
      "experience",
      "Work Experience",
      () => updateWorkExperiences(touched),
      (saved) => setWorkExperiences(saved)
    )
  }

  function handleSaveEducations() {
    const touched = educations.filter(isEducationRowTouched)
    const missingInst = touched.find((ed) => !ed.institution.trim())
    if (missingInst) {
      toast.add({
        type: "error",
        title: "Missing institution",
        description: "Each education entry must include an Institution name.",
      })
      return
    }

    void runSectionSave(
      "education",
      "Education",
      () => updateEducations(touched),
      (saved) => setEducations(saved)
    )
  }

  function handleSaveProjects() {
    const touched = projects.filter((proj) =>
      isProjectRowTouched(proj, projectTechDrafts[proj.id])
    )
    const missingName = touched.find((p) => !p.name.trim())
    if (missingName) {
      toast.add({
        type: "error",
        title: "Missing project name",
        description: "Each project entry must include a Project Name.",
      })
      return
    }

    // Preserve original technologies array when user did not edit the technology input
    const prepared = touched.map((proj) => {
      if (!Object.prototype.hasOwnProperty.call(projectTechDrafts, proj.id)) {
        return proj
      }
      return {
        ...proj,
        technologies: projectTechDrafts[proj.id]
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean),
      }
    })

    void runSectionSave(
      "projects",
      "Projects",
      () => updateProjects(prepared),
      (saved) => {
        setProjects(saved)
        setProjectTechDrafts({})
      }
    )
  }

  function handleSaveCertifications() {
    const touched = certifications.filter(isCertificationRowTouched)
    const missingName = touched.find((c) => !c.name.trim())
    if (missingName) {
      toast.add({
        type: "error",
        title: "Missing certification name",
        description: "Each certification entry must include a Name.",
      })
      return
    }

    void runSectionSave(
      "certifications",
      "Certifications",
      () => updateCertifications(touched),
      (saved) => setCertifications(saved)
    )
  }

  // Only count valid entries matching each section's required-field rules
  const validSkillsCount = skills.filter((s) => s.name.trim().length > 0).length
  const validWorkExperiences = workExperiences.filter(
    (w) => w.company.trim().length > 0 && w.title.trim().length > 0
  )
  const validEducationsCount = educations.filter(
    (ed) => ed.institution.trim().length > 0
  ).length
  const validProjectsCount = projects.filter(
    (p) => p.name.trim().length > 0
  ).length
  const validCertificationsCount = certifications.filter(
    (c) => c.name.trim().length > 0
  ).length

  const isEmptyProfile =
    !hasResume &&
    !fullName.trim() &&
    !headline.trim() &&
    !summary.trim() &&
    validSkillsCount === 0 &&
    validWorkExperiences.length === 0 &&
    validEducationsCount === 0 &&
    validProjectsCount === 0 &&
    validCertificationsCount === 0

  const completenessInput = {
    fullName,
    phone,
    location,
    headline,
    linkedinUrl,
    githubUrl,
    websiteUrl,
    additionalLinks,
    summary,
    skillsCount: validSkillsCount,
    workExperiencesCount: validWorkExperiences.length,
    hasWorkResponsibilities: validWorkExperiences.some((w) =>
      w.responsibilities.some((r) => r.trim().length > 0)
    ),
    educationsCount: validEducationsCount,
    projectsCount: validProjectsCount,
    certificationsCount: validCertificationsCount,
  }

  return (
    <div className="mx-auto w-full max-w-4xl space-y-6 pb-12">
      {/* Header Banner */}
      <div className="flex flex-col gap-4 rounded-xl border border-slate-200/90 bg-slate-50/70 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-heading text-2xl leading-none font-normal tracking-tight text-slate-900">
              Career Profile
            </h2>
            {initialProfile.onboarding_completed_at ? (
              <Badge className="bg-emerald-50 text-[11px] font-medium text-emerald-700 ring-1 ring-emerald-200">
                <HugeiconsIcon icon={CheckmarkCircle02Icon} size={12} />
                Auto-filled & Editable
              </Badge>
            ) : null}
          </div>
          <p className="text-xs text-slate-500">
            Update any category below and save individually. Changes persist
            directly to your NextDesk profile.
          </p>
        </div>

        <Button
          variant="outline"
          size="sm"
          render={<Link href="/dashboard/resume" />}
          className="h-8 shrink-0 rounded-lg border-slate-200 bg-white text-xs text-slate-700"
        >
          <HugeiconsIcon icon={File02Icon} size={14} />
          Manage Resumes
        </Button>
      </div>

      {/* Circular Profile Completeness Card */}
      <ProfileCompletenessCard
        data={completenessInput}
        onSelectSection={(tabId) => setActiveTab(tabId)}
      />

      {/* Empty State Prompt */}
      {isEmptyProfile ? (
        <div className="flex flex-col items-start justify-between gap-4 rounded-xl border border-dashed border-[#168BFF]/40 bg-[#168BFF]/[0.04] p-5 sm:flex-row sm:items-center">
          <div className="space-y-1">
            <p className="text-sm font-semibold text-slate-900">
              Your profile is currently empty
            </p>
            <p className="text-xs text-slate-600">
              Upload a PDF or DOCX resume to auto-populate your skills,
              experience, education, projects, and certifications.
            </p>
          </div>
          <Button
            size="sm"
            render={<Link href="/dashboard/resume" />}
            className="h-8 shrink-0 rounded-lg bg-[#168BFF] px-3.5 text-xs font-medium text-white hover:bg-[#0f7ae5]"
          >
            Upload Resume
          </Button>
        </div>
      ) : null}

      {/* Category Tabs */}
      <Tabs
        value={activeTab}
        onValueChange={(value) => setActiveTab(String(value))}
        className="gap-4"
      >
        <TabsList className="flex h-auto w-full flex-wrap justify-start gap-1 rounded-xl border border-slate-200/90 bg-slate-100/80 p-1.5">
          <TabsTrigger
            value="personal"
            className="h-8 flex-none cursor-pointer gap-1.5 rounded-lg px-3 text-xs font-medium text-slate-600 data-active:bg-white data-active:text-[#168BFF] data-active:shadow-2xs"
          >
            <HugeiconsIcon icon={User02Icon} size={14} />
            <span>Personal Info</span>
          </TabsTrigger>

          <TabsTrigger
            value="summary"
            className="h-8 flex-none cursor-pointer gap-1.5 rounded-lg px-3 text-xs font-medium text-slate-600 data-active:bg-white data-active:text-[#168BFF] data-active:shadow-2xs"
          >
            <HugeiconsIcon icon={Note01Icon} size={14} />
            <span>Summary</span>
          </TabsTrigger>

          <TabsTrigger
            value="skills"
            className="h-8 flex-none cursor-pointer gap-1.5 rounded-lg px-3 text-xs font-medium text-slate-600 data-active:bg-white data-active:text-[#168BFF] data-active:shadow-2xs"
          >
            <HugeiconsIcon icon={SparklesIcon} size={14} />
            <span>Skills</span>
            <span className="rounded-full bg-slate-200/70 px-1.5 py-0.2 text-[10px] font-semibold text-slate-600">
              {validSkillsCount}
            </span>
          </TabsTrigger>

          <TabsTrigger
            value="experience"
            className="h-8 flex-none cursor-pointer gap-1.5 rounded-lg px-3 text-xs font-medium text-slate-600 data-active:bg-white data-active:text-[#168BFF] data-active:shadow-2xs"
          >
            <HugeiconsIcon icon={Briefcase01Icon} size={14} />
            <span>Experience</span>
            <span className="rounded-full bg-slate-200/70 px-1.5 py-0.2 text-[10px] font-semibold text-slate-600">
              {workExperiences.length}
            </span>
          </TabsTrigger>

          <TabsTrigger
            value="education"
            className="h-8 flex-none cursor-pointer gap-1.5 rounded-lg px-3 text-xs font-medium text-slate-600 data-active:bg-white data-active:text-[#168BFF] data-active:shadow-2xs"
          >
            <HugeiconsIcon icon={Mortarboard01Icon} size={14} />
            <span>Education</span>
            <span className="rounded-full bg-slate-200/70 px-1.5 py-0.2 text-[10px] font-semibold text-slate-600">
              {educations.length}
            </span>
          </TabsTrigger>

          <TabsTrigger
            value="projects"
            className="h-8 flex-none cursor-pointer gap-1.5 rounded-lg px-3 text-xs font-medium text-slate-600 data-active:bg-white data-active:text-[#168BFF] data-active:shadow-2xs"
          >
            <HugeiconsIcon icon={SourceCodeIcon} size={14} />
            <span>Projects</span>
            <span className="rounded-full bg-slate-200/70 px-1.5 py-0.2 text-[10px] font-semibold text-slate-600">
              {projects.length}
            </span>
          </TabsTrigger>

          <TabsTrigger
            value="certifications"
            className="h-8 flex-none cursor-pointer gap-1.5 rounded-lg px-3 text-xs font-medium text-slate-600 data-active:bg-white data-active:text-[#168BFF] data-active:shadow-2xs"
          >
            <HugeiconsIcon icon={Certificate01Icon} size={14} />
            <span>Certifications</span>
            <span className="rounded-full bg-slate-200/70 px-1.5 py-0.2 text-[10px] font-semibold text-slate-600">
              {certifications.length}
            </span>
          </TabsTrigger>
        </TabsList>

        {/* 1. Personal Information */}
        <TabsContent value="personal">
          <Card className="border-slate-200/90 shadow-none">
            <CardHeader className="border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <HugeiconsIcon
                  icon={User02Icon}
                  size={17}
                  className="text-[#168BFF]"
                />
                <div>
                  <CardTitle className="text-base font-normal">
                    Personal Information & Links
                  </CardTitle>
                  <CardDescription>
                    Contact details, headline, LinkedIn, GitHub, and portfolio
                    links.
                  </CardDescription>
                </div>
              </div>
            </CardHeader>
            <CardContent className="pt-5">
              <form onSubmit={handleSavePersonal} className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field>
                    <FieldLabel htmlFor="profile-full-name">Full Name</FieldLabel>
                    <Input
                      id="profile-full-name"
                      value={fullName}
                      disabled={isSectionSaving("personal")}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Ada Lovelace"
                      className="h-9 bg-white"
                    />
                  </Field>

                  <Field>
                    <FieldLabel htmlFor="profile-email">Account Email</FieldLabel>
                    <Input
                      id="profile-email"
                      type="email"
                      value={initialProfile.email}
                      readOnly
                      disabled
                      className="h-9 bg-slate-50 text-slate-500"
                    />
                    <FieldDescription>
                      Managed by your authenticated NextDesk account.
                    </FieldDescription>
                  </Field>

                  <Field>
                    <FieldLabel htmlFor="profile-phone">Phone</FieldLabel>
                    <Input
                      id="profile-phone"
                      value={phone}
                      disabled={isSectionSaving("personal")}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+1 (555) 123-4567"
                      className="h-9 bg-white"
                    />
                  </Field>

                  <Field>
                    <FieldLabel htmlFor="profile-location">Location</FieldLabel>
                    <Input
                      id="profile-location"
                      value={location}
                      disabled={isSectionSaving("personal")}
                      onChange={(e) => setLocation(e.target.value)}
                      placeholder="San Francisco, CA"
                      className="h-9 bg-white"
                    />
                  </Field>

                  <Field className="sm:col-span-2">
                    <FieldLabel htmlFor="profile-headline">
                      Professional Headline
                    </FieldLabel>
                    <Input
                      id="profile-headline"
                      value={headline}
                      disabled={isSectionSaving("personal")}
                      onChange={(e) => setHeadline(e.target.value)}
                      placeholder="Senior Full-Stack Engineer"
                      className="h-9 bg-white"
                    />
                  </Field>

                  <Field>
                    <FieldLabel htmlFor="profile-linkedin-url">
                      LinkedIn URL
                    </FieldLabel>
                    <Input
                      id="profile-linkedin-url"
                      value={linkedinUrl}
                      disabled={isSectionSaving("personal")}
                      onChange={(e) => setLinkedinUrl(e.target.value)}
                      placeholder="https://linkedin.com/in/username"
                      className="h-9 bg-white"
                    />
                  </Field>

                  <Field>
                    <FieldLabel htmlFor="profile-github-url">
                      GitHub URL
                    </FieldLabel>
                    <Input
                      id="profile-github-url"
                      value={githubUrl}
                      disabled={isSectionSaving("personal")}
                      onChange={(e) => setGithubUrl(e.target.value)}
                      placeholder="https://github.com/username"
                      className="h-9 bg-white"
                    />
                  </Field>

                  <Field className="sm:col-span-2">
                    <FieldLabel htmlFor="profile-website-url">
                      Personal Website / Portfolio
                    </FieldLabel>
                    <Input
                      id="profile-website-url"
                      value={websiteUrl}
                      disabled={isSectionSaving("personal")}
                      onChange={(e) => setWebsiteUrl(e.target.value)}
                      placeholder="https://yourportfolio.dev"
                      className="h-9 bg-white"
                    />
                  </Field>
                </div>

                {/* Additional Links */}
                <div className="space-y-2.5 pt-2">
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1.5 text-xs font-medium text-slate-700">
                      <HugeiconsIcon
                        icon={Link01Icon}
                        size={13}
                        className="text-slate-400"
                      />
                      Additional Links
                    </span>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={isSectionSaving("personal")}
                      onClick={() =>
                        setAdditionalLinks((prev) => [
                          ...prev,
                          { label: "", url: "" },
                        ])
                      }
                      className="h-7 rounded-md border-slate-200 text-xs"
                    >
                      <HugeiconsIcon icon={PlusSignIcon} size={12} />
                      Add Link
                    </Button>
                  </div>

                  {additionalLinks.map((link, idx) => (
                    <div
                      key={`add-link-${idx}`}
                      className="grid items-end gap-2 sm:grid-cols-[0.8fr_1.6fr_auto]"
                    >
                      <Field>
                        <FieldLabel htmlFor={`profile-add-link-label-${idx}`}>
                          Label
                        </FieldLabel>
                        <Input
                          id={`profile-add-link-label-${idx}`}
                          value={link.label}
                          disabled={isSectionSaving("personal")}
                          onChange={(e) => {
                            const next = [...additionalLinks]
                            next[idx] = { ...next[idx], label: e.target.value }
                            setAdditionalLinks(next)
                          }}
                          placeholder="Label (e.g. Dribbble)"
                          className="h-8 bg-white"
                        />
                      </Field>
                      <Field>
                        <FieldLabel htmlFor={`profile-add-link-url-${idx}`}>
                          URL
                        </FieldLabel>
                        <Input
                          id={`profile-add-link-url-${idx}`}
                          value={link.url}
                          disabled={isSectionSaving("personal")}
                          onChange={(e) => {
                            const next = [...additionalLinks]
                            next[idx] = { ...next[idx], url: e.target.value }
                            setAdditionalLinks(next)
                          }}
                          placeholder="https://..."
                          className="h-8 bg-white"
                        />
                      </Field>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        aria-label="Remove link"
                        disabled={isSectionSaving("personal")}
                        onClick={() =>
                          setAdditionalLinks((prev) =>
                            prev.filter((_, i) => i !== idx)
                          )
                        }
                        className="text-slate-400 hover:text-red-600"
                      >
                        <HugeiconsIcon icon={Delete02Icon} size={14} />
                      </Button>
                    </div>
                  ))}
                </div>

                <div className="flex justify-end border-t border-slate-100 pt-4">
                  <Button
                    type="submit"
                    size="sm"
                    disabled={isSectionSaving("personal")}
                    className="h-8 rounded-lg bg-[#168BFF] px-4 text-xs font-medium text-white hover:bg-[#0f7ae5]"
                  >
                    {isSectionSaving("personal") ? (
                      <Spinner className="size-3.5" />
                    ) : null}
                    Save Personal Info
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </TabsContent>

        {/* 2. Professional Summary */}
        <TabsContent value="summary">
          <Card className="border-slate-200/90 shadow-none">
            <CardHeader className="border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <HugeiconsIcon
                  icon={Note01Icon}
                  size={17}
                  className="text-[#168BFF]"
                />
                <div>
                  <CardTitle className="text-base font-normal">
                    Professional Summary
                  </CardTitle>
                  <CardDescription>
                    Concise overview of your background, core strengths, and
                    goals.
                  </CardDescription>
                </div>
              </div>
            </CardHeader>
            <CardContent className="pt-5">
              <form onSubmit={handleSaveSummary} className="space-y-4">
                <Field>
                  <FieldLabel htmlFor="profile-summary">Summary</FieldLabel>
                  <Textarea
                    id="profile-summary"
                    value={summary}
                    disabled={isSectionSaving("summary")}
                    onChange={(e) => setSummary(e.target.value)}
                    rows={5}
                    placeholder="Write a brief summary of your experience, technical focus, and career goals..."
                    className="min-h-32 resize-y bg-white p-3 text-xs leading-relaxed"
                  />
                </Field>
                <div className="flex justify-end border-t border-slate-100 pt-4">
                  <Button
                    type="submit"
                    size="sm"
                    disabled={isSectionSaving("summary")}
                    className="h-8 rounded-lg bg-[#168BFF] px-4 text-xs font-medium text-white hover:bg-[#0f7ae5]"
                  >
                    {isSectionSaving("summary") ? (
                      <Spinner className="size-3.5" />
                    ) : null}
                    Save Summary
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </TabsContent>

        {/* 3. Skills */}
        <TabsContent value="skills">
          <Card className="border-slate-200/90 shadow-none">
            <CardHeader className="border-b border-slate-100">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <HugeiconsIcon
                    icon={SparklesIcon}
                    size={17}
                    className="text-[#168BFF]"
                  />
                  <div>
                    <CardTitle className="text-base font-normal">
                      Skills & Technologies
                    </CardTitle>
                    <CardDescription>
                      Add, edit, or remove skills extracted from your resume.
                    </CardDescription>
                  </div>
                </div>
                <Badge variant="outline" className="text-[11px] text-slate-600">
                  {validSkillsCount} skills
                </Badge>
              </div>
            </CardHeader>
            <CardContent className="space-y-4 pt-5">
              <div className="grid items-end gap-2 sm:grid-cols-[1.5fr_1fr_auto]">
                <Field>
                  <FieldLabel htmlFor="profile-new-skill-name">
                    Add Skill(s)
                  </FieldLabel>
                  <Input
                    id="profile-new-skill-name"
                    value={newSkillName}
                    disabled={isSectionSaving("skills")}
                    onChange={(e) => setNewSkillName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault()
                        addSkillTag()
                      }
                    }}
                    placeholder="Comma-separated (e.g. TypeScript, Next.js)"
                    className="h-9 bg-white"
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor="profile-new-skill-category">
                    Category (optional)
                  </FieldLabel>
                  <Input
                    id="profile-new-skill-category"
                    value={newSkillCategory}
                    disabled={isSectionSaving("skills")}
                    onChange={(e) => setNewSkillCategory(e.target.value)}
                    placeholder="e.g. Frontend"
                    className="h-9 bg-white"
                  />
                </Field>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={isSectionSaving("skills")}
                  onClick={addSkillTag}
                  className="h-9 rounded-lg border-slate-200 px-3 text-xs"
                >
                  <HugeiconsIcon icon={PlusSignIcon} size={14} />
                  Add
                </Button>
              </div>

              {skills.length > 0 ? (
                <div className="flex flex-wrap gap-2">
                  {skills.map((skill) => (
                    <div
                      key={skill.id}
                      className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 py-1 pr-2 pl-3 text-xs text-slate-800"
                    >
                      <input
                        id={`skill-${skill.id}-name`}
                        value={skill.name}
                        disabled={isSectionSaving("skills")}
                        onChange={(e) => {
                          bumpRevision("skills")
                          setSkills((prev) =>
                            prev.map((s) =>
                              s.id === skill.id
                                ? { ...s, name: e.target.value }
                                : s
                            )
                          )
                        }}
                        aria-label={`Edit skill ${skill.name || "entry"}`}
                        style={{
                          width: `${Math.max(skill.name.length + 1, 4)}ch`,
                        }}
                        className="max-w-[180px] bg-transparent font-medium text-slate-800 outline-none focus:text-[#168BFF]"
                      />
                      {skill.category ? (
                        <span className="rounded bg-slate-200/70 px-1.5 py-0.5 text-[10px] text-slate-500">
                          {skill.category}
                        </span>
                      ) : null}
                      <button
                        type="button"
                        disabled={isSectionSaving("skills")}
                        onClick={() => {
                          bumpRevision("skills")
                          setSkills((prev) =>
                            prev.filter((s) => s.id !== skill.id)
                          )
                        }}
                        aria-label={`Remove ${skill.name || "skill"}`}
                        className="cursor-pointer rounded-full p-0.5 text-slate-400 hover:bg-slate-200 hover:text-slate-700 disabled:opacity-50"
                      >
                        <HugeiconsIcon icon={Cancel01Icon} size={11} />
                      </button>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="rounded-lg border border-dashed border-slate-200 p-5 text-center text-xs text-slate-400">
                  No skills added yet. Add skills above and save.
                </p>
              )}

              <div className="flex justify-end border-t border-slate-100 pt-4">
                <Button
                  type="button"
                  size="sm"
                  onClick={handleSaveSkills}
                  disabled={isSectionSaving("skills")}
                  className="h-8 rounded-lg bg-[#168BFF] px-4 text-xs font-medium text-white hover:bg-[#0f7ae5]"
                >
                  {isSectionSaving("skills") ? (
                    <Spinner className="size-3.5" />
                  ) : null}
                  Save Skills
                </Button>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* 4. Work Experience */}
        <TabsContent value="experience">
          <Card className="border-slate-200/90 shadow-none">
            <CardHeader className="border-b border-slate-100">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <HugeiconsIcon
                    icon={Briefcase01Icon}
                    size={17}
                    className="text-[#168BFF]"
                  />
                  <div>
                    <CardTitle className="text-base font-normal">
                      Work Experience
                    </CardTitle>
                    <CardDescription>
                      Manage your roles, timelines, and responsibility bullet
                      points.
                    </CardDescription>
                  </div>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={isSectionSaving("experience")}
                  onClick={() => {
                    bumpRevision("experience")
                    setWorkExperiences((prev) => [
                      ...prev,
                      {
                        id: makeTempId("exp"),
                        company: "",
                        title: "",
                        start_date: "",
                        end_date: "",
                        is_current: false,
                        responsibilities: [""],
                        sort_order: prev.length,
                      },
                    ])
                  }}
                  className="h-8 rounded-lg border-slate-200 text-xs"
                >
                  <HugeiconsIcon icon={PlusSignIcon} size={13} />
                  Add Experience
                </Button>
              </div>
            </CardHeader>
            <CardContent className="space-y-4 pt-5">
              {workExperiences.length === 0 ? (
                <p className="rounded-lg border border-dashed border-slate-200 p-5 text-center text-xs text-slate-400">
                  No work experiences yet. Click &ldquo;Add Experience&rdquo; to
                  add one.
                </p>
              ) : null}

              {workExperiences.map((exp, idx) => (
                <div
                  key={exp.id}
                  className="space-y-3 rounded-xl border border-slate-200/90 bg-slate-50/50 p-4"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      Experience #{idx + 1}
                    </span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={isSectionSaving("experience")}
                      onClick={() => {
                        bumpRevision("experience")
                        setWorkExperiences((prev) =>
                          prev.filter((w) => w.id !== exp.id)
                        )
                      }}
                      className="h-7 gap-1 px-2 text-xs text-red-600 hover:bg-red-50 hover:text-red-700"
                    >
                      <HugeiconsIcon icon={Delete02Icon} size={13} />
                      Remove
                    </Button>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <Field>
                      <FieldLabel htmlFor={`exp-${exp.id}-title`}>
                        Job Title
                      </FieldLabel>
                      <Input
                        id={`exp-${exp.id}-title`}
                        value={exp.title}
                        disabled={isSectionSaving("experience")}
                        onChange={(e) => {
                          bumpRevision("experience")
                          setWorkExperiences((prev) =>
                            prev.map((w) =>
                              w.id === exp.id
                                ? { ...w, title: e.target.value }
                                : w
                            )
                          )
                        }}
                        placeholder="Software Engineer"
                        className="h-8 bg-white"
                      />
                    </Field>

                    <Field>
                      <FieldLabel htmlFor={`exp-${exp.id}-company`}>
                        Company Name
                      </FieldLabel>
                      <Input
                        id={`exp-${exp.id}-company`}
                        value={exp.company}
                        disabled={isSectionSaving("experience")}
                        onChange={(e) => {
                          bumpRevision("experience")
                          setWorkExperiences((prev) =>
                            prev.map((w) =>
                              w.id === exp.id
                                ? { ...w, company: e.target.value }
                                : w
                            )
                          )
                        }}
                        placeholder="Acme Corp"
                        className="h-8 bg-white"
                      />
                    </Field>

                    <Field>
                      <FieldLabel htmlFor={`exp-${exp.id}-start`}>
                        Start Date
                      </FieldLabel>
                      <Input
                        id={`exp-${exp.id}-start`}
                        value={exp.start_date}
                        disabled={isSectionSaving("experience")}
                        onChange={(e) => {
                          bumpRevision("experience")
                          setWorkExperiences((prev) =>
                            prev.map((w) =>
                              w.id === exp.id
                                ? { ...w, start_date: e.target.value }
                                : w
                            )
                          )
                        }}
                        placeholder="Jan 2022"
                        className="h-8 bg-white"
                      />
                    </Field>

                    <Field>
                      <FieldLabel htmlFor={`exp-${exp.id}-end`}>
                        End Date
                      </FieldLabel>
                      <Input
                        id={`exp-${exp.id}-end`}
                        value={exp.is_current ? "Present" : exp.end_date}
                        disabled={exp.is_current || isSectionSaving("experience")}
                        onChange={(e) => {
                          bumpRevision("experience")
                          setWorkExperiences((prev) =>
                            prev.map((w) =>
                              w.id === exp.id
                                ? { ...w, end_date: e.target.value }
                                : w
                            )
                          )
                        }}
                        placeholder="Dec 2024"
                        className="h-8 bg-white disabled:bg-slate-100"
                      />
                    </Field>
                  </div>

                  <label
                    htmlFor={`exp-${exp.id}-current`}
                    className="flex w-fit cursor-pointer items-center gap-2 text-xs text-slate-700"
                  >
                    <Checkbox
                      id={`exp-${exp.id}-current`}
                      checked={exp.is_current}
                      disabled={isSectionSaving("experience")}
                      onCheckedChange={(checked) => {
                        bumpRevision("experience")
                        setWorkExperiences((prev) =>
                          prev.map((w) =>
                            w.id === exp.id
                              ? {
                                  ...w,
                                  is_current: Boolean(checked),
                                  end_date: checked ? "" : w.end_date,
                                }
                              : w
                          )
                        )
                      }}
                    />
                    <span>I currently work here</span>
                  </label>

                  <div className="space-y-2 pt-1">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-medium text-slate-700">
                        Responsibilities & Achievements
                      </span>
                      <button
                        type="button"
                        disabled={isSectionSaving("experience")}
                        onClick={() => {
                          bumpRevision("experience")
                          setWorkExperiences((prev) =>
                            prev.map((w) =>
                              w.id === exp.id
                                ? {
                                    ...w,
                                    responsibilities: [
                                      ...w.responsibilities,
                                      "",
                                    ],
                                  }
                                : w
                            )
                          )
                        }}
                        className="inline-flex cursor-pointer items-center gap-1 text-[11px] font-semibold text-[#168BFF] hover:underline disabled:opacity-50"
                      >
                        <HugeiconsIcon icon={PlusSignIcon} size={11} />
                        Add bullet point
                      </button>
                    </div>

                    {exp.responsibilities.map((bullet, bIdx) => (
                      <div
                        key={`${exp.id}-bullet-${bIdx}`}
                        className="flex items-start gap-2"
                      >
                        <span className="mt-2 text-xs text-slate-400">•</span>
                        <Textarea
                          id={`exp-${exp.id}-bullet-${bIdx}`}
                          aria-label={`Experience ${idx + 1} bullet ${bIdx + 1}`}
                          value={bullet}
                          rows={1}
                          disabled={isSectionSaving("experience")}
                          onChange={(e) => {
                            bumpRevision("experience")
                            const next = [...exp.responsibilities]
                            next[bIdx] = e.target.value
                            setWorkExperiences((prev) =>
                              prev.map((w) =>
                                w.id === exp.id
                                  ? { ...w, responsibilities: next }
                                  : w
                              )
                            )
                          }}
                          placeholder="Describe an impact, metric, or key responsibility..."
                          className="min-h-8 flex-1 resize-y bg-white py-1.5 text-xs"
                        />
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          aria-label="Remove bullet"
                          disabled={isSectionSaving("experience")}
                          onClick={() => {
                            bumpRevision("experience")
                            const next = exp.responsibilities.filter(
                              (_, i) => i !== bIdx
                            )
                            setWorkExperiences((prev) =>
                              prev.map((w) =>
                                w.id === exp.id
                                  ? {
                                      ...w,
                                      responsibilities:
                                        next.length > 0 ? next : [""],
                                    }
                                  : w
                              )
                            )
                          }}
                          className="mt-0.5 text-slate-400 hover:text-red-600"
                        >
                          <HugeiconsIcon icon={Cancel01Icon} size={13} />
                        </Button>
                      </div>
                    ))}
                  </div>
                </div>
              ))}

              <div className="flex justify-end border-t border-slate-100 pt-4">
                <Button
                  type="button"
                  size="sm"
                  onClick={handleSaveWorkExperiences}
                  disabled={isSectionSaving("experience")}
                  className="h-8 rounded-lg bg-[#168BFF] px-4 text-xs font-medium text-white hover:bg-[#0f7ae5]"
                >
                  {isSectionSaving("experience") ? (
                    <Spinner className="size-3.5" />
                  ) : null}
                  Save Work Experience
                </Button>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* 5. Education */}
        <TabsContent value="education">
          <Card className="border-slate-200/90 shadow-none">
            <CardHeader className="border-b border-slate-100">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <HugeiconsIcon
                    icon={Mortarboard01Icon}
                    size={17}
                    className="text-[#168BFF]"
                  />
                  <div>
                    <CardTitle className="text-base font-normal">
                      Education
                    </CardTitle>
                    <CardDescription>
                      Degrees, institutions, graduation timelines, and academic
                      honors.
                    </CardDescription>
                  </div>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={isSectionSaving("education")}
                  onClick={() => {
                    bumpRevision("education")
                    setEducations((prev) => [
                      ...prev,
                      {
                        id: makeTempId("edu"),
                        institution: "",
                        degree: "",
                        field_of_study: "",
                        start_date: "",
                        end_date: "",
                        description: "",
                        sort_order: prev.length,
                      },
                    ])
                  }}
                  className="h-8 rounded-lg border-slate-200 text-xs"
                >
                  <HugeiconsIcon icon={PlusSignIcon} size={13} />
                  Add Education
                </Button>
              </div>
            </CardHeader>
            <CardContent className="space-y-4 pt-5">
              {educations.length === 0 ? (
                <p className="rounded-lg border border-dashed border-slate-200 p-5 text-center text-xs text-slate-400">
                  No education entries yet.
                </p>
              ) : null}

              {educations.map((edu, idx) => (
                <div
                  key={edu.id}
                  className="space-y-3 rounded-xl border border-slate-200/90 bg-slate-50/50 p-4"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      Education #{idx + 1}
                    </span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={isSectionSaving("education")}
                      onClick={() => {
                        bumpRevision("education")
                        setEducations((prev) =>
                          prev.filter((e) => e.id !== edu.id)
                        )
                      }}
                      className="h-7 gap-1 px-2 text-xs text-red-600 hover:bg-red-50 hover:text-red-700"
                    >
                      <HugeiconsIcon icon={Delete02Icon} size={13} />
                      Remove
                    </Button>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <Field className="sm:col-span-2">
                      <FieldLabel htmlFor={`edu-${edu.id}-institution`}>
                        Institution
                      </FieldLabel>
                      <Input
                        id={`edu-${edu.id}-institution`}
                        value={edu.institution}
                        disabled={isSectionSaving("education")}
                        onChange={(e) => {
                          bumpRevision("education")
                          setEducations((prev) =>
                            prev.map((item) =>
                              item.id === edu.id
                                ? { ...item, institution: e.target.value }
                                : item
                            )
                          )
                        }}
                        placeholder="University of California, Berkeley"
                        className="h-8 bg-white"
                      />
                    </Field>

                    <Field>
                      <FieldLabel htmlFor={`edu-${edu.id}-degree`}>
                        Degree
                      </FieldLabel>
                      <Input
                        id={`edu-${edu.id}-degree`}
                        value={edu.degree}
                        disabled={isSectionSaving("education")}
                        onChange={(e) => {
                          bumpRevision("education")
                          setEducations((prev) =>
                            prev.map((item) =>
                              item.id === edu.id
                                ? { ...item, degree: e.target.value }
                                : item
                            )
                          )
                        }}
                        placeholder="Bachelor of Science"
                        className="h-8 bg-white"
                      />
                    </Field>

                    <Field>
                      <FieldLabel htmlFor={`edu-${edu.id}-field`}>
                        Field of Study
                      </FieldLabel>
                      <Input
                        id={`edu-${edu.id}-field`}
                        value={edu.field_of_study}
                        disabled={isSectionSaving("education")}
                        onChange={(e) => {
                          bumpRevision("education")
                          setEducations((prev) =>
                            prev.map((item) =>
                              item.id === edu.id
                                ? { ...item, field_of_study: e.target.value }
                                : item
                            )
                          )
                        }}
                        placeholder="Computer Science"
                        className="h-8 bg-white"
                      />
                    </Field>

                    <Field>
                      <FieldLabel htmlFor={`edu-${edu.id}-start`}>
                        Start Date
                      </FieldLabel>
                      <Input
                        id={`edu-${edu.id}-start`}
                        value={edu.start_date}
                        disabled={isSectionSaving("education")}
                        onChange={(e) => {
                          bumpRevision("education")
                          setEducations((prev) =>
                            prev.map((item) =>
                              item.id === edu.id
                                ? { ...item, start_date: e.target.value }
                                : item
                            )
                          )
                        }}
                        placeholder="2018"
                        className="h-8 bg-white"
                      />
                    </Field>

                    <Field>
                      <FieldLabel htmlFor={`edu-${edu.id}-end`}>
                        End Date
                      </FieldLabel>
                      <Input
                        id={`edu-${edu.id}-end`}
                        value={edu.end_date}
                        disabled={isSectionSaving("education")}
                        onChange={(e) => {
                          bumpRevision("education")
                          setEducations((prev) =>
                            prev.map((item) =>
                              item.id === edu.id
                                ? { ...item, end_date: e.target.value }
                                : item
                            )
                          )
                        }}
                        placeholder="2022"
                        className="h-8 bg-white"
                      />
                    </Field>

                    <Field className="sm:col-span-2">
                      <FieldLabel htmlFor={`edu-${edu.id}-description`}>
                        Description / Honors / GPA
                      </FieldLabel>
                      <Textarea
                        id={`edu-${edu.id}-description`}
                        value={edu.description}
                        rows={2}
                        disabled={isSectionSaving("education")}
                        onChange={(e) => {
                          bumpRevision("education")
                          setEducations((prev) =>
                            prev.map((item) =>
                              item.id === edu.id
                                ? { ...item, description: e.target.value }
                                : item
                            )
                          )
                        }}
                        placeholder="GPA: 3.9/4.0, Dean's List, Relevant coursework..."
                        className="min-h-14 resize-y bg-white p-2 text-xs"
                      />
                    </Field>
                  </div>
                </div>
              ))}

              <div className="flex justify-end border-t border-slate-100 pt-4">
                <Button
                  type="button"
                  size="sm"
                  onClick={handleSaveEducations}
                  disabled={isSectionSaving("education")}
                  className="h-8 rounded-lg bg-[#168BFF] px-4 text-xs font-medium text-white hover:bg-[#0f7ae5]"
                >
                  {isSectionSaving("education") ? (
                    <Spinner className="size-3.5" />
                  ) : null}
                  Save Education
                </Button>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* 6. Projects */}
        <TabsContent value="projects">
          <Card className="border-slate-200/90 shadow-none">
            <CardHeader className="border-b border-slate-100">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <HugeiconsIcon
                    icon={SourceCodeIcon}
                    size={17}
                    className="text-[#168BFF]"
                  />
                  <div>
                    <CardTitle className="text-base font-normal">
                      Projects
                    </CardTitle>
                    <CardDescription>
                      Notable projects, links, technologies, and outcomes.
                    </CardDescription>
                  </div>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={isSectionSaving("projects")}
                  onClick={() => {
                    bumpRevision("projects")
                    const id = makeTempId("proj")
                    setProjects((prev) => [
                      ...prev,
                      {
                        id,
                        name: "",
                        description: "",
                        url: "",
                        start_date: "",
                        end_date: "",
                        technologies: [],
                        sort_order: prev.length,
                      },
                    ])
                  }}
                  className="h-8 rounded-lg border-slate-200 text-xs"
                >
                  <HugeiconsIcon icon={PlusSignIcon} size={13} />
                  Add Project
                </Button>
              </div>
            </CardHeader>
            <CardContent className="space-y-4 pt-5">
              {projects.length === 0 ? (
                <p className="rounded-lg border border-dashed border-slate-200 p-5 text-center text-xs text-slate-400">
                  No projects yet.
                </p>
              ) : null}

              {projects.map((proj, idx) => (
                <div
                  key={proj.id}
                  className="space-y-3 rounded-xl border border-slate-200/90 bg-slate-50/50 p-4"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      Project #{idx + 1}
                    </span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={isSectionSaving("projects")}
                      onClick={() => {
                        bumpRevision("projects")
                        setProjects((prev) =>
                          prev.filter((p) => p.id !== proj.id)
                        )
                      }}
                      className="h-7 gap-1 px-2 text-xs text-red-600 hover:bg-red-50 hover:text-red-700"
                    >
                      <HugeiconsIcon icon={Delete02Icon} size={13} />
                      Remove
                    </Button>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <Field>
                      <FieldLabel htmlFor={`proj-${proj.id}-name`}>
                        Project Name
                      </FieldLabel>
                      <Input
                        id={`proj-${proj.id}-name`}
                        value={proj.name}
                        disabled={isSectionSaving("projects")}
                        onChange={(e) => {
                          bumpRevision("projects")
                          setProjects((prev) =>
                            prev.map((item) =>
                              item.id === proj.id
                                ? { ...item, name: e.target.value }
                                : item
                            )
                          )
                        }}
                        placeholder="NextDesk Workspace"
                        className="h-8 bg-white"
                      />
                    </Field>

                    <Field>
                      <FieldLabel htmlFor={`proj-${proj.id}-url`}>
                        Project URL
                      </FieldLabel>
                      <Input
                        id={`proj-${proj.id}-url`}
                        value={proj.url}
                        disabled={isSectionSaving("projects")}
                        onChange={(e) => {
                          bumpRevision("projects")
                          setProjects((prev) =>
                            prev.map((item) =>
                              item.id === proj.id
                                ? { ...item, url: e.target.value }
                                : item
                            )
                          )
                        }}
                        placeholder="https://github.com/..."
                        className="h-8 bg-white"
                      />
                    </Field>

                    <Field>
                      <FieldLabel htmlFor={`proj-${proj.id}-start`}>
                        Start Date
                      </FieldLabel>
                      <Input
                        id={`proj-${proj.id}-start`}
                        value={proj.start_date}
                        disabled={isSectionSaving("projects")}
                        onChange={(e) => {
                          bumpRevision("projects")
                          setProjects((prev) =>
                            prev.map((item) =>
                              item.id === proj.id
                                ? { ...item, start_date: e.target.value }
                                : item
                            )
                          )
                        }}
                        placeholder="Jan 2025"
                        className="h-8 bg-white"
                      />
                    </Field>

                    <Field>
                      <FieldLabel htmlFor={`proj-${proj.id}-end`}>
                        End Date
                      </FieldLabel>
                      <Input
                        id={`proj-${proj.id}-end`}
                        value={proj.end_date}
                        disabled={isSectionSaving("projects")}
                        onChange={(e) => {
                          bumpRevision("projects")
                          setProjects((prev) =>
                            prev.map((item) =>
                              item.id === proj.id
                                ? { ...item, end_date: e.target.value }
                                : item
                            )
                          )
                        }}
                        placeholder="Present"
                        className="h-8 bg-white"
                      />
                    </Field>

                    <Field className="sm:col-span-2">
                      <FieldLabel htmlFor={`proj-${proj.id}-technologies`}>
                        Technologies (comma-separated)
                      </FieldLabel>
                      <Input
                        id={`proj-${proj.id}-technologies`}
                        value={
                          Object.prototype.hasOwnProperty.call(
                            projectTechDrafts,
                            proj.id
                          )
                            ? projectTechDrafts[proj.id]
                            : proj.technologies.join(", ")
                        }
                        disabled={isSectionSaving("projects")}
                        onChange={(e) => {
                          bumpRevision("projects")
                          setProjectTechDrafts((prev) => ({
                            ...prev,
                            [proj.id]: e.target.value,
                          }))
                        }}
                        placeholder="Next.js, TypeScript, Supabase, Gemini"
                        className="h-8 bg-white"
                      />
                    </Field>

                    <Field className="sm:col-span-2">
                      <FieldLabel htmlFor={`proj-${proj.id}-description`}>
                        Description
                      </FieldLabel>
                      <Textarea
                        id={`proj-${proj.id}-description`}
                        value={proj.description}
                        rows={2}
                        disabled={isSectionSaving("projects")}
                        onChange={(e) => {
                          bumpRevision("projects")
                          setProjects((prev) =>
                            prev.map((item) =>
                              item.id === proj.id
                                ? { ...item, description: e.target.value }
                                : item
                            )
                          )
                        }}
                        placeholder="Describe the project goals, architecture, and outcomes..."
                        className="min-h-14 resize-y bg-white p-2 text-xs"
                      />
                    </Field>
                  </div>
                </div>
              ))}

              <div className="flex justify-end border-t border-slate-100 pt-4">
                <Button
                  type="button"
                  size="sm"
                  onClick={handleSaveProjects}
                  disabled={isSectionSaving("projects")}
                  className="h-8 rounded-lg bg-[#168BFF] px-4 text-xs font-medium text-white hover:bg-[#0f7ae5]"
                >
                  {isSectionSaving("projects") ? (
                    <Spinner className="size-3.5" />
                  ) : null}
                  Save Projects
                </Button>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* 7. Certifications */}
        <TabsContent value="certifications">
          <Card className="border-slate-200/90 shadow-none">
            <CardHeader className="border-b border-slate-100">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <HugeiconsIcon
                    icon={Certificate01Icon}
                    size={17}
                    className="text-[#168BFF]"
                  />
                  <div>
                    <CardTitle className="text-base font-normal">
                      Certifications
                    </CardTitle>
                    <CardDescription>
                      Licenses, credentials, issuers, and verification URLs.
                    </CardDescription>
                  </div>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={isSectionSaving("certifications")}
                  onClick={() => {
                    bumpRevision("certifications")
                    setCertifications((prev) => [
                      ...prev,
                      {
                        id: makeTempId("cert"),
                        name: "",
                        issuer: "",
                        issue_date: "",
                        expiry_date: "",
                        credential_url: "",
                        sort_order: prev.length,
                      },
                    ])
                  }}
                  className="h-8 rounded-lg border-slate-200 text-xs"
                >
                  <HugeiconsIcon icon={PlusSignIcon} size={13} />
                  Add Certification
                </Button>
              </div>
            </CardHeader>
            <CardContent className="space-y-4 pt-5">
              {certifications.length === 0 ? (
                <p className="rounded-lg border border-dashed border-slate-200 p-5 text-center text-xs text-slate-400">
                  No certifications yet.
                </p>
              ) : null}

              {certifications.map((cert, idx) => (
                <div
                  key={cert.id}
                  className="space-y-3 rounded-xl border border-slate-200/90 bg-slate-50/50 p-4"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      Certification #{idx + 1}
                    </span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={isSectionSaving("certifications")}
                      onClick={() => {
                        bumpRevision("certifications")
                        setCertifications((prev) =>
                          prev.filter((c) => c.id !== cert.id)
                        )
                      }}
                      className="h-7 gap-1 px-2 text-xs text-red-600 hover:bg-red-50 hover:text-red-700"
                    >
                      <HugeiconsIcon icon={Delete02Icon} size={13} />
                      Remove
                    </Button>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <Field>
                      <FieldLabel htmlFor={`cert-${cert.id}-name`}>
                        Certification Name
                      </FieldLabel>
                      <Input
                        id={`cert-${cert.id}-name`}
                        value={cert.name}
                        disabled={isSectionSaving("certifications")}
                        onChange={(e) => {
                          bumpRevision("certifications")
                          setCertifications((prev) =>
                            prev.map((item) =>
                              item.id === cert.id
                                ? { ...item, name: e.target.value }
                                : item
                            )
                          )
                        }}
                        placeholder="AWS Certified Solutions Architect"
                        className="h-8 bg-white"
                      />
                    </Field>

                    <Field>
                      <FieldLabel htmlFor={`cert-${cert.id}-issuer`}>
                        Issuer
                      </FieldLabel>
                      <Input
                        id={`cert-${cert.id}-issuer`}
                        value={cert.issuer}
                        disabled={isSectionSaving("certifications")}
                        onChange={(e) => {
                          bumpRevision("certifications")
                          setCertifications((prev) =>
                            prev.map((item) =>
                              item.id === cert.id
                                ? { ...item, issuer: e.target.value }
                                : item
                            )
                          )
                        }}
                        placeholder="Amazon Web Services"
                        className="h-8 bg-white"
                      />
                    </Field>

                    <Field>
                      <FieldLabel htmlFor={`cert-${cert.id}-issue-date`}>
                        Issue Date
                      </FieldLabel>
                      <Input
                        id={`cert-${cert.id}-issue-date`}
                        value={cert.issue_date}
                        disabled={isSectionSaving("certifications")}
                        onChange={(e) => {
                          bumpRevision("certifications")
                          setCertifications((prev) =>
                            prev.map((item) =>
                              item.id === cert.id
                                ? { ...item, issue_date: e.target.value }
                                : item
                            )
                          )
                        }}
                        placeholder="May 2024"
                        className="h-8 bg-white"
                      />
                    </Field>

                    <Field>
                      <FieldLabel htmlFor={`cert-${cert.id}-expiry-date`}>
                        Expiry Date
                      </FieldLabel>
                      <Input
                        id={`cert-${cert.id}-expiry-date`}
                        value={cert.expiry_date}
                        disabled={isSectionSaving("certifications")}
                        onChange={(e) => {
                          bumpRevision("certifications")
                          setCertifications((prev) =>
                            prev.map((item) =>
                              item.id === cert.id
                                ? { ...item, expiry_date: e.target.value }
                                : item
                            )
                          )
                        }}
                        placeholder="May 2027 (or leave blank)"
                        className="h-8 bg-white"
                      />
                    </Field>

                    <Field className="sm:col-span-2">
                      <FieldLabel htmlFor={`cert-${cert.id}-credential-url`}>
                        Credential URL
                      </FieldLabel>
                      <Input
                        id={`cert-${cert.id}-credential-url`}
                        value={cert.credential_url}
                        disabled={isSectionSaving("certifications")}
                        onChange={(e) => {
                          bumpRevision("certifications")
                          setCertifications((prev) =>
                            prev.map((item) =>
                              item.id === cert.id
                                ? { ...item, credential_url: e.target.value }
                                : item
                            )
                          )
                        }}
                        placeholder="https://www.credly.com/badges/..."
                        className="h-8 bg-white"
                      />
                    </Field>
                  </div>
                </div>
              ))}

              <div className="flex justify-end border-t border-slate-100 pt-4">
                <Button
                  type="button"
                  size="sm"
                  onClick={handleSaveCertifications}
                  disabled={isSectionSaving("certifications")}
                  className="h-8 rounded-lg bg-[#168BFF] px-4 text-xs font-medium text-white hover:bg-[#0f7ae5]"
                >
                  {isSectionSaving("certifications") ? (
                    <Spinner className="size-3.5" />
                  ) : null}
                  Save Certifications
                </Button>
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  )
}

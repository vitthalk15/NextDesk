"use client"

import { useState, useTransition } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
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
  AdditionalLink,
  CertificationRecord,
  EducationRecord,
  FullProfileData,
  ProjectRecord,
  SkillRecord,
  WorkExperienceRecord,
} from "@/lib/profile/types"

interface ProfileFormProps {
  initialData: FullProfileData
}

function makeTempId(prefix: string): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}-${crypto.randomUUID().slice(0, 8)}`
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
}

export function ProfileForm({ initialData }: ProfileFormProps) {
  const router = useRouter()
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

  // 6. Projects
  const [projects, setProjects] = useState<ProjectRecord[]>(
    initialData.projects
  )
  const [projectTechDrafts, setProjectTechDrafts] = useState<
    Record<string, string>
  >(() =>
    Object.fromEntries(
      initialData.projects.map((p) => [p.id, p.technologies.join(", ")])
    )
  )

  // 7. Certifications
  const [certifications, setCertifications] = useState<CertificationRecord[]>(
    initialData.certifications
  )

  const [savingSection, setSavingSection] = useState<string | null>(null)
  const [isPending, startTransition] = useTransition()

  const isEmptyProfile =
    !hasResume &&
    !fullName.trim() &&
    !headline.trim() &&
    !summary.trim() &&
    skills.length === 0 &&
    workExperiences.length === 0 &&
    educations.length === 0 &&
    projects.length === 0 &&
    certifications.length === 0

  function runSectionSave(
    section: string,
    label: string,
    action: () => Promise<{ success: boolean; error?: string }>
  ) {
    setSavingSection(section)
    startTransition(async () => {
      const result = await action()
      setSavingSection(null)
      if (!result.success) {
        toast.add({
          type: "error",
          title: `Failed to save ${label}`,
          description:
            result.error ?? "Please verify your inputs and try again.",
        })
        return
      }
      toast.add({
        type: "success",
        title: `${label} saved`,
        description: "Your profile changes have been persisted.",
      })
      router.refresh()
    })
  }

  function handleSavePersonal(e: React.FormEvent) {
    e.preventDefault()
    runSectionSave("personal", "Personal Information", () =>
      updateProfile({
        full_name: fullName,
        phone,
        location,
        headline,
        professional_summary: summary,
        linkedin_url: linkedinUrl,
        github_url: githubUrl,
        website_url: websiteUrl,
        additional_links: additionalLinks,
      })
    )
  }

  function handleSaveSummary(e: React.FormEvent) {
    e.preventDefault()
    runSectionSave("summary", "Professional Summary", () =>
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
      setSkills((prev) => [...prev, ...additions])
    }
    setNewSkillName("")
  }

  function handleSaveSkills() {
    runSectionSave("skills", "Skills", async () => {
      const res = await updateSkills(skills)
      if (res.success && res.data) {
        setSkills(res.data)
      }
      return res
    })
  }

  function handleSaveWorkExperiences() {
    const cleaned = workExperiences.filter(
      (w) => w.company.trim() || w.title.trim()
    )
    const missingRequired = cleaned.find(
      (w) => !w.company.trim() || !w.title.trim()
    )
    if (missingRequired) {
      toast.add({
        type: "error",
        title: "Missing work experience details",
        description:
          "Each work experience requires both Company Name and Job Title.",
      })
      return
    }
    runSectionSave("experience", "Work Experience", async () => {
      const res = await updateWorkExperiences(cleaned)
      if (res.success && res.data) {
        setWorkExperiences(res.data)
      }
      return res
    })
  }

  function handleSaveEducations() {
    const cleaned = educations.filter(
      (ed) =>
        ed.institution.trim() || ed.degree.trim() || ed.field_of_study.trim()
    )
    const missingInst = cleaned.find((ed) => !ed.institution.trim())
    if (missingInst) {
      toast.add({
        type: "error",
        title: "Missing institution",
        description: "Each education entry must include an Institution name.",
      })
      return
    }
    runSectionSave("education", "Education", async () => {
      const res = await updateEducations(cleaned)
      if (res.success && res.data) {
        setEducations(res.data)
      }
      return res
    })
  }

  function handleSaveProjects() {
    const prepared = projects
      .map((proj) => ({
        ...proj,
        technologies: (
          projectTechDrafts[proj.id] ?? proj.technologies.join(", ")
        )
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean),
      }))
      .filter((proj) => proj.name.trim() || proj.description.trim())

    const missingName = prepared.find((p) => !p.name.trim())
    if (missingName) {
      toast.add({
        type: "error",
        title: "Missing project name",
        description: "Each project entry must have a Project Name.",
      })
      return
    }

    runSectionSave("projects", "Projects", async () => {
      const res = await updateProjects(prepared)
      if (res.success && res.data) {
        setProjects(res.data)
        setProjectTechDrafts(
          Object.fromEntries(
            res.data.map((p) => [p.id, p.technologies.join(", ")])
          )
        )
      }
      return res
    })
  }

  function handleSaveCertifications() {
    const cleaned = certifications.filter(
      (c) => c.name.trim() || c.issuer.trim()
    )
    const missingName = cleaned.find((c) => !c.name.trim())
    if (missingName) {
      toast.add({
        type: "error",
        title: "Missing certification name",
        description: "Each certification entry must include a Name.",
      })
      return
    }
    runSectionSave("certifications", "Certifications", async () => {
      const res = await updateCertifications(cleaned)
      if (res.success && res.data) {
        setCertifications(res.data)
      }
      return res
    })
  }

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
    skillsCount: skills.length,
    workExperiencesCount: workExperiences.length,
    hasWorkResponsibilities: workExperiences.some((w) =>
      w.responsibilities.some((r) => r.trim().length > 0)
    ),
    educationsCount: educations.length,
    projectsCount: projects.length,
    certificationsCount: certifications.length,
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
              {skills.length}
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
                    <FieldLabel htmlFor="full_name">Full Name</FieldLabel>
                    <Input
                      id="full_name"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Ada Lovelace"
                      className="h-9 bg-white"
                    />
                  </Field>

                  <Field>
                    <FieldLabel htmlFor="email">Account Email</FieldLabel>
                    <Input
                      id="email"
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
                    <FieldLabel htmlFor="phone">Phone</FieldLabel>
                    <Input
                      id="phone"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+1 (555) 123-4567"
                      className="h-9 bg-white"
                    />
                  </Field>

                  <Field>
                    <FieldLabel htmlFor="location">Location</FieldLabel>
                    <Input
                      id="location"
                      value={location}
                      onChange={(e) => setLocation(e.target.value)}
                      placeholder="San Francisco, CA"
                      className="h-9 bg-white"
                    />
                  </Field>

                  <Field className="sm:col-span-2">
                    <FieldLabel htmlFor="headline">
                      Professional Headline
                    </FieldLabel>
                    <Input
                      id="headline"
                      value={headline}
                      onChange={(e) => setHeadline(e.target.value)}
                      placeholder="Senior Full-Stack Engineer"
                      className="h-9 bg-white"
                    />
                  </Field>

                  <Field>
                    <FieldLabel htmlFor="linkedin_url">LinkedIn URL</FieldLabel>
                    <Input
                      id="linkedin_url"
                      value={linkedinUrl}
                      onChange={(e) => setLinkedinUrl(e.target.value)}
                      placeholder="https://linkedin.com/in/username"
                      className="h-9 bg-white"
                    />
                  </Field>

                  <Field>
                    <FieldLabel htmlFor="github_url">GitHub URL</FieldLabel>
                    <Input
                      id="github_url"
                      value={githubUrl}
                      onChange={(e) => setGithubUrl(e.target.value)}
                      placeholder="https://github.com/username"
                      className="h-9 bg-white"
                    />
                  </Field>

                  <Field className="sm:col-span-2">
                    <FieldLabel htmlFor="website_url">
                      Personal Website / Portfolio
                    </FieldLabel>
                    <Input
                      id="website_url"
                      value={websiteUrl}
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
                      className="grid items-center gap-2 sm:grid-cols-[0.8fr_1.6fr_auto]"
                    >
                      <Input
                        value={link.label}
                        onChange={(e) => {
                          const next = [...additionalLinks]
                          next[idx] = { ...next[idx], label: e.target.value }
                          setAdditionalLinks(next)
                        }}
                        placeholder="Label (e.g. Dribbble)"
                        className="h-8 bg-white"
                      />
                      <Input
                        value={link.url}
                        onChange={(e) => {
                          const next = [...additionalLinks]
                          next[idx] = { ...next[idx], url: e.target.value }
                          setAdditionalLinks(next)
                        }}
                        placeholder="https://..."
                        className="h-8 bg-white"
                      />
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        aria-label="Remove link"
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
                    disabled={isPending && savingSection === "personal"}
                    className="h-8 rounded-lg bg-[#168BFF] px-4 text-xs font-medium text-white hover:bg-[#0f7ae5]"
                  >
                    {isPending && savingSection === "personal" ? (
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
                <Textarea
                  value={summary}
                  onChange={(e) => setSummary(e.target.value)}
                  rows={5}
                  placeholder="Write a brief summary of your experience, technical focus, and career goals..."
                  className="min-h-32 resize-y bg-white p-3 text-xs leading-relaxed"
                />
                <div className="flex justify-end border-t border-slate-100 pt-4">
                  <Button
                    type="submit"
                    size="sm"
                    disabled={isPending && savingSection === "summary"}
                    className="h-8 rounded-lg bg-[#168BFF] px-4 text-xs font-medium text-white hover:bg-[#0f7ae5]"
                  >
                    {isPending && savingSection === "summary" ? (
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
                  {skills.length} skills
                </Badge>
              </div>
            </CardHeader>
            <CardContent className="space-y-4 pt-5">
              <div className="grid gap-2 sm:grid-cols-[1.5fr_1fr_auto]">
                <Input
                  value={newSkillName}
                  onChange={(e) => setNewSkillName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault()
                      addSkillTag()
                    }
                  }}
                  placeholder="Add skill(s), comma-separated (e.g. TypeScript, Next.js)"
                  className="h-9 bg-white"
                />
                <Input
                  value={newSkillCategory}
                  onChange={(e) => setNewSkillCategory(e.target.value)}
                  placeholder="Category (optional, e.g. Frontend)"
                  className="h-9 bg-white"
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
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
                        value={skill.name}
                        onChange={(e) =>
                          setSkills((prev) =>
                            prev.map((s) =>
                              s.id === skill.id
                                ? { ...s, name: e.target.value }
                                : s
                            )
                          )
                        }
                        aria-label={`Edit skill ${skill.name}`}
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
                        onClick={() =>
                          setSkills((prev) =>
                            prev.filter((s) => s.id !== skill.id)
                          )
                        }
                        aria-label={`Remove ${skill.name}`}
                        className="cursor-pointer rounded-full p-0.5 text-slate-400 hover:bg-slate-200 hover:text-slate-700"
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
                  disabled={isPending && savingSection === "skills"}
                  className="h-8 rounded-lg bg-[#168BFF] px-4 text-xs font-medium text-white hover:bg-[#0f7ae5]"
                >
                  {isPending && savingSection === "skills" ? (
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
                  onClick={() =>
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
                  }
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
                      onClick={() =>
                        setWorkExperiences((prev) =>
                          prev.filter((w) => w.id !== exp.id)
                        )
                      }
                      className="h-7 gap-1 px-2 text-xs text-red-600 hover:bg-red-50 hover:text-red-700"
                    >
                      <HugeiconsIcon icon={Delete02Icon} size={13} />
                      Remove
                    </Button>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <Field>
                      <FieldLabel>Job Title</FieldLabel>
                      <Input
                        value={exp.title}
                        onChange={(e) =>
                          setWorkExperiences((prev) =>
                            prev.map((w) =>
                              w.id === exp.id
                                ? { ...w, title: e.target.value }
                                : w
                            )
                          )
                        }
                        placeholder="Software Engineer"
                        className="h-8 bg-white"
                      />
                    </Field>

                    <Field>
                      <FieldLabel>Company Name</FieldLabel>
                      <Input
                        value={exp.company}
                        onChange={(e) =>
                          setWorkExperiences((prev) =>
                            prev.map((w) =>
                              w.id === exp.id
                                ? { ...w, company: e.target.value }
                                : w
                            )
                          )
                        }
                        placeholder="Acme Corp"
                        className="h-8 bg-white"
                      />
                    </Field>

                    <Field>
                      <FieldLabel>Start Date</FieldLabel>
                      <Input
                        value={exp.start_date}
                        onChange={(e) =>
                          setWorkExperiences((prev) =>
                            prev.map((w) =>
                              w.id === exp.id
                                ? { ...w, start_date: e.target.value }
                                : w
                            )
                          )
                        }
                        placeholder="Jan 2022"
                        className="h-8 bg-white"
                      />
                    </Field>

                    <Field>
                      <FieldLabel>End Date</FieldLabel>
                      <Input
                        value={exp.is_current ? "Present" : exp.end_date}
                        disabled={exp.is_current}
                        onChange={(e) =>
                          setWorkExperiences((prev) =>
                            prev.map((w) =>
                              w.id === exp.id
                                ? { ...w, end_date: e.target.value }
                                : w
                            )
                          )
                        }
                        placeholder="Dec 2024"
                        className="h-8 bg-white disabled:bg-slate-100"
                      />
                    </Field>
                  </div>

                  <label className="flex w-fit cursor-pointer items-center gap-2 text-xs text-slate-700">
                    <Checkbox
                      checked={exp.is_current}
                      onCheckedChange={(checked) =>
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
                      }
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
                        onClick={() =>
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
                        }
                        className="inline-flex cursor-pointer items-center gap-1 text-[11px] font-semibold text-[#168BFF] hover:underline"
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
                          value={bullet}
                          rows={1}
                          onChange={(e) => {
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
                          onClick={() => {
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
                  disabled={isPending && savingSection === "experience"}
                  className="h-8 rounded-lg bg-[#168BFF] px-4 text-xs font-medium text-white hover:bg-[#0f7ae5]"
                >
                  {isPending && savingSection === "experience" ? (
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
                  onClick={() =>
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
                  }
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
                      onClick={() =>
                        setEducations((prev) =>
                          prev.filter((e) => e.id !== edu.id)
                        )
                      }
                      className="h-7 gap-1 px-2 text-xs text-red-600 hover:bg-red-50 hover:text-red-700"
                    >
                      <HugeiconsIcon icon={Delete02Icon} size={13} />
                      Remove
                    </Button>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <Field className="sm:col-span-2">
                      <FieldLabel>Institution</FieldLabel>
                      <Input
                        value={edu.institution}
                        onChange={(e) =>
                          setEducations((prev) =>
                            prev.map((item) =>
                              item.id === edu.id
                                ? { ...item, institution: e.target.value }
                                : item
                            )
                          )
                        }
                        placeholder="University of California, Berkeley"
                        className="h-8 bg-white"
                      />
                    </Field>

                    <Field>
                      <FieldLabel>Degree</FieldLabel>
                      <Input
                        value={edu.degree}
                        onChange={(e) =>
                          setEducations((prev) =>
                            prev.map((item) =>
                              item.id === edu.id
                                ? { ...item, degree: e.target.value }
                                : item
                            )
                          )
                        }
                        placeholder="Bachelor of Science"
                        className="h-8 bg-white"
                      />
                    </Field>

                    <Field>
                      <FieldLabel>Field of Study</FieldLabel>
                      <Input
                        value={edu.field_of_study}
                        onChange={(e) =>
                          setEducations((prev) =>
                            prev.map((item) =>
                              item.id === edu.id
                                ? { ...item, field_of_study: e.target.value }
                                : item
                            )
                          )
                        }
                        placeholder="Computer Science"
                        className="h-8 bg-white"
                      />
                    </Field>

                    <Field>
                      <FieldLabel>Start Date</FieldLabel>
                      <Input
                        value={edu.start_date}
                        onChange={(e) =>
                          setEducations((prev) =>
                            prev.map((item) =>
                              item.id === edu.id
                                ? { ...item, start_date: e.target.value }
                                : item
                            )
                          )
                        }
                        placeholder="2018"
                        className="h-8 bg-white"
                      />
                    </Field>

                    <Field>
                      <FieldLabel>End Date</FieldLabel>
                      <Input
                        value={edu.end_date}
                        onChange={(e) =>
                          setEducations((prev) =>
                            prev.map((item) =>
                              item.id === edu.id
                                ? { ...item, end_date: e.target.value }
                                : item
                            )
                          )
                        }
                        placeholder="2022"
                        className="h-8 bg-white"
                      />
                    </Field>

                    <Field className="sm:col-span-2">
                      <FieldLabel>Description / Honors / GPA</FieldLabel>
                      <Textarea
                        value={edu.description}
                        rows={2}
                        onChange={(e) =>
                          setEducations((prev) =>
                            prev.map((item) =>
                              item.id === edu.id
                                ? { ...item, description: e.target.value }
                                : item
                            )
                          )
                        }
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
                  disabled={isPending && savingSection === "education"}
                  className="h-8 rounded-lg bg-[#168BFF] px-4 text-xs font-medium text-white hover:bg-[#0f7ae5]"
                >
                  {isPending && savingSection === "education" ? (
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
                  onClick={() => {
                    const id = makeTempId("proj")
                    setProjectTechDrafts((prev) => ({ ...prev, [id]: "" }))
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
                      onClick={() =>
                        setProjects((prev) =>
                          prev.filter((p) => p.id !== proj.id)
                        )
                      }
                      className="h-7 gap-1 px-2 text-xs text-red-600 hover:bg-red-50 hover:text-red-700"
                    >
                      <HugeiconsIcon icon={Delete02Icon} size={13} />
                      Remove
                    </Button>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <Field>
                      <FieldLabel>Project Name</FieldLabel>
                      <Input
                        value={proj.name}
                        onChange={(e) =>
                          setProjects((prev) =>
                            prev.map((item) =>
                              item.id === proj.id
                                ? { ...item, name: e.target.value }
                                : item
                            )
                          )
                        }
                        placeholder="NextDesk Workspace"
                        className="h-8 bg-white"
                      />
                    </Field>

                    <Field>
                      <FieldLabel>Project URL</FieldLabel>
                      <Input
                        value={proj.url}
                        onChange={(e) =>
                          setProjects((prev) =>
                            prev.map((item) =>
                              item.id === proj.id
                                ? { ...item, url: e.target.value }
                                : item
                            )
                          )
                        }
                        placeholder="https://github.com/..."
                        className="h-8 bg-white"
                      />
                    </Field>

                    <Field>
                      <FieldLabel>Start Date</FieldLabel>
                      <Input
                        value={proj.start_date}
                        onChange={(e) =>
                          setProjects((prev) =>
                            prev.map((item) =>
                              item.id === proj.id
                                ? { ...item, start_date: e.target.value }
                                : item
                            )
                          )
                        }
                        placeholder="Jan 2025"
                        className="h-8 bg-white"
                      />
                    </Field>

                    <Field>
                      <FieldLabel>End Date</FieldLabel>
                      <Input
                        value={proj.end_date}
                        onChange={(e) =>
                          setProjects((prev) =>
                            prev.map((item) =>
                              item.id === proj.id
                                ? { ...item, end_date: e.target.value }
                                : item
                            )
                          )
                        }
                        placeholder="Present"
                        className="h-8 bg-white"
                      />
                    </Field>

                    <Field className="sm:col-span-2">
                      <FieldLabel>Technologies (comma-separated)</FieldLabel>
                      <Input
                        value={
                          projectTechDrafts[proj.id] ??
                          proj.technologies.join(", ")
                        }
                        onChange={(e) =>
                          setProjectTechDrafts((prev) => ({
                            ...prev,
                            [proj.id]: e.target.value,
                          }))
                        }
                        placeholder="Next.js, TypeScript, Supabase, Gemini"
                        className="h-8 bg-white"
                      />
                    </Field>

                    <Field className="sm:col-span-2">
                      <FieldLabel>Description</FieldLabel>
                      <Textarea
                        value={proj.description}
                        rows={2}
                        onChange={(e) =>
                          setProjects((prev) =>
                            prev.map((item) =>
                              item.id === proj.id
                                ? { ...item, description: e.target.value }
                                : item
                            )
                          )
                        }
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
                  disabled={isPending && savingSection === "projects"}
                  className="h-8 rounded-lg bg-[#168BFF] px-4 text-xs font-medium text-white hover:bg-[#0f7ae5]"
                >
                  {isPending && savingSection === "projects" ? (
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
                  onClick={() =>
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
                  }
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
                      onClick={() =>
                        setCertifications((prev) =>
                          prev.filter((c) => c.id !== cert.id)
                        )
                      }
                      className="h-7 gap-1 px-2 text-xs text-red-600 hover:bg-red-50 hover:text-red-700"
                    >
                      <HugeiconsIcon icon={Delete02Icon} size={13} />
                      Remove
                    </Button>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <Field>
                      <FieldLabel>Certification Name</FieldLabel>
                      <Input
                        value={cert.name}
                        onChange={(e) =>
                          setCertifications((prev) =>
                            prev.map((item) =>
                              item.id === cert.id
                                ? { ...item, name: e.target.value }
                                : item
                            )
                          )
                        }
                        placeholder="AWS Certified Solutions Architect"
                        className="h-8 bg-white"
                      />
                    </Field>

                    <Field>
                      <FieldLabel>Issuer</FieldLabel>
                      <Input
                        value={cert.issuer}
                        onChange={(e) =>
                          setCertifications((prev) =>
                            prev.map((item) =>
                              item.id === cert.id
                                ? { ...item, issuer: e.target.value }
                                : item
                            )
                          )
                        }
                        placeholder="Amazon Web Services"
                        className="h-8 bg-white"
                      />
                    </Field>

                    <Field>
                      <FieldLabel>Issue Date</FieldLabel>
                      <Input
                        value={cert.issue_date}
                        onChange={(e) =>
                          setCertifications((prev) =>
                            prev.map((item) =>
                              item.id === cert.id
                                ? { ...item, issue_date: e.target.value }
                                : item
                            )
                          )
                        }
                        placeholder="May 2024"
                        className="h-8 bg-white"
                      />
                    </Field>

                    <Field>
                      <FieldLabel>Expiry Date</FieldLabel>
                      <Input
                        value={cert.expiry_date}
                        onChange={(e) =>
                          setCertifications((prev) =>
                            prev.map((item) =>
                              item.id === cert.id
                                ? { ...item, expiry_date: e.target.value }
                                : item
                            )
                          )
                        }
                        placeholder="May 2027 (or leave blank)"
                        className="h-8 bg-white"
                      />
                    </Field>

                    <Field className="sm:col-span-2">
                      <FieldLabel>Credential URL</FieldLabel>
                      <Input
                        value={cert.credential_url}
                        onChange={(e) =>
                          setCertifications((prev) =>
                            prev.map((item) =>
                              item.id === cert.id
                                ? { ...item, credential_url: e.target.value }
                                : item
                            )
                          )
                        }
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
                  disabled={isPending && savingSection === "certifications"}
                  className="h-8 rounded-lg bg-[#168BFF] px-4 text-xs font-medium text-white hover:bg-[#0f7ae5]"
                >
                  {isPending && savingSection === "certifications" ? (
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

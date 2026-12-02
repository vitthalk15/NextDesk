import assert from "node:assert/strict"
import test from "node:test"
import {
  canonicalizeJobUrl,
  isExpectedPlatformUrl,
  normalizeBraveResult,
  sanitizeHttpUrl,
  sanitizeTextSnippet,
} from "@/lib/jobs/brave"
import {
  buildPlatformSearchQuery,
  computeJobMatchScore,
  extractJobSearchSignals,
} from "@/lib/jobs/profile-signals"
import {
  JOBS_CACHE_TTL_MS,
  partitionPlatformsByCacheFreshness,
} from "@/lib/supabase/queries/jobs"
import type { FullProfileData } from "@/lib/profile/types"
import type { JobRecord } from "@/lib/jobs/types"

function makeEmptyProfile(overrides?: Partial<FullProfileData>): FullProfileData {
  return {
    profile: {
      id: "user-1",
      email: "user@example.com",
      full_name: "Test User",
      avatar_url: null,
      phone: "",
      location: "",
      headline: "",
      linkedin_url: "",
      github_url: "",
      website_url: "",
      additional_links: [],
      professional_summary: "",
      active_resume_id: null,
      onboarding_completed_at: null,
      created_at: "2026-12-01T00:00:00.000Z",
      updated_at: "2026-12-01T00:00:00.000Z",
    },
    skills: [],
    workExperiences: [],
    educations: [],
    projects: [],
    certifications: [],
    hasResume: false,
    ...overrides,
  }
}

test("sanitizeHttpUrl & canonicalizeJobUrl reject dangerous schemes and strip tracking params", () => {
  assert.equal(sanitizeHttpUrl("javascript:alert(1)"), null)
  assert.equal(sanitizeHttpUrl("data:text/html,<script>"), null)
  assert.equal(sanitizeHttpUrl("not a url"), null)

  assert.equal(
    canonicalizeJobUrl(
      "https://boards.greenhouse.io/acme/jobs/12345/?utm_source=brave&gh_src=abc#apply"
    ),
    "https://boards.greenhouse.io/acme/jobs/12345"
  )
})

test("isExpectedPlatformUrl validates platform domains and rejects root/directory pages", () => {
  assert.equal(
    isExpectedPlatformUrl("https://boards.greenhouse.io/acme/jobs/12345", "greenhouse"),
    true
  )
  assert.equal(
    isExpectedPlatformUrl("https://boards.greenhouse.io/acme/jobs", "greenhouse"),
    false
  )
  assert.equal(
    isExpectedPlatformUrl("https://jobs.lever.co/acme/uuid-123", "lever"),
    true
  )
  assert.equal(
    isExpectedPlatformUrl("https://jobs.lever.co/acme", "lever"),
    false
  )
  assert.equal(
    isExpectedPlatformUrl("https://apply.workable.com/acme/j/ABC123", "workable"),
    true
  )
  assert.equal(
    isExpectedPlatformUrl("https://wellfound.com/jobs", "wellfound"),
    false
  )
  assert.equal(
    isExpectedPlatformUrl("https://wellfound.com/jobs/12345-engineer", "wellfound"),
    true
  )
  assert.equal(
    isExpectedPlatformUrl("https://evil.com/boards.greenhouse.io/acme/jobs/1", "greenhouse"),
    false
  )
})

test("sanitizeTextSnippet strips HTML tags safely even when entity-encoded", () => {
  const cleaned = sanitizeTextSnippet("Hello &lt;script&gt;alert(1)&lt;/script&gt; <b>World</b>!")
  assert.equal(cleaned.includes("<script>"), false)
  assert.equal(cleaned, "Hello alert(1) World !")
})

test("normalizeBraveResult does not fabricate missing location, salary, job_type, or experience_level", () => {
  const signals = extractJobSearchSignals(
    makeEmptyProfile({
      profile: {
        ...makeEmptyProfile().profile,
        location: "San Francisco, CA",
        headline: "Senior Frontend Engineer",
      },
    })
  )

  const normalized = normalizeBraveResult(
    {
      title: "Product Designer at Figma",
      url: "https://boards.greenhouse.io/figma/jobs/99999?utm_source=test",
      description: "Help design creative tools for teams.",
    },
    "greenhouse",
    signals
  )

  assert.ok(normalized)
  assert.equal(normalized.job_url, "https://boards.greenhouse.io/figma/jobs/99999")
  assert.equal(normalized.location, null)
  assert.equal(normalized.salary, null)
  assert.equal(normalized.job_type, null)
  assert.equal(normalized.experience_level, null)
})

test("extractJobSearchSignals deduplicates skills and includes Remote preference in query", () => {
  const profile = makeEmptyProfile({
    profile: {
      ...makeEmptyProfile().profile,
      headline: "Full Stack Engineer",
      location: "Remote",
    },
    skills: [
      { id: "1", name: "React", category: "Frontend", sort_order: 0 },
      { id: "2", name: "react", category: "Frontend", sort_order: 1 },
      { id: "3", name: "TypeScript", category: "Language", sort_order: 2 },
    ],
  })

  const signals = extractJobSearchSignals(profile)
  assert.deepEqual(signals.skills, ["React", "TypeScript"])

  const query = buildPlatformSearchQuery("lever", signals)
  assert.ok(query.includes("Remote"))
  assert.ok(query.includes("site:jobs.lever.co"))
})

test("computeJobMatchScore is deterministic, bounded 0-100, and does not inflate empty profiles", () => {
  const emptySignals = extractJobSearchSignals(makeEmptyProfile())
  const sparseScore = computeJobMatchScore(
    {
      title: "Account Executive",
      description: "Manage enterprise sales pipeline.",
      location: null,
      jobType: null,
      experienceLevel: null,
      tags: [],
    },
    emptySignals
  )
  assert.ok(sparseScore >= 0 && sparseScore <= 100)
  assert.ok(sparseScore < 25, `Expected low score for unrelated/empty profile, got ${sparseScore}`)

  const richProfile = makeEmptyProfile({
    profile: {
      ...makeEmptyProfile().profile,
      headline: "Senior React Engineer",
      location: "Remote",
      professional_summary: "Building scalable TypeScript and Next.js web applications.",
    },
    skills: [
      { id: "1", name: "React", category: "Frontend", sort_order: 0 },
      { id: "2", name: "TypeScript", category: "Language", sort_order: 1 },
      { id: "3", name: "Next.js", category: "Framework", sort_order: 2 },
    ],
    workExperiences: [
      {
        id: "w1",
        company: "Acme",
        title: "Senior Frontend Engineer",
        start_date: "2020",
        end_date: "2026",
        is_current: true,
        responsibilities: ["Led React architecture"],
        sort_order: 0,
      },
    ],
  })
  const richSignals = extractJobSearchSignals(richProfile)
  const jobInput = {
    title: "Senior React Engineer",
    description: "Build scalable TypeScript and Next.js applications.",
    location: "Remote",
    jobType: "Full-time",
    experienceLevel: "Senior",
    tags: ["React", "TypeScript", "Next.js"],
  }
  const s1 = computeJobMatchScore(jobInput, richSignals)
  const s2 = computeJobMatchScore(jobInput, richSignals)
  assert.equal(s1, s2)
  assert.ok(s1 >= 80, `Expected high score for strong match, got ${s1}`)
})

test("partitionPlatformsByCacheFreshness respects 6h TTL, empty result caches, and profile invalidation", () => {
  const nowMs = Date.parse("2026-12-02T12:00:00.000Z")
  const freshTime = new Date(nowMs - 2 * 60 * 60 * 1000).toISOString()
  const staleTime = new Date(nowMs - JOBS_CACHE_TTL_MS - 1000).toISOString()

  const cachedJobs: JobRecord[] = [
    {
      id: "j1",
      user_id: "u1",
      platform: "greenhouse",
      title: "Engineer",
      company: "Acme",
      company_logo: null,
      location: "Remote",
      salary: null,
      job_type: "Full-time",
      experience_level: null,
      description: null,
      tags: [],
      match_score: 80,
      job_url: "https://boards.greenhouse.io/acme/jobs/1",
      source_url: null,
      applied_status: "not_applied",
      saved_status: false,
      fetched_at: freshTime,
      created_at: freshTime,
    },
  ]

  // Empty successful fetch on lever is cached via platformCaches; workable is expired; wellfound never fetched
  const res = partitionPlatformsByCacheFreshness(
    cachedJobs,
    ["greenhouse", "lever", "workable", "wellfound"],
    nowMs,
    {
      profileUpdatedAt: "2026-12-01T00:00:00.000Z",
      platformCaches: [
        {
          user_id: "u1",
          platform: "greenhouse",
          last_fetched_at: freshTime,
          profile_updated_at: "2026-12-01T00:00:00.000Z",
          result_count: 1,
        },
        {
          user_id: "u1",
          platform: "lever",
          last_fetched_at: freshTime,
          profile_updated_at: "2026-12-01T00:00:00.000Z",
          result_count: 0,
        },
        {
          user_id: "u1",
          platform: "workable",
          last_fetched_at: staleTime,
          profile_updated_at: "2026-12-01T00:00:00.000Z",
          result_count: 3,
        },
      ],
    }
  )

  assert.deepEqual(res.freshPlatforms, ["greenhouse", "lever"])
  assert.deepEqual(res.stalePlatforms, ["workable", "wellfound"])

  // Updating profile invalidates fresh caches
  const afterProfileUpdate = partitionPlatformsByCacheFreshness(
    cachedJobs,
    ["greenhouse", "lever"],
    nowMs,
    {
      profileUpdatedAt: "2026-12-02T11:00:00.000Z",
      platformCaches: [
        {
          user_id: "u1",
          platform: "greenhouse",
          last_fetched_at: freshTime,
          profile_updated_at: "2026-12-01T00:00:00.000Z",
          result_count: 1,
        },
        {
          user_id: "u1",
          platform: "lever",
          last_fetched_at: freshTime,
          profile_updated_at: "2026-12-01T00:00:00.000Z",
          result_count: 0,
        },
      ],
    }
  )
  assert.deepEqual(afterProfileUpdate.freshPlatforms, [])
  assert.deepEqual(afterProfileUpdate.stalePlatforms, ["greenhouse", "lever"])
})

import assert from "node:assert/strict"
import test from "node:test"
import type { SupabaseClient } from "@supabase/supabase-js"
import type { Database } from "@/lib/database.types"
import {
  canonicalizeJobUrl,
  fetchPlatformJobsFromBrave,
  isExpectedPlatformUrl,
  normalizeBraveResult,
  sanitizeHttpUrl,
  sanitizeTextSnippet,
} from "@/lib/jobs/brave"
import {
  buildPlatformSearchQuery,
  computeJobMatchScore,
  extractJobSearchSignals,
  extractTagsFromText,
} from "@/lib/jobs/profile-signals"
import {
  computeSearchProfileHash,
  consumeBraveSearchBudget,
  JOBS_CACHE_TTL_MS,
  partitionPlatformsByCacheFreshness,
  persistDiscoveredJobsAtomically,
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

test("Brave Search expansion counts only valid deduplicated job postings", async () => {
  const signals = extractJobSearchSignals(
    makeEmptyProfile({
      profile: {
        ...makeEmptyProfile().profile,
        headline: "Backend Engineer",
        location: "San Francisco, CA",
      },
    })
  )

  const makeValid = (idx: number) => ({
    title: `Backend Engineer ${idx} at Acme`,
    url: `https://boards.greenhouse.io/acme/jobs/${1000 + idx}`,
    description: "Build APIs.",
  })
  const makeDirectory = (idx: number) => ({
    title: `Acme Jobs ${idx}`,
    url: `https://boards.greenhouse.io/acme${idx}/jobs`,
    description: "Browse open positions.",
  })

  // 1. Eight valid postings stop expansion after pw (1 call)
  let calls1 = 0
  const res1 = await fetchPlatformJobsFromBrave("greenhouse", signals, 20, {
    apiKeyOverride: "test-key",
    spacingMs: 0,
    requestExecutor: async () => {
      calls1 += 1
      return Array.from({ length: 8 }, (_, i) => makeValid(i))
    },
  })
  assert.equal(calls1, 1)
  assert.equal(res1.jobs.length, 8)

  // 2. Eight company-directory pages do NOT stop expansion
  let calls2 = 0
  const res2 = await fetchPlatformJobsFromBrave("greenhouse", signals, 20, {
    apiKeyOverride: "test-key",
    spacingMs: 0,
    requestExecutor: async () => {
      calls2 += 1
      return Array.from({ length: 8 }, (_, i) => makeDirectory(i))
    },
  })
  assert.equal(calls2, 3)
  assert.equal(res2.jobs.length, 0)

  // 3. Five valid + three directory pages continue expansion to pm
  let calls3 = 0
  const res3 = await fetchPlatformJobsFromBrave("greenhouse", signals, 20, {
    apiKeyOverride: "test-key",
    spacingMs: 0,
    requestExecutor: async (_q, freshness) => {
      calls3 += 1
      if (freshness === "pw") {
        return [
          ...Array.from({ length: 5 }, (_, i) => makeValid(i)),
          ...Array.from({ length: 3 }, (_, i) => makeDirectory(i)),
        ]
      }
      return Array.from({ length: 4 }, (_, i) => makeValid(10 + i))
    },
  })
  assert.equal(calls3, 2)
  assert.equal(res3.jobs.length, 9)

  // 4. Duplicate URLs (with tracking params) count once and invalid URLs are excluded
  let calls4 = 0
  const res4 = await fetchPlatformJobsFromBrave("greenhouse", signals, 20, {
    apiKeyOverride: "test-key",
    spacingMs: 0,
    requestExecutor: async () => {
      calls4 += 1
      return [
        makeValid(1),
        {
          title: "Backend Engineer 1 at Acme",
          url: "https://boards.greenhouse.io/acme/jobs/1001?utm_source=dup",
          description: "Duplicate.",
        },
        {
          title: "XSS Job",
          url: "javascript:alert(1)",
          description: "Invalid.",
        },
      ]
    },
  })
  assert.equal(calls4, 3)
  assert.equal(res4.jobs.length, 1)

  // 5. Empty search results handled gracefully
  const res5 = await fetchPlatformJobsFromBrave("greenhouse", signals, 20, {
    apiKeyOverride: "test-key",
    spacingMs: 0,
    requestExecutor: async () => [],
  })
  assert.deepEqual(res5.jobs, [])
})

test("Skill matching & tag extraction prevent substring false positives (Go/goals, Java/JavaScript, C, React)", () => {
  const goTags = extractTagsFromText("Achieve your career goals with us.", ["Go"])
  assert.equal(goTags.includes("Go"), false)

  const explicitGoTags = extractTagsFromText("Build microservices in Go and PostgreSQL.", ["Go"])
  assert.equal(explicitGoTags.includes("Go"), true)

  const javaTags = extractTagsFromText("Modern JavaScript and TypeScript frontend.", ["Java"])
  assert.equal(javaTags.includes("Java"), false)

  const cTags = extractTagsFromText("Cloud computing and architecture.", ["C"])
  assert.equal(cTags.includes("C"), false)

  const reactTags = extractTagsFromText("Reactive systems team.", ["React"])
  assert.equal(reactTags.includes("React"), false)

  const multiWordTags = extractTagsFromText("Applied Machine Learning engineer.", ["Machine Learning"])
  assert.equal(multiWordTags.includes("Machine Learning"), true)

  const goSignals = extractJobSearchSignals(
    makeEmptyProfile({
      profile: {
        ...makeEmptyProfile().profile,
        headline: "Backend Engineer",
      },
      skills: [{ id: "1", name: "Go", category: "Language", sort_order: 0 }],
    })
  )

  // Even if "Go" were in generated tags, skill matching uses original title + description only
  const goalsScore = computeJobMatchScore(
    {
      title: "Operations Manager",
      description: "Help teams hit quarterly goals.",
      location: null,
      jobType: null,
      experienceLevel: null,
      tags: ["Go"],
    },
    goSignals
  )
  const explicitGoScore = computeJobMatchScore(
    {
      title: "Backend Engineer",
      description: "Build distributed services in Go.",
      location: null,
      jobType: null,
      experienceLevel: null,
      tags: [],
    },
    goSignals
  )
  assert.ok(explicitGoScore > goalsScore + 30)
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

test("computeSearchProfileHash produces different hashes on profile changes and same hash on equivalent inputs", () => {
  const p1 = makeEmptyProfile({
    profile: {
      ...makeEmptyProfile().profile,
      headline: "Frontend Engineer",
      location: "Remote",
    },
    skills: [
      { id: "1", name: "React", category: "Frontend", sort_order: 0 },
      { id: "2", name: "TypeScript", category: "Language", sort_order: 1 },
    ],
  })
  const p1Reordered = makeEmptyProfile({
    profile: {
      ...makeEmptyProfile().profile,
      headline: "Frontend Engineer",
      location: "remote ",
    },
    skills: [
      { id: "2", name: "TypeScript", category: "Language", sort_order: 0 },
      { id: "1", name: "react", category: "Frontend", sort_order: 1 },
    ],
  })
  const p2Updated = makeEmptyProfile({
    profile: {
      ...makeEmptyProfile().profile,
      headline: "Backend Engineer",
      location: "New York",
      updated_at: "2026-12-02T00:00:00.000Z",
    },
    skills: [{ id: "1", name: "Go", category: "Language", sort_order: 0 }],
  })

  const h1 = computeSearchProfileHash(extractJobSearchSignals(p1), p1.profile.updated_at)
  const h1b = computeSearchProfileHash(
    extractJobSearchSignals(p1Reordered),
    p1Reordered.profile.updated_at
  )
  const h2 = computeSearchProfileHash(
    extractJobSearchSignals(p2Updated),
    p2Updated.profile.updated_at
  )

  assert.equal(h1, h1b)
  assert.notEqual(h1, h2)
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

test("persistDiscoveredJobsAtomically preserves saved/applied state and blocks freshness update on prune error", async () => {
  const upsertedPayloads: unknown[] = []
  let cacheUpsertCalled = false

  // Simulate fallback mode (RPC missing) where prune fails
  const mockSupabasePruneFail = {
    rpc: async () => ({
      data: null,
      error: { code: "42883", message: "function upsert_discovered_jobs does not exist" },
    }),
    from: (table: string) => {
      if (table === "jobs") {
        return {
          upsert: async (rows: unknown[]) => {
            upsertedPayloads.push(...rows)
            return { error: null }
          },
          delete: () => ({
            eq: () => ({
              in: () => ({
                eq: () => ({
                  eq: () => ({
                    lt: async () => ({ error: { message: "delete failed" } }),
                  }),
                }),
              }),
            }),
          }),
        }
      }
      if (table === "job_platform_caches") {
        return {
          upsert: async () => {
            cacheUpsertCalled = true
            return { error: null }
          },
        }
      }
      throw new Error(`Unexpected table: ${table}`)
    },
  } as unknown as SupabaseClient<Database>

  const failRes = await persistDiscoveredJobsAtomically({
    supabase: mockSupabasePruneFail,
    userId: "u1",
    jobs: [
      {
        platform: "greenhouse",
        title: "Engineer",
        company: "Acme",
        company_logo: null,
        location: "Remote",
        salary: null,
        job_type: "Full-time",
        experience_level: null,
        description: "Desc",
        tags: [],
        match_score: 80,
        job_url: "https://boards.greenhouse.io/acme/jobs/1",
        source_url: "https://boards.greenhouse.io/acme/jobs/1",
      },
    ],
    refreshedPlatforms: ["greenhouse"],
    fetchedAt: "2026-12-02T12:00:00.000Z",
    profileUpdatedAt: "2026-12-01T00:00:00.000Z",
  })

  assert.equal(failRes.ok, false)
  assert.equal(cacheUpsertCalled, false)
  // Discovery-only upsert never includes saved_status or applied_status
  const row = upsertedPayloads[0] as Record<string, unknown>
  assert.equal("saved_status" in row, false)
  assert.equal("applied_status" in row, false)
})

test("consumeBraveSearchBudget reports user and global rate limits cleanly", async () => {
  const userLimitedClient = {
    rpc: async () => ({
      data: [
        {
          allowed: false,
          limit_scope: "user",
          retry_after_seconds: 1200,
          user_remaining: 0,
          global_remaining: 100,
        },
      ],
      error: null,
    }),
  } as unknown as SupabaseClient<Database>

  const res = await consumeBraveSearchBudget(userLimitedClient)
  assert.equal(res.allowed, false)
  assert.equal(res.limitScope, "user")
  assert.equal(res.retryAfterSeconds, 1200)
  assert.equal(res.globalRemaining, 100)
})

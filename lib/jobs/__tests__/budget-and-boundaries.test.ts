import assert from "node:assert/strict"
import test from "node:test"
import { readFileSync } from "node:fs"
import type { SupabaseClient } from "@supabase/supabase-js"
import type { Database } from "@/lib/database.types"
import {
  BraveBudgetExceededError,
  executeBraveRequest,
  fetchJobsAcrossPlatforms,
} from "@/lib/jobs/brave"
import { buildJobsFlightKey } from "@/lib/jobs/flight-key"
import { containsTerm, extractJobSearchSignals } from "@/lib/jobs/profile-signals"
import { confirmedSearchDialogResult } from "@/lib/jobs/search-dialog"
import { computeSearchProfileHash, consumeBraveSearchBudget } from "@/lib/supabase/queries/jobs"
import type { FullProfileData } from "@/lib/profile/types"

function client(rpc: (...args: unknown[]) => Promise<{ data: unknown; error: unknown }>) {
  return { rpc } as unknown as SupabaseClient<Database>
}

function emptyProfile(): FullProfileData {
  return {
    profile: {
      id: "user-1",
      email: "user@example.com",
      full_name: "Test User",
      avatar_url: null,
      phone: "",
      location: "",
      headline: "Backend Engineer",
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
    skills: [{ id: "1", name: "Go", category: "Language", sort_order: 0 }],
    workExperiences: [],
    educations: [],
    projects: [],
    certifications: [],
    hasResume: false,
  }
}

test("short skills do not match hyphenated or longer words", () => {
  assert.equal(containsTerm("quarterly goals", "go"), false)
  assert.equal(containsTerm("go-to-market strategy", "go"), false)
  assert.equal(containsTerm("services in go.", "go"), true)
  assert.equal(containsTerm("c-level leadership", "c"), false)
  assert.equal(containsTerm("programming in c++", "c"), false)
  assert.equal(containsTerm("programming in c#", "c"), false)
  assert.equal(containsTerm("programming in c++", "c++"), true)
  assert.equal(containsTerm("programming in c#", "c#"), true)
  assert.equal(containsTerm("build on .net", ".net"), true)
  assert.equal(containsTerm("modern javascript", "java"), false)
  assert.equal(containsTerm("modern java services", "java"), true)
  assert.equal(containsTerm("react native engineer", "react"), true)
  assert.equal(containsTerm("react native engineer", "react native"), true)
  assert.equal(containsTerm("node.js services", "node.js"), true)
  assert.equal(containsTerm("python and sql", "python"), true)
  assert.equal(containsTerm("python and sql", "sql"), true)
})

test("different search inputs do not share an in-flight key", () => {
  const base = emptyProfile()
  const first = extractJobSearchSignals(base, { role: "Backend Engineer" })
  const second = extractJobSearchSignals(base, { role: "Product Designer" })
  const hashA = computeSearchProfileHash(first, base.profile.updated_at)
  const hashB = computeSearchProfileHash(second, base.profile.updated_at)
  assert.notEqual(hashA, hashB)
  assert.notEqual(
    buildJobsFlightKey({
      userId: "user-1",
      profileHash: hashA,
      platforms: ["greenhouse"],
      forceRefresh: true,
      allowExternalSearch: true,
    }),
    buildJobsFlightKey({
      userId: "user-1",
      profileHash: hashB,
      platforms: ["greenhouse"],
      forceRefresh: true,
      allowExternalSearch: true,
    })
  )
})

test("search dialog keeps failures open and clears them on success", () => {
  const failed = confirmedSearchDialogResult({
    success: false,
    error: "Brave is down",
  })
  assert.equal(failed.closeDialog, false)
  assert.equal(failed.dialogError, "Brave is down")

  const budget = confirmedSearchDialogResult({
    success: true,
    jobsError: "Hourly limit reached",
  })
  assert.equal(budget.closeDialog, false)
  assert.equal(budget.dialogError, "Hourly limit reached")

  const ok = confirmedSearchDialogResult({ success: true, jobsError: null })
  assert.equal(ok.closeDialog, true)
  assert.equal(ok.dialogError, null)
})

test("budget RPC fails closed and does not accept caller limits", async () => {
  const calls: unknown[][] = []
  const missing = await consumeBraveSearchBudget(
    client(async (...args) => {
      calls.push(args)
      return {
        data: null,
        error: { code: "42883", message: "function consume_brave_search_budget() does not exist" },
      }
    })
  )
  assert.equal(missing.allowed, false)
  assert.equal(calls[0]?.length, 1)

  const empty = await consumeBraveSearchBudget(
    client(async () => ({ data: [], error: null }))
  )
  assert.equal(empty.allowed, false)

  const invalid = await consumeBraveSearchBudget(
    client(async () => ({ data: [{ allowed: "yes" }], error: null }))
  )
  assert.equal(invalid.allowed, false)

  const other = await consumeBraveSearchBudget(
    client(async () => ({ data: null, error: { code: "XX000", message: "db down" } }))
  )
  assert.equal(other.allowed, false)
})

test("each Brave HTTP attempt is charged and a denial never calls Brave", async () => {
  let fetches = 0
  let charges = 0
  const fetchImpl = (async () => {
    fetches += 1
    if (fetches === 1) {
      return { ok: false, status: 500, json: async () => ({}) } as Response
    }
    return {
      ok: true,
      status: 200,
      json: async () => ({ web: { results: [] } }),
    } as Response
  }) as typeof fetch

  await executeBraveRequest("site:jobs.lever.co engineer", "pw", 10, "key", {
    fetchImpl,
    chargeBudget: async () => {
      charges += 1
      return { allowed: true, limitScope: null, retryAfterSeconds: 0 }
    },
  })
  assert.equal(charges, 2)
  assert.equal(fetches, 2)

  let deniedFetches = 0
  await assert.rejects(
    () =>
      executeBraveRequest("site:jobs.lever.co engineer", "pw", 10, "key", {
        fetchImpl: (async () => {
          deniedFetches += 1
          return { ok: true, status: 200, json: async () => ({}) } as Response
        }) as typeof fetch,
        chargeBudget: async () => ({
          allowed: false,
          limitScope: "user",
          retryAfterSeconds: 30,
        }),
      }),
    (err: unknown) => err instanceof BraveBudgetExceededError
  )
  assert.equal(deniedFetches, 0)
})

test("parallel budget charges cannot both pass a single remaining unit", async () => {
  let remaining = 1
  let chain = Promise.resolve()
  let fetches = 0
  const charge = () => {
    const run = chain.then(async () => {
      if (remaining <= 0) {
        return { allowed: false, limitScope: "user" as const, retryAfterSeconds: 10 }
      }
      remaining -= 1
      return { allowed: true, limitScope: null, retryAfterSeconds: 0 }
    })
    chain = run.then(() => undefined)
    return run
  }
  const fetchImpl = (async () => {
    fetches += 1
    return { ok: true, status: 200, json: async () => ({ web: { results: [] } }) } as Response
  }) as typeof fetch

  const results = await Promise.allSettled([
    executeBraveRequest("one", "pw", 5, "key", { chargeBudget: charge, fetchImpl }),
    executeBraveRequest("two", "pw", 5, "key", { chargeBudget: charge, fetchImpl }),
  ])
  assert.equal(results.filter((item) => item.status === "fulfilled").length, 1)
  assert.equal(fetches, 1)
})

test("a denied platform does not mark later platforms complete", async () => {
  const previousKey = process.env.BRAVE_SEARCH_API_KEY
  process.env.BRAVE_SEARCH_API_KEY = "test-key"
  let charges = 0
  try {
  await assert.rejects(
    () =>
      fetchJobsAcrossPlatforms(["greenhouse", "lever"], extractJobSearchSignals(emptyProfile()), {
        spacingMs: 0,
        chargeBudget: async () => {
          charges += 1
          return { allowed: false, limitScope: "global", retryAfterSeconds: 15 }
        },
      }),
    (err: unknown) => err instanceof Error && /capacity/i.test(err.message)
  )
  assert.equal(charges, 1)
  } finally {
    if (previousKey === undefined) delete process.env.BRAVE_SEARCH_API_KEY
    else process.env.BRAVE_SEARCH_API_KEY = previousKey
  }
})

test("fixed-limit migration drops the caller-controlled signature", () => {
  const sql = readFileSync(
    "supabase/migrations/20261207140000_fix_brave_budget_fixed_limits.sql",
    "utf8"
  )
  assert.match(sql, /drop function if exists public\.consume_brave_search_budget\(integer, integer, integer\)/)
  assert.match(sql, /function public\.consume_brave_search_budget\(\)/)
  assert.match(sql, /v_user_limit constant integer := 8/)
  assert.match(sql, /v_global_limit constant integer := 120/)
  assert.match(sql, /make_interval\(secs => 3600\)/)
  assert.doesNotMatch(sql, /p_user_limit|p_global_limit|p_window_seconds/)
  assert.match(sql, /revoke all on function public\.consume_brave_search_budget\(\) from public/)
  assert.match(sql, /grant execute on function public\.consume_brave_search_budget\(\) to authenticated/)
  assert.match(sql, /security definer/)
  assert.match(sql, /set search_path = ''/)
  assert.match(sql, /auth\.uid\(\)/)
})

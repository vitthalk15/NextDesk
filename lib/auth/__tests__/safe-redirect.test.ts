import assert from "node:assert/strict"
import test from "node:test"
import { getSafeNextPath } from "@/lib/auth/safe-redirect"
import { decideSignOut } from "@/lib/auth/sign-out-result"

const origin = "https://nextdesk.local"

test("safe redirect keeps local paths, queries, and fragments", () => {
  assert.equal(
    getSafeNextPath("/dashboard/jobs?tab=saved#matches", origin),
    "/dashboard/jobs?tab=saved#matches"
  )
})

test("safe redirect rejects external, protocol-relative, backslash, and control characters", () => {
  assert.equal(getSafeNextPath("https://evil.example/phish", origin), "/dashboard")
  assert.equal(getSafeNextPath("//evil.example/phish", origin), "/dashboard")
  assert.equal(getSafeNextPath("/\\evil.example", origin), "/dashboard")
  assert.equal(getSafeNextPath("/dashboard\u0000", origin), "/dashboard")
  assert.equal(getSafeNextPath("/%2e%2e/admin", origin), "/dashboard")
})

test("logout failure stays on the page and a later success can navigate", () => {
  const failed = decideSignOut({ error: { message: "network down" } })
  assert.equal(failed.navigate, false)
  if (!failed.navigate) assert.match(failed.message, /network down/)

  const rejected = decideSignOut({ error: null, thrown: new Error("boom") })
  assert.equal(rejected.navigate, false)

  const retried = decideSignOut({ error: null })
  assert.equal(retried.navigate, true)
})

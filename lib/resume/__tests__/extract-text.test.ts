import assert from "node:assert/strict"
import test from "node:test"
import { readFileSync } from "node:fs"
import {
  extractHrefLinksFromHtml,
  reconstructPdfLines,
  validateAndAppendLinks,
} from "@/lib/resume/extract-text"
import { readModelJson, ResumeParseError } from "@/lib/resume/parse-resume"
import { parsedResumeSchema } from "@/lib/resume/schema"

test("resume body text is required before embedded links are appended", () => {
  assert.throws(() => validateAndAppendLinks("   ", ["https://example.com/a"]))
  assert.throws(() =>
    validateAndAppendLinks("short", ["https://example.com/only-annotation"])
  )

  const body = "Experienced engineer with shipped products."
  const combined = validateAndAppendLinks(body, [
    "https://example.com/portfolio?x=1&y=2",
    "javascript:alert(1)",
  ])
  assert.match(combined, new RegExp(`^${body}`))
  assert.match(combined, /https:\/\/example.com\/portfolio/)
  assert.doesNotMatch(combined, /javascript:/)
})

test("DOCX href entities are decoded without rendering HTML", () => {
  const links = extractHrefLinksFromHtml(
    `<p>Hello</p><a href="https://example.com/a?x=1&amp;y=2">site</a>`
  )
  assert.deepEqual(links, ["https://example.com/a?x=1&y=2"])
})

test("PDF lines are ordered from top to bottom and left to right", () => {
  const text = reconstructPdfLines([
    [
      { str: "Right", x: 80, y: 100, width: 20, fontSize: 12 },
      { str: "Lower", x: 10, y: 40, width: 20, fontSize: 12 },
      { str: "Left", x: 10, y: 100, width: 20, fontSize: 12 },
    ] as never,
  ])
  assert.equal(text, "Left Right\nLower")
})

test("malformed Gemini JSON and invalid schema are rejected", () => {
  assert.throws(() => readModelJson("{"), ResumeParseError)
  const parsed = parsedResumeSchema.safeParse({ personal_info: {} })
  assert.equal(parsed.success, false)
})

test("primary promotion only selects a successfully parsed resume", () => {
  const sql = readFileSync(
    "supabase/migrations/20261130120000_resume_atomic_rpcs_and_lifecycle.sql",
    "utf8"
  )
  assert.match(sql, /r\.parse_status = 'parsed'/)
  assert.match(sql, /order by r\.created_at desc/)
  assert.match(sql, /set active_resume_id = null/)
})

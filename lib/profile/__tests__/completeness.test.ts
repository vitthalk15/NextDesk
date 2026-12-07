import assert from "node:assert/strict"
import test from "node:test"
import { calculateProfileCompleteness } from "@/components/profile/profile-completeness-card"

const empty = {
  fullName: "",
  headline: "",
  phone: "",
  location: "",
  linkedinUrl: "",
  githubUrl: "",
  websiteUrl: "",
  additionalLinks: [],
  summary: "",
  skillsCount: 0,
  workExperiencesCount: 0,
  hasWorkResponsibilities: false,
  educationsCount: 0,
  projectsCount: 0,
  certificationsCount: 0,
}

test("profile completeness is zero for an empty profile and rises from real fields", () => {
  const blank = calculateProfileCompleteness(empty)
  assert.equal(blank.percentage, 0)

  const partial = calculateProfileCompleteness({
    ...empty,
    fullName: "Ada Lovelace",
    headline: "Engineer",
    skillsCount: 3,
    summary: "Builds reliable software systems.",
  })
  assert.ok(partial.percentage > blank.percentage)
  assert.ok(partial.percentage < 100)
})

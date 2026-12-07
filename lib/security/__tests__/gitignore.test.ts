import assert from "node:assert/strict"
import test from "node:test"
import { readFileSync } from "node:fs"

test(".env.example is committable and real env files stay ignored", () => {
  const gitignore = readFileSync(".gitignore", "utf8")
  assert.match(gitignore, /^\.env\*$/m)
  assert.match(gitignore, /^!\.env\.example$/m)
})

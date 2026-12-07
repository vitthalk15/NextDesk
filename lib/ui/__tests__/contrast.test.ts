import assert from "node:assert/strict"
import test from "node:test"
import { readFileSync } from "node:fs"
import {
  ACCOUNT_ACTION_BACKGROUND,
  ACCOUNT_ACTION_COLOR,
  ACCOUNT_LABEL_COLOR,
  contrastRatio,
} from "@/lib/ui/contrast"

test("account action and label colors meet 4.5:1 on white", () => {
  assert.ok(contrastRatio(ACCOUNT_ACTION_COLOR, ACCOUNT_ACTION_BACKGROUND) >= 4.5)
  assert.ok(contrastRatio(ACCOUNT_LABEL_COLOR, ACCOUNT_ACTION_BACKGROUND) >= 4.5)

  const css = readFileSync("app/globals.css", "utf8")
  assert.match(css, /--destructive:\s*#b91c1c/)
  const menu = readFileSync("components/dashboard/sidebar-user-menu.tsx", "utf8")
  assert.match(menu, /text-\[#b91c1c\]/)
})

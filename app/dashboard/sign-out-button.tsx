"use client"

import { useSignOut } from "@/hooks/use-sign-out"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"

export function SignOutButton() {
  const { signOut, signingOut } = useSignOut()

  return (
    <Button
      type="button"
      variant="outline"
      onClick={signOut}
      disabled={signingOut}
      className="h-10 rounded-full border-[#1c1914]/15 bg-white px-4 text-sm text-[#1c1914]"
    >
      {signingOut ? <Spinner className="size-4" /> : null}
      {signingOut ? "Signing out..." : "Sign out"}
    </Button>
  )
}

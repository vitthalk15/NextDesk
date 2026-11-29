"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { createClient } from "@/lib/supabase/client"

export function SignOutButton() {
  const router = useRouter()
  const [pending, setPending] = useState(false)

  async function onSignOut() {
    setPending(true)
    const supabase = createClient()
    await supabase.auth.signOut()
    router.replace("/sign-in")
    router.refresh()
  }

  return (
    <Button
      type="button"
      variant="outline"
      onClick={onSignOut}
      disabled={pending}
      className="h-10 rounded-full border-[#1c1914]/15 bg-white px-4 text-sm text-[#1c1914]"
    >
      {pending ? <Spinner className="size-4" /> : null}
      Sign out
    </Button>
  )
}

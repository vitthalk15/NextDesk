"use client"

import { useCallback, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { decideSignOut } from "@/lib/auth/sign-out-result"
import { toast } from "@/components/ui/toast"
import { createClient } from "@/lib/supabase/client"

export function useSignOut() {
  const router = useRouter()
  const [signingOut, setSigningOut] = useState(false)
  const inFlightRef = useRef(false)

  const signOut = useCallback(async (): Promise<boolean> => {
    if (inFlightRef.current) {
      return false
    }

    inFlightRef.current = true
    setSigningOut(true)

    try {
      const supabase = createClient()
      const { error } = await supabase.auth.signOut()
      const decision = decideSignOut({ error })

      if (!decision.navigate) {
        toast.add({
          type: "error",
          title: "Unable to sign out",
          description: decision.message,
        })
        inFlightRef.current = false
        setSigningOut(false)
        return false
      }

      router.replace("/sign-in")
      router.refresh()
      return true
    } catch (err) {
      const decision = decideSignOut({ error: null, thrown: err })
      toast.add({
        type: "error",
        title: "Unable to sign out",
        description: decision.navigate ? "Unable to sign out." : decision.message,
      })
      inFlightRef.current = false
      setSigningOut(false)
      return false
    }
  }, [router])

  return { signOut, signingOut }
}

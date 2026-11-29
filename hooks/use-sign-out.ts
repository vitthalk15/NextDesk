"use client"

import { useCallback, useRef, useState } from "react"
import { useRouter } from "next/navigation"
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

      if (error) {
        toast.add({
          type: "error",
          title: "Unable to sign out",
          description:
            error.message ||
            "Your session could not be closed. Please try again.",
        })
        inFlightRef.current = false
        setSigningOut(false)
        return false
      }

      router.replace("/sign-in")
      router.refresh()
      return true
    } catch (err) {
      const message =
        err instanceof Error && err.message
          ? err.message
          : "Something went wrong while signing out. Please try again."
      toast.add({
        type: "error",
        title: "Unable to sign out",
        description: message,
      })
      inFlightRef.current = false
      setSigningOut(false)
      return false
    }
  }, [router])

  return { signOut, signingOut }
}

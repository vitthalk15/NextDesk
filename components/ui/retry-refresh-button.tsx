"use client"

import { useTransition } from "react"
import { useRouter } from "next/navigation"
import { HugeiconsIcon } from "@hugeicons/react"
import { RefreshIcon } from "@hugeicons/core-free-icons"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"

export function RetryRefreshButton({
  label = "Retry",
  className,
}: {
  label?: string
  className?: string
}) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()

  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      disabled={isPending}
      onClick={() => startTransition(() => router.refresh())}
      className={className}
    >
      {isPending ? (
        <Spinner className="size-3.5" />
      ) : (
        <HugeiconsIcon icon={RefreshIcon} size={13} />
      )}
      {isPending ? "Retrying..." : label}
    </Button>
  )
}

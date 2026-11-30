import { Suspense } from "react"
import type { Metadata } from "next"
import { redirect } from "next/navigation"
import { HugeiconsIcon } from "@hugeicons/react"
import { Alert02Icon } from "@hugeicons/core-free-icons"
import { getProfileData } from "@/app/actions/profile"
import { ProfileForm } from "@/components/profile/profile-form"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { RetryRefreshButton } from "@/components/ui/retry-refresh-button"

export const metadata: Metadata = {
  title: "Profile — NextDesk",
}

async function ProfileContent() {
  const result = await getProfileData()

  if (!result.success) {
    if (result.unauthorized) {
      redirect("/sign-in?next=/dashboard/profile")
    }

    return (
      <div className="mx-auto w-full max-w-4xl">
        <Card className="border-red-200 bg-red-50/60 shadow-none">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 font-sans text-sm font-semibold text-red-900">
              <HugeiconsIcon
                icon={Alert02Icon}
                size={16}
                className="text-red-600"
              />
              Unable to load your profile
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs text-red-700">
              {result.error ??
                "We encountered an error loading your profile data. Your saved information is safe—please retry."}
            </p>
            <RetryRefreshButton
              label="Retry"
              className="h-8 shrink-0 border-red-300 bg-white text-xs text-red-700 hover:bg-red-50"
            />
          </CardContent>
        </Card>
      </div>
    )
  }

  if (!result.data) {
    redirect("/sign-in?next=/dashboard/profile")
  }

  return (
    <ProfileForm
      key={result.data.profile.updated_at}
      initialData={result.data}
    />
  )
}

function ProfileSkeleton() {
  return (
    <div className="mx-auto w-full max-w-4xl space-y-6">
      <div className="h-20 animate-pulse rounded-xl bg-slate-100" />
      <div className="h-28 animate-pulse rounded-xl bg-slate-100" />
      <div className="h-72 animate-pulse rounded-xl bg-slate-100" />
    </div>
  )
}

export default function ProfilePage() {
  return (
    <div className="flex-1">
      <Suspense fallback={<ProfileSkeleton />}>
        <ProfileContent />
      </Suspense>
    </div>
  )
}

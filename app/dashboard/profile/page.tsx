import { Suspense } from "react"
import type { Metadata } from "next"
import { redirect } from "next/navigation"
import { getProfileData } from "@/app/actions/profile"
import { ProfileForm } from "@/components/profile/profile-form"

export const metadata: Metadata = {
  title: "Profile — NextDesk",
}

async function ProfileContent() {
  const result = await getProfileData()

  if (!result.success || !result.data) {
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
      <div className="h-72 animate-pulse rounded-xl bg-slate-100" />
      <div className="h-44 animate-pulse rounded-xl bg-slate-100" />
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

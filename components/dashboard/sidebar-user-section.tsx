import { redirect } from "next/navigation"
import { createClient } from "@/lib/supabase/server"
import { SidebarUserMenu } from "@/components/dashboard/sidebar-user-menu"

function getInitials(name: string, email: string) {
  const source = name.trim() || email.split("@")[0] || "ND"
  const parts = source.split(/\s+/).filter(Boolean)
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase()
  }
  return source.slice(0, 2).toUpperCase()
}

export async function SidebarUserSection() {
  const supabase = await createClient()
  const { data: claimsData } = await supabase.auth.getClaims()
  const userId = claimsData?.claims?.sub as string | undefined

  if (!userId) {
    redirect("/sign-in?next=/dashboard")
  }

  const claimsEmail = (claimsData?.claims?.email as string | undefined) ?? ""

  const { data: profile } = await supabase
    .from("profiles")
    .select("full_name, email, avatar_url")
    .eq("id", userId)
    .maybeSingle()

  const displayEmail = profile?.email || claimsEmail
  const displayName =
    profile?.full_name?.trim() || displayEmail.split("@")[0] || "User"
  const initials = getInitials(displayName, displayEmail)

  return (
    <SidebarUserMenu
      user={{
        displayName,
        displayEmail,
        avatarUrl: profile?.avatar_url ?? null,
        initials,
      }}
    />
  )
}

export function SidebarUserSkeleton() {
  return (
    <div className="flex h-11 items-center gap-2.5 px-1.5 group-data-[collapsible=icon]:h-9 group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-0">
      <div className="size-9 shrink-0 animate-pulse rounded-lg bg-slate-200/80" />
      <div className="flex flex-1 flex-col gap-1.5 group-data-[collapsible=icon]:hidden">
        <div className="h-3 w-24 animate-pulse rounded bg-slate-200/80" />
        <div className="h-2.5 w-28 animate-pulse rounded bg-slate-200/80" />
      </div>
    </div>
  )
}

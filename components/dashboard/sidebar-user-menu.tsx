"use client"

import { useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { HugeiconsIcon } from "@hugeicons/react"
import {
  ArrowUpDownIcon,
  CreditCardIcon,
  Logout01Icon,
  Settings01Icon,
} from "@hugeicons/core-free-icons"
import { createClient } from "@/lib/supabase/client"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar"
import { Spinner } from "@/components/ui/spinner"

export type SidebarUser = {
  displayName: string
  displayEmail: string
  avatarUrl: string | null
  initials: string
}

export function SidebarUserMenu({ user }: { user: SidebarUser }) {
  const router = useRouter()
  const { isMobile, setOpenMobile } = useSidebar()
  const [signingOut, setSigningOut] = useState(false)

  async function handleSignOut() {
    setSigningOut(true)
    const supabase = createClient()
    await supabase.auth.signOut()
    router.replace("/sign-in")
    router.refresh()
  }

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <SidebarMenuButton
                size="lg"
                tooltip={user.displayName}
                className="h-11 cursor-pointer gap-2.5 rounded-lg px-1.5 text-slate-900 transition-colors group-data-[collapsible=icon]:size-9! group-data-[collapsible=icon]:p-0! hover:bg-slate-200/60 data-open:bg-slate-200/60"
              />
            }
          >
            <Avatar className="size-9 shrink-0 rounded-lg after:rounded-lg">
              {user.avatarUrl ? (
                <AvatarImage
                  src={user.avatarUrl}
                  alt={user.displayName}
                  className="rounded-lg"
                />
              ) : null}
              <AvatarFallback className="rounded-lg bg-[#168BFF] text-xs font-semibold text-white">
                {user.initials}
              </AvatarFallback>
            </Avatar>
            <div className="grid flex-1 text-left leading-tight group-data-[collapsible=icon]:hidden">
              <span className="truncate text-[13px] font-semibold text-slate-900">
                {user.displayName}
              </span>
              <span className="truncate text-[11px] text-slate-500">
                {user.displayEmail || "Signed in"}
              </span>
            </div>
            <HugeiconsIcon
              icon={ArrowUpDownIcon}
              size={15}
              strokeWidth={1.85}
              className="ml-auto shrink-0 text-slate-400 group-data-[collapsible=icon]:hidden"
            />
          </DropdownMenuTrigger>
          <DropdownMenuContent
            className="w-60 rounded-xl border border-slate-200 bg-white p-1.5 text-slate-900 shadow-lg"
            side={isMobile ? "bottom" : "right"}
            align="end"
            sideOffset={8}
          >
            <DropdownMenuGroup>
              <DropdownMenuLabel className="px-2 py-1.5 font-normal">
                <div className="flex items-center gap-2.5">
                  <Avatar className="size-8 rounded-lg after:rounded-lg">
                    {user.avatarUrl ? (
                      <AvatarImage
                        src={user.avatarUrl}
                        alt={user.displayName}
                        className="rounded-lg"
                      />
                    ) : null}
                    <AvatarFallback className="rounded-lg bg-[#168BFF] text-[11px] font-semibold text-white">
                      {user.initials}
                    </AvatarFallback>
                  </Avatar>
                  <div className="grid min-w-0 flex-1 text-left leading-tight">
                    <span className="truncate text-xs font-semibold text-slate-900">
                      {user.displayName}
                    </span>
                    <span className="truncate text-[11px] text-slate-500">
                      {user.displayEmail || "Authenticated user"}
                    </span>
                  </div>
                </div>
              </DropdownMenuLabel>
            </DropdownMenuGroup>
            <DropdownMenuSeparator className="bg-slate-200/80" />
            <DropdownMenuGroup>
              <DropdownMenuItem
                render={
                  <Link
                    href="/dashboard/billing"
                    onClick={() => isMobile && setOpenMobile(false)}
                  />
                }
                className="cursor-pointer rounded-lg px-2 py-1.5 text-[13px] text-slate-700 focus:bg-[#168BFF]/10 focus:text-[#168BFF]"
              >
                <HugeiconsIcon icon={CreditCardIcon} size={16} strokeWidth={1.85} />
                <span>Billing / Credits</span>
              </DropdownMenuItem>
              <DropdownMenuItem
                render={
                  <Link
                    href="/dashboard/settings"
                    onClick={() => isMobile && setOpenMobile(false)}
                  />
                }
                className="cursor-pointer rounded-lg px-2 py-1.5 text-[13px] text-slate-700 focus:bg-[#168BFF]/10 focus:text-[#168BFF]"
              >
                <HugeiconsIcon icon={Settings01Icon} size={16} strokeWidth={1.85} />
                <span>Profile Settings</span>
              </DropdownMenuItem>
            </DropdownMenuGroup>
            <DropdownMenuSeparator className="bg-slate-200/80" />
            <DropdownMenuItem
              onClick={handleSignOut}
              disabled={signingOut}
              variant="destructive"
              className="cursor-pointer rounded-lg px-2 py-1.5 text-[13px]"
            >
              {signingOut ? (
                <Spinner className="size-3.5" />
              ) : (
                <HugeiconsIcon icon={Logout01Icon} size={16} strokeWidth={1.85} />
              )}
              <span>{signingOut ? "Signing out..." : "Sign out"}</span>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  )
}

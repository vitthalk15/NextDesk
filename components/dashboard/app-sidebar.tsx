"use client"

import type { ReactNode } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { HugeiconsIcon } from "@hugeicons/react"
import {
  Briefcase01Icon,
  CheckListIcon,
  Coins01Icon,
  CreditCardIcon,
  File02Icon,
  Settings01Icon,
  SparklesIcon,
  User02Icon,
} from "@hugeicons/core-free-icons"
import { NextDeskLogoMark } from "@/components/dashboard/nextdesk-logo"
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  SidebarSeparator,
  useSidebar,
} from "@/components/ui/sidebar"

const primaryNavItems = [
  {
    title: "Jobs",
    href: "/dashboard/jobs",
    icon: Briefcase01Icon,
  },
  {
    title: "Resume",
    href: "/dashboard/resume",
    icon: File02Icon,
  },
  {
    title: "Profile",
    href: "/dashboard/profile",
    icon: User02Icon,
  },
  {
    title: "Application Status",
    href: "/dashboard/application-status",
    icon: CheckListIcon,
  },
] as const

const footerNavItems = [
  {
    title: "Billing / Credits",
    href: "/dashboard/billing",
    icon: CreditCardIcon,
  },
  {
    title: "Profile Settings",
    href: "/dashboard/settings",
    icon: Settings01Icon,
  },
] as const

const CREDITS_BALANCE = 250
const CREDITS_LIMIT = 500
const CREDITS_PERCENT = Math.round((CREDITS_BALANCE / CREDITS_LIMIT) * 100)

const navButtonClasses =
  "h-10 gap-3 rounded-lg px-2.5 text-[14px] font-medium text-slate-600 transition-all group-data-[collapsible=icon]:size-9! group-data-[collapsible=icon]:p-2! [&_svg]:size-5! hover:bg-slate-200/60 hover:text-slate-900 data-active:bg-[#168BFF] data-active:font-semibold data-active:text-white data-active:shadow-[0_2px_8px_-2px_rgba(22,139,255,0.45)] data-active:hover:bg-[#168BFF] data-active:hover:text-white"

export function AppSidebar({ userSlot }: { userSlot: ReactNode }) {
  const pathname = usePathname()
  const { isMobile, setOpenMobile } = useSidebar()

  function closeOnMobile() {
    if (isMobile) {
      setOpenMobile(false)
    }
  }

  function isRouteActive(href: string) {
    return pathname === href || pathname.startsWith(`${href}/`)
  }

  return (
    <Sidebar variant="inset" collapsible="icon">
      <SidebarHeader className="px-2 pt-2 pb-1">
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              size="lg"
              isActive={false}
              tooltip="NextDesk"
              render={<Link href="/dashboard" onClick={closeOnMobile} />}
              className="h-11 gap-2.5 rounded-lg px-1.5 group-data-[collapsible=icon]:size-9! group-data-[collapsible=icon]:p-0! hover:bg-slate-200/60 active:bg-slate-200/80"
            >
              <NextDeskLogoMark />
              <div className="grid flex-1 text-left leading-tight group-data-[collapsible=icon]:hidden">
                <span className="font-heading text-[1.35rem] leading-none tracking-tight text-slate-900">
                  NextDesk
                </span>
                <span className="mt-0.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-[#168BFF]">
                  Workspace
                </span>
              </div>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>

      <SidebarSeparator className="mx-2 my-1 bg-slate-200/80" />

      <SidebarContent className="py-1">
        <SidebarGroup className="px-2 py-0.5">
          <SidebarGroupLabel className="h-7 px-2.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-400">
            Menu
          </SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu className="gap-1">
              {primaryNavItems.map((item) => (
                <SidebarMenuItem key={item.href}>
                  <SidebarMenuButton
                    isActive={isRouteActive(item.href)}
                    tooltip={item.title}
                    render={<Link href={item.href} onClick={closeOnMobile} />}
                    className={navButtonClasses}
                  >
                    <HugeiconsIcon
                      icon={item.icon}
                      size={20}
                      strokeWidth={1.85}
                    />
                    <span>{item.title}</span>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>

      <SidebarFooter className="gap-1.5 p-2">
        {/* Expanded Credits Display Section */}
        <div className="rounded-xl border border-slate-200/90 bg-white p-2.5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] group-data-[collapsible=icon]:hidden">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
              <HugeiconsIcon
                icon={SparklesIcon}
                size={15}
                strokeWidth={2}
                className="text-[#168BFF]"
              />
              <span>Credits</span>
            </div>
            <span className="font-mono text-[11px] font-semibold tabular-nums text-slate-700">
              {CREDITS_BALANCE} / {CREDITS_LIMIT}
            </span>
          </div>

          <div
            className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-100"
            role="progressbar"
            aria-valuenow={CREDITS_BALANCE}
            aria-valuemin={0}
            aria-valuemax={CREDITS_LIMIT}
            aria-label="Available credits"
          >
            <div
              className="h-full rounded-full bg-[#168BFF] transition-[width] duration-300"
              style={{ width: `${CREDITS_PERCENT}%` }}
            />
          </div>

          <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-500">
            <span>{CREDITS_PERCENT}% remaining</span>
            <Link
              href="/dashboard/billing"
              onClick={closeOnMobile}
              className="font-semibold text-[#168BFF] underline-offset-2 transition hover:underline"
            >
              Top up
            </Link>
          </div>
        </div>

        {/* Collapsed Icon-Only Credits Shortcut */}
        <SidebarMenu className="hidden group-data-[collapsible=icon]:flex">
          <SidebarMenuItem>
            <SidebarMenuButton
              tooltip={`Credits: ${CREDITS_BALANCE} / ${CREDITS_LIMIT} remaining`}
              render={<Link href="/dashboard/billing" onClick={closeOnMobile} />}
              className="rounded-lg text-[#168BFF] group-data-[collapsible=icon]:size-9! group-data-[collapsible=icon]:p-2! [&_svg]:size-5! hover:bg-[#168BFF]/10 hover:text-[#168BFF]"
            >
              <HugeiconsIcon icon={Coins01Icon} size={20} strokeWidth={1.85} />
              <span className="sr-only">
                Credits: {CREDITS_BALANCE} of {CREDITS_LIMIT}
              </span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>

        {/* Billing / Credits & Profile Settings */}
        <SidebarMenu className="gap-1">
          {footerNavItems.map((item) => (
            <SidebarMenuItem key={item.href}>
              <SidebarMenuButton
                isActive={isRouteActive(item.href)}
                tooltip={item.title}
                render={<Link href={item.href} onClick={closeOnMobile} />}
                className={navButtonClasses}
              >
                <HugeiconsIcon
                  icon={item.icon}
                  size={20}
                  strokeWidth={1.85}
                />
                <span>{item.title}</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
          ))}
        </SidebarMenu>

        <SidebarSeparator className="mx-0 my-0.5 bg-slate-200/80" />

        {userSlot}
      </SidebarFooter>

      <SidebarRail />
    </Sidebar>
  )
}

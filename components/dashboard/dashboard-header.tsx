"use client"

import { usePathname } from "next/navigation"
import { SidebarTrigger } from "@/components/ui/sidebar"

const PAGE_TITLES: Record<string, string> = {
  "/dashboard": "Dashboard",
  "/dashboard/jobs": "Jobs",
  "/dashboard/resume": "Resume",
  "/dashboard/profile": "Profile",
  "/dashboard/application-status": "Application Status",
  "/dashboard/billing": "Billing / Credits",
  "/dashboard/settings": "Profile Settings",
}

function getPageTitle(pathname: string) {
  if (PAGE_TITLES[pathname]) {
    return PAGE_TITLES[pathname]
  }
  const match = Object.keys(PAGE_TITLES).find(
    (route) => route !== "/dashboard" && pathname.startsWith(`${route}/`)
  )
  return match ? PAGE_TITLES[match] : "Dashboard"
}

export function DashboardHeader() {
  const pathname = usePathname()
  const title = getPageTitle(pathname)

  return (
    <header className="flex h-13 shrink-0 items-center justify-between border-b border-slate-200/80 px-4 sm:px-6">
      <div className="flex items-center gap-3">
        <SidebarTrigger
          aria-label="Toggle sidebar"
          className="size-8 rounded-lg text-slate-500 transition-colors hover:bg-[#168BFF]/10 hover:text-[#168BFF]"
        />
        <span
          aria-hidden="true"
          className="h-4 w-px bg-slate-200"
        />
        <h1 className="text-sm font-semibold tracking-tight text-slate-900">
          {title}
        </h1>
      </div>

      <div className="hidden items-center gap-1.5 text-[11px] text-slate-400 sm:flex">
        <span>Toggle sidebar</span>
        <kbd className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[10px] text-slate-500">
          Ctrl+B
        </kbd>
      </div>
    </header>
  )
}

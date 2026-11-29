import { Suspense } from "react"
import type { CSSProperties } from "react"
import { AppSidebar } from "@/components/dashboard/app-sidebar"
import { DashboardHeader } from "@/components/dashboard/dashboard-header"
import {
  SidebarUserSection,
  SidebarUserSkeleton,
} from "@/components/dashboard/sidebar-user-section"
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar"
import { TooltipProvider } from "@/components/ui/tooltip"

const dashboardSidebarTheme = {
  "--sidebar-width": "14.5rem",
  "--sidebar-width-icon": "3.25rem",
  "--sidebar": "#f5f7fa",
  "--sidebar-foreground": "#0f172a",
  "--sidebar-primary": "#168BFF",
  "--sidebar-primary-foreground": "#ffffff",
  "--sidebar-accent": "rgba(22, 139, 255, 0.08)",
  "--sidebar-accent-foreground": "#168BFF",
  "--sidebar-border": "rgba(15, 23, 42, 0.08)",
  "--sidebar-ring": "#168BFF",
} as CSSProperties

export default function DashboardLayout({
  children,
}: LayoutProps<"/dashboard">) {
  return (
    <TooltipProvider delay={100}>
      <SidebarProvider style={dashboardSidebarTheme}>
        <AppSidebar
          userSlot={
            <Suspense fallback={<SidebarUserSkeleton />}>
              <SidebarUserSection />
            </Suspense>
          }
        />
        <SidebarInset className="bg-white text-slate-900 md:peer-data-[variant=inset]:ring-1 md:peer-data-[variant=inset]:ring-slate-200/90 md:peer-data-[variant=inset]:shadow-[0_12px_32px_-20px_rgba(15,23,42,0.14)]">
          <DashboardHeader />
          <div className="flex flex-1 flex-col p-4 sm:p-6">{children}</div>
        </SidebarInset>
      </SidebarProvider>
    </TooltipProvider>
  )
}

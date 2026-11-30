import { Suspense, type CSSProperties, type ReactNode } from "react"
import { redirect } from "next/navigation"
import { AppSidebar } from "@/components/dashboard/app-sidebar"
import { DashboardHeader } from "@/components/dashboard/dashboard-header"
import {
  SidebarUserSection,
  SidebarUserSkeleton,
} from "@/components/dashboard/sidebar-user-section"
import { OnboardingProvider } from "@/components/onboarding/onboarding-provider"
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar"
import { TooltipProvider } from "@/components/ui/tooltip"
import { createClient } from "@/lib/supabase/server"
import { getResumeOnboardingStatus } from "@/lib/supabase/queries/resume"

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

async function DashboardOnboardingGate({
  children,
}: {
  children: ReactNode
}) {
  const supabase = await createClient()
  const { data: claimsData } = await supabase.auth.getClaims()
  const userId = claimsData?.claims?.sub as string | undefined

  if (!userId) {
    redirect("/sign-in?next=/dashboard")
  }

  const email = (claimsData?.claims?.email as string | undefined) ?? ""
  const meta = (claimsData?.claims?.user_metadata ?? {}) as Record<
    string,
    unknown
  >
  const userName =
    typeof meta.full_name === "string"
      ? meta.full_name
      : typeof meta.name === "string"
        ? meta.name
        : undefined

  const status = await getResumeOnboardingStatus(supabase, userId)

  if (status.status === "error") {
    return (
      <OnboardingProvider
        needsOnboarding={true}
        userEmail={email}
        userName={userName}
        statusError={status.error}
      >
        {children}
      </OnboardingProvider>
    )
  }

  return (
    <OnboardingProvider
      needsOnboarding={status.needsOnboarding}
      userEmail={email}
      userName={userName}
      initialActivePendingResume={
        status.status === "required" ? status.activePendingResume : null
      }
      initialFailedResume={
        status.status === "required" ? status.failedResume : null
      }
    >
      {children}
    </OnboardingProvider>
  )
}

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
          <div className="flex flex-1 flex-col p-4 sm:p-6">
            <Suspense
              fallback={
                <div className="mx-auto w-full max-w-4xl space-y-6">
                  <div className="h-24 animate-pulse rounded-xl bg-slate-100" />
                </div>
              }
            >
              <DashboardOnboardingGate>{children}</DashboardOnboardingGate>
            </Suspense>
          </div>
        </SidebarInset>
      </SidebarProvider>
    </TooltipProvider>
  )
}

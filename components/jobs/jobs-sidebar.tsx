"use client"

import { formatDistanceToNow } from "date-fns"
import {
  Activity,
  Bookmark,
  FileText,
  Send,
  Sparkles,
  UserCheck,
} from "lucide-react"
import {
  buildProfileCompletenessInput,
  ProfileCompletenessCard,
} from "@/components/profile/profile-completeness-card"
import { Card, CardContent } from "@/components/ui/card"
import type { RecentActivityItem } from "@/lib/jobs/types"
import type { FullProfileData } from "@/lib/profile/types"

interface JobsSidebarProps {
  profileData: FullProfileData
  recentActivity: RecentActivityItem[]
}

function ActivityIcon({ type }: { type: RecentActivityItem["type"] }) {
  switch (type) {
    case "saved":
      return <Bookmark className="size-3.5 text-[#168BFF]" />
    case "applied":
      return <Send className="size-3.5 text-emerald-600" />
    case "fetched":
      return <Sparkles className="size-3.5 text-indigo-600" />
    case "resume":
      return <FileText className="size-3.5 text-sky-600" />
    case "profile":
    default:
      return <UserCheck className="size-3.5 text-slate-600" />
  }
}

export function JobsSidebar({
  profileData,
  recentActivity,
}: JobsSidebarProps) {
  const completenessInput = buildProfileCompletenessInput(profileData)

  return (
    <aside
      aria-label="Profile and recent activity"
      className="space-y-4 lg:sticky lg:top-6"
    >
      <ProfileCompletenessCard data={completenessInput} variant="sidebar" />

      {/* Recent Activity Card */}
      <Card className="gap-0 overflow-hidden rounded-xl border-slate-200/90 bg-white py-0 shadow-none">
        <div className="flex items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/70 px-4 py-3">
          <div className="flex items-center gap-2">
            <span className="flex size-6 items-center justify-center rounded-md bg-[#168BFF]/10 text-[#168BFF]">
              <Activity className="size-3.5" />
            </span>
            <h3 className="text-xs font-semibold tracking-tight text-slate-900">
              Recent Activity
            </h3>
          </div>
          {recentActivity.length > 0 && (
            <span className="font-mono text-[10px] font-medium text-slate-400 tabular-nums">
              {recentActivity.length} updates
            </span>
          )}
        </div>

        <CardContent className="p-4">
          {recentActivity.length === 0 ? (
            <p className="py-2 text-xs text-slate-500">
              Save or apply to jobs to track your recent activity here.
            </p>
          ) : (
            <ul className="space-y-3">
              {recentActivity.map((item) => (
                <li key={item.id} className="flex items-start gap-2.5">
                  <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg border border-slate-200/80 bg-slate-50">
                    <ActivityIcon type={item.type} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-medium text-slate-800">
                      {item.title}
                    </p>
                    <p className="truncate text-[11px] text-slate-500">
                      {item.subtitle}
                    </p>
                    <p className="mt-0.5 text-[10px] text-slate-400">
                      {!Number.isNaN(Date.parse(item.timestamp))
                        ? formatDistanceToNow(new Date(item.timestamp), {
                            addSuffix: true,
                          })
                        : "Recently"}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </aside>
  )
}

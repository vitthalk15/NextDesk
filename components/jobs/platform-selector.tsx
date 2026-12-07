"use client"

import Image from "next/image"
import { Check, Globe } from "lucide-react"
import { PLATFORM_LIST } from "@/lib/jobs/platforms"
import type { JobPlatform } from "@/lib/jobs/types"
import { cn } from "@/lib/utils"

interface PlatformSelectorProps {
  selectedPlatforms: JobPlatform[]
  queries: Record<string, string>
  disabled?: boolean
  onTogglePlatform: (platform: JobPlatform) => void
  onSelectAll: () => void
}

export function PlatformSelector({
  selectedPlatforms,
  queries,
  disabled = false,
  onTogglePlatform,
  onSelectAll,
}: PlatformSelectorProps) {
  const allSelected = selectedPlatforms.length === PLATFORM_LIST.length

  return (
    <section aria-label="Job platforms" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">
            Job Platforms
          </h3>
          <p className="text-xs text-slate-500">
            Select ATS boards and startup networks to search from your profile
          </p>
        </div>
        {!allSelected && (
          <button
            type="button"
            disabled={disabled}
            onClick={onSelectAll}
            className="text-xs font-medium text-[#168BFF] hover:underline disabled:opacity-50"
          >
            Select all 4
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {PLATFORM_LIST.map((platform) => {
          const isSelected = selectedPlatforms.includes(platform.id)
          const queryPreview = queries[platform.id] ?? platform.sitePrefix

          return (
            <button
              key={platform.id}
              type="button"
              disabled={disabled}
              aria-pressed={isSelected}
              onClick={() => onTogglePlatform(platform.id)}
              className={cn(
                "group relative flex flex-col items-start gap-2.5 rounded-xl border p-3.5 text-left transition-all outline-none focus-visible:ring-2 focus-visible:ring-[#168BFF]/40 disabled:pointer-events-none disabled:opacity-60",
                isSelected
                  ? "border-[#168BFF] bg-[#168BFF]/[0.04] ring-1 ring-[#168BFF]/20"
                  : "border-slate-200/90 bg-white hover:border-slate-300 hover:bg-slate-50/70"
              )}
            >
              <div className="flex w-full items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-200/90 bg-white p-1.5 shadow-2xs">
                    <Image
                      src={platform.logoSrc}
                      alt={`${platform.name} logo`}
                      width={24}
                      height={24}
                      className="size-full object-contain"
                    />
                  </span>
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold text-slate-900">
                      {platform.name}
                    </div>
                    <div className="truncate text-[11px] text-slate-500">
                      {platform.domain}
                    </div>
                  </div>
                </div>

                <span
                  aria-hidden="true"
                  className={cn(
                    "flex size-5 shrink-0 items-center justify-center rounded-full border transition-colors",
                    isSelected
                      ? "border-[#168BFF] bg-[#168BFF] text-white"
                      : "border-slate-300 bg-white text-transparent group-hover:border-slate-400"
                  )}
                >
                  <Check className="size-3 stroke-[2.5]" />
                </span>
              </div>

              <p className="line-clamp-1 text-[11px] text-slate-500">
                {platform.tagline}
              </p>

              <div className="flex w-full items-center gap-1.5 rounded-md bg-slate-100/80 px-2 py-1 text-[10px] text-slate-500">
                <Globe className="size-3 shrink-0 text-slate-400" />
                <span className="truncate font-mono">{queryPreview}</span>
              </div>
            </button>
          )
        })}
      </div>
    </section>
  )
}

"use client"

import { useEffect, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { HugeiconsIcon } from "@hugeicons/react"
import {
  Alert02Icon,
  CheckmarkCircle02Icon,
  CloudUploadIcon,
  File02Icon,
  RefreshIcon,
  SparklesIcon,
} from "@hugeicons/core-free-icons"
import {
  getResumeParseStatus,
  retryParseResume,
  uploadAndParseResume,
  type UploadResumeSuccessData,
} from "@/app/actions/resume"
import { Button } from "@/components/ui/button"
import { Progress } from "@/components/ui/progress"
import { Spinner } from "@/components/ui/spinner"
import { toast } from "@/components/ui/toast"
import { cn } from "@/lib/utils"

export type UploadUxState =
  | "idle"
  | "uploading"
  | "parsing"
  | "success"
  | "error"

interface FailedResumeState {
  id: string
  fileName: string
  error: string | null
}

interface ActivePendingResumeState {
  id: string
  fileName: string
  leaseExpiresAt: string
}

interface ActiveParseTracking {
  id: string
  fileName: string
  leaseExpiresAt?: string
}

interface ResumeUploadZoneProps {
  onSuccess?: (data: UploadResumeSuccessData) => void
  initialFailedResume?: FailedResumeState | null
  initialActivePendingResume?: ActivePendingResumeState | null
  compact?: boolean
  className?: string
}

const MAX_SIZE_BYTES = 5 * 1024 * 1024 // 5 MB
const ALLOWED_EXTENSIONS = [".pdf", ".docx"]
const POLL_INTERVAL_MS = 3000
const MAX_CONSECUTIVE_POLL_ERRORS = 3

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

function validateClientFile(file: File): string | null {
  const lower = file.name.toLowerCase().trim()
  const isAllowed = ALLOWED_EXTENSIONS.some((ext) => lower.endsWith(ext))
  if (!isAllowed) {
    return "Unsupported file format. Please upload a PDF (.pdf) or Word (.docx) resume."
  }
  if (file.size <= 0) {
    return "The selected file is empty."
  }
  if (file.size > MAX_SIZE_BYTES) {
    return "File exceeds the 5 MB limit. Please upload a smaller resume."
  }
  return null
}

export function ResumeUploadZone({
  onSuccess,
  initialFailedResume = null,
  initialActivePendingResume = null,
  compact = false,
  className,
}: ResumeUploadZoneProps) {
  const router = useRouter()
  const inputRef = useRef<HTMLInputElement | null>(null)
  const inFlightRef = useRef(false)
  const onSuccessRef = useRef(onSuccess)

  useEffect(() => {
    onSuccessRef.current = onSuccess
  }, [onSuccess])

  const [isDragging, setIsDragging] = useState(false)
  const [uxState, setUxState] = useState<UploadUxState>(() => {
    if (initialActivePendingResume) return "parsing"
    if (initialFailedResume) return "error"
    return "idle"
  })
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [progress, setProgress] = useState(() =>
    initialActivePendingResume ? 65 : 0
  )
  const [errorMessage, setErrorMessage] = useState<string | null>(
    initialActivePendingResume ? null : (initialFailedResume?.error ?? null)
  )
  const [retryResumeId, setRetryResumeId] = useState<string | null>(
    initialFailedResume?.id ?? null
  )
  const [canRetry, setCanRetry] = useState<boolean>(() =>
    Boolean(initialFailedResume?.id)
  )
  const [retryFileName, setRetryFileName] = useState<string | null>(
    initialActivePendingResume?.fileName ??
      initialFailedResume?.fileName ??
      null
  )
  const [prevInitialActiveId, setPrevInitialActiveId] = useState<string | null>(
    initialActivePendingResume?.id ?? null
  )
  const [activeParse, setActiveParse] = useState<ActiveParseTracking | null>(
    () =>
      initialActivePendingResume
        ? {
            id: initialActivePendingResume.id,
            fileName: initialActivePendingResume.fileName,
            leaseExpiresAt: initialActivePendingResume.leaseExpiresAt,
          }
        : null
  )
  const [successData, setSuccessData] =
    useState<UploadResumeSuccessData | null>(null)

  if (
    initialActivePendingResume &&
    initialActivePendingResume.id !== prevInitialActiveId
  ) {
    setPrevInitialActiveId(initialActivePendingResume.id)
    setActiveParse({
      id: initialActivePendingResume.id,
      fileName: initialActivePendingResume.fileName,
      leaseExpiresAt: initialActivePendingResume.leaseExpiresAt,
    })
    setUxState("parsing")
    setErrorMessage(null)
    setCanRetry(false)
  }

  // Poll active parse status cleanly regardless of whether initialActivePendingResume was passed
  useEffect(() => {
    if (!activeParse?.id) return

    let cancelled = false
    let tickInFlight = false
    let consecutiveErrors = 0
    const trackedId = activeParse.id
    const trackedFileName = activeParse.fileName

    async function pollOnce() {
      if (cancelled || tickInFlight) return
      tickInFlight = true

      try {
        const res = await getResumeParseStatus(trackedId)
        if (cancelled) return

        if (!res.success || !res.data) {
          consecutiveErrors += 1
          if (res.notFound) {
            setActiveParse(null)
            setUxState("error")
            setRetryResumeId(null)
            setCanRetry(false)
            setErrorMessage(
              "The active resume upload could not be found. Please upload your resume again."
            )
            router.refresh()
            return
          }

          if (consecutiveErrors >= MAX_CONSECUTIVE_POLL_ERRORS) {
            setActiveParse(null)
            setUxState("error")
            setRetryResumeId(null)
            setCanRetry(false)
            setErrorMessage(
              res.error ??
                "Unable to verify resume parsing status. Please refresh and try again."
            )
          }
          return
        }

        consecutiveErrors = 0
        const status = res.data

        if (status.parseStatus === "parsed") {
          const summary: UploadResumeSuccessData = status.parsedSummary ?? {
            resumeId: status.resumeId,
            fileName: status.fileName,
            skillsCount: 0,
            workExperiencesCount: 0,
            educationsCount: 0,
            projectsCount: 0,
            certificationsCount: 0,
          }
          setActiveParse(null)
          setProgress(100)
          setUxState("success")
          setSuccessData(summary)
          setErrorMessage(null)
          setRetryResumeId(null)
          setCanRetry(false)
          toast.add({
            type: "success",
            title: "Resume parsed successfully",
            description: `${summary.fileName} saved and profile populated.`,
          })
          onSuccessRef.current?.(summary)
          router.refresh()
          return
        }

        if (status.parseStatus === "failed" || !status.leaseActive) {
          const message =
            status.parseError ??
            "The previous resume parsing attempt expired or failed. Please retry."
          setActiveParse(null)
          setUxState("error")
          setRetryResumeId(status.resumeId)
          setRetryFileName(status.fileName || trackedFileName)
          setCanRetry(true)
          setErrorMessage(message)
          toast.add({
            type: "error",
            title: "Resume processing failed",
            description: message,
          })
          router.refresh()
        }
      } catch {
        if (cancelled) return
        consecutiveErrors += 1
        if (consecutiveErrors >= MAX_CONSECUTIVE_POLL_ERRORS) {
          setActiveParse(null)
          setUxState("error")
          setRetryResumeId(null)
          setCanRetry(false)
          setErrorMessage(
            "Lost connection while checking resume parsing progress. Please refresh to check status."
          )
        }
      } finally {
        tickInFlight = false
      }
    }

    const interval = window.setInterval(() => {
      void pollOnce()
    }, POLL_INTERVAL_MS)

    return () => {
      cancelled = true
      window.clearInterval(interval)
    }
  }, [activeParse?.id, activeParse?.fileName, router])

  useEffect(() => {
    if (uxState !== "uploading" && uxState !== "parsing") return
    const target = uxState === "uploading" ? 45 : 88
    const timer = window.setInterval(() => {
      setProgress((prev) => {
        if (prev >= target) return prev
        return Math.min(target, prev + (uxState === "uploading" ? 7 : 3))
      })
    }, 180)
    return () => window.clearInterval(timer)
  }, [uxState])

  function applyFailureState(
    result: { error: string; data?: { resumeId?: string; fileName?: string; retryable: boolean; inProgress?: boolean; leaseExpiresAt?: string } },
    fallbackFileName: string | null,
    toastTitle: string
  ) {
    if (result.data?.inProgress && result.data.resumeId) {
      const trackedName = result.data.fileName ?? fallbackFileName ?? "Resume"
      setUxState("parsing")
      setProgress(65)
      setRetryFileName(trackedName)
      setRetryResumeId(null)
      setCanRetry(false)
      setErrorMessage(null)
      setActiveParse({
        id: result.data.resumeId,
        fileName: trackedName,
        leaseExpiresAt: result.data.leaseExpiresAt,
      })
      return
    }

    setActiveParse(null)
    setUxState("error")
    setErrorMessage(result.error)

    if (result.data?.retryable && result.data.resumeId) {
      setRetryResumeId(result.data.resumeId)
      setRetryFileName(result.data.fileName ?? fallbackFileName)
      setCanRetry(true)
    } else {
      setRetryResumeId(null)
      if (fallbackFileName && result.data?.fileName) {
        setRetryFileName(result.data.fileName)
      }
      setCanRetry(Boolean(result.data?.retryable))
    }

    toast.add({
      type: "error",
      title: toastTitle,
      description: result.error,
    })
  }

  async function handleFileUpload(file: File) {
    if (inFlightRef.current || uxState === "uploading" || uxState === "parsing") {
      return
    }

    const validationError = validateClientFile(file)
    if (validationError) {
      // Preserve existing retry state when replacement validation fails
      setErrorMessage(validationError)
      setUxState("error")
      toast.add({
        type: "error",
        title: "Invalid resume file",
        description: validationError,
      })
      return
    }

    inFlightRef.current = true
    setActiveParse(null)
    setSelectedFile(file)
    setErrorMessage(null)
    setRetryResumeId(null)
    setCanRetry(false)
    setRetryFileName(file.name)
    setProgress(15)
    setUxState("uploading")

    const parsingTimer = window.setTimeout(() => {
      setUxState((current) => (current === "uploading" ? "parsing" : current))
    }, 900)

    try {
      const formData = new FormData()
      formData.append("file", file)

      const result = await uploadAndParseResume(formData)

      if (!result.success) {
        applyFailureState(result, file.name, "Resume processing failed")
        return
      }

      setActiveParse(null)
      setProgress(100)
      setUxState("success")
      setSuccessData(result.data)
      setRetryResumeId(null)
      setCanRetry(false)
      toast.add({
        type: "success",
        title: "Resume parsed successfully",
        description: `${result.data.fileName} saved and profile populated.`,
      })
      onSuccess?.(result.data)
    } catch {
      setActiveParse(null)
      setUxState("error")
      setCanRetry(true)
      setErrorMessage(
        "A network error occurred while uploading your resume. Please try again."
      )
      toast.add({
        type: "error",
        title: "Upload failed",
        description: "Network error while uploading your resume.",
      })
    } finally {
      window.clearTimeout(parsingTimer)
      inFlightRef.current = false
    }
  }

  async function handleRetry() {
    if (inFlightRef.current || uxState === "uploading" || uxState === "parsing") {
      return
    }

    if (!retryResumeId) {
      if (selectedFile && canRetry) {
        await handleFileUpload(selectedFile)
      } else {
        setUxState("idle")
        setErrorMessage(null)
        setCanRetry(false)
      }
      return
    }

    inFlightRef.current = true
    setErrorMessage(null)
    setProgress(52)
    setUxState("parsing")

    try {
      const result = await retryParseResume(retryResumeId)
      if (!result.success) {
        applyFailureState(result, retryFileName, "Retry failed")
        return
      }

      setActiveParse(null)
      setProgress(100)
      setUxState("success")
      setSuccessData(result.data)
      setRetryResumeId(null)
      setCanRetry(false)
      toast.add({
        type: "success",
        title: "Resume parsed successfully",
        description: `${result.data.fileName} parsed and profile updated.`,
      })
      onSuccess?.(result.data)
    } catch {
      setActiveParse(null)
      setUxState("error")
      setCanRetry(true)
      setErrorMessage("Network error while retrying. Please try again.")
    } finally {
      inFlightRef.current = false
    }
  }

  function handleFileChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ""
    if (file) {
      void handleFileUpload(file)
    }
  }

  function handleDrop(event: React.DragEvent<HTMLDivElement>) {
    event.preventDefault()
    event.stopPropagation()
    setIsDragging(false)
    if (inFlightRef.current || uxState === "uploading" || uxState === "parsing") {
      return
    }
    const file = event.dataTransfer.files?.[0]
    if (file) {
      void handleFileUpload(file)
    }
  }

  const isBusy = uxState === "uploading" || uxState === "parsing"
  const showRetryButton =
    canRetry && (Boolean(retryResumeId) || Boolean(selectedFile))

  return (
    <div className={cn("w-full space-y-3", className)}>
      <input
        ref={inputRef}
        type="file"
        accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        onChange={handleFileChange}
        disabled={isBusy}
        className="sr-only"
        aria-label="Upload PDF or DOCX resume file"
      />

      <div
        role="button"
        tabIndex={isBusy ? -1 : 0}
        aria-disabled={isBusy}
        onClick={() => !isBusy && inputRef.current?.click()}
        onKeyDown={(e) => {
          if (!isBusy && (e.key === "Enter" || e.key === " ")) {
            e.preventDefault()
            inputRef.current?.click()
          }
        }}
        onDragOver={(e) => {
          e.preventDefault()
          e.stopPropagation()
          if (!isBusy) setIsDragging(true)
        }}
        onDragLeave={(e) => {
          e.preventDefault()
          e.stopPropagation()
          setIsDragging(false)
        }}
        onDrop={handleDrop}
        className={cn(
          "group relative flex w-full cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed transition-all outline-none focus-visible:border-[#168BFF] focus-visible:ring-3 focus-visible:ring-[#168BFF]/20",
          compact ? "px-4 py-6" : "px-6 py-8",
          isDragging
            ? "border-[#168BFF] bg-[#168BFF]/6"
            : "border-slate-200 bg-slate-50/70 hover:border-[#168BFF]/60 hover:bg-[#168BFF]/[0.03]",
          isBusy && "pointer-events-none cursor-default opacity-95"
        )}
      >
        {isBusy ? (
          <div className="flex w-full max-w-sm flex-col items-center gap-3.5 text-center">
            <div className="flex items-center gap-2.5 rounded-lg border border-slate-200 bg-white px-3 py-2 shadow-2xs">
              <HugeiconsIcon
                icon={File02Icon}
                size={18}
                className="shrink-0 text-[#168BFF]"
              />
              <div className="min-w-0 text-left">
                <p className="max-w-[220px] truncate text-xs font-semibold text-slate-900">
                  {activeParse?.fileName ??
                    selectedFile?.name ??
                    retryFileName ??
                    "Resume"}
                </p>
                {selectedFile ? (
                  <p className="text-[11px] text-slate-500">
                    {formatFileSize(selectedFile.size)}
                  </p>
                ) : null}
              </div>
            </div>

            <div className="w-full space-y-2">
              <div className="flex items-center justify-center gap-2 text-xs font-medium text-slate-800">
                <Spinner className="size-3.5 text-[#168BFF]" />
                <span>
                  {uxState === "uploading"
                    ? "Uploading resume to secure storage..."
                    : "Parsing resume details with Gemini AI..."}
                </span>
              </div>
              <Progress value={progress} className="h-1.5" />
            </div>
          </div>
        ) : uxState === "success" && successData ? (
          <div className="flex flex-col items-center gap-2 text-center">
            <div className="flex size-10 items-center justify-center rounded-full bg-emerald-50 text-emerald-600 ring-1 ring-emerald-200">
              <HugeiconsIcon icon={CheckmarkCircle02Icon} size={20} />
            </div>
            <p className="text-sm font-semibold text-slate-900">
              {successData.fileName} processed
            </p>
            <p className="text-xs text-slate-500">
              Extracted {successData.workExperiencesCount} work roles,{" "}
              {successData.skillsCount} skills, and{" "}
              {successData.educationsCount} education entries.
            </p>
          </div>
        ) : (
          <>
            <div className="mb-3 flex size-11 items-center justify-center rounded-xl bg-[#168BFF]/10 text-[#168BFF] ring-1 ring-[#168BFF]/15 transition-transform group-hover:scale-105">
              <HugeiconsIcon
                icon={CloudUploadIcon}
                size={22}
                strokeWidth={1.85}
              />
            </div>

            <p className="text-center text-sm font-semibold text-slate-900">
              {isDragging
                ? "Drop your resume here"
                : "Drag and drop your resume, or click to browse"}
            </p>
            <p className="mt-1 text-center text-xs text-slate-500">
              Supports PDF (.pdf) and Word (.docx) up to 5 MB
            </p>

            <div className="mt-4">
              <Button
                type="button"
                size="sm"
                className="h-8 rounded-lg bg-[#168BFF] px-3.5 text-xs font-medium text-white hover:bg-[#0f7ae5]"
                onClick={(e) => {
                  e.stopPropagation()
                  inputRef.current?.click()
                }}
              >
                <HugeiconsIcon icon={SparklesIcon} size={14} strokeWidth={2} />
                {retryResumeId || uxState === "error"
                  ? "Upload Different File"
                  : "Select Resume"}
              </Button>
            </div>
          </>
        )}
      </div>

      {uxState === "error" && errorMessage ? (
        <div
          role="alert"
          className="flex flex-col gap-3 rounded-xl border border-red-200 bg-red-50/90 p-3.5 text-xs text-red-800 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex items-start gap-2.5">
            <HugeiconsIcon
              icon={Alert02Icon}
              size={16}
              className="mt-0.5 shrink-0 text-red-600"
            />
            <div className="space-y-0.5">
              {retryFileName && retryResumeId ? (
                <p className="font-semibold text-red-900">
                  {retryFileName} was uploaded, but parsing failed
                </p>
              ) : null}
              <p className="leading-relaxed text-red-700">{errorMessage}</p>
            </div>
          </div>

          {showRetryButton ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => void handleRetry()}
              className="h-8 shrink-0 rounded-lg border-red-300 bg-white px-3 text-xs font-medium text-red-700 hover:bg-red-50"
            >
              <HugeiconsIcon icon={RefreshIcon} size={13} />
              {retryResumeId ? "Retry Parsing" : "Retry"}
            </Button>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}

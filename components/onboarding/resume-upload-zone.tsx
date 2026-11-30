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

interface ResumeUploadZoneProps {
  onSuccess?: (data: UploadResumeSuccessData) => void
  initialFailedResume?: FailedResumeState | null
  initialActivePendingResume?: ActivePendingResumeState | null
  compact?: boolean
  className?: string
}

const MAX_SIZE_BYTES = 5 * 1024 * 1024 // 5 MB
const ALLOWED_EXTENSIONS = [".pdf", ".docx"]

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
  const [retryFileName, setRetryFileName] = useState<string | null>(
    initialActivePendingResume?.fileName ??
      initialFailedResume?.fileName ??
      null
  )
  const [successData, setSuccessData] =
    useState<UploadResumeSuccessData | null>(null)

  // Poll cleanly while another tab/request owns an active pending parse lease
  useEffect(() => {
    if (!initialActivePendingResume) return
    const interval = window.setInterval(() => {
      router.refresh()
    }, 3000)
    return () => window.clearInterval(interval)
  }, [initialActivePendingResume, router])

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

  async function handleFileUpload(file: File) {
    const validationError = validateClientFile(file)
    if (validationError) {
      // Preserve existing retryResumeId & retryFileName when replacement validation fails
      setErrorMessage(validationError)
      setUxState("error")
      toast.add({
        type: "error",
        title: "Invalid resume file",
        description: validationError,
      })
      return
    }

    // Valid replacement accepted: clear previous retry target
    setSelectedFile(file)
    setErrorMessage(null)
    setRetryResumeId(null)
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
        if (result.data?.inProgress) {
          setUxState("parsing")
          setRetryFileName(result.data.fileName ?? file.name)
          setErrorMessage(null)
          router.refresh()
          return
        }

        setUxState("error")
        setErrorMessage(result.error)
        if (result.data?.retryable && result.data.resumeId) {
          setRetryResumeId(result.data.resumeId)
          setRetryFileName(result.data.fileName ?? file.name)
        }
        toast.add({
          type: "error",
          title: "Resume processing failed",
          description: result.error,
        })
        return
      }

      setProgress(100)
      setUxState("success")
      setSuccessData(result.data)
      toast.add({
        type: "success",
        title: "Resume parsed successfully",
        description: `${result.data.fileName} saved and profile populated.`,
      })
      onSuccess?.(result.data)
    } catch {
      setUxState("error")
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
    }
  }

  async function handleRetry() {
    if (!retryResumeId) {
      if (selectedFile) {
        await handleFileUpload(selectedFile)
      } else {
        setUxState("idle")
        setErrorMessage(null)
      }
      return
    }

    setErrorMessage(null)
    setProgress(52)
    setUxState("parsing")

    try {
      const result = await retryParseResume(retryResumeId)
      if (!result.success) {
        if (result.data?.inProgress) {
          setUxState("parsing")
          router.refresh()
          return
        }
        setUxState("error")
        setErrorMessage(result.error)
        toast.add({
          type: "error",
          title: "Retry failed",
          description: result.error,
        })
        return
      }

      setProgress(100)
      setUxState("success")
      setSuccessData(result.data)
      toast.add({
        type: "success",
        title: "Resume parsed successfully",
        description: `${result.data.fileName} parsed and profile updated.`,
      })
      onSuccess?.(result.data)
    } catch {
      setUxState("error")
      setErrorMessage("Network error while retrying. Please try again.")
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
    if (uxState === "uploading" || uxState === "parsing") return
    const file = event.dataTransfer.files?.[0]
    if (file) {
      void handleFileUpload(file)
    }
  }

  const isBusy = uxState === "uploading" || uxState === "parsing"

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
                  {selectedFile?.name ?? retryFileName ?? "Resume"}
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
                {retryResumeId ? "Upload Different File" : "Select Resume"}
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

          {retryResumeId || selectedFile ? (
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

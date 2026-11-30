"use client"

import { useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { format } from "date-fns"
import { HugeiconsIcon } from "@hugeicons/react"
import {
  Alert02Icon,
  CheckmarkCircle02Icon,
  Delete02Icon,
  Download01Icon,
  File02Icon,
  Link01Icon,
  PlusSignIcon,
  RefreshIcon,
  SparklesIcon,
  User02Icon,
} from "@hugeicons/core-free-icons"
import {
  deleteResume,
  getResumeDownloadUrl,
  retryParseResume,
  setPrimaryResume,
} from "@/app/actions/resume"
import { ResumeUploadZone } from "@/components/onboarding/resume-upload-zone"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Spinner } from "@/components/ui/spinner"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { toast } from "@/components/ui/toast"
import type { ResumeRecord } from "@/lib/profile/types"

interface ResumeListProps {
  resumes: ResumeRecord[]
  pendingDeletions?: ResumeRecord[]
  activeResumeId?: string | null
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

function getFileTypeLabel(mimeType: string, fileName: string): string {
  if (mimeType === "application/pdf" || fileName.toLowerCase().endsWith(".pdf")) {
    return "PDF"
  }
  return "DOCX"
}

export function ResumeList({
  resumes,
  pendingDeletions = [],
  activeResumeId = null,
}: ResumeListProps) {
  const router = useRouter()
  const [showUpload, setShowUpload] = useState(resumes.length === 0)
  const [pendingActions, setPendingActions] = useState<Record<string, boolean>>(
    {}
  )
  const [readyDownloads, setReadyDownloads] = useState<
    Record<string, { url: string; fileName: string }>
  >({})
  const [actionError, setActionError] = useState<string | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<ResumeRecord | null>(null)

  function setActionPending(key: string, value: boolean) {
    setPendingActions((prev) => {
      if (value) return { ...prev, [key]: true }
      const next = { ...prev }
      delete next[key]
      return next
    })
  }

  function isRowBusy(resumeId: string): boolean {
    return (
      Boolean(pendingActions[`download:${resumeId}`]) ||
      Boolean(pendingActions[`retry:${resumeId}`]) ||
      Boolean(pendingActions[`primary:${resumeId}`]) ||
      Boolean(pendingActions[`delete:${resumeId}`])
    )
  }

  async function handleDownload(resume: ResumeRecord) {
    const key = `download:${resume.id}`
    if (pendingActions[key]) return
    setActionError(null)
    setActionPending(key, true)

    try {
      const res = await getResumeDownloadUrl(resume.id)
      if (!res.success || !res.data?.url) {
        const msg = res.error ?? "Could not generate signed download link."
        setActionError(msg)
        toast.add({
          type: "error",
          title: "Download unavailable",
          description: msg,
        })
        return
      }

      const signedUrl = res.data.url
      setReadyDownloads((prev) => ({
        ...prev,
        [resume.id]: { url: signedUrl, fileName: res.data!.fileName },
      }))

      // Attempt opening immediately, while keeping the visible signed link in the row
      window.open(signedUrl, "_blank", "noopener,noreferrer")
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : "Network error while creating download link."
      setActionError(msg)
      toast.add({
        type: "error",
        title: "Download failed",
        description: msg,
      })
    } finally {
      setActionPending(key, false)
    }
  }

  async function handleRetry(resume: ResumeRecord) {
    const key = `retry:${resume.id}`
    if (pendingActions[key]) return
    setActionError(null)
    setActionPending(key, true)

    try {
      const res = await retryParseResume(resume.id)
      if (!res.success) {
        setActionError(res.error)
        toast.add({
          type: res.data?.inProgress ? "info" : "error",
          title: res.data?.inProgress ? "Parsing in progress" : "Retry failed",
          description: res.error,
        })
        if (res.data?.inProgress || res.data?.stateUnconfirmed) {
          router.refresh()
        }
        return
      }

      toast.add({
        type: "success",
        title: "Resume parsed",
        description: `${resume.file_name} parsed and synced to your profile.`,
      })
      router.refresh()
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Network error while retrying."
      setActionError(msg)
      toast.add({
        type: "error",
        title: "Retry failed",
        description: msg,
      })
    } finally {
      setActionPending(key, false)
    }
  }

  async function handleSetPrimary(resume: ResumeRecord) {
    const key = `primary:${resume.id}`
    if (pendingActions[key]) return
    setActionError(null)
    setActionPending(key, true)

    try {
      const res = await setPrimaryResume(resume.id)
      if (!res.success) {
        const msg = res.error ?? "Could not update primary resume."
        setActionError(msg)
        toast.add({
          type: "error",
          title: "Update failed",
          description: msg,
        })
        return
      }

      toast.add({
        type: "success",
        title: "Primary resume updated",
        description: `${resume.file_name} is now your primary resume.`,
      })
      router.refresh()
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : "Network error while updating primary resume."
      setActionError(msg)
      toast.add({
        type: "error",
        title: "Update failed",
        description: msg,
      })
    } finally {
      setActionPending(key, false)
    }
  }

  async function executeDelete(resume: ResumeRecord) {
    const key = `delete:${resume.id}`
    if (pendingActions[key]) return
    setActionError(null)
    setActionPending(key, true)

    try {
      const res = await deleteResume(resume.id)
      setDeleteTarget(null)
      if (!res.success) {
        const msg = res.error ?? "Could not delete resume."
        setActionError(msg)
        toast.add({
          type: "error",
          title: "Delete incomplete",
          description: msg,
        })
        router.refresh()
        return
      }

      setReadyDownloads((prev) => {
        const next = { ...prev }
        delete next[resume.id]
        return next
      })
      toast.add({
        type: "success",
        title: "Resume deleted",
        description: `${resume.file_name} was deleted from Supabase Storage.`,
      })
      router.refresh()
    } catch (err) {
      setDeleteTarget(null)
      const msg =
        err instanceof Error ? err.message : "Network error while deleting."
      setActionError(msg)
      toast.add({
        type: "error",
        title: "Delete failed",
        description: msg,
      })
    } finally {
      setActionPending(key, false)
    }
  }

  return (
    <div className="mx-auto w-full max-w-4xl space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 rounded-xl border border-slate-200/90 bg-slate-50/70 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <h2 className="font-heading text-2xl leading-none font-normal tracking-tight text-slate-900">
              Resumes
            </h2>
            <Badge variant="outline" className="text-[11px] text-slate-600">
              {resumes.length} {resumes.length === 1 ? "file" : "files"}
            </Badge>
          </div>
          <p className="text-xs text-slate-500">
            Uploaded PDF and DOCX resumes stored privately in Supabase Storage.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            render={<Link href="/dashboard/profile" />}
            className="h-8 rounded-lg border-slate-200 bg-white text-xs text-slate-700"
          >
            <HugeiconsIcon icon={User02Icon} size={14} />
            View Profile
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={() => setShowUpload((prev) => !prev)}
            className="h-8 rounded-lg bg-[#168BFF] px-3.5 text-xs font-medium text-white hover:bg-[#0f7ae5]"
          >
            <HugeiconsIcon icon={PlusSignIcon} size={14} />
            {showUpload ? "Hide Upload" : "Upload Resume"}
          </Button>
        </div>
      </div>

      {/* Inline Action Error Banner */}
      {actionError ? (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50/80 p-3.5 text-xs text-red-800"
        >
          <HugeiconsIcon
            icon={Alert02Icon}
            size={16}
            className="mt-0.5 shrink-0 text-red-600"
          />
          <p className="leading-relaxed">{actionError}</p>
        </div>
      ) : null}

      {/* Pending Recoverable Deletions Banner */}
      {pendingDeletions.length > 0 ? (
        <Card className="border-amber-200 bg-amber-50/60 shadow-none">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 font-sans text-xs font-semibold text-amber-900">
              <HugeiconsIcon
                icon={Alert02Icon}
                size={15}
                className="text-amber-600"
              />
              Pending Resume Cleanup
            </CardTitle>
            <CardDescription className="text-xs text-amber-800">
              The resume below was removed from your active list, but file
              cleanup did not finish. Retry to complete deletion.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {pendingDeletions.map((item) => {
              const deleting = Boolean(pendingActions[`delete:${item.id}`])
              return (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-3 rounded-lg border border-amber-200 bg-white px-3 py-2 text-xs"
                >
                  <span className="truncate font-medium text-slate-800">
                    {item.file_name}
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={deleting}
                    onClick={() => void executeDelete(item)}
                    className="h-7 shrink-0 border-amber-300 text-xs text-amber-900 hover:bg-amber-50"
                  >
                    {deleting ? (
                      <Spinner className="size-3" />
                    ) : (
                      <HugeiconsIcon icon={RefreshIcon} size={12} />
                    )}
                    Retry Delete
                  </Button>
                </div>
              )
            })}
          </CardContent>
        </Card>
      ) : null}

      {/* Optional Upload Additional Resume Zone */}
      {showUpload ? (
        <Card className="border-slate-200/90 shadow-none">
          <CardHeader className="border-b border-slate-100">
            <div className="flex items-center gap-2">
              <HugeiconsIcon
                icon={SparklesIcon}
                size={16}
                className="text-[#168BFF]"
              />
              <div>
                <CardTitle className="text-base font-normal">
                  Upload Additional Resume
                </CardTitle>
                <CardDescription>
                  Upload a new PDF or DOCX resume (max 5 MB) to parse with Gemini
                  and refresh your profile.
                </CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            <ResumeUploadZone
              compact
              onSuccess={() => {
                setShowUpload(false)
                router.refresh()
              }}
            />
          </CardContent>
        </Card>
      ) : null}

      {/* Resumes Table */}
      <Card className="border-slate-200/90 shadow-none">
        <CardHeader className="border-b border-slate-100">
          <CardTitle className="text-base font-normal">
            Uploaded Resume Files
          </CardTitle>
          <CardDescription>
            Download privately via signed URLs, retry parsing, or manage your
            primary resume. Deleting a resume removes the uploaded file while
            preserving your edited profile.
          </CardDescription>
        </CardHeader>

        <CardContent className="p-0">
          {resumes.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 px-6 py-12 text-center">
              <div className="flex size-10 items-center justify-center rounded-xl bg-slate-100 text-slate-400">
                <HugeiconsIcon icon={File02Icon} size={20} />
              </div>
              <p className="text-sm font-medium text-slate-800">
                No resumes uploaded
              </p>
              <p className="max-w-sm text-xs text-slate-500">
                Upload a PDF or DOCX resume above to store it and auto-populate
                your profile.
              </p>
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow className="bg-slate-50/70 hover:bg-slate-50/70">
                  <TableHead className="pl-5">File</TableHead>
                  <TableHead>Uploaded</TableHead>
                  <TableHead>Size</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="pr-5 text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {resumes.map((resume) => {
                  const isDownloading = Boolean(
                    pendingActions[`download:${resume.id}`]
                  )
                  const isRetrying = Boolean(
                    pendingActions[`retry:${resume.id}`]
                  )
                  const isSettingPrimary = Boolean(
                    pendingActions[`primary:${resume.id}`]
                  )
                  const isDeleting = Boolean(
                    pendingActions[`delete:${resume.id}`]
                  )
                  const rowBusy = isRowBusy(resume.id)

                  const isConsistentPrimary =
                    resume.is_primary &&
                    resume.parse_status === "parsed" &&
                    (!activeResumeId || activeResumeId === resume.id)

                  const readyDownload = readyDownloads[resume.id]

                  return (
                    <TableRow key={resume.id}>
                      <TableCell className="pl-5">
                        <div className="flex items-center gap-2.5">
                          <div className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-[#168BFF]">
                            <HugeiconsIcon icon={File02Icon} size={15} />
                          </div>
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="max-w-[220px] truncate font-medium text-slate-900">
                                {resume.file_name}
                              </span>
                              <Badge
                                variant="outline"
                                className="font-mono text-[10px] text-slate-600"
                              >
                                {getFileTypeLabel(
                                  resume.mime_type,
                                  resume.file_name
                                )}
                              </Badge>
                              {isConsistentPrimary ? (
                                <Badge className="bg-[#168BFF]/10 text-[10px] font-semibold text-[#168BFF]">
                                  Primary
                                </Badge>
                              ) : null}
                            </div>
                            {readyDownload ? (
                              <div>
                                <a
                                  href={readyDownload.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 text-[11px] font-medium text-[#168BFF] underline underline-offset-2 hover:text-[#0f7ae5]"
                                >
                                  <HugeiconsIcon icon={Link01Icon} size={11} />
                                  Open signed download link
                                </a>
                              </div>
                            ) : null}
                          </div>
                        </div>
                      </TableCell>

                      <TableCell className="text-slate-500">
                        {format(new Date(resume.created_at), "MMM d, yyyy")}
                      </TableCell>

                      <TableCell className="font-mono text-slate-600">
                        {formatFileSize(resume.file_size)}
                      </TableCell>

                      <TableCell>
                        {resume.parse_status === "parsed" ? (
                          <Badge className="bg-emerald-50 text-[10px] font-medium text-emerald-700 ring-1 ring-emerald-200">
                            <HugeiconsIcon
                              icon={CheckmarkCircle02Icon}
                              size={11}
                            />
                            Parsed
                          </Badge>
                        ) : resume.parse_status === "failed" ? (
                          <Badge variant="destructive" className="text-[10px]">
                            Failed
                          </Badge>
                        ) : (
                          <Badge
                            variant="secondary"
                            className="text-[10px] text-slate-600"
                          >
                            Pending
                          </Badge>
                        )}
                      </TableCell>

                      <TableCell className="pr-5 text-right">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={rowBusy}
                            onClick={() => void handleDownload(resume)}
                            className="h-7 rounded-md border-slate-200 bg-white px-2.5 text-xs text-slate-700"
                          >
                            {isDownloading ? (
                              <Spinner className="size-3" />
                            ) : (
                              <HugeiconsIcon icon={Download01Icon} size={13} />
                            )}
                            Download
                          </Button>

                          {resume.parse_status !== "parsed" ? (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={rowBusy}
                              onClick={() => void handleRetry(resume)}
                              className="h-7 rounded-md border-amber-300 bg-amber-50 px-2.5 text-xs text-amber-800 hover:bg-amber-100"
                            >
                              {isRetrying ? (
                                <Spinner className="size-3" />
                              ) : (
                                <HugeiconsIcon icon={RefreshIcon} size={13} />
                              )}
                              Retry Parse
                            </Button>
                          ) : !isConsistentPrimary ? (
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              disabled={rowBusy}
                              onClick={() => void handleSetPrimary(resume)}
                              className="h-7 rounded-md px-2 text-xs text-slate-600 hover:text-[#168BFF]"
                            >
                              {isSettingPrimary ? (
                                <Spinner className="size-3" />
                              ) : (
                                "Set Primary"
                              )}
                            </Button>
                          ) : null}

                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-sm"
                            aria-label={`Delete ${resume.file_name}`}
                            disabled={rowBusy}
                            onClick={() => setDeleteTarget(resume)}
                            className="text-slate-400 hover:bg-red-50 hover:text-red-600"
                          >
                            {isDeleting ? (
                              <Spinner className="size-3.5" />
                            ) : (
                              <HugeiconsIcon icon={Delete02Icon} size={14} />
                            )}
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {/* Delete Confirmation */}
      <AlertDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete resume file?</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently remove{" "}
              <span className="font-semibold text-slate-900">
                {deleteTarget?.file_name}
              </span>{" "}
              from private Supabase Storage and your Resume list. Your saved
              Profile information will remain intact.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                if (deleteTarget) {
                  void executeDelete(deleteTarget)
                }
              }}
              disabled={
                deleteTarget ? Boolean(pendingActions[`delete:${deleteTarget.id}`]) : false
              }
            >
              {deleteTarget && pendingActions[`delete:${deleteTarget.id}`]
                ? "Deleting..."
                : "Delete Resume"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

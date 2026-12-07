export function confirmedSearchDialogResult(input: {
  success: boolean
  error?: string
  jobsError?: string | null
}): { closeDialog: boolean; dialogError: string | null } {
  if (!input.success) {
    return {
      closeDialog: false,
      dialogError: input.error?.trim() || "Failed to load job matches.",
    }
  }

  if (input.jobsError?.trim()) {
    return { closeDialog: false, dialogError: input.jobsError.trim() }
  }

  return { closeDialog: true, dialogError: null }
}

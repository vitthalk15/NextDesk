export type SignOutDecision =
  | { navigate: true }
  | { navigate: false; message: string }

export function decideSignOut(params: {
  error: { message?: string } | null
  thrown?: unknown
}): SignOutDecision {
  if (params.thrown !== undefined) {
    const message =
      params.thrown instanceof Error && params.thrown.message
        ? params.thrown.message
        : "Something went wrong while signing out. Please try again."
    return { navigate: false, message }
  }

  if (params.error) {
    return {
      navigate: false,
      message:
        params.error.message?.trim() ||
        "Your session could not be closed. Please try again.",
    }
  }

  return { navigate: true }
}

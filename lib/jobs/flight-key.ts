export function buildJobsFlightKey(parts: {
  userId: string
  profileHash: string
  platforms: readonly string[]
  forceRefresh: boolean
  allowExternalSearch: boolean
}): string {
  return [
    parts.userId,
    parts.profileHash,
    [...parts.platforms].sort().join(","),
    parts.forceRefresh ? "refresh" : "cache",
    parts.allowExternalSearch ? "external" : "local",
  ].join(":")
}

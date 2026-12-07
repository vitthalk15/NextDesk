const DEFAULT_FALLBACK_PATH = "/dashboard"
const DEFAULT_VALIDATION_ORIGIN = "https://nextdesk.local"

// Match ASCII control characters (C0 controls 0x00-0x1F and DEL 0x7F).
const CONTROL_CHAR_REGEX = /[\u0000-\u001f\u007f]/

function hasUnsafeCharacters(value: string): boolean {
  return CONTROL_CHAR_REGEX.test(value) || value.includes("\\")
}

/**
 * Resolves a user-supplied `next` destination relative to `trustedOrigin`.
 * Rejects backslashes, control characters, protocol-relative URLs, malformed
 * URLs, and external origins, falling back to `fallbackPath`.
 */
export function getSafeRedirectUrl(
  next: string | null | undefined,
  trustedOrigin: string,
  fallbackPath: string = DEFAULT_FALLBACK_PATH
): URL {
  const fallbackUrl = new URL(fallbackPath, trustedOrigin)

  if (!next || next !== next.trim() || hasUnsafeCharacters(next)) {
    return fallbackUrl
  }

  if (!next.startsWith("/") || next.startsWith("//")) {
    return fallbackUrl
  }

  const hashIndex = next.indexOf("#")
  const beforeHash = hashIndex === -1 ? next : next.slice(0, hashIndex)
  const queryIndex = beforeHash.indexOf("?")
  const rawPath = queryIndex === -1 ? beforeHash : beforeHash.slice(0, queryIndex)
  let decodedPath: string
  try {
    decodedPath = decodeURIComponent(rawPath)
  } catch {
    return fallbackUrl
  }
  if (
    hasUnsafeCharacters(decodedPath) ||
    decodedPath.includes("\\") ||
    decodedPath.includes("//") ||
    /(^|\/)\.\.(\/|$)/.test(decodedPath)
  ) {
    return fallbackUrl
  }

  try {
    const resolved = new URL(next, trustedOrigin)
    if (
      resolved.origin !== trustedOrigin ||
      !resolved.pathname.startsWith("/") ||
      resolved.pathname.startsWith("//") ||
      hasUnsafeCharacters(resolved.href)
    ) {
      return fallbackUrl
    }
    return resolved
  } catch {
    return fallbackUrl
  }
}

/**
 * Returns a validated same-origin relative path (pathname + search + hash),
 * or `fallbackPath` when validation fails.
 */
export function getSafeNextPath(
  next: string | null | undefined,
  trustedOrigin: string = DEFAULT_VALIDATION_ORIGIN,
  fallbackPath: string = DEFAULT_FALLBACK_PATH
): string {
  const resolved = getSafeRedirectUrl(next, trustedOrigin, fallbackPath)
  return `${resolved.pathname}${resolved.search}${resolved.hash}`
}

/** Account action label on white. WCAG AA normal text requires 4.5:1. */
export const ACCOUNT_ACTION_COLOR = "#b91c1c"
export const ACCOUNT_ACTION_BACKGROUND = "#ffffff"
export const ACCOUNT_LABEL_COLOR = "#334155"

function channel(hex: string, offset: number): number {
  const value = Number.parseInt(hex.slice(offset, offset + 2), 16) / 255
  return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
}

function luminance(hex: string): number {
  const normalized = hex.trim().toLowerCase()
  const r = channel(normalized, 1)
  const g = channel(normalized, 3)
  const b = channel(normalized, 5)
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

export function contrastRatio(foreground: string, background: string): number {
  const lighter = Math.max(luminance(foreground), luminance(background))
  const darker = Math.min(luminance(foreground), luminance(background))
  return (lighter + 0.05) / (darker + 0.05)
}

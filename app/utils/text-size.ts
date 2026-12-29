// Ported from upstream's src/components/text-size-utils.ts. The root font size scales every rem, so text and
// spacing grow together. Kept in this browser only.
export type TextSizePreference = 'small' | 'normal' | 'large'

export const TEXT_SIZE_STORAGE_KEY = 'mailflare-text-size'

const ROOT_SIZES: Record<TextSizePreference, string> = { small: '93.75%', normal: '', large: '112.5%' }

export function readTextSizePreference(): TextSizePreference {
  if (typeof window === 'undefined') return 'normal'
  try {
    const saved = localStorage.getItem(TEXT_SIZE_STORAGE_KEY)
    return saved === 'small' || saved === 'large' ? saved : 'normal'
  } catch {
    return 'normal'
  }
}

export function applyTextSize(preference: TextSizePreference): void {
  if (typeof document === 'undefined') return
  document.documentElement.style.fontSize = ROOT_SIZES[preference]
}

export function saveTextSizePreference(preference: TextSizePreference): void {
  try {
    if (preference === 'normal') localStorage.removeItem(TEXT_SIZE_STORAGE_KEY)
    else localStorage.setItem(TEXT_SIZE_STORAGE_KEY, preference)
  } catch {
    // Storage can be unavailable in private windows; the size still applies for this page.
  }
  applyTextSize(preference)
}

/**
 * Small shared bits of how a conversation looks in a list.
 *
 * Extracted when the inbox stopped being SMS-only: the same customer should
 * carry the same initials and the same colour whichever channel the thread
 * arrived on.
 */

/** Initials for the avatar: first letters of the first two words. */
export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return '?'
  return (parts[0][0] + (parts[1]?.[0] ?? '')).toUpperCase()
}

const AVATAR_TINTS = [
  'bg-info/15 text-info dark:text-info',
  'bg-success/15 text-success dark:text-success',
  'bg-violet-500/15 text-violet-700 dark:text-violet-300',
  'bg-warning/15 text-warning dark:text-warning',
  'bg-destructive/15 text-destructive-text dark:text-destructive-text',
  'bg-info/15 text-info dark:text-info',
]

/** Stable per-name tint, so the same customer always looks the same. */
export function avatarTint(seed: string): string {
  let hash = 0
  for (let i = 0; i < seed.length; i++) hash = (hash * 31 + seed.charCodeAt(i)) >>> 0
  return AVATAR_TINTS[hash % AVATAR_TINTS.length]
}

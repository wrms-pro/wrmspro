import type { ConditionMarkData } from '@/features/condition-map/Lib/marks'

/**
 * The car's condition at a given moment in the past: marks recorded before
 * then, with any resolved as repaired after it still open. Without a moment,
 * as they are now.
 */
export function marksAsOf(
  marks: ConditionMarkData[],
  moment: Date | string | null | undefined
): ConditionMarkData[] {
  if (!moment) return marks
  const at = new Date(moment).getTime()
  return marks
    .filter((mark) => new Date(mark.recordedAt).getTime() <= at)
    .map((mark) =>
      mark.resolvedAt && new Date(mark.resolvedAt).getTime() > at
        ? { ...mark, resolvedAt: null }
        : mark
    )
}

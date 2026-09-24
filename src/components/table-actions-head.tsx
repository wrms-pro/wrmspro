'use client'

import type { ComponentProps } from 'react'
import { useTranslations } from 'next-intl'
import { TableHead } from '@/components/ui/table'

/**
 * Header for a table's trailing row-actions column.
 *
 * These headers were empty, so a screen reader announced each row's menu
 * button with no column to belong to (axe `td-has-header`). The label is
 * visually hidden: the column stays as narrow as it was.
 */
export function TableActionsHead(props: ComponentProps<typeof TableHead>) {
  const t = useTranslations('common.a11y')
  return (
    <TableHead {...props}>
      <span className="sr-only">{t('actions')}</span>
    </TableHead>
  )
}

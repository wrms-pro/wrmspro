'use client'

import dynamic from 'next/dynamic'
import { Skeleton } from '@/components/ui/skeleton'

/** See components/ui/rich-text-editor.lazy.tsx; the same deferral for this editor. */
export const RichTextEditor = dynamic(
  () => import('./RichTextEditor').then((m) => m.RichTextEditor),
  { ssr: false, loading: () => <Skeleton className="h-32 w-full rounded-md" /> }
)

'use client'

import dynamic from 'next/dynamic'
import { Skeleton } from '@/components/ui/skeleton'

/**
 * The Tiptap editor, loaded on first render.
 *
 * Tiptap and ProseMirror together are the largest thing on the vehicle page,
 * and they were imported statically by a dialog that opens when someone adds
 * a note -- so every visit paid for an editor most visits never opened. This
 * defers it to the moment the dialog mounts.
 */
export const RichTextEditor = dynamic(
  () => import('./rich-text-editor').then((m) => m.RichTextEditor),
  { ssr: false, loading: () => <Skeleton className="h-40 w-full rounded-md" /> }
)

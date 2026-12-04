import { AppError } from '@/lib/errors'

export class DocumentLockedError extends AppError {
  constructor(documentLabel = 'Document', message?: string) {
    super(
      'AUTHORIZATION_ERROR',
      message ??
        `${documentLabel} is locked and financial items cannot be edited. Only an owner or admin can unlock it.`
    )
    this.name = 'DocumentLockedError'
  }
}

export interface LockableDocument {
  lockedAt?: Date | string | null
  editUnlockedAt?: Date | string | null
}

/**
 * A document is considered actively locked when `lockedAt` is set.
 * An explicit admin unlock clears `lockedAt` while preserving `editUnlockedAt`
 * as an audit breadcrumb.
 */
export function isDocumentLocked(doc: LockableDocument | null | undefined): boolean {
  if (!doc) return false
  return Boolean(doc.lockedAt)
}

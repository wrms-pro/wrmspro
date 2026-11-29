'use client'

import { useState, useEffect, useCallback, createContext, useContext } from 'react'
import { useSession } from '@/lib/auth-client'
import { toast } from 'sonner'

export const DEMO_ORG_ID = 'cmmh0vczm0000oiyan37vuyqf'
export const DEMO_USER_EMAIL = 'demo@wrms-pro.com'
export const DEMO_UPGRADE_EVENT = 'wrms:demo-read-only'

export interface DemoReadOnlyContextValue {
  isDemo: boolean
  showUpgradeModal: boolean
  setShowUpgradeModal: (open: boolean) => void
  openUpgradeModal: () => void
  closeUpgradeModal: () => void
  triggerUpgradePrompt: (reason?: string) => void
  guardAction: <T>(
    action: () => T | Promise<T>,
    options?: { title?: string; message?: string }
  ) => Promise<T | undefined>
  handleActionResult: (
    result: { success?: boolean; error?: string; code?: string } | null | undefined
  ) => boolean
}

export const DemoReadOnlyContext = createContext<DemoReadOnlyContextValue | null>(null)

export function useDemoReadOnly(): DemoReadOnlyContextValue {
  const context = useContext(DemoReadOnlyContext)
  const { data: session } = useSession()
  const [localShowModal, setLocalShowModal] = useState(false)
  const [hasDemoCookie, setHasDemoCookie] = useState(false)

  useEffect(() => {
    if (typeof window !== 'undefined') {
      setHasDemoCookie(document.cookie.includes('wrms_demo_active=true'))
    }
  }, [])

  // Check demo state from session or cookie (only for demo user or demo tenant)
  const isDemo = Boolean(
    session?.user?.email === DEMO_USER_EMAIL ||
      (session as { session?: { activeOrganizationId?: string } } | null)?.session
        ?.activeOrganizationId === DEMO_ORG_ID ||
      (!session?.user && hasDemoCookie)
  )

  const showUpgradeModal = context ? context.showUpgradeModal : localShowModal
  const setShowUpgradeModal = context ? context.setShowUpgradeModal : setLocalShowModal

  const openUpgradeModal = useCallback(() => {
    setShowUpgradeModal(true)
  }, [setShowUpgradeModal])

  const closeUpgradeModal = useCallback(() => {
    setShowUpgradeModal(false)
  }, [setShowUpgradeModal])

  const triggerUpgradePrompt = useCallback(
    (reason?: string) => {
      openUpgradeModal()
      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent(DEMO_UPGRADE_EVENT, {
            detail: { reason },
          })
        )
      }
    },
    [openUpgradeModal]
  )

  const guardAction = useCallback(
    async <T>(
      action: () => T | Promise<T>,
      options?: { title?: string; message?: string }
    ): Promise<T | undefined> => {
      if (isDemo) {
        openUpgradeModal()
        toast.info(options?.title || 'The live demo is read-only', {
          description:
            options?.message ||
            'Start your 14-day free trial on wrmspro.com.au to create and edit data.',
          action: {
            label: 'Start Free Trial',
            onClick: () => {
              window.location.href = '/auth/sign-up'
            },
          },
        })
        return undefined
      }
      return await action()
    },
    [isDemo, openUpgradeModal]
  )

  const handleActionResult = useCallback(
    (result: { success?: boolean; error?: string; code?: string } | null | undefined): boolean => {
      if (
        result?.code === 'DEMO_READ_ONLY' ||
        (typeof result?.error === 'string' &&
          result.error.toLowerCase().includes('live demo is read-only'))
      ) {
        openUpgradeModal()
        toast.info('The live demo is read-only', {
          description:
            result?.error ||
            'Start your 14-day free trial on wrmspro.com.au to create and edit data.',
          action: {
            label: 'Start Free Trial',
            onClick: () => {
              window.location.href = '/auth/sign-up'
            },
          },
        })
        return true
      }
      return false
    },
    [openUpgradeModal]
  )

  // Listen for the custom demo upgrade event
  useEffect(() => {
    if (typeof window === 'undefined') return
    const handleEvent = () => {
      setShowUpgradeModal(true)
    }
    window.addEventListener(DEMO_UPGRADE_EVENT, handleEvent)
    return () => {
      window.removeEventListener(DEMO_UPGRADE_EVENT, handleEvent)
    }
  }, [setShowUpgradeModal])

  if (context) {
    return context
  }

  return {
    isDemo,
    showUpgradeModal,
    setShowUpgradeModal,
    openUpgradeModal,
    closeUpgradeModal,
    triggerUpgradePrompt,
    guardAction,
    handleActionResult,
  }
}

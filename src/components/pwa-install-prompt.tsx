'use client'

import { useCallback, useEffect, useReducer, useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { Download, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  SidebarGroup,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from '@/components/ui/sidebar'

import { useTranslations } from 'next-intl'
interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

/** Filled in by the `pwa-install-capture` script in the root layout's head. */
declare global {
  interface Window {
    __wrmsInstall?: { prompt: BeforeInstallPromptEvent | null; installed: boolean }
  }
}

const DISMISS_KEY = 'pwa-install-dismissed'
const DISMISS_DURATION = 30 * 24 * 60 * 60 * 1000 // 30 days

/**
 * The install state lives outside React. Chrome fires `beforeinstallprompt`
 * again on later navigations, so a per-component listener would flip the
 * banner back on after the user dismissed it (the dismissal was only checked
 * on mount, which is why it took a hard refresh to stay gone). Keeping the
 * captured event and the subscriber set at module scope also means the banner,
 * the sidebar entry and the settings page all see the same state and update
 * together.
 */
let promptEvent: BeforeInstallPromptEvent | null = null
let installed = false
let listenersBound = false
const subscribers = new Set<() => void>()

function emit() {
  for (const notify of subscribers) notify()
}

function bindListeners() {
  if (listenersBound || typeof window === 'undefined') return
  listenersBound = true

  // The head script has been listening since before this bundle was parsed,
  // so whatever the browser offered while React was still booting is already
  // waiting on `window.__wrmsInstall`. Read it now and then follow along.
  const sync = () => {
    const captured = window.__wrmsInstall
    if (!captured) return
    if (captured.installed) {
      promptEvent = null
      installed = true
    } else if (captured.prompt) {
      promptEvent = captured.prompt
    }
    emit()
  }
  sync()
  window.addEventListener('wrms:installstate', sync)

  // Direct listeners as well, for any document rendered without the head
  // script (tests, and the first render after a hot reload).
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault()
    promptEvent = e as BeforeInstallPromptEvent
    emit()
  })
  window.addEventListener('appinstalled', () => {
    promptEvent = null
    installed = true
    emit()
  })
}

/** A used or revoked prompt must be cleared in both places, or `sync` restores it. */
function clearPrompt() {
  promptEvent = null
  if (window.__wrmsInstall) window.__wrmsInstall.prompt = null
}

function isStandalone(): boolean {
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    ('standalone' in navigator && (navigator as unknown as { standalone: boolean }).standalone)
  )
}

function isIOSSafari(): boolean {
  const ua = navigator.userAgent
  return /iP(hone|od|ad)/.test(ua) && /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS/.test(ua)
}

function dismissedUntil(): number {
  try {
    return Number(localStorage.getItem(DISMISS_KEY)) || 0
  } catch {
    return 0
  }
}

export function useInstallPrompt() {
  const [, rerender] = useReducer((n: number) => n + 1, 0)
  // Nothing about the device is known during SSR or the first client render,
  // so everything below stays false until after hydration.
  const [ready, setReady] = useState(false)

  useEffect(() => {
    bindListeners()
    subscribers.add(rerender)
    setReady(true)
    return () => {
      subscribers.delete(rerender)
    }
  }, [])

  const standalone = ready && isStandalone()
  const isIOS = ready && !standalone && isIOSSafari()

  const install = useCallback(async () => {
    if (!promptEvent) return false
    await promptEvent.prompt()
    const { outcome } = await promptEvent.userChoice
    clearPrompt()
    if (outcome === 'accepted') installed = true
    emit()
    return outcome === 'accepted'
  }, [])

  const dismiss = useCallback(() => {
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now()))
    } catch {
      // localStorage unavailable; the in-memory flag below still hides it
    }
    emit()
  }, [])

  const restore = useCallback(() => {
    try {
      localStorage.removeItem(DISMISS_KEY)
    } catch {
      // localStorage unavailable
    }
    emit()
  }, [])

  return {
    /** The browser offered an install prompt, or this is iOS Safari. */
    canInstall: ready && !standalone && !installed && (promptEvent !== null || isIOS),
    /** Already running as an installed app, or installed during this session. */
    installed: standalone || (ready && installed),
    isIOS,
    /** True while the user's "not now" is still in effect (30 days). */
    dismissed: ready && Date.now() - dismissedUntil() < DISMISS_DURATION,
    install,
    dismiss,
    restore,
  }
}

export function InstallBanner() {
  const t = useTranslations('common.shared')
  const { canInstall, dismissed, isIOS, install, dismiss } = useInstallPrompt()

  // The banner is noise while developing; the settings page still works there.
  if (process.env.NODE_ENV === 'development') return null
  if (!canInstall || dismissed) return null

  return (
    <div className="fixed bottom-[calc(3.5rem+env(safe-area-inset-bottom))] left-0 right-0 z-50 animate-in slide-in-from-bottom duration-300 md:bottom-0">
      <div className="border-t bg-background/80 backdrop-blur-lg">
        <div className="mx-auto flex max-w-xl items-center gap-3 px-4 py-3">
          <Image
            src="/icons/icon-192.png"
            alt="WRMS Pro"
            width={40}
            height={40}
            className="shrink-0 rounded-lg"
          />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium">{t('installWRMS Pro')}</p>
            <p className="truncate text-xs text-muted-foreground">
              {isIOS ? t('iosInstallHint') : t('installDescription')}
            </p>
          </div>
          {!isIOS && (
            <Button size="sm" onClick={install}>
              {t('install')}
            </Button>
          )}
          <button
            type="button"
            onClick={dismiss}
            className="shrink-0 rounded-full p-1 text-muted-foreground hover:text-foreground"
            aria-label={t('dismiss')}
          >
            <X className="size-4" />
          </button>
        </div>
      </div>
    </div>
  )
}

/**
 * The install entry in the sidebar.
 *
 * Deliberately not gated on `dismissed`: waving away the bottom banner is a
 * "not now" about an interruption, and it used to take this menu item down
 * with it for thirty days. A menu item is something the user goes looking
 * for, so it stays until the app is actually installed.
 *
 * Only Chromium can install from a click. On iOS Safari -- and on any browser
 * that has not offered a prompt -- `helpHref` points at the install settings
 * page, which spells out the manual steps. Without a prompt and without that
 * page (a member whose role cannot open settings) there is nothing to show.
 */
export function SidebarInstallButton({
  helpHref,
  onNavigate,
}: {
  helpHref?: string
  onNavigate?: () => void
}) {
  const t = useTranslations('common.shared')
  const { canInstall, installed, isIOS, install } = useInstallPrompt()

  if (installed) return null

  const promptable = canInstall && !isIOS
  if (!promptable && !helpHref) return null

  return (
    <SidebarGroup>
      <SidebarMenu>
        <SidebarMenuItem>
          {promptable ? (
            <SidebarMenuButton onClick={install} tooltip={t('installApp')}>
              <Download className="size-4" />
              <span className="font-medium">{t('installApp')}</span>
            </SidebarMenuButton>
          ) : (
            <SidebarMenuButton asChild tooltip={isIOS ? t('iosInstallHint') : t('installApp')}>
              <Link href={helpHref as string} onClick={onNavigate}>
                <Download className="size-4" />
                <span className="font-medium">{t('installApp')}</span>
              </Link>
            </SidebarMenuButton>
          )}
        </SidebarMenuItem>
      </SidebarMenu>
    </SidebarGroup>
  )
}

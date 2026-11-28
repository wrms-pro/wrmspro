'use client'

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { useRouter } from 'next/navigation'
import {
  type Combo,
  combosFromEvent,
  currentPlatform,
  detectPlatform,
  isCharacterKey,
  isLayerOpen,
  isLoneModifier,
  claimsPlainKeys,
  type Platform,
} from '../Lib/keys'
import {
  DEFAULT_SHORTCUT_PREFS,
  loadShortcutPrefs,
  saveShortcutPrefs,
  matchShortcut,
  startsSequence,
  type ShortcutPrefs,
  SHORTCUTS_CHANGED_EVENT,
} from '../Lib/preferences'
import type { ShortcutDef } from '../Lib/registry'
import { ShortcutsHelpDialog } from './ShortcutsHelpDialog'

type Handler = () => void

const SEQUENCE_WINDOW_MS = 1500
const SCANNER_BURST_MS = 50
const QUIET_AFTER_TYPING_MS = 500

type ShortcutsContextValue = {
  prefs: ShortcutPrefs
  platform: Platform
  updatePrefs: (next: ShortcutPrefs) => void
  isVisible: (def: ShortcutDef) => boolean
  register: (id: string, handler: Handler) => () => void
  openHelp: () => void
  setRecording: (recording: boolean) => void
  isRecording: () => boolean
}

const noop = () => undefined

const ShortcutsContext = createContext<ShortcutsContextValue>({
  prefs: DEFAULT_SHORTCUT_PREFS,
  platform: 'other',
  updatePrefs: noop,
  isVisible: () => true,
  register: () => noop,
  openHelp: noop,
  setRecording: noop,
  isRecording: () => false,
})

export function useShortcuts() {
  return useContext(ShortcutsContext)
}

export function useShortcutLabel(): (def: ShortcutDef) => string {
  return useCallback((def: ShortcutDef) => def.label, [])
}

export function ShortcutsProvider({ children }: { children: ReactNode }) {
  const router = useRouter()
  const [prefs, setPrefs] = useState<ShortcutPrefs>(DEFAULT_SHORTCUT_PREFS)
  const [platform, setPlatform] = useState<Platform>('other')
  const [helpOpen, setHelpOpen] = useState(false)
  const handlers = useRef(new Map<string, Handler[]>())
  const recording = useRef(false)
  const pending = useRef<{ combo: Combo; at: number } | null>(null)
  const deferred = useRef<number | null>(null)
  const lastKeyAt = useRef(0)
  const lastClaimedAt = useRef(0)
  const prefsRef = useRef(prefs)
  prefsRef.current = prefs

  useEffect(() => {
    setPlatform(detectPlatform())
    setPrefs(loadShortcutPrefs())

    const handleStorage = (e: Event) => {
      const customEvent = e as CustomEvent<ShortcutPrefs>
      if (customEvent.detail) {
        setPrefs(customEvent.detail)
      } else {
        setPrefs(loadShortcutPrefs())
      }
    }

    window.addEventListener(SHORTCUTS_CHANGED_EVENT, handleStorage)
    window.addEventListener('storage', handleStorage)
    return () => {
      window.removeEventListener(SHORTCUTS_CHANGED_EVENT, handleStorage)
      window.removeEventListener('storage', handleStorage)
    }
  }, [])

  const updatePrefs = useCallback((next: ShortcutPrefs) => {
    setPrefs(next)
    saveShortcutPrefs(next)
  }, [])

  const isVisible = useCallback((_def: ShortcutDef) => {
    return true
  }, [])

  const register = useCallback((id: string, handler: Handler) => {
    const list = handlers.current.get(id) ?? []
    handlers.current.set(id, [...list, handler])
    return () => {
      const rest = (handlers.current.get(id) ?? []).filter((h) => h !== handler)
      if (rest.length > 0) handlers.current.set(id, rest)
      else handlers.current.delete(id)
    }
  }, [])

  const openHelp = useCallback(() => setHelpOpen(true), [])

  useEffect(() => {
    const run = (def: ShortcutDef) => {
      if (def.id === 'general.help') {
        setHelpOpen(true)
        return
      }
      if (def.id === 'general.search') {
        const searchInput = document.querySelector<HTMLInputElement>(
          'input[placeholder*="Search"], input[type="search"]'
        )
        if (searchInput) {
          searchInput.focus()
          return
        }
      }

      const handler = handlers.current.get(def.id)?.at(-1)
      if (handler) {
        handler()
      } else if (def.href) {
        router.push(def.href)
      }
    }

    const forget = () => {
      pending.current = null
      if (deferred.current !== null) window.clearTimeout(deferred.current)
      deferred.current = null
    }

    const onKey = (e: KeyboardEvent) => {
      if (isLoneModifier(e)) return
      const now = Date.now()
      const sincePrevious = now - lastKeyAt.current
      if (!e.repeat) lastKeyAt.current = now

      const first = pending.current
      const wasDeferred = deferred.current !== null
      forget()

      if (e.repeat && first && combosFromEvent(e, currentPlatform()).includes(first.combo)) {
        pending.current = first
        e.preventDefault()
        return
      }

      if (e.defaultPrevented || e.isComposing || e.keyCode === 229 || recording.current) return
      const combos = combosFromEvent(e, currentPlatform())
      if (combos.length === 0) return

      const claimed = claimsPlainKeys(e.target as Element)
      const layerOpen = isLayerOpen()
      if (claimed || layerOpen) lastClaimedAt.current = now

      const ctx = {
        prefs: prefsRef.current,
        typing: claimed || now - lastClaimedAt.current < QUIET_AFTER_TYPING_MS,
        layerOpen,
        available: (candidate: ShortcutDef) =>
          isVisible(candidate) && (handlers.current.has(candidate.id) || !!candidate.href),
      }

      const character = isCharacterKey(combos[0])
      const burst = character && !e.repeat && (sincePrevious < SCANNER_BURST_MS || wasDeferred)
      if (burst) return

      const sequence =
        first && !e.repeat && now - first.at < SEQUENCE_WINDOW_MS
          ? combos.map((combo) => `${first.combo} ${combo}`)
          : []

      const def = matchShortcut([...sequence, ...combos], ctx)
      if (!def) {
        const start = e.repeat ? undefined : combos.find((combo) => startsSequence(combo, ctx))
        if (start) {
          pending.current = { combo: start, at: now }
          e.preventDefault()
        }
        return
      }

      e.preventDefault()
      if (e.repeat) {
        if (def.scope !== 'global') run(def)
        return
      }

      if (character) {
        deferred.current = window.setTimeout(() => {
          deferred.current = null
          run(def)
        }, SCANNER_BURST_MS)
        return
      }

      run(def)
    }

    document.addEventListener('keydown', onKey)
    document.addEventListener('pointerdown', forget, true)
    window.addEventListener('blur', forget)
    return () => {
      forget()
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('pointerdown', forget, true)
      window.removeEventListener('blur', forget)
    }
  }, [isVisible, router])

  return (
    <ShortcutsContext.Provider
      value={{
        prefs,
        platform,
        updatePrefs,
        isVisible,
        register,
        openHelp,
        setRecording: (val) => {
          recording.current = val
        },
        isRecording: () => recording.current,
      }}
    >
      {children}
      <ShortcutsHelpDialog open={helpOpen} onOpenChange={setHelpOpen} />
    </ShortcutsContext.Provider>
  )
}

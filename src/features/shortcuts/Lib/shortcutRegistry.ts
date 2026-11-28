/**
 * Global Keyboard Shortcut Definitions & Helper Utilities
 */

export interface KeyboardShortcut {
  key: string
  label: string
  description: string
  category: 'navigation' | 'actions' | 'general'
}

export const KEYBOARD_SHORTCUTS: KeyboardShortcut[] = [
  // General
  { key: '?', label: '?', description: 'Show keyboard shortcuts cheat sheet', category: 'general' },
  {
    key: '/',
    label: '/',
    description: 'Quick search customers, vehicles, or work orders',
    category: 'general',
  },
  {
    key: 'Esc',
    label: 'Escape',
    description: 'Close active modal, drawer, or dialog',
    category: 'general',
  },

  // Navigation
  {
    key: 'g d',
    label: 'g then d',
    description: 'Go to Workshop Dashboard',
    category: 'navigation',
  },
  { key: 'g w', label: 'g then w', description: 'Go to Work Board', category: 'navigation' },
  { key: 'g v', label: 'g then v', description: 'Go to Vehicles', category: 'navigation' },
  { key: 'g c', label: 'g then c', description: 'Go to Customers', category: 'navigation' },
  { key: 'g i', label: 'g then i', description: 'Go to Invoices', category: 'navigation' },
  { key: 'g q', label: 'g then q', description: 'Go to Quotes', category: 'navigation' },
  { key: 'g t', label: 'g then t', description: 'Go to Tire Hotel', category: 'navigation' },
  { key: 'g b', label: 'g then b', description: 'Go to Blog Articles', category: 'navigation' },
  { key: 'g s', label: 'g then s', description: 'Go to Settings', category: 'navigation' },

  // Actions
  { key: 'n w', label: 'n then w', description: 'Create new Work Order', category: 'actions' },
  { key: 'n q', label: 'n then q', description: 'Create new Quote', category: 'actions' },
  { key: 'n c', label: 'n then c', description: 'Create new Customer', category: 'actions' },
  { key: 'n v', label: 'n then v', description: 'Create new Vehicle', category: 'actions' },
  { key: 'n b', label: 'n then b', description: 'Create new Blog Article', category: 'actions' },
]

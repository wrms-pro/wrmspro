import type { BaseLayoutProps } from 'fumadocs-ui/layouts/shared'

function Logo() {
  return (
    <span className="flex items-center gap-2">
      <img
        src="/wrms_pro_logo.png"
        alt="WRMS Pro"
        width={126}
        height={20}
        className="h-5 w-auto dark:hidden"
      />
      <img
        src="/wrms_pro_logo_dark.png"
        alt="WRMS Pro"
        width={126}
        height={20}
        className="hidden h-5 w-auto dark:block"
      />
      <span className="rounded-md border border-fd-border px-1.5 py-0.5 text-xs font-medium text-fd-muted-foreground">
        Docs
      </span>
    </span>
  )
}

export function baseOptions(): BaseLayoutProps {
  return {
    nav: {
      title: <Logo />,
      url: '/docs',
    },
    // The app owns light/dark (it sets the `dark` class on <html>); the docs follow it.
    themeSwitch: { enabled: false },
    links: [
      { text: 'WRMS Pro home', url: '/' },
      { text: 'Pricing', url: '/pricing' },
      { text: 'Sign in', url: '/auth/sign-in' },
    ],
  }
}

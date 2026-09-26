import { cn } from '@/lib/utils'

/**
 * The customer portal footer: the workshop's own address and contact details,
 * from Settings -> Workshop. Nothing is shown for a workshop that has not
 * filled them in -- never another business's details in their place.
 */
export function PortalFooter({
  address,
  phone,
  email,
  className,
}: {
  address: string | null
  phone: string | null
  email: string | null
  className?: string
}) {
  if (!address && !phone && !email) return null

  return (
    <footer
      className={cn(
        'mt-auto border-t border-border/40 py-6 text-center text-sm text-muted-foreground',
        className
      )}
    >
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        {address && <p className="whitespace-pre-line">{address}</p>}
        {(phone || email) && (
          <p className={cn(address && 'mt-1')}>
            {phone && (
              <a href={`tel:${phone}`} className="hover:text-foreground transition-colors">
                {phone}
              </a>
            )}
            {phone && email && ' | '}
            {email && (
              <a href={`mailto:${email}`} className="hover:text-foreground transition-colors">
                {email}
              </a>
            )}
          </p>
        )}
      </div>
    </footer>
  )
}

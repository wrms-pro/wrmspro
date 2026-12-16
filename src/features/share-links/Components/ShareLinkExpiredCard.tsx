import { Clock } from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'

/**
 * Shown on public invoice, quote, and inspection share URLs once their expiry date passes.
 */
export function ShareLinkExpiredCard({
  kind,
  workshopName,
  workshopPhone,
  workshopEmail,
}: {
  kind: 'invoice' | 'quote' | 'inspection'
  workshopName?: string | null
  workshopPhone?: string | null
  workshopEmail?: string | null
}) {
  const title =
    kind === 'invoice'
      ? 'This invoice link has expired'
      : kind === 'quote'
        ? 'This quote link has expired'
        : 'This inspection link has expired'

  return (
    <div className="flex min-h-svh items-center justify-center bg-muted/20 p-4">
      <Card className="w-full max-w-md text-center">
        <CardHeader className="items-center space-y-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
            <Clock className="h-6 w-6" />
          </div>
          <CardTitle className="text-xl">{title}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm text-muted-foreground">
          <p>
            For your privacy, this shared link is no longer active. Please contact{' '}
            {workshopName ? (
              <span className="font-medium text-foreground">{workshopName}</span>
            ) : (
              'the workshop'
            )}{' '}
            to request a new link.
          </p>
          {(workshopPhone || workshopEmail) && (
            <div className="flex flex-wrap items-center justify-center gap-3 pt-1 text-xs">
              {workshopPhone && (
                <a
                  href={`tel:${workshopPhone}`}
                  className="font-medium text-brand-text hover:underline"
                >
                  {workshopPhone}
                </a>
              )}
              {workshopEmail && (
                <a
                  href={`mailto:${workshopEmail}`}
                  className="font-medium text-brand-text hover:underline"
                >
                  {workshopEmail}
                </a>
              )}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}

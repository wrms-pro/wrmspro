import { validateHandoffToken } from '@/features/handoff/Actions/handoffActions'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Camera, CheckCircle2, AlertCircle } from 'lucide-react'

interface PageProps {
  params: Promise<{ token: string }>
}

export default async function MobileHandoffPage({ params }: PageProps) {
  const { token } = await params
  const context = await validateHandoffToken(token)

  if (!context.valid) {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center p-4 bg-muted/30">
        <Card className="w-full max-w-md text-center">
          <CardHeader>
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-destructive/10 text-destructive mb-2">
              <AlertCircle className="h-6 w-6" />
            </div>
            <CardTitle>Session Expired</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-sm text-muted-foreground">
              This mobile photo upload link has expired or is invalid. Please request a new link
              from your workshop.
            </p>
          </CardContent>
        </Card>
      </main>
    )
  }

  return (
    <main className="flex min-h-screen flex-col items-center justify-center p-4 bg-muted/30">
      <Card className="w-full max-w-md">
        <CardHeader className="text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-primary/10 text-primary mb-2">
            <Camera className="h-6 w-6" />
          </div>
          <CardTitle>Mobile Photo Upload</CardTitle>
          <p className="text-xs text-muted-foreground mt-1">
            {context.vehicleName} {context.rego ? `(${context.rego})` : ''}
          </p>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="border-2 border-dashed rounded-lg p-8 text-center hover:bg-muted/50 transition-colors cursor-pointer">
            <Camera className="mx-auto h-8 w-8 text-muted-foreground mb-2" />
            <p className="text-sm font-medium">Take a photo or choose from gallery</p>
            <p className="text-xs text-muted-foreground mt-1">
              Images upload directly to the workshop job sheet.
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs text-muted-foreground bg-muted p-3 rounded-md">
            <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
            <span>Secure mobile session linked to active service sheet.</span>
          </div>
        </CardContent>
      </Card>
    </main>
  )
}

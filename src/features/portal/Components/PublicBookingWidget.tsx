'use client'

import { useState, useTransition } from 'react'
import { format } from 'date-fns'
import { Calendar as CalendarIcon, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Calendar } from '@/components/ui/calendar'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Label } from '@/components/ui/label'
import { createPublicBooking } from '@/features/portal/Actions/publicBookingActions'
import { Turnstile } from '@marsidev/react-turnstile'

type Props = {
  orgId: string
  orgName?: string
  turnstileSiteKey?: string
}

export function PublicBookingWidget({ orgId, orgName, turnstileSiteKey }: Props) {
  const [isPending, startTransition] = useTransition()
  const [step, setStep] = useState<1 | 2>(1)

  // Form State
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState('')

  const [date, setDate] = useState<Date>()
  const [time, setTime] = useState('')

  const [make, setMake] = useState('')
  const [model, setModel] = useState('')
  const [year, setYear] = useState('')
  const [plate, setPlate] = useState('')

  const [services, setServices] = useState('')
  const [notes, setNotes] = useState('')

  const [turnstileToken, setTurnstileToken] = useState('')

  const timeSlots = [
    '08:00 AM',
    '09:00 AM',
    '10:00 AM',
    '11:00 AM',
    '01:00 PM',
    '02:00 PM',
    '03:00 PM',
    '04:00 PM',
  ]

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!date || !time) {
      toast.error('Please select a date and time for your booking.')
      return
    }

    startTransition(async () => {
      const result = await createPublicBooking({
        orgId,
        customerName: name,
        email,
        contactNumber: phone,
        preferredDate: date.toISOString(),
        preferredTime: time,
        vehicle: {
          make,
          model,
          year: parseInt(year) || new Date().getFullYear(),
          licensePlate: plate,
        },
        services,
        notes,
        turnstileToken,
      })

      if (result.success) {
        toast.success('Booking requested successfully! We will contact you to confirm.')
        setStep(2)
      } else {
        toast.error(result.error || 'Failed to submit booking.')
      }
    })
  }

  if (step === 2) {
    return (
      <div className="flex flex-col items-center justify-center p-12 text-center bg-card rounded-2xl shadow-xl border border-border/50 max-w-2xl mx-auto">
        <div className="w-16 h-16 bg-emerald-500/20 text-emerald-500 rounded-full flex items-center justify-center mb-6">
          <svg className="w-8 h-8" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
          </svg>
        </div>
        <h2 className="text-2xl font-bold mb-2">Request Received</h2>
        <p className="text-muted-foreground mb-8">
          Thank you for choosing {orgName || 'us'}. Your service request for{' '}
          {date ? format(date, 'PPP') : ''} at {time} has been received. Our team will contact you
          shortly to confirm your booking.
        </p>
        <Button onClick={() => window.location.reload()} variant="outline">
          Book Another Service
        </Button>
      </div>
    )
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="bg-card rounded-2xl shadow-xl border border-border/50 p-6 md:p-8 max-w-4xl mx-auto"
    >
      <div className="mb-8 border-b pb-4">
        <h2 className="text-2xl font-bold tracking-tight">Book Your Vehicle Service</h2>
        <p className="text-muted-foreground mt-1">
          {orgName
            ? `Schedule an appointment with ${orgName}.`
            : 'Select a time and provide your details below.'}
        </p>
      </div>

      <div className="grid gap-8 md:grid-cols-2">
        {/* Left Column: Customer & Date/Time */}
        <div className="space-y-6">
          <div className="space-y-4">
            <h3 className="font-semibold text-lg flex items-center gap-2">
              <span className="flex items-center justify-center w-6 h-6 rounded-full bg-brand/20 text-brand text-xs">
                1
              </span>
              Your Details
            </h3>
            <div className="grid gap-4">
              <div className="space-y-2">
                <Label htmlFor="name">
                  Full Name <span className="text-destructive">*</span>
                </Label>
                <Input
                  id="name"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="John Doe"
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="phone">
                    Contact Number <span className="text-destructive">*</span>
                  </Label>
                  <Input
                    id="phone"
                    required
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="0400 000 000"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="email">
                    Email Address <span className="text-destructive">*</span>
                  </Label>
                  <Input
                    id="email"
                    required
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="john@example.com"
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="space-y-4">
            <h3 className="font-semibold text-lg flex items-center gap-2">
              <span className="flex items-center justify-center w-6 h-6 rounded-full bg-brand/20 text-brand text-xs">
                2
              </span>
              Preferred Time
            </h3>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>
                  Date <span className="text-destructive">*</span>
                </Label>
                <Popover>
                  <PopoverTrigger asChild>
                    <Button
                      variant={'outline'}
                      className={cn(
                        'w-full justify-start text-left font-normal',
                        !date && 'text-muted-foreground'
                      )}
                    >
                      <CalendarIcon className="mr-2 h-4 w-4" />
                      {date ? format(date, 'PPP') : <span>Pick a date</span>}
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent className="w-auto p-0" align="start">
                    <Calendar
                      mode="single"
                      selected={date}
                      onSelect={setDate}
                      disabled={(date) => date < new Date(new Date().setHours(0, 0, 0, 0))}
                      initialFocus
                    />
                  </PopoverContent>
                </Popover>
              </div>
              <div className="space-y-2">
                <Label>
                  Time <span className="text-destructive">*</span>
                </Label>
                <select
                  className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
                  required
                  value={time}
                  onChange={(e) => setTime(e.target.value)}
                >
                  <option value="" disabled>
                    Select time
                  </option>
                  {timeSlots.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>
        </div>

        {/* Right Column: Vehicle & Services */}
        <div className="space-y-6">
          <div className="space-y-4">
            <h3 className="font-semibold text-lg flex items-center gap-2">
              <span className="flex items-center justify-center w-6 h-6 rounded-full bg-brand/20 text-brand text-xs">
                3
              </span>
              Vehicle Details
            </h3>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="plate">Rego / Plate</Label>
                <Input
                  id="plate"
                  value={plate}
                  onChange={(e) => setPlate(e.target.value)}
                  placeholder="ABC-123"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="year">Year</Label>
                <Input
                  id="year"
                  type="number"
                  required
                  value={year}
                  onChange={(e) => setYear(e.target.value)}
                  placeholder="2020"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="make">
                  Make <span className="text-destructive">*</span>
                </Label>
                <Input
                  id="make"
                  required
                  value={make}
                  onChange={(e) => setMake(e.target.value)}
                  placeholder="Toyota"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="model">
                  Model <span className="text-destructive">*</span>
                </Label>
                <Input
                  id="model"
                  required
                  value={model}
                  onChange={(e) => setModel(e.target.value)}
                  placeholder="Corolla"
                />
              </div>
            </div>
          </div>

          <div className="space-y-4">
            <h3 className="font-semibold text-lg flex items-center gap-2">
              <span className="flex items-center justify-center w-6 h-6 rounded-full bg-brand/20 text-brand text-xs">
                4
              </span>
              Service Required
            </h3>
            <div className="space-y-2">
              <Label htmlFor="services">
                What services do you need? <span className="text-destructive">*</span>
              </Label>
              <Input
                id="services"
                required
                value={services}
                onChange={(e) => setServices(e.target.value)}
                placeholder="e.g. Logbook Service, Brake check"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="notes">Additional Notes</Label>
              <Textarea
                id="notes"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Any specific noises, issues, or instructions?"
                className="resize-none h-24"
              />
            </div>
          </div>
        </div>
      </div>

      <div className="mt-10 flex flex-col sm:flex-row items-center justify-between gap-4 border-t pt-6">
        <div>
          {turnstileSiteKey && (
            <Turnstile siteKey={turnstileSiteKey} onSuccess={setTurnstileToken} />
          )}
        </div>
        <Button
          size="lg"
          type="submit"
          disabled={isPending || (turnstileSiteKey ? !turnstileToken : false)}
          className="w-full sm:w-auto h-12 px-8"
        >
          {isPending && <Loader2 className="mr-2 h-5 w-5 animate-spin" />}
          Request Booking
        </Button>
      </div>
    </form>
  )
}

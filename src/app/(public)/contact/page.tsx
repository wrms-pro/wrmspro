'use client'

import { useState } from 'react'
import Link from 'next/link'
import {
  MapPin,
  Phone,
  Mail,
  Clock,
  Send,
  MessageSquare,
  Loader2,
  CheckCircle2,
} from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Label } from '@/components/ui/label'
import { AuthLogo } from '@/components/auth-logo'
import { SITE_CONTACT } from '@/lib/site-contact'

export default function ContactPage() {
  const [firstName, setFirstName] = useState('')
  const [lastName, setLastName] = useState('')
  const [email, setEmail] = useState('')
  const [company, setCompany] = useState('')
  const [message, setMessage] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [sent, setSent] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setError(null)
    if (!firstName.trim()) {
      setError('First name is required.')
      return
    }
    if (!email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError('Please enter a valid email address.')
      return
    }
    if (message.trim().length < 5) {
      setError('Please enter a message of at least 5 characters.')
      return
    }

    setSubmitting(true)
    try {
      const res = await fetch('/api/public/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ firstName, lastName, email, company, message }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        const msg =
          typeof data?.error === 'string'
            ? data.error
            : `Unable to send right now. Please email ${SITE_CONTACT.email} or call ${SITE_CONTACT.phone}.`
        setError(msg)
        toast.error(msg)
        return
      }
      setSent(true)
      setFirstName('')
      setLastName('')
      setEmail('')
      setCompany('')
      setMessage('')
      toast.success("Message sent! We'll get back to you shortly.")
    } catch {
      const msg = `Unable to send right now. Please email ${SITE_CONTACT.email} or call ${SITE_CONTACT.phone}.`
      setError(msg)
      toast.error(msg)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="min-h-screen bg-background selection:bg-brand/30 text-foreground overflow-hidden">
      {/* Navigation */}
      <nav className="fixed top-0 z-50 w-full glass-panel border-b border-border/40 transition-all">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <Link
            href="/"
            aria-label="WRMS Pro home"
            className="flex items-center gap-2 rounded-md focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand"
          >
            <AuthLogo alt="WRMS Pro" />
          </Link>
          <div className="hidden md:flex items-center gap-8 text-sm font-medium text-muted-foreground">
            <Link href="/#features" className="hover:text-foreground transition-colors">
              Features
            </Link>
            <Link href="/pricing" className="hover:text-foreground transition-colors">
              Pricing
            </Link>
            <Link href="/contact" className="text-foreground font-semibold">
              Contact
            </Link>
          </div>
          <div className="flex items-center gap-4">
            <Link
              href="/auth/sign-in"
              className="text-sm font-medium hover:text-brand-text transition-colors"
            >
              Sign In
            </Link>
            <Button
              asChild
              className="rounded-full shadow-lg shadow-brand/20 hover:shadow-brand/30 transition-all"
            >
              <Link href="/auth/sign-up">Get Started</Link>
            </Button>
          </div>
        </div>
      </nav>

      <main className="pt-32 pb-24 relative z-10">
        <div className="absolute top-0 right-0 h-[600px] w-[600px] bg-brand/10 rounded-full blur-[120px] pointer-events-none -translate-y-1/2 translate-x-1/3" />
        <div className="absolute bottom-0 left-0 h-[500px] w-[500px] bg-chart-4/10 rounded-full blur-[100px] pointer-events-none translate-y-1/2 -translate-x-1/3" />

        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 relative z-10">
          <div className="text-center max-w-3xl mx-auto mb-16">
            <div className="inline-flex h-16 w-16 items-center justify-center rounded-2xl bg-brand/10 text-brand-text mb-6">
              <MessageSquare className="h-8 w-8" />
            </div>
            <h1 className="text-4xl md:text-6xl font-extrabold tracking-tight mb-6">
              Get in touch
            </h1>
            <p className="text-xl text-muted-foreground leading-relaxed">
              Whether you have a question about features, pricing, or anything else, our team is
              ready to answer all your questions.
            </p>
          </div>

          <div className="grid lg:grid-cols-2 gap-12 max-w-6xl mx-auto">
            {/* Contact Info */}
            <div className="space-y-8">
              <div className="glass p-8 rounded-3xl h-full border-border/50 shadow-xl shadow-background/5">
                <h3 className="text-2xl font-bold mb-8">Contact Information</h3>

                <div className="space-y-8">
                  <div className="flex gap-5">
                    <div className="flex-shrink-0 h-12 w-12 rounded-xl bg-brand/10 flex items-center justify-center text-brand-text">
                      <Mail className="h-6 w-6" />
                    </div>
                    <div>
                      <h4 className="text-lg font-semibold mb-1">Email Us</h4>
                      <p className="text-muted-foreground mb-1">
                        Our friendly team is here to help.
                      </p>
                      <a
                        href={`mailto:${SITE_CONTACT.email}`}
                        className="text-brand-text font-medium hover:underline"
                      >
                        {SITE_CONTACT.email}
                      </a>
                    </div>
                  </div>

                  <div className="flex gap-5">
                    <div className="flex-shrink-0 h-12 w-12 rounded-xl bg-chart-2/10 flex items-center justify-center text-chart-2">
                      <MapPin className="h-6 w-6" />
                    </div>
                    <div>
                      <h4 className="text-lg font-semibold mb-1">Visit Us</h4>
                      <p className="text-foreground font-medium">
                        {SITE_CONTACT.address.line1}
                        <br />
                        {SITE_CONTACT.address.line2}
                      </p>
                    </div>
                  </div>

                  <div className="flex gap-5">
                    <div className="flex-shrink-0 h-12 w-12 rounded-xl bg-chart-3/10 flex items-center justify-center text-chart-3">
                      <Phone className="h-6 w-6" />
                    </div>
                    <div>
                      <h4 className="text-lg font-semibold mb-1">Call Us</h4>
                      <p className="text-muted-foreground mb-1">
                        {SITE_CONTACT.hours.shortSummary} ({SITE_CONTACT.timezoneLabel})
                      </p>
                      <a
                        href={SITE_CONTACT.phoneHref}
                        className="text-foreground font-medium hover:text-brand-text transition-colors"
                      >
                        {SITE_CONTACT.phone}
                      </a>
                    </div>
                  </div>

                  <div className="flex gap-5">
                    <div className="flex-shrink-0 h-12 w-12 rounded-xl bg-chart-4/10 flex items-center justify-center text-chart-4">
                      <Clock className="h-6 w-6" />
                    </div>
                    <div>
                      <h4 className="text-lg font-semibold mb-1">Support Hours</h4>
                      <p className="text-muted-foreground">
                        {SITE_CONTACT.hours.days}
                        <br />
                        {SITE_CONTACT.hours.start} – {SITE_CONTACT.hours.end}{' '}
                        {SITE_CONTACT.timezoneLabel}
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Contact Form */}
            <div>
              <div className="glass p-8 rounded-3xl border-brand/20 shadow-2xl shadow-brand/5">
                {sent && (
                  <div
                    role="status"
                    className="mb-6 flex items-center gap-2 rounded-xl border border-brand/30 bg-brand/10 px-4 py-3 text-sm text-brand-text"
                  >
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    <span>Thanks for reaching out — our team has received your message.</span>
                  </div>
                )}
                {error && (
                  <div
                    role="alert"
                    className="mb-6 rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive-text"
                  >
                    {error}
                  </div>
                )}
                <form className="space-y-6" onSubmit={handleSubmit} noValidate>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                    <div className="space-y-2">
                      <Label htmlFor="first-name">First name</Label>
                      <Input
                        id="first-name"
                        required
                        value={firstName}
                        onChange={(e) => setFirstName(e.target.value)}
                        placeholder="John"
                        className="h-12 bg-background/50"
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="last-name">Last name</Label>
                      <Input
                        id="last-name"
                        value={lastName}
                        onChange={(e) => setLastName(e.target.value)}
                        placeholder="Doe"
                        className="h-12 bg-background/50"
                      />
                    </div>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="email">Email address</Label>
                    <Input
                      id="email"
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="name@yourworkshop.com.au"
                      className="h-12 bg-background/50"
                    />
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="company">Company / Workshop Name</Label>
                    <Input
                      id="company"
                      value={company}
                      onChange={(e) => setCompany(e.target.value)}
                      placeholder="JD Auto Repair"
                      className="h-12 bg-background/50"
                    />
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="message">Message</Label>
                    <Textarea
                      id="message"
                      required
                      value={message}
                      onChange={(e) => setMessage(e.target.value)}
                      placeholder="How can we help you?"
                      className="min-h-[150px] resize-none bg-background/50 p-4"
                    />
                  </div>

                  <Button
                    type="submit"
                    disabled={submitting}
                    className="w-full h-12 rounded-xl shadow-lg shadow-brand/20"
                  >
                    {submitting ? (
                      <>
                        Sending <Loader2 className="ml-2 h-4 w-4 animate-spin" />
                      </>
                    ) : (
                      <>
                        Send Message <Send className="ml-2 h-4 w-4" />
                      </>
                    )}
                  </Button>

                  <p className="text-xs text-center text-muted-foreground">
                    By submitting this form, you agree to our privacy policy and terms of service.
                  </p>
                </form>
              </div>
            </div>
          </div>
        </div>
      </main>

      {/* Footer */}
      <footer className="border-t border-border/40 py-12 bg-background relative z-10">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col md:flex-row justify-between items-center gap-4">
            <Link
              href="/"
              aria-label="WRMS Pro home"
              className="flex items-center gap-2 rounded-md focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand"
            >
              <AuthLogo alt="WRMS Pro" />
            </Link>
            <div className="flex gap-6 text-sm text-muted-foreground font-medium">
              <Link href="/terms" className="hover:text-brand-text transition-colors">
                Terms
              </Link>
              <Link href="/privacy" className="hover:text-brand-text transition-colors">
                Privacy
              </Link>
              <Link href="/contact" className="hover:text-brand-text transition-colors">
                Contact
              </Link>
              <Link href="/docs" className="hover:text-brand-text transition-colors">
                Docs
              </Link>
            </div>
            <span className="text-center text-sm text-muted-foreground md:text-right">
              © {new Date().getFullYear()} {SITE_CONTACT.companyName}. All rights reserved.
              <br />
              <span className="text-xs">
                {SITE_CONTACT.address.singleLine} ·{' '}
                <a
                  href={SITE_CONTACT.phoneHref}
                  className="hover:text-brand-text transition-colors"
                >
                  {SITE_CONTACT.phone}
                </a>{' '}
                ·{' '}
                <a
                  href={`mailto:${SITE_CONTACT.email}`}
                  className="hover:text-brand-text transition-colors"
                >
                  {SITE_CONTACT.email}
                </a>
              </span>
            </span>
          </div>
        </div>
      </footer>
    </div>
  )
}

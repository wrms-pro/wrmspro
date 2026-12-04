import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { apiError } from '@/lib/api-error'
import { getFromAddress, sendMail } from '@/lib/email'
import { rateLimit } from '@/lib/rate-limit'
import { getSupportRecipient } from '@/lib/support'
import { escapeHtml } from '@/features/support/Lib/supportRequest'

const contactSchema = z.object({
  firstName: z.string().trim().min(1, 'First name is required').max(100),
  lastName: z.string().trim().max(100).optional().default(''),
  email: z.string().trim().email('Please enter a valid email address').max(254),
  company: z.string().trim().max(160).optional().default(''),
  message: z.string().trim().min(5, 'Please enter a message of at least 5 characters').max(5000),
})

export async function POST(request: NextRequest) {
  const limited = await rateLimit(request, { limit: 5, windowMs: 60_000 })
  if (limited) return limited

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 })
  }

  const parsed = contactSchema.safeParse(body)
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0]?.message || 'Please check the form fields.'
    return NextResponse.json({ error: firstIssue }, { status: 400 })
  }

  const { firstName, lastName, email, company, message } = parsed.data
  const fullName = [firstName, lastName].filter(Boolean).join(' ')
  const html = `
    <div style="font-family: sans-serif; max-width: 640px; margin: 0 auto;">
      <h2 style="margin: 0 0 8px;">New website contact enquiry</h2>
      <table style="font-size: 14px; border-collapse: collapse; margin-bottom: 16px;">
        <tr><td style="padding: 4px 12px 4px 0; color: #666;">Name</td><td>${escapeHtml(fullName)}</td></tr>
        <tr><td style="padding: 4px 12px 4px 0; color: #666;">Email</td><td>${escapeHtml(email)}</td></tr>
        ${company ? `<tr><td style="padding: 4px 12px 4px 0; color: #666;">Workshop</td><td>${escapeHtml(company)}</td></tr>` : ''}
      </table>
      <div style="white-space: pre-wrap; line-height: 1.5; color: #111;">${escapeHtml(message)}</div>
    </div>
  `

  try {
    const [from, to] = await Promise.all([getFromAddress(), getSupportRecipient()])
    await sendMail({
      from,
      to,
      subject: `[Contact] ${fullName}${company ? ` (${company})` : ''}`,
      html,
    })
  } catch (error) {
    return apiError(error, {
      fallback: 'Unable to send your message right now. Please email or call us directly.',
      status: 502,
      context: { route: 'public-contact' },
    })
  }

  return NextResponse.json({ sent: true })
}

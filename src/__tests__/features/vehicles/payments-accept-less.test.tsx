import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { PaymentsSection } from '@/features/vehicles/Components/service-detail/PaymentsSection'

const onAcceptLess = vi.fn()

type P = { id: string; amount: number; date: string; method: string; note: string | null }

function renderSection({
  payments = [],
  total = 1100,
  allowed = true,
  cancelled = false,
}: {
  payments?: P[]
  total?: number
  allowed?: boolean
  cancelled?: boolean
} = {}) {
  const paid = payments.reduce((sum, p) => sum + p.amount, 0)
  return render(
    <PaymentsSection
      payments={payments as never}
      paymentStatus={paid >= total ? 'paid' : paid ? 'partial' : 'unpaid'}
      manuallyPaid={false}
      totalPaid={paid}
      displayTotal={total}
      balanceDue={Math.max(0, total - paid)}
      currencyCode="AUD"
      onCreatePayment={async () => true}
      onDeletePayment={vi.fn()}
      onTogglePaid={vi.fn()}
      paymentLoading={false}
      deletingPayment={null}
      cancelled={cancelled}
      onAcceptLess={allowed ? onAcceptLess : undefined}
    />
  )
}

beforeEach(() => {
  onAcceptLess.mockReset()
  onAcceptLess.mockResolvedValue(true)
})

describe('PaymentsSection Accept less UI', () => {
  it('keeps Accept less collapsed as a quiet link until clicked', () => {
    renderSection()
    expect(screen.queryByLabelText('Amount accepted')).toBeNull()

    fireEvent.click(screen.getByTestId('accept-less-link'))
    expect(screen.getByLabelText('Amount accepted')).toBeInTheDocument()
  })

  it('previews discount + payment in AUD and submits to onAcceptLess', async () => {
    renderSection()
    fireEvent.click(screen.getByTestId('accept-less-link'))
    fireEvent.change(screen.getByLabelText('Amount accepted'), { target: { value: '990' } })

    expect(screen.getByTestId('accept-less-preview')).toHaveTextContent(
      '$110.00 comes off the invoice and $990.00 is recorded as a payment.'
    )
    fireEvent.click(screen.getByRole('button', { name: 'Accept $990.00' }))
    await vi.waitFor(() => expect(onAcceptLess).toHaveBeenCalled())
    expect(onAcceptLess.mock.calls[0][0]).toMatchObject({ amount: 990, method: 'other' })
  })

  it('refuses an amount not below the invoice total locally', () => {
    renderSection()
    fireEvent.click(screen.getByTestId('accept-less-link'))
    fireEvent.change(screen.getByLabelText('Amount accepted'), { target: { value: '1100' } })
    fireEvent.click(screen.getByRole('button', { name: 'Accept $1,100.00' }))

    expect(screen.getByRole('alert')).toHaveTextContent('The invoice total is $1,100.00.')
    expect(onAcceptLess).not.toHaveBeenCalled()
  })

  it('shows already-paid amount and reduces new payment accordingly', () => {
    renderSection({
      payments: [{ id: 'p1', amount: 300, date: '2026-12-01', method: 'card', note: null }],
    })
    fireEvent.click(screen.getByTestId('accept-less-link'))
    expect(screen.getByText('Already paid: $300.00')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Amount accepted'), { target: { value: '990' } })
    expect(screen.getByTestId('accept-less-preview')).toHaveTextContent(
      '$690.00 is recorded as a payment.'
    )
  })

  it('hides Accept less when locked, paid in full, or cancelled', () => {
    const { rerender } = render(
      <PaymentsSection
        payments={[]}
        paymentStatus="unpaid"
        manuallyPaid={false}
        totalPaid={0}
        displayTotal={1100}
        balanceDue={1100}
        currencyCode="AUD"
        onCreatePayment={async () => true}
        onDeletePayment={vi.fn()}
        onTogglePaid={vi.fn()}
        paymentLoading={false}
        deletingPayment={null}
      />
    )
    expect(screen.queryByTestId('accept-less-link')).toBeNull()

    rerender(
      <PaymentsSection
        payments={
          [{ id: 'p1', amount: 1100, date: '2026-12-01', method: 'card', note: null }] as never
        }
        paymentStatus="paid"
        manuallyPaid={false}
        totalPaid={1100}
        displayTotal={1100}
        balanceDue={0}
        currencyCode="AUD"
        onCreatePayment={async () => true}
        onDeletePayment={vi.fn()}
        onTogglePaid={vi.fn()}
        paymentLoading={false}
        deletingPayment={null}
        onAcceptLess={onAcceptLess}
      />
    )
    expect(screen.queryByTestId('accept-less-link')).toBeNull()

    rerender(
      <PaymentsSection
        payments={[]}
        paymentStatus="unpaid"
        manuallyPaid={false}
        totalPaid={0}
        displayTotal={1100}
        balanceDue={1100}
        currencyCode="AUD"
        onCreatePayment={async () => true}
        onDeletePayment={vi.fn()}
        onTogglePaid={vi.fn()}
        paymentLoading={false}
        deletingPayment={null}
        cancelled
        onAcceptLess={onAcceptLess}
      />
    )
    expect(screen.queryByTestId('accept-less-link')).toBeNull()
  })
})

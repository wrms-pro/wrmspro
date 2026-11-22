# ADR-038: 6-Stage Work Order Lifecycle Architecture and Portal Payment & Queue Separation

## Status
Accepted / Awaiting Owner Formal Sign-Off

## Context
The legacy reference architecture utilized a simplified 3-stage work order state model: `Pending`, `In Progress`, and `Completed`. In real-world Australian automotive workshop operations, this 3-stage paradigm is inadequate for handling:
1. Lead and quote capture prior to confirmed workshop bay scheduling.
2. Distinct booking and intake phases (e.g. key drop-off, pre-inspection).
3. Floor execution by technicians vs. administrative quality review, road testing, and invoicing approval.
4. Distinguishing between a successfully completed job (where an invoice is finalized and payable in the customer portal) and a cancelled work order (which must retain complete audit records, line items, and parts history without ever deleting data).

WRMS Pro natively features a 6-stage lifecycle:
- `lead`: Inbound inquiry or unconfirmed job estimate.
- `booked`: Confirmed workshop schedule, bay reservation, technician allocation.
- `in_progress`: Active floor operations, clocking in/out, diagnostic scans, part consumption.
- `review`: Quality assurance check, road test completion, final billing review.
- `completed`: Work completed, invoice snapshot locked and payable in the customer portal, dropped from active technician execution queues.
- `cancelled`: Work terminated/rejected. Zero data destruction: all records, audit logs, and notes are preserved; technician allocations are released.

In Wave 1 (`WorkOrderStatus`), customizable tenant statuses are categorized into stages so workshops can define custom workflow labels (e.g., "Waiting on Parts", "Road Testing", "Ready for Collection") while the system continues to enforce predictable stage-level invariants.

## Decision
1. **Preserve the 6-Stage Lifecycle**: WRMS Pro retains the 6 system stages (`lead`, `booked`, `in_progress`, `review`, `completed`, `cancelled`).
2. **Custom Status Stage Mapping**: Every custom tenant status (`WorkOrderStatus`) must declare a parent stage. Transitioning a job to a custom status enforces that the target status belongs to the expected lifecycle stage.
3. **Portal Invoicing Invariant**: Moving a job to the `completed` stage seals the service record, triggers invoice finalization, and makes the invoice immediately payable in the customer self-service portal (`/portal/[orgId]/invoices`).
4. **Queue Separation**: Technicians' active floor queues filter strictly for active jobs (`in_progress`, `review`), automatically dropping jobs once marked `completed` or `cancelled`.
5. **Zero Data Destruction on Cancellation**: Setting a job to `cancelled` strictly updates the status and customStatus fields; no service records, findings, time entries, or line items are ever deleted.

## Consequences
- **Positive**: Complete compliance with Australian Consumer Law and accounting audit requirements (ATO); full transparency for workshop staff and customers.
- **Positive**: Technicians focus only on pending work; customers see clear, real-time status transitions.
- **Owner Action Required**: Documented in `APPROVALS_REQUIRED.md` for explicit owner sign-off.

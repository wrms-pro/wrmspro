# ADR-039: Work Order Stage Architecture, Custom Status Inheritance, and Lifecycle Invariants

## Status
Accepted / Awaiting Owner Formal Sign-Off

## Context
Automotive workshop management requires both operational flexibility for technicians and service advisors on the workshop floor, and strict structural invariants for financial integrity, statutory compliance (Australian Consumer Law / ATO), and customer portal transparency.

Historical codebase analysis:
- **WRMS Pro at `fa84a3c`**: Defined a 7-status transition graph in `src/lib/work-order-status.ts` (`pending`, `in-progress`, `paused`, `waiting-parts`, `waiting-approval`, `completed`, `cancelled`). It prevented the catastrophic `pending -> completed` jump that would otherwise raise an invoice against work that was never started.
- **Wave 1 Implementation**: Introduced tenant-customizable workflow statuses (`WorkOrderStatus`) organized under a fixed 3-stage model (`pending`, `in-progress`, `completed`).
- **External Reference (TorqVoice ELv2)**: Implemented 6 arbitrary stages (`lead`, `booked`, `in_progress`, `review`, `completed`, `cancelled`).

To achieve complete module parity without compromising database integrity or business logic, WRMS Pro reconciles the architecture by preserving the 7-status transition state machine as the source of truth, organizing custom workflow statuses under the 3 macro stages, and enforcing stage-level transition inheritance and portal/queue separation.

---

## Decision

### 1. Reconciled 3-Stage Hierarchy
WRMS Pro groups all work order execution under three invariant macro stages:
- `pending`: Intake, triage, quote approval, bay scheduling.
- `in-progress`: Active floor operations, parts waiting, customer authorization holds, QA review.
- `completed`: Terminal execution state (job complete or abandoned).

### 2. Transition Graph & Custom Status Inheritance
The transition graph in `src/lib/work-order-status.ts` remains the strict source of truth.
Custom statuses defined by an organisation inherit the transition constraints of their parent stage:
- **No Pending -> Completed Bypass**: A work order in `pending` (or holding a custom status in the `pending` stage) **cannot** transition directly to `completed` or any custom status belonging to the `completed` stage.
- **Reopen Paths**: Reopening from `completed` is legal only to `pending` (return to intake queue) or `in-progress` (re-open bay operations). Reopening from `cancelled` is legal only to `pending`.
- **Cancelled Invariant**: Moving to `cancelled` is terminal. It halts all labor clocks, leaves technician execution queues, and never generates or exposes a payable invoice.

### 3. Invoice Integrity & Non-Duplication
- Invoice synchronization is owned by `retotalServiceRecord(recordId, orgId, tx)`.
- Totals are upserted into `invoices` with `where: { serviceRecordId }`.
- Transitioning to `completed` exposes the invoice to the customer portal (`/portal/[orgId]/invoices`) as payable.
- Reopening a completed job removes it from the portal payable invoices view; subsequent re-completion updates the existing invoice row via upsert and **never creates duplicate invoice records**.

### 4. Technician Queue Separation
- Floor execution queues and kiosk interfaces filter strictly for non-terminal jobs (`isOpen(status)`: `pending`, `in-progress`, `paused`, `waiting-parts`, `waiting-approval`).
- Jobs marked `completed` or `cancelled` are immediately dropped from active technician queues.
- `cancelled` work orders delete zero rows: all inspection findings, parts consumption, and technician notes are permanently preserved for audit and compliance.

### 5. Labor Clock Accrual Semantics
- `isActiveWork(status)` returns `true` only for `in-progress`.
- Built-in holds (`paused`, `waiting-parts`, `waiting-approval`) pause the clock (`isActiveWork = false`, `isBlocked = true`).
- Custom statuses under `in-progress` default to **blocked** (clock paused) unless explicitly configured as active work (`activeWork: true`).

---

## Architectural Mapping & Migration Tables

### Table 1: 7-Status Native Baseline -> Reconciled Stage Architecture
| Pre-existing Status (`fa84a3c`) | Reconciled Stage (`STAGES`) | Default Clock State | Terminal? | Billable? | Customer Portal Exposure | Active Tech Queue |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `pending` | `pending` | Paused (`isActiveWork = false`) | No | No | Active Job (Status only, no payable invoice) | Queue (Intake) |
| `in-progress` | `in-progress` | Running (`isActiveWork = true`) | No | No | Active Job (Status only, no payable invoice) | Active Execution |
| `paused` | `in-progress` | Paused (`isActiveWork = false`) | No | No | Active Job (Status only, no payable invoice) | Active (Paused) |
| `waiting-parts` | `in-progress` | Paused (`isBlocked = true`) | No | No | Active Job (Status only, no payable invoice) | Active (Parts Hold) |
| `waiting-approval` | `in-progress` | Paused (`isBlocked = true`) | No | No | Active Job (Status only, no payable invoice) | Active (Approval Hold) |
| `completed` | `completed` | Stopped (`isActiveWork = false`) | Yes | Yes | Payable Invoice Exposed (`/portal/.../invoices`) | Excluded (Closed) |
| `cancelled` | `completed` (terminal) | Stopped (`isActiveWork = false`) | Yes | No | Excluded (Never payable, non-billable) | Excluded (Zero deletions) |

### Table 2: 6-Stage Reference -> Reconciled Stage Architecture Migration
| External Reference (TorqVoice) | Reconciled Native Stage | Native Status Target | Clock State | Revenue Report Impact |
| :--- | :--- | :--- | :--- | :--- |
| `lead` | `pending` | `pending` | Paused | Excluded |
| `booked` | `pending` | `pending` | Paused | Excluded |
| `in_progress` | `in-progress` | `in-progress` | Running | Excluded (WIP) |
| `review` | `in-progress` | `paused` / `waiting-approval` | Paused | Excluded (QA review) |
| `completed` | `completed` | `completed` | Stopped | Included as earned revenue |
| `cancelled` | `completed` (terminal) | `cancelled` | Stopped | Excluded (Zero revenue, zero deletions) |

### Table 3: Unknown / External Fallback Mapping
| Input Status Value | Target Reconciled Stage | Target Base Status | Invariant Reason |
| :--- | :--- | :--- | :--- |
| Unrecognized / Legacy string | `pending` | `pending` | Safely defaults to `pending` with paused clock and no portal billing, preventing stranded records while enabling staff correction |

---

## Consequences & Compliance
- **ATO & Australian Consumer Law**: Clear audit trail with zero destructive data loss; invoices cannot be issued for work that was never performed.
- **Customer Experience**: Customer portal displays clear progress stages without confusing un-finalized work orders with payable tax invoices.
- **Auditing**: Re-completion idempotently updates existing invoice records without inflating invoice sequences or ledger totals.

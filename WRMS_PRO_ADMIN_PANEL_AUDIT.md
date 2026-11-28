# WRMS Pro — Admin Panel & Platform Administration Audit

**Audit Date:** 21 November 2026  
**Auditor Role:** Principal Software Architect & Application Security Auditor  
**Scope:** `/admin`, `/settings`, organization administration, user management, RBAC, platform license inspector, and audit logging.

---

## 1. Architecture & Access Control
The WRMS Pro administrative interface operates on two distinct tiers:
1. **Workshop / Tenant Administration (`/settings/*`)**:
   - Scoped strictly to the authenticated user's active workshop (`organizationId`).
   - Accessible to workshop roles: `owner`, `admin`, `manager`.
2. **Platform Superadmin (`/admin/*`)**:
   - Cross-organization platform management.
   - Enforced by `requireSuperAdmin()` in `src/lib/auth/super-admin.ts`.
   - Never exposes arbitrary cross-tenant data without explicit superadmin authentication and dedicated audit trails.

---

## 2. Organization Administration Workflows
- **Workshop Creation (`createNewOrganization`)**:
  - Enforces `hasUserConsumedTrial(userId)`: if a user already consumed a 14-day trial, subsequent organizations receive `trialDays: 0` unless upgraded via paid Stripe checkout.
  - Automatically provisions default labor presets, tax rates (10% GST), work order statuses, and currency formatting (`AUD`).
- **Organization Settings (`/settings/workshop`, `/settings/company`)**:
  - Validated via `withTenant(organizationId)` with strict authorization checks.
  - Controls workshop name, ABN, address, contact email, default labor rates, opening hours, and timezone.
- **Organization Switching (`setActiveOrganization`)**:
  - Validates user membership in the target organization before switching active session context.
  - Prevents session hijacking across unrelated workshops.

---

## 3. Team Management, Roles & RBAC
- **Defined Roles**:
  - `owner`: Full control, billing, subscription upgrades, organization deletion.
  - `admin`: Operational and settings management, team invitations, rates.
  - `manager`: Service advisor and workshop management, quotes, invoices, schedules.
  - `technician`: Job execution, inspections, timesheet entries, part requests.
  - `accountant`: Financial reporting, invoice reconciliations, payments.
- **Backend Enforcement**:
  - Hiding menu items in the frontend is accompanied by server-side authorization:
    ```typescript
    await requirePermission(organizationId, 'manage_team')
    ```
  - Direct API invocation by unauthorized roles throws `PermissionDeniedError` with HTTP 403.
- **Employee Limits & Additional User Billing**:
  - Plan limits:
    - Starter: 2 users
    - Small: 5 users
    - Team: 10 users
    - Large: Unlimited / 25+ users
  - Additional users beyond plan limits require Stripe additional-user subscription seat billing ($15/user/month).

---

## 4. Platform Oversight & Superadmin Tools (`/admin`)
- **Organization Oversight (`/admin/organizations`)**:
  - Lists all provisioned workshops, creation dates, active user counts, and license statuses.
- **License & Subscription Inspector (`/admin/settings`, `/settings/license`)**:
  - Inspects active Stripe subscription ID, plan tier, trial start/end, and license key validation.
  - Verified by `license-validate-action.test.ts`.
- **System Audit Logs (`/audit-log`)**:
  - Records administrative mutations with timestamp, actor ID, action type, IP address, and target resource.
  - Read access strictly requires administrative permissions (verified by `audit-read-requires-settings.test.ts`).

---

## 5. Security & Isolation Verdict
- **Tenant Isolation**: Verified clean. Zero cross-organization leakage detected in administrative endpoints.
- **Mutation Safety**: All administrative actions are wrapped in transactional `withTenant` blocks.
- **Status**: **VERIFIED & SECURE**.

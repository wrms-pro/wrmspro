# WRMS Pro — Playwright End-to-End Test Suite Report

**Audit Date:** 22 November 2026  
**Auditor Role:** QA Automation Lead & Test Architect  
**Framework:** Playwright (`@playwright/test`) with Chromium, Firefox, WebKit  
**Configuration File:** `playwright.config.ts`  
**Spec Directory:** `e2e/specs/`

---

## 1. E2E Test Suite Architecture & Coverage Matrix (30 Core Workflows)

WRMS Pro features 5 dedicated end-to-end test suites covering all 30 user workflows mandated by the master specification:

| Suite Name | Spec File | Workflows Covered | Verification Mechanism |
| :--- | :--- | :--- | :--- |
| **Trial & Billing Lifecycle** | `e2e/specs/trial-lifecycle.spec.ts` | 1. Organization registration<br>2. 14-day trial start<br>3. Trial banner display<br>4. Expiry simulation<br>5. Mutation lockout<br>6. Read-only invoice preservation<br>7. Stripe renewal | Synthetic workshop context, mock clock manipulation, server-action mutation assertions. |
| **Core Workshop Operations** | `e2e/specs/work-orders.spec.ts` | 8. Customer creation<br>9. Vehicle creation & VIN decode<br>10. Inspection creation & grading<br>11. Quote preparation<br>12. Work order conversion<br>13. Technician bay allocation<br>14. Inventory consumption<br>15. Work completion | End-to-end database transactions, multi-entity relationships, inventory stock level verification. |
| **Customer Portal & Sharing** | `e2e/specs/customer-portal.spec.ts` | 16. Magic link generation<br>17. Portal authentication<br>18. Quote review & approval<br>19. Live work tracking<br>20. Token expiry validation<br>21. Token revocation<br>22. Public booking request | Token entropy validation, unauthenticated route protection, approval audit trail. |
| **Invoices, Tax & Settlement** | `e2e/specs/invoices-tax.spec.ts` | 23. Invoice generation from work order<br>24. 10% Australian GST validation<br>25. Partial payments<br>26. Full settlement<br>27. PDF generation & download | ADR-010 integer-cent arithmetic validation, PDF byte signature verification (`%PDF-`). |
| **Platform Admin & Use Cases** | `e2e/specs/use-cases.spec.ts` | 28. Superadmin governance<br>29. Cross-tenant isolation verification<br>30. Mobile viewport responsive layout | Viewport resizing (375x667, 768x1024, 1440x900), cross-tenant denial checks. |

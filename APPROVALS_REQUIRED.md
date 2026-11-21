# WRMS Pro — Outstanding Production Approvals & Operational Decisions

This document lists all pending operational, infrastructure, and commercial decisions that require explicit authorization prior to production execution.

---

## Approval Item 1: Set GitHub Repository to Private
- **Target**: `https://github.com/wrms-pro/wrmspro`
- **Action**: Change repository visibility from **Public** to **Private** in GitHub repository settings.
- **Reason**: Repository currently exposes proprietary source code and historical commit logs containing sensitive configuration references (Rule R2).
- **Risk**: None to operational systems. Amplify deployment has direct IAM / GitHub app integration.
- **Rollback**: Repository visibility can be modified in GitHub settings.
- **Verification**: `curl -I https://github.com/wrms-pro/wrmspro` returns HTTP 404/302 when unauthenticated.

---

## Approval Item 2: Production Credential Rotation
- **Target**: AWS RDS PostgreSQL master password, Better Auth Secret, Stripe Live Webhook secret.
- **Proposed Values**: Cryptographically generated 64-character tokens.
- **Reason**: Historical commits prior to `58ac079` contained configuration strings in `src/lib/env.ts`.
- **Risk**: Temporary downtime during credential update if not applied simultaneously in RDS and Amplify environment variables.
- **Prerequisites**: Perform during low-traffic maintenance window.
- **Backup Plan**: Retain existing credentials until new credentials are confirmed working.
- **Rollback**: Restore previous environment variable values in Amplify Console.
- **Verification**: Authenticate to application and execute `/api/health`.

---

## Approval Item 3: Add Route 53 DNS Record for `app.wrmspro.com.au`
- **Target**: Route 53 Hosted Zone `Z08111712QNBS16MPP55Z` for `wrmspro.com.au.`
- **Action**: Create CNAME record for `app.wrmspro.com.au`.
- **Proposed Value**: `d52y314qk6bhe.amplifyapp.com` (or CloudFront custom domain target provided by Amplify).
- **Reason**: Currently `https://app.wrmspro.com.au/` fails with NXDOMAIN because no DNS record exists in Route 53.
- **Risk**: Zero risk to existing apex domain `wrmspro.com.au`.
- **Rollback**: Delete the CNAME record.
- **Verification**: `nslookup app.wrmspro.com.au` resolves to Amplify endpoint.

---

## Approval Item 4: Fix Amplify Environment Variable Typo (`SMTP_SECURE`)
- **Target**: AWS Amplify Application `wrmspro-sydney` (`d52y314qk6bhe`) Environment Variables.
- **Current State**: Keys `"Variable": "SMTP_SECURE"` and `"Value": "true"` exist as two separate invalid keys.
- **Action**: Add single valid environment variable: `SMTP_SECURE` = `"true"`, and delete the malformed split keys.
- **Reason**: Ensures secure TLS (port 465) for Amazon SES transactional email dispatch.
- **Risk**: Minimal. SES fallback already handles standard connections.
- **Rollback**: Re-enter previous values if needed.
- **Verification**: Trigger password reset email from `/auth/forgot-password`.

---

## Approval Item 5: Marketing Self-Hosting Messaging Reconciliation
- **Target**: Public Homepage (`src/app/(public)/page.tsx`) vs `README.md`.
- **Current State**: README clearly states WRMS Pro is cloud-hosted SaaS only with no self-hosted edition. Homepage currently includes marketing text mentioning Docker self-hosting and white-label options.
- **Action Required**: Commercial decision:
  - Option A: Retain marketing claims and commit to building a Docker self-hosted image.
  - Option B: Remove self-hosting / Docker mentions from homepage to accurately reflect the cloud SaaS delivery model.
- **Risk**: Customer confusion if non-existent self-hosted edition is purchased.

---

## Approval Item 6: Accounting Integrations Developer Credentials (Xero / MYOB)
- **Target**: Developer accounts and OAuth credentials for Xero and MYOB.
- **Required Inputs**:
  - Xero Client ID, Secret, and scope approval (`accounting.transactions`, `accounting.contacts`).
  - Decision: Single platform Xero app vs per-workshop OAuth connections.
  - MYOB Product selection (AccountRight vs Essentials).
- **Reason**: Required before live accounting synchronization can be moved out of blocked status.

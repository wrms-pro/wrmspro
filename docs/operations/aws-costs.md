# WRMS Pro — AWS Cost Audit & Capacity Projections (`ap-southeast-2`)

**Account:** `010569744402` | **Region:** `ap-southeast-2` (Sydney) | **Audited:** December 16, 2026  
**Source of Truth:** Direct AWS Cost Explorer (`ce:GetCostAndUsage`), RDS (`rds:DescribeDBInstances`, `rds:DescribeDBSnapshots`), ECS, S3, and EventBridge queries run against the production AWS account.

---

## 1. Observed Monthly Spend by Service (November 2026)

| Service | Usage Driver | Monthly Cost (USD) | Role in WRMS Pro |
|---|---|---|---|
| **Amazon RDS (`wrms-pro-db-sydney-v2`)** | `APS2-InstanceUsage:db.t3.micro` (720 hrs) | **$20.16** | PostgreSQL 18.3 Single-AZ database compute (12-month Free Tier window ended -> `$0.028/hr` on-demand) |
| **Amazon RDS (Storage)** | `APS2-RDS:GP2-Storage` (20 GiB) | **$2.76** | Primary PostgreSQL gp2 volume |
| **Amazon RDS (Backup Excess)** | `APS2-RDS:ChargedBackupUsage` (`$0.602`) + `RDS:ChargedBackupUsage` (`$0.737`) (~14.1 GB excess) | **$1.34** | Automated 7-day snapshots (8 snapshots x 20 GiB allocated) + 2 manual Sept 2026 snapshots (`wrms-pro-db-cutover-sydney`, `wrms-pro-db-sydney-test`) exceeding the 20 GiB included backup allowance |
| **Subtotal — Amazon RDS** | — | **$24.26** | Matches the November 2026 RDS bill line item to the cent |
| **AWS Amplify** | Hosting compute duration (`120,916 GB-sec`, `$6.72`), requests (`233,764`, `$0.07`), build minutes (`40.5 min`, `$0.41`), transfer out (`1.86 GB`, `$0.28`) | **$7.47** | Next.js SSR `WEB_COMPUTE` hosting, CDN edge, and CI/CD builds (`d52y314qk6bhe`) |
| **Amazon VPC** | `APS2-PublicIPv4:InUseAddress` (720 hrs @ `$0.005/hr`) | **$3.60** | Public IPv4 address attached to `wrms-pro-db-sydney-v2` (`PubliclyAccessible: true`) |
| **Amazon Route 53** | 1 Hosted Zone (`$0.50`) + 399,184 DNS queries (`$0.16`) | **$0.66** | `wrmspro.com.au` DNS resolution |
| **CloudWatch Events** | 89,430 64K-chunks | **$0.02** | AWS service events |
| **Amazon S3 / Secrets Manager / CloudFront** | Minimal asset storage & requests (`wrms-pro-assets-sydney-tcga9x`, `wrms-pro-assets-tcga9x`) | **<$0.01** | Uploaded media & KMS/Secrets metadata |
| **Tax (GST / Regional)** | AWS billing tax | **$3.60** | Account tax |
| **Total November 2026** | All billed services | **~$39.61 USD** | Actual observed spend |

> **December 1–16, 2026 Month-to-Date Finding:**  
> Mid-month billing (`Dec 1 -> Dec 16`, `$31.46` estimated incl. tax) shows `ECS` (`$3.03`), `ELB` (`$0.91`), and `EC2 - Other` (`$2.68`). CLI inspection confirmed an unrelated cluster/bucket set (`corewave-staging-cluster`, `corewave-media-staging`, `corewave-terraform-state-ap-southeast-2` created Dec 14, 2026) sharing AWS account `010569744402`. Those charges do **not** come from WRMS Pro; WRMS Pro's Dec MTD spend is `RDS ($11.81)` + `Amplify ($6.76)` + `VPC IPv4 (~$1.73 pro-rata)` + `Route 53 ($0.58)` + `WAF ($0.34)` = **~$21.22 pre-tax**.

---

## 2. Clean-State Onboarding & Demo Removal Impact

Previously, every new sign-up or demo initialization could populate sample customers, vehicles, service records, quotes, inspections, SMS/email history, and binary file uploads. Removing sample seeding on customer sign-up (`enforceCleanState = true`, `ensureDemoUser` gated strictly to `DEMO_MODE=true`, `startDemoResetCron` disabled outside `DEMO_MODE=true`):

1. **Reduces PostgreSQL storage growth & bloat:** Prevents seeding ~35–50 relational rows + audit trail rows per trial signup (most trial signups churn or replace records), keeping RDS table + WAL growth minimal and staying inside the 20 GiB `gp2` volume longer.
2. **Lowers snapshot/backup storage delta:** Fewer dirty/reset cycles mean smaller incremental EBS/RDS snapshot blocks, keeping total backup storage closer to the free 20 GiB allowance (`$0.00` instead of `$1.34+/mo`).
3. **Eliminates background reset overhead:** Disabling the 3-hourly `demo-reset` boot check and cron outside `DEMO_MODE=true` removes idle SSR database queries and Amplify compute duration (`GB-Seconds`).

---

## 3. Concrete Cost-Optimization Recommendations

| Action | Monthly Savings | Risk / Prerequisite | Command / How to Apply |
|---|---|---|---|
| **1. Delete or archive unused manual RDS snapshots** (`wrms-pro-db-sydney-test` from Sept 26, and `wrms-pro-db-cutover-sydney` once verified) or set automated `BackupRetentionPeriod` from `7` -> `3` days | **~$1.00 – $1.34/mo** | Keep 1 known-good pre-migration snapshot only during active upgrades; check point-in-time recovery needs first | `aws rds delete-db-snapshot --db-snapshot-identifier wrms-pro-db-sydney-test --region ap-southeast-2` |
| **2. Disable `PubliclyAccessible` on RDS** (if direct laptop DB access is replaced with SSM bastion / VPC peering) | **$3.60/mo** (`720 hrs * $0.005`) | Requires VPC-attached runner or SSM port-forwarding tunnel for local `prisma migrate` | Toggle *Public access -> No* in RDS Modify (`wrms-pro-db-sydney-v2`) after verifying Amplify VPC egress or bastion |
| **3. Upgrade RDS volume `gp2` (20 GiB) -> `gp3` (20 GiB) & reserve `db.t3.micro` (1-yr No Upfront)** | **~$6.00 – $8.50/mo** (`30–40%` off `$20.16` compute; `gp3` avoids burst credit throttling at similar `$2.30–$2.76` storage cost) | Commit only once workload stays on `db.t3.micro` for 12 months | AWS RDS Console -> *Reserved instances -> Purchase* (`db.t3.micro`, Single-AZ, `postgres`, `ap-southeast-2`, 1 yr No Upfront) |
| **4. S3 Intelligent-Tiering / Lifecycle Policy on `wrms-pro-assets-sydney-tcga9x`** | Negligible today (`<$0.01/mo`), scales with attachments (`~25–40%` at `100 GB+`) | Objects < 128 KB stay in Frequent Access; PDFs/photos > 30 days drop automatically to Infrequent Access | Enable S3 Lifecycle transition to `INTELLIGENT_TIERING` or Glacier Instant Retrieval for `backups/` prefix after 30 days |
| **5. Isolate unrelated `corewave-staging` resources into a separate AWS account** | Separates **~$6.62+ MTD** ECS/ELB/NAT noise | Organisational billing clarity | Use AWS Organizations consolidated billing with linked dev/staging accounts |
| **6. Amplify Build Cache & Zero-Cost Scheduled Blog Trigger** | **~$0.15 – $0.40/mo** | Keep `node_modules/.cache` cached in `amplify.yml`; run blog schedule via GitHub Actions `blog-cron.yml` (`$0.00`) or AWS EventBridge Scheduler free tier (`14M` invocations/mo free) | Already wired in `.github/workflows/blog-cron.yml` |

---

## 4. Projected Monthly AWS Cost at Scale (USD / month, `ap-southeast-2`)

| Scale Tier | Active Workshops | RDS Tier & Storage | Amplify SSR + Build | S3 + CloudFront + Data Transfer | Route 53 + SES / KMS / WAF | Estimated Monthly Total | Cost per Workshop |
|---|---|---|---|---|---|---|---|
| **Current Baseline (1–5 workshops)** | 1–5 | `db.t3.micro` (`20 GiB`): `$24.26` (or `~$16` w/ RI + IPv4 fix) | `$7.50` | `<$0.50` | `$1.10` | **~$33–$36** (`~$25` optimized) | ~$5–$7 |
| **Tier A (10 workshops)** | 10 | `db.t3.micro` (`20–30 GiB`): `$20–$26` (or `~$15` w/ RI) | `$12–$16` | `$2–$4` | `$1.50` | **~$36–$48** (`~$30` optimized) | ~$3.00–$4.80 |
| **Tier B (50 workshops)** | 50 | `db.t4g.small` (`50 GiB gp3`, RI): `$32–$40` | `$30–$45` | `$10–$18` | `$3–$5` | **~$75–$108** | ~$1.50–$2.16 |
| **Tier C (100 workshops)** | 100 | `db.t4g.medium` Multi-AZ (`100 GiB gp3`, RI): `$85–$110` | `$60–$90` | `$22–$40` | `$6–$10` | **~$173–$250** | ~$1.73–$2.50 |

---

## 5. Repeatable Audit CLI Commands (Cost Explorer / CloudShell)

```bash
# Monthly service breakdown (replace dates as needed)
aws ce get-cost-and-usage \
  --time-period Start=2026-11-01,End=2026-12-01 \
  --granularity MONTHLY \
  --metrics BlendedCost UnblendedCost \
  --group-by Type=DIMENSION,Key=SERVICE

# Usage-type drill-down for Amazon RDS
aws ce get-cost-and-usage \
  --time-period Start=2026-11-01,End=2026-12-01 \
  --granularity MONTHLY \
  --metrics BlendedCost UsageQuantity \
  --filter '{"Dimensions":{"Key":"SERVICE","Values":["Amazon Relational Database Service"]}}' \
  --group-by Type=DIMENSION,Key=USAGE_TYPE

# Live RDS instance & snapshot inventory
aws rds describe-db-instances --region ap-southeast-2
aws rds describe-db-snapshots --region ap-southeast-2
```

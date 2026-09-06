# WRMS Pro on AWS

Terraform for a **single-task** ECS Fargate deployment: VPC, RDS PostgreSQL,
ECR, an ALB, EFS for uploads, and Secrets Manager.

Nothing here has been applied. `terraform plan` is the review gate, and it has
not been run either — there are no AWS credentials on the machine this was
written on. Read the plan output before the first `apply`, not after.

---

## Why one task, and not two

The application cannot currently run at more than one instance. This is not a
Terraform limitation and raising `desired_count` will break the product:

| Component | State | Consequence at N>1 |
|---|---|---|
| File storage | local disk only (`src/lib/storage/local-driver.ts`) | an upload lands on one task and 404s from the other |
| Rate limiting | in-memory `Map` (`src/lib/rate-limit.ts`) | each task counts separately, so the limit is N× looser |
| Realtime bus | per-process `EventEmitter` (`src/lib/notification-bus.ts`) | a change on one task never reaches viewers on the other |
| Cron | `withJobLease`, a database lock | **fine** — this one is already safe |

So `desired_count` is fixed at 1 and the variable is not exposed. Uploads go to
EFS rather than the task's ephemeral disk, so a redeploy does not take them.

**To scale horizontally you need, in this order:** an S3 storage driver
(`STORAGE_DRIVER=s3`, the interface exists and is unimplemented), ElastiCache
for rate limiting, and Redis pub/sub behind the notification bus. Until then
this is a vertical-scaling deployment.

---

## What you must supply

| Variable | Why |
|---|---|
| `domain_name` | ACM certificate and `NEXT_PUBLIC_APP_URL`. Better Auth sets cookies against it, so it cannot be the ALB's own DNS name. |
| `hosted_zone_id` | Route 53 zone for DNS validation of the certificate |
| `aws_region` | defaults to `eu-north-1` |

Secrets are **not** in Terraform. It creates empty Secrets Manager entries and
you fill them once, by hand:

```bash
aws secretsmanager put-secret-value \
  --secret-id wrms-pro/better-auth-secret \
  --secret-string "$(openssl rand -hex 32)"
```

`DATABASE_URL` is assembled by Terraform from the RDS endpoint and the master
password, which RDS generates and stores itself (`manage_master_user_password`).
No database password is ever written to state in plaintext.

---

## Rough monthly cost

At `eu-north-1`, smallest sensible sizing, nothing reserved:

| | |
|---|---|
| NAT gateway | ~$32 + data |
| ALB | ~$18 + LCU |
| RDS `db.t4g.micro`, 20 GB, single-AZ | ~$13 |
| Fargate 0.5 vCPU / 1 GB, always on | ~$18 |
| EFS, ~5 GB | ~$2 |
| Secrets Manager, 5 secrets | ~$2 |
| **Total** | **~$85/month** |

Multi-AZ RDS roughly doubles the database line. This is a floor, not a quote —
data transfer and log volume are usage-dependent.

The NAT gateway is the one worth questioning: it exists so private-subnet tasks
can reach Stripe, SMTP and the licence endpoint. If outbound calls turn out to
be rare, VPC endpoints for ECR/S3/Secrets Manager plus a public-subnet task
would remove it, at the cost of putting the task on a public subnet.

---

## Order of operations

1. `terraform init && terraform plan` — **read it**
2. `terraform apply` — VPC, RDS, ECR, EFS, ALB, secrets. ~15 minutes, mostly RDS.
3. Fill the secrets (above).
4. Build and push the image:
   ```bash
   aws ecr get-login-password | docker login --username AWS --password-stdin "$ECR_URL"
   docker build --build-arg APP_VERSION="$(git rev-parse --short HEAD)" -t "$ECR_URL:$(git rev-parse --short HEAD)" .
   docker push "$ECR_URL:$(git rev-parse --short HEAD)"
   ```
5. Run migrations **once**, as a one-off task, before the service starts:
   ```bash
   aws ecs run-task --cluster wrms-pro --task-definition wrms-pro-migrate --launch-type FARGATE ...
   ```
   Migrations are deliberately not in the container entrypoint. Two tasks
   starting together would both run `migrate deploy`, and Prisma's advisory
   lock makes that safe but not observable — a failed migration would surface
   as a task that will not start rather than as a failed deployment.
6. Scale the service to 1 and watch the target group go healthy.

---

## Before any of this

The application has never run against a real database in a browser, and there
is no E2E suite. `docs/operations/known-limits.md` is the honest inventory.
Deploying is not the moment to discover what that means — run the CI database
job green first.

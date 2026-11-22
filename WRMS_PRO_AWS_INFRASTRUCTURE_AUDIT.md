# WRMS Pro — AWS Infrastructure, Amplify & Cloud Architecture Audit

**Audit Date:** 22 November 2026  
**Auditor Role:** AWS Certified Solutions Architect & DevOps Engineer  
**Region:** `ap-southeast-2` (Sydney, Australia)  
**Amplify App ID:** `d52y314qk6bhe` (`wrmspro-sydney`)

---

## 1. Production Infrastructure Verification & Live Findings

| Service / Resource | Verified AWS Configuration | Live Inspection Finding | Operational Risk | Owner Resolution Required |
| :--- | :--- | :--- | :---: | :--- |
| **AWS Amplify Hosting** | App `d52y314qk6bhe`, branch `main`, Web Compute (Next.js SSR) | Job 21 succeeded (`2026-10-16`). Automatic branch build is false. | None (Stable) | None. Ready for controlled release build. |
| **AWS RDS PostgreSQL** | Instance `wrms-pro-db-sydney-v2.cvkaau6iuzbq.ap-southeast-2.rds.amazonaws.com` | `DATABASE_URL` connects as superuser `postgres`. | **CRITICAL** (Superuser bypasses RLS) | Execute two-role SQL in RDS console and switch `DATABASE_URL` to `wrms_app`. |
| **Amazon Route 53** | Hosted Zone `Z08111712QNBS16MPP55Z` (`wrmspro.com.au`) | Subdomain `app.wrmspro.com.au` has **NO CNAME record** (NXDOMAIN). | **HIGH** (App URL unreachable) | Create CNAME for `app.wrmspro.com.au` pointing to CloudFront distribution. |
| **Amazon S3 File Storage** | Bucket `wrms-pro-assets-sydney-tcga9x` in `ap-southeast-2` | Direct uploads configured (`STORAGE_DRIVER=s3`, `STORAGE_DIRECT_UPLOAD=true`). | None (Durable) | None. S3 storage is healthy and active. |
| **Amazon SES / SMTP** | `email-smtp.ap-southeast-2.amazonaws.com`, port 465 | Malformed env vars in Amplify: Key=`Variable`, Val=`SMTP_SECURE`. | **MEDIUM** (Potential email misconfig) | Delete malformed keys in Amplify console; set `SMTP_SECURE="true"`. |
| **CloudFront CDN** | Target Distribution `d1srbl925fmf13.cloudfront.net` | Managed by Amplify domain association for apex & `www`. | None (Active) | Target for `app.wrmspro.com.au` CNAME. |

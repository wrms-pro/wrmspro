import { CronJob } from "cron";
import { db } from "@/lib/db";
import {
  processDueDeliveries,
  recoverStuckDeliveries,
} from "@/features/webhooks/Lib/deliver";
import { logger } from "@/lib/logger";
import { withJobLease } from "./job-lease";

/** Every line this job writes carries `job`, so one job can be isolated in a log search. */
const log = logger.child({ job: "webhook-deliveries" });

/** One tick of the job, callable by the timer below or over HTTP (see cron/jobs.ts). */
export async function runWebhookDeliveries(): Promise<void> {
  await withJobLease('webhook-deliveries', async () => {
    try {
      const recovered = await recoverStuckDeliveries();
      if (recovered > 0) {
        log.info("Recovered stuck webhook deliveries", { recovered });
      }
      const count = await processDueDeliveries(100);
      if (count > 0) {
        log.info("Webhook deliveries processed", { processed: count });
      }
    } catch (err) {
      log.error("Webhook delivery processor failed", { err });
    }
  })
}

/**
 * Webhook delivery retry cron — runs every minute. First sweeps any
 * "inflight" rows that look stuck (a worker crashed mid-delivery), then
 * picks up due retries and re-attempts them with HMAC signing.
 */
export function processWebhookDeliveries() {
  const job = new CronJob("* * * * *", runWebhookDeliveries)
  job.start();
  log.info("Webhook delivery processor started", { schedule: "every minute" });
}

/** One tick of the job, callable by the timer below or over HTTP (see cron/jobs.ts). */
export async function runCleanupWebhookDeliveries(): Promise<void> {
  await withJobLease('webhook-deliveries-cleanup', async () => {
    try {
      const parsed = parseInt(process.env.WEBHOOK_DELIVERY_RETENTION_DAYS || "30", 10);
      const days = Number.isFinite(parsed) && parsed > 0 ? parsed : 30;
      const cutoff = new Date();
      cutoff.setDate(cutoff.getDate() - days);
      const result = await db.webhookDelivery.deleteMany({
        where: { createdAt: { lt: cutoff } },
      });
      if (result.count > 0) {
        log.info("Webhook delivery cleanup complete", { deleted: result.count, days });
      }
    } catch (err) {
      log.error("Webhook delivery cleanup failed", { err });
    }
  })
}

/**
 * Webhook delivery retention cleanup — daily at 03:30 UTC. Drops delivery
 * rows older than WEBHOOK_DELIVERY_RETENTION_DAYS (default 30).
 */
export function cleanupWebhookDeliveries() {
  const job = new CronJob("30 3 * * *", runCleanupWebhookDeliveries)
  job.start();
}

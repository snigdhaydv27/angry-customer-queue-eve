import { defineSchedule } from "eve/schedules";
import { detectProductSpikes, loadStore, updateStore, sortCasesByPriority } from "../lib/store";
import { dispatchEmail, dispatchSlackWebhook } from "../lib/mailer";

/**
 * Runs every 15 minutes (IST) to catch:
 * 1. Aging P1/P2 complaints breaching SLA thresholds.
 * 2. Emerging product defect spikes (>= 3 complaints on the same product + symptom in 24h).
 *
 * Uses handler form (`run`) with direct non-HITL alerting so unattended cron execution
 * never stalls on human-in-the-loop approval gates.
 * Test locally on demand: POST /eve/v1/dev/schedules/sla-sweep
 */
export default defineSchedule({
  cron: "*/15 * * * *",
  timezone: "Asia/Kolkata",
  async run() {
    const store = loadStore();
    const sorted = sortCasesByPriority(store.cases);
    const now = Date.now();

    const breached = sorted.filter((c) => {
      if (c.status === "closed" || c.status === "auto_resolved") return false;
      const waitMins = (now - new Date(c.createdAt).getTime()) / 60_000;
      if (c.tierRank === 0) return false;
      if (c.tierRank === 1) return waitMins >= 30;
      return waitMins >= 120;
    });

    const spikes = detectProductSpikes(store.cases, 24, 3);

    if (breached.length === 0 && spikes.length === 0) {
      return;
    }

    const lines: string[] = [
      `SLA & Pattern Sweep Report (${new Date().toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })} IST)`,
      "",
    ];

    if (breached.length > 0) {
      lines.push(`⚠️ Aging SLA Breaches (${breached.length}):`);
      for (const c of breached) {
        const waitMins = Math.round((now - new Date(c.createdAt).getTime()) / 60_000);
        lines.push(
          `- [${c.priorityTier}] ${c.caseId} | ${c.customerName} | Order: ${c.orderId ?? "N/A"} | Waiting ${waitMins} mins | Intent: ${c.activeIntent}`
        );
      }
      lines.push("");
    }

    if (spikes.length > 0) {
      lines.push(`🔥 Emerging Product Defect Spikes (${spikes.length}):`);
      for (const s of spikes) {
        lines.push(
          `- ${s.productCategory.toUpperCase()} / ${s.defectSymptom}: ${s.count} cases in 24h (${s.caseIds.join(", ")})`
        );
      }
    }

    const body = lines.join("\n");
    const title = `SLA Sweep: ${breached.length} Aging Case(s), ${spikes.length} Defect Spike(s)`;

    const slackSent = await dispatchSlackWebhook(title, body, "#nandini-triage");
    const email = await dispatchEmail({
      to: process.env.ALERT_TO_EMAIL || "nandini.lead@brand-ops.local",
      subject: `[SLA SWEEP] ${title}`,
      body,
      category: "team_alert",
    });

    updateStore((latest) => {
      latest.alerts.unshift({
        alertId: `SWEEP-${Date.now()}`,
        caseId: breached[0]?.caseId ?? null,
        targetChannel: "#nandini-triage",
        priorityTier: "SCHEDULE_DIGEST",
        title,
        body,
        createdAt: new Date().toISOString(),
        deliveredToSlack: slackSent,
        emailId: email.emailId,
        deliveredToEmail: email.status === "delivered",
      });
    });
  },
});

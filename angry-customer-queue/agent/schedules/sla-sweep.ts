import { defineSchedule } from "eve/schedules";
import { detectProductSpikes, readStore, updateStore, sortCasesByPriority } from "../lib/store";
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
    const store = readStore((s) => ({ cases: s.cases, alerts: s.alerts }), { recentOrActive: true });
    const seen = new Set(store.alerts.flatMap((a) => a.sweepKeys ?? []));
    const keys: string[] = [];
    const sorted = sortCasesByPriority(store.cases);
    const now = Date.now();

    const breached = sorted.filter((c) => {
      const last = c.messages.at(-1);
      if (!last || last.deliveredAt || c.status === "closed" || c.status === "auto_resolved" || !c.tierRank)
        return false;
      const waitMins = (now - Date.parse(last.receivedAt)) / 60_000;
      const key = "unanswered/" + last.id + "/" + Math.floor(waitMins / 120);
      if (waitMins < (c.tierRank === 1 ? 30 : 120) || seen.has(key)) return false;
      keys.push(key);
      return true;
    });

    const spikes = detectProductSpikes(store.cases, 24, 3).filter((spike) => {
      const key = JSON.stringify([spike.productCategory, spike.defectSymptom, spike.caseIds.slice().sort()]);
      if (seen.has(key)) return false;
      keys.push(key);
      return true;
    });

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
        const waitMins = Math.round((now - Date.parse(c.messages.at(-1)!.receivedAt)) / 60_000);
        lines.push(
          `- [${c.priorityTier}] ${c.caseId} | ${c.customerName} | Order: ${c.orderId ?? "N/A"} | Owner: ${c.owner ?? "unassigned"} | Waiting ${waitMins} mins | Intent: ${c.activeIntent}`,
        );
      }
      lines.push("");
    }

    if (spikes.length > 0) {
      lines.push(`🔥 Emerging Product Defect Spikes (${spikes.length}):`);
      for (const s of spikes) {
        lines.push(
          `- ${s.productCategory.toUpperCase()} / ${s.defectSymptom}: ${s.count} cases in 24h (${s.caseIds.join(", ")})`,
        );
      }
    }

    const body = lines.join("\n");
    const title = `SLA Sweep: ${breached.length} Aging Case(s), ${spikes.length} Defect Spike(s)`;

    const alertId = "SWEEP-" + crypto.randomUUID();
    const reserved = updateStore((s) => {
      if (s.alerts.some((a) => a.sweepKeys?.some((k) => keys.includes(k)))) return false;
      s.alerts.unshift({
        alertId,
        sweepKeys: keys,
        caseId: null,
        targetChannel: "#nandini-triage",
        priorityTier: "SCHEDULE_DIGEST",
        title,
        body,
        createdAt: new Date().toISOString(),
        deliveredToSlack: false,
        deliveredToEmail: false,
      });
      return true;
    });
    if (!reserved) return;
    const slackSent = await dispatchSlackWebhook(title, body, "#nandini-triage");
    const email = await dispatchEmail({
      to: process.env.ALERT_TO_EMAIL || "nandini.lead@brand-ops.local",
      subject: `[SLA SWEEP] ${title}`,
      body,
      category: "team_alert",
    });

    updateStore((latest) => {
      const alert = latest.alerts.find((a) => a.alertId === alertId);
      if (!alert) return;
      alert.deliveredToSlack = slackSent;
      alert.emailId = email.emailId;
      alert.deliveredToEmail = email.status === "delivered";
      if (!slackSent && email.status === "failed") alert.sweepKeys = [];
    });
  },
});

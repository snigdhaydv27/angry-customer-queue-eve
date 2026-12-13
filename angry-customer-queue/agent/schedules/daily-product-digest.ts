import { defineSchedule } from "eve/schedules";
import { detectProductSpikes, readStore, updateStore } from "../lib/store";
import { dispatchEmail, dispatchSlackWebhook } from "../lib/mailer";

/**
 * End-of-day (7:00 PM IST) Product & Support Operations Digest.
 * Summarizes complaint themes across all 4 channels for Product Engineering and the Support Lead.
 * Test locally on demand: POST /eve/v1/dev/schedules/daily-product-digest
 */
export default defineSchedule({
  cron: "0 19 * * *",
  timezone: "Asia/Kolkata",
  async run() {
    const store = readStore((s) => ({ cases: s.cases }), { recentOrActive: true });
    const byTier: Record<string, number> = {};
    const byChannel: Record<string, number> = {};
    const byProduct: Record<string, number> = {};

    const day = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" });
    const today = day.format(new Date());
    const daily = store.cases
      .map((c) => ({
        ...c,
        messages: c.messages.filter((m) => day.format(new Date(m.occurredAt ?? m.receivedAt)) === today),
      }))
      .filter((c) => c.messages.length);
    for (const c of daily) {
      byTier[c.priorityTier] = (byTier[c.priorityTier] ?? 0) + 1;
      if (c.productCategory) {
        byProduct[c.productCategory] = (byProduct[c.productCategory] ?? 0) + 1;
      }
      for (const m of c.messages) {
        byChannel[m.channel] = (byChannel[m.channel] ?? 0) + 1;
      }
    }

    const spikes = detectProductSpikes(store.cases, 24, 3);
    const lines = [
      `Daily Product & Support Digest — ${new Date().toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata" })}`,
      `Total Unified Cases: ${daily.length}`,
      "",
      "Priority Breakdown:",
      ...Object.entries(byTier).map(([k, v]) => `- ${k}: ${v}`),
      "",
      "Channel Volume:",
      ...Object.entries(byChannel).map(([k, v]) => `- ${k}: ${v} messages`),
      "",
      "Top Product Categories Mentioned:",
      ...(Object.keys(byProduct).length
        ? Object.entries(byProduct).map(([k, v]) => `- ${k}: ${v} cases`)
        : ["- No categorized product complaints yet."]),
      "",
      "Emerging Defect Themes (3+ reports in 24h):",
      ...(spikes.length
        ? spikes.map(
            (s) => `- ${s.productCategory} (${s.defectSymptom}): ${s.count} cases [${s.caseIds.join(", ")}]`,
          )
        : ["- No multi-case defect spikes detected today."]),
    ];

    const body = lines.join("\n");
    const title = `EOD Product & Queue Digest (${daily.length} Unified Cases)`;

    const slackSent = await dispatchSlackWebhook(title, body, "#product-digest");
    const email = await dispatchEmail({
      to: process.env.ALERT_TO_EMAIL || "product-team@brand-ops.local",
      subject: `[EOD DIGEST] ${title}`,
      body,
      category: "daily_digest",
    });

    updateStore((latest) => {
      latest.alerts.unshift({
        alertId: `DIGEST-${Date.now()}`,
        caseId: null,
        targetChannel: "#product-digest",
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

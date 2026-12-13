import { alertUrgentCase } from "../lib/intake";

import { defineSchedule } from "eve/schedules";
import { readStore } from "../lib/store";
import { escalate } from "../lib/escalations";

export default defineSchedule({
  cron: "*/15 * * * *",
  timezone: "Asia/Kolkata",
  async run() {
    const store = readStore((s) => ({ cases: s.cases, alerts: s.alerts, outbox: s.outbox }), {
      tokens: ["active"],
    });
    const receipts = new Map(store.outbox.map((m) => [m.emailId, m.status]));
    const cutoff = Date.now() - 5 * 60_000;
    const done = new Set(
      store.alerts
        .filter(
          (a) =>
            a.acknowledgedAt ||
            a.deliveredToSlack ||
            ["delivered", "provider_accepted", "demo_outbox"].includes(receipts.get(a.emailId ?? "") ?? ""),
        )
        .map((a) => a.dedupeKey),
    );
    const work: Array<() => Promise<unknown>> = [];
    for (const c of store.cases) {
      if (c.status === "closed" || c.status === "auto_resolved") continue;
      for (const msg of c.messages) {
        if (!msg.eventKey) continue;
        const needsRoute =
          (msg.incident?.safety && !done.has(c.caseId + "/P0_SAFETY/#field-safety/" + msg.id)) ||
          (msg.incident?.legal && !done.has(c.caseId + "/P0_LEGAL/#legal-urgent/" + msg.id)) ||
          (msg.incident?.fraud && !done.has(c.caseId + "/P1_FRAUD/#fraud-ops/" + msg.id));
        if (needsRoute) work.push(() => alertUrgentCase(c, msg));
        if (
          msg.classified ||
          c.legalHold ||
          msg.incident?.safety ||
          msg.incident?.fraud ||
          (msg.intakeStatus !== "Needs human review" && Date.now() - Date.parse(msg.receivedAt) < 60000) ||
          done.has(c.caseId + "/" + c.priorityTier + "/#nandini-triage/" + msg.id)
        )
          continue;
        work.push(() =>
          escalate({
            caseId: c.caseId,
            targetChannel: "#nandini-triage",
            priorityTier: c.priorityTier,
            title: "Unassessed complaint needs a person",
            body: "Review " + c.caseId + " in the Control Room.",
            incidentId: msg.id,
            sendEmailNotification: true,
          }),
        );
      }
    }
    for (const alert of store.alerts) {
      if (
        alert.targetChannel !== "#field-safety" &&
        alert.targetChannel !== "#legal-urgent" &&
        alert.targetChannel !== "#fraud-ops"
      )
        continue;
      if (alert.acknowledgedAt || alert.followUpFor || Date.parse(alert.createdAt) > cutoff) continue;
      const supportCase = store.cases.find((item) => item.caseId === alert.caseId);
      if (
        !supportCase ||
        supportCase.status === "closed" ||
        (supportCase.tierRank !== 0 && alert.targetChannel !== "#fraud-ops")
      )
        continue;
      const minutes = Math.floor((Date.now() - Date.parse(alert.createdAt)) / 60_000);
      const targetChannel = minutes >= 10 ? "#duty-manager" : "#nandini-triage";
      if (done.has([supportCase.caseId, alert.priorityTier, targetChannel, alert.alertId].join("/")))
        continue;
      work.unshift(async () => {
        const current = readStore((s) => s.alerts.find((item) => item.alertId === alert.alertId));
        if (!current || current.acknowledgedAt) return;
        await escalate({
          caseId: supportCase.caseId,
          targetChannel,
          priorityTier: alert.priorityTier,
          title: "Unacknowledged specialist alert · " + supportCase.caseId,
          body: "Waiting " + minutes + " minutes. Open the case and assign an owner.",
          incidentId: alert.incidentId,
          followUpFor: alert.alertId,
          sendEmailNotification: true,
        });
      });
    }
    await Promise.all(
      Array.from({ length: Math.min(8, work.length) }, async () => {
        while (work.length) {
          const next = work.shift();
          try {
            await next?.();
          } catch (error) {
            console.error("Escalation attempt failed", error);
          }
        }
      }),
    );
  },
});

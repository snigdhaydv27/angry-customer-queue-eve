import { alertUrgentCase } from "../lib/intake";

import { defineSchedule } from "eve/schedules";
import { loadStore } from "../lib/store";
import { escalate } from "../lib/escalations";

export default defineSchedule({
  cron: "* * * * *",
  timezone: "Asia/Kolkata",
  async run() {
    const store = loadStore();
    const cutoff = Date.now() - 5 * 60_000;
    const done = new Set(
      store.alerts
        .filter(
          (a) =>
            a.acknowledgedAt ||
            a.deliveredToSlack ||
            store.outbox.some(
              (r) =>
                r.emailId === a.emailId &&
                ["delivered", "provider_accepted", "demo_outbox"].includes(r.status ?? ""),
            ),
        )
        .map((a) => a.dedupeKey),
    );
    for (const c of store.cases) {
      if (c.status === "closed" || c.status === "auto_resolved") continue;
      for (const msg of c.messages) {
        if (!msg.eventKey) continue;
        const needsRoute =
          (msg.incident?.safety && !done.has(c.caseId + "/P0_SAFETY/#field-safety/" + msg.id)) ||
          (msg.incident?.legal && !done.has(c.caseId + "/P0_LEGAL/#legal-urgent/" + msg.id)) ||
          (msg.incident?.fraud && !done.has(c.caseId + "/P1_FRAUD/#fraud-ops/" + msg.id));
        if (needsRoute) await alertUrgentCase(c, msg);
        if (
          msg.classified ||
          c.legalHold ||
          msg.incident?.safety ||
          msg.incident?.fraud ||
          Date.now() - Date.parse(msg.receivedAt) < 120000 ||
          done.has(c.caseId + "/" + c.priorityTier + "/#nandini-triage/" + msg.id)
        )
          continue;
        await escalate({
          caseId: c.caseId,
          targetChannel: "#nandini-triage",
          priorityTier: c.priorityTier,
          title: "Unassessed complaint needs a person",
          body: "Review " + c.caseId + " in the Control Room.",
          followUpFor: msg.id,
          sendEmailNotification: true,
        });
      }
    }
    for (const alert of store.alerts) {
      if (alert.targetChannel !== "#field-safety" && alert.targetChannel !== "#legal-urgent") continue;
      if (alert.acknowledgedAt || alert.followUpFor || Date.parse(alert.createdAt) > cutoff) continue;
      const supportCase = store.cases.find((item) => item.caseId === alert.caseId);
      if (!supportCase || supportCase.status === "closed" || supportCase.tierRank !== 0) continue;
      if (done.has(supportCase.caseId + "/" + alert.priorityTier + "/#nandini-triage/" + alert.alertId))
        continue;
      const current = loadStore().alerts.find((item) => item.alertId === alert.alertId);
      if (!current || current.acknowledgedAt) continue;
      await escalate({
        caseId: supportCase.caseId,
        targetChannel: "#nandini-triage",
        priorityTier: alert.priorityTier,
        title: `Unacknowledged P0 alert · ${supportCase.caseId}`,
        body: `The ${alert.targetChannel} alert has been waiting at least five minutes. Open the case and assign an owner.`,
        followUpFor: alert.alertId,
        sendEmailNotification: true,
      });
    }
  },
});

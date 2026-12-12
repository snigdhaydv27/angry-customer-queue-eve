import { alertUrgentCase } from "../lib/intake";
import { deliverSafety } from "../lib/safety-delivery";
import { defineSchedule } from "eve/schedules";
import { loadStore } from "../lib/store";
import { escalate } from "../lib/escalations";

export default defineSchedule({
  cron: "* * * * *",
  timezone: "Asia/Kolkata",
  async run() {
    const store = loadStore();
    const cutoff = Date.now() - 5 * 60_000;
    for (const c of store.cases.filter(item => item.tierRank === 0 && item.status !== "closed")) {
      await alertUrgentCase(c);
      const m = c.messages.at(-1);
      if (m?.channel === "email" && m.customerReply) await deliverSafety(c.caseId,m.id);
    }
    for (const c of store.cases) {
      const msg = c.messages.at(-1);
      if (c.tierRank === 0 || c.status === "closed" || !msg?.eventKey || msg.classified ||
          Date.now() - Date.parse(msg.receivedAt) < 120_000) continue;
      await escalate({caseId:c.caseId, targetChannel:"#nandini-triage", priorityTier:c.priorityTier,
        title:"Unassessed complaint needs a person", body:"Review "+c.caseId+" in the Control Room.",
        followUpFor:msg.id, sendEmailNotification:true});
    }
    for (const alert of store.alerts) {
      if (alert.targetChannel !== "#field-safety" && alert.targetChannel !== "#legal-urgent") continue;
      if (alert.acknowledgedAt || alert.followUpFor || Date.parse(alert.createdAt) > cutoff) continue;
      const supportCase = store.cases.find((item) => item.caseId === alert.caseId);
      if (!supportCase || supportCase.status === "closed" || supportCase.tierRank !== 0) continue;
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

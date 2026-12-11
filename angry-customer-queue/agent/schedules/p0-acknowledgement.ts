import { defineSchedule } from "eve/schedules";
import { loadStore } from "../lib/store";
import { escalate } from "../lib/escalations";

export default defineSchedule({
  cron: "* * * * *",
  timezone: "Asia/Kolkata",
  async run() {
    const store = loadStore();
    const cutoff = Date.now() - 5 * 60_000;
    for (const alert of store.alerts) {
      if (alert.targetChannel !== "#field-safety" && alert.targetChannel !== "#legal-urgent") continue;
      if (alert.acknowledgedAt || alert.followUpFor || Date.parse(alert.createdAt) > cutoff) continue;
      const supportCase = store.cases.find((item) => item.caseId === alert.caseId);
      if (!supportCase || supportCase.status === "closed" || supportCase.tierRank !== 0) continue;
      if (store.alerts.some((item) => item.followUpFor === alert.alertId)) continue;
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

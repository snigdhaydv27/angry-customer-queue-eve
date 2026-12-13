import { defineTool } from "eve/tools";
import { z } from "zod";
import { detectProductSpikes, loadStore, sortCasesByPriority } from "../lib/store";

export default defineTool({
  description:
    "Retrieve the Support Lead's live prioritized support queue sorted by (Risk Tier, Sub-Score, Wait Time), plus SLA wait-time breaches and emerging product defect spikes.",
  inputSchema: z.object({
    slaThresholdMinutes: z.number().optional().default(30),
  }),
  async execute({ slaThresholdMinutes }, ctx) {
    if (
      ctx.messages.some(
        (m) => m.role === "user" && JSON.stringify(m.content).includes("[INBOUND COMPLAINT EVENT]"),
      )
    )
      return { blocked: true };
    const store = loadStore();
    const sorted = sortCasesByPriority(
      store.cases.filter((c) => c.status !== "closed" && c.status !== "auto_resolved"),
    );
    const now = Date.now();

    const queue = sorted.map((c) => {
      const last = c.messages.at(-1);
      const waitMinutes =
        !last || last.deliveredAt ? 0 : Math.max(0, Math.floor((now - Date.parse(last.receivedAt)) / 60_000));
      const slaBreached =
        c.status !== "closed" &&
        c.status !== "auto_resolved" &&
        ((c.tierRank === 0 && waitMinutes >= 5) ||
          (c.tierRank === 1 && waitMinutes >= slaThresholdMinutes) ||
          (c.tierRank >= 2 && waitMinutes >= 120));

      return {
        caseId: c.caseId,
        version: c.version,
        priorityTier: c.priorityTier,
        subScore: c.subScore,
        legalHold: c.legalHold,
        customerName: c.customerName,
        orderId: c.orderId,
        activeIntent: c.activeIntent,
        messageCount: c.messages.length,
        channels: Array.from(new Set(c.messages.map((m) => m.channel))),
        waitMinutes,
        slaBreached,
        status: c.status,
        trace: c.trace,
      };
    });

    return {
      totalCases: queue.length,
      urgentOpenCount: queue.filter((q) => q.priorityTier.startsWith("P0") || q.priorityTier.startsWith("P1"))
        .length,
      slaBreaches: queue.filter((q) => q.slaBreached),
      emergingProductSpikes: detectProductSpikes(store.cases, 24, 3),
      queue,
    };
  },
});

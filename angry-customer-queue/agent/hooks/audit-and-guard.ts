import { defineHook } from "eve/hooks";
import { appendAuditLog } from "../lib/store";

/**
 * Runtime audit hook recording session lifecycle & HITL interaction checkpoints
 * into data/audit.jsonl for legal defensibility and operational metrics.
 */
export default defineHook({
  events: {
    async "session.started"(_event, ctx) {
      appendAuditLog({
        event: "eve.session.started",
        sessionId: ctx.session.id,
      });
    },
    async "turn.started"(_event, ctx) {
      appendAuditLog({
        event: "eve.turn.started",
        sessionId: ctx.session.id,
      });
    },
    async "interaction.opened"(event, ctx) {
      appendAuditLog({
        event: "eve.hitl.interaction_opened",
        sessionId: ctx.session.id,
        data: event.data,
      });
    },
    async "turn.settled"(event, ctx) {
      appendAuditLog({
        event: "eve.turn.settled",
        sessionId: ctx.session.id,
        outcome: event.data.outcome,
      });
    },
  },
});

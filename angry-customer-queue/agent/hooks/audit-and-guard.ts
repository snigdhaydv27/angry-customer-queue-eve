import { defineHook } from "eve/hooks";
import { call } from "eve/events";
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
        interactionId: event.data.interactionId,
        kind: event.data.request.kind,
      });
    },
    async "call.settled"(event, ctx) {
      const action = call(ctx.view, event.data.callId);
      if (!action) return;
      appendAuditLog({
        event: "eve.call.settled",
        sessionId: ctx.session.id,
        name: action.name,
        kind: action.kind,
        outcome: event.data.outcome,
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

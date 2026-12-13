import type { ToolContext } from "eve/tools";
import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import { updateStore, type StoreState, type SupportCase, type ChannelType, type CaseMessage } from "./store";
import { intakeSignals, productOf, routineTracking, languageOf } from "./signals";
import { escalate } from "./escalations";

export const inboundSchema = z.object({
  text: z.string().trim().min(1).max(30000),
  senderName: z
    .string()
    .trim()
    .max(250)
    .regex(/^[^<>\p{Cc}\p{Zl}\p{Zp}]*$/u)
    .optional(),
  senderEmail: z
    .string()
    .trim()
    .pipe(z.email())
    .transform((value) => value.toLowerCase())
    .optional(),
  senderHandle: z
    .string()
    .trim()
    .max(200)
    .regex(/^@?[\w.-]+$/)
    .transform((value) => value.toLowerCase().replace(/^@/, ""))
    .optional(),
  orderId: z
    .string()
    .trim()
    .max(100)
    .regex(/^#?[\w.-]+$/)
    .optional(),
  followers: z.number().int().nonnegative().optional(),
  likes: z.number().int().nonnegative().optional(),
  attachmentName: z
    .string()
    .max(500)
    .regex(/^[^<>\p{Cc}\p{Zl}\p{Zp}]*$/u)
    .optional(),
  threadId: z.string().trim().min(1).max(200).optional(),
  occurredAt: z.iso
    .datetime({ offset: true })
    .refine((v) => Date.parse(v) <= Date.now(), "Invalid future timestamp")
    .optional(),
  sourceEventId: z.string().trim().min(1).max(200).optional(),
});
export type InboundPayload = z.infer<typeof inboundSchema>;
export const publicSafetyDraft =
  "Please stop using the appliance and keep everyone away. If anyone is in immediate danger, contact local emergency services. Please DM us privately.";
export function safetyAdvice(text: string, language = "") {
  language = languageOf(text, language);
  if (/tamil|^ta$/i.test(language) || /[\u0b80-\u0bff]/u.test(text))
    return "சாதனத்தைப் பயன்படுத்துவதை நிறுத்துங்கள். அனைவரையும் அதிலிருந்து விலகி இருக்கச் சொல்லுங்கள். உடனடி ஆபத்து இருந்தால் உள்ளூர் அவசர சேவையை அழையுங்கள்.";
  if (/hindi|^hi$/i.test(language) || /[\u0900-\u097f]/u.test(text))
    return "इस उपकरण का इस्तेमाल बंद करें और सभी को इससे दूर रखें। अगर किसी को तुरंत खतरा है तो स्थानीय आपात सेवा से संपर्क करें।";
  if (/hinglish/i.test(language) || /current (?:aa|lag)|jalne ki/i.test(text))
    return "Appliance ka istemaal band karein aur sabko isse door rakhein. Agar turant khatra hai, local emergency service se sampark karein.";
  return "Please stop using the appliance and keep everyone away from it. If anyone is in immediate danger, contact local emergency services.";
}

export function findCase(
  store: StoreState,
  channel: ChannelType,
  email: string | null,
  handle: string | null,
  orderHint: string | null,
  payload?: InboundPayload,
) {
  const candidates = store.cases.filter(
    (c) =>
      c.status !== "closed" &&
      c.status !== "auto_resolved" &&
      (email
        ? c.customerEmail?.trim().toLowerCase() === email
        : !handle && channel === "webchat" && payload?.threadId && !c.customerEmail
          ? c.messages.some(
              (m) => m.channel === channel && m.threadId === payload.threadId && !m.senderHandle,
            )
          : handle &&
            c.messages.some(
              (m) => m.channel === channel && m.senderHandle?.toLowerCase().replace(/^@/, "") === handle,
            )),
  );
  if (!payload) return;
  const newRisk = intakeSignals(payload.text, payload.senderName, payload.attachmentName);
  const unrelated = (c: SupportCase) =>
    (c.tierRank === 0 || c.priorityTier === "P1_FRAUD") &&
    !Object.values(newRisk).some(Boolean) &&
    /\b(?:invoice|receipt|bill|deliver\w*|shipment|parcel|track\w*|warranty|manual|address)\b/i.test(
      payload.text,
    );
  const compatible = candidates.filter(
    (c) =>
      !unrelated(c) &&
      (!orderHint ||
        (c.orderId
          ? c.orderId === orderHint
          : !c.messages.some((m) => m.orderIdHint && m.orderIdHint !== orderHint))),
  );
  if (payload.threadId) {
    const same = compatible.filter((c) =>
      c.messages.some((m) => m.channel === channel && m.threadId === payload.threadId),
    );
    if (same.length || !orderHint) return same.length === 1 ? same[0] : undefined;
  }
  if (orderHint) {
    const same = compatible.filter(
      (c) => c.orderId === orderHint || c.messages.some((m) => m.orderIdHint === orderHint),
    );
    return same.length === 1 ? same[0] : undefined;
  }
  if (candidates.length !== 1) return;
  const c = candidates[0],
    last = c.messages.at(-1);
  if (
    !last ||
    Math.abs(
      Date.parse(payload.occurredAt ?? new Date().toISOString()) -
        Date.parse(last.occurredAt ?? last.receivedAt),
    ) >
      6 * 3600000
  )
    return;
  const product = productOf(payload.text);
  const prior = productOf(last.text) ?? c.productCategory;
  if (product && prior && product !== prior) return;
  const followup =
    /\b(?:follow.?up|following up|same (?:complaint|issue|order)|forget it|any news (?:on|about)|cancel (?:it|the order|my order))\b/i.test(
      payload.text,
    );
  if (c.tierRank === 0 && /deliver|shipment|parcel/i.test(payload.text)) return;
  if (
    !unrelated(c) &&
    (followup || /^(?:can you |please )?(?:update me|any update|anyone there)[?.! ]*$/i.test(payload.text))
  )
    return c;
  return;
}

export function recordIntake(
  channel: ChannelType,
  payload: InboundPayload,
  sourceId: string,
  trustedMetrics = false,
) {
  const hash = (s: string) => createHash("sha256").update(s).digest("hex");
  const eventKey = hash(JSON.stringify([channel, sourceId]));
  const fingerprint = hash(JSON.stringify({ ...payload, sourceEventId: undefined }));
  const tokens = ["event:" + eventKey];
  if (channel === "webchat" && payload.threadId) tokens.push("thread:" + payload.threadId);
  if (payload.senderEmail && (channel === "email" || channel === "webchat"))
    tokens.push("email:" + payload.senderEmail.trim().toLowerCase());
  if (payload.senderHandle) tokens.push(channel + ":" + payload.senderHandle.toLowerCase().replace(/^@/, ""));
  return updateStore(
    (store, nextCaseId) => {
      for (const c of store.cases) {
        const m = c.messages.find((item) => item.eventKey === eventKey);
        if (m) {
          const conflict = m.fingerprint !== fingerprint;
          const retry =
            !conflict &&
            !m.classified &&
            (!m.sessionId ||
              m.intakeStatus === "Needs human review" ||
              Date.now() - Date.parse(m.handoffAt ?? m.receivedAt) > 120000) &&
            c.status !== "closed" &&
            (!m.handoffAt || Date.now() - Date.parse(m.handoffAt) > 60000);
          if (retry) {
            m.handoffAt = new Date().toISOString();
            m.intakeStatus = "Awaiting triage";
            delete m.sessionId;
          }
          return { duplicate: !retry, conflict, c, m };
        }
      }
      const now = new Date().toISOString();
      const publicChannel = channel === "instagram" || channel === "x";
      const email = publicChannel ? null : (payload.senderEmail?.trim().toLowerCase() ?? null);
      const handle = payload.senderHandle?.toLowerCase().replace(/^@/, "") ?? null;
      const hint =
        payload.orderId?.replace(/^#/, "").trim() ||
        /\border\s*#\s*([0-9]+)\b/i.exec(payload.text)?.[1] ||
        null;
      const incident = intakeSignals(payload.text, payload.senderName, payload.attachmentName);
      const { safety: hazard, legal, fraud } = incident;
      let c = findCase(store, channel, email, handle, hint, payload);
      const tracking = routineTracking(payload.text);
      const m: CaseMessage = {
        id: randomUUID(),
        sourceId,
        eventKey,
        fingerprint,
        channel,
        audience: publicChannel ? "public" : "private",
        senderName: payload.senderName || "Unknown customer",
        senderEmail: email ?? undefined,
        senderHandle: handle ?? undefined,
        orderIdHint: hint ?? undefined,
        text: payload.text,
        receivedAt: now,
        occurredAt: payload.occurredAt ?? now,
        threadId: payload.threadId,
        incident,
        handoffAt: now,
        attachmentName: payload.attachmentName,
        trustedMetrics,
        followers: payload.followers,
        likes: payload.likes,
        intakeStatus: "Awaiting triage",
      };
      if (!c) {
        c = {
          caseId: nextCaseId(),
          version: 1,
          customerName: m.senderName,
          customerEmail: email,
          customerHandles: handle ? [handle] : [],
          orderId: null,
          productCategory: null,
          defectSymptom: null,
          activeIntent: "awaiting_triage",
          priorityTier: tracking ? "P2_STANDARD" : "P1_REVIEW",
          tierRank: tracking ? 2 : 1,
          subScore: tracking ? 330 : 850,
          legalHold: false,
          status: "open",
          createdAt: now,
          updatedAt: now,
          messages: [],
          trace: {
            languageDetected: "unknown",
            tone: "unknown",
            toneVsRiskOverride: null,
            recordVerification: "NOT_FOUND",
            recordSummary: "Verification pending",
            identityLinkStatus: "NEW_CASE",
            possibleRelatedCases: [],
            guardrailsApplied: [],
            reasoningSummary: "Received. Awaiting assessment.",
            suspectedQueueGaming: false,
          },
        };
        const related = store.cases.filter(
          (v) =>
            v.status !== "closed" &&
            ((email && v.customerEmail === email) ||
              (handle &&
                v.messages.some((item) => item.channel === channel && item.senderHandle === handle))),
        );
        c.trace.possibleRelatedCases = related.map((v) => v.caseId);
        if (related.length) c.trace.identityLinkStatus = "SOFT_LINK_SUGGESTED";
        store.cases.push(c);
      } else {
        c.version++;
        c.updatedAt = now;
        if (c.status === "auto_resolved") c.status = "open";
      }
      if (
        !tracking &&
        c.tierRank > 1 &&
        c.messages.every(
          (previous) =>
            Date.parse(previous.occurredAt ?? previous.receivedAt) <= Date.parse(m.occurredAt ?? now),
        )
      ) {
        c.priorityTier = "P1_REVIEW";
        c.tierRank = 1;
        c.subScore = 850;
      }
      if (fraud && c.tierRank !== 0) {
        c.priorityTier = "P1_FRAUD";
        c.tierRank = 1;
        c.subScore = 900;
      }
      c.legalHold ||= legal;
      if (hazard || c.legalHold) {
        if (hazard || c.priorityTier !== "P0_SAFETY") {
          c.priorityTier = hazard ? "P0_SAFETY" : "P0_LEGAL";
          c.subScore = hazard ? 1000 : 950;
        }
        c.tierRank = 0;
        c.status = "escalated_urgent";
      }
      if (hazard || legal || fraud) {
        c.owner = undefined;
        c.status = "escalated_urgent";
        c.trace.reasoningSummary =
          "Intake flagged " +
          [
            hazard ? "possible physical danger" : "",
            legal ? "legal correspondence" : "",
            fraud ? "suspected staff misconduct" : "",
          ]
            .filter(Boolean)
            .join(", ") +
          ". Specialist review required.";
      }
      if (hazard && channel === "webchat" && !c.legalHold) m.customerReply = safetyAdvice(m.text);
      if (hazard && channel !== "webchat" && !c.legalHold)
        m.safetyDraft = publicChannel ? publicSafetyDraft : safetyAdvice(m.text);
      const prior = c.messages.at(-1);
      if (
        prior &&
        Date.parse(m.occurredAt!) < Date.parse(prior.occurredAt ?? prior.receivedAt) &&
        /cancel|refund/i.test(m.text + " " + prior.text)
      ) {
        c.orderingConflict = true;
        c.trace.guardrailsApplied.push("VERIFY_EVENT_ORDER");
      }
      c.messages.push(m);
      c.messages.sort(
        (a, b) => Date.parse(a.occurredAt ?? a.receivedAt) - Date.parse(b.occurredAt ?? b.receivedAt),
      );
      return { duplicate: false, conflict: false, c, m };
    },
    { tokens },
  );
}

export async function alertUrgentCase(c: SupportCase, m = c.messages.at(-1)) {
  const routes: Array<
    ["P0_SAFETY" | "P0_LEGAL" | "P1_FRAUD", "#field-safety" | "#legal-urgent" | "#fraud-ops"]
  > = [];
  if (!m || c.status === "closed") return [];
  if (m.incident?.safety) routes.push(["P0_SAFETY", "#field-safety"]);
  if (m.incident?.legal) routes.push(["P0_LEGAL", "#legal-urgent"]);
  if (m.incident?.fraud) routes.push(["P1_FRAUD", "#fraud-ops"]);
  return Promise.all(
    routes.map(([priorityTier, targetChannel]) =>
      escalate({
        caseId: c.caseId,
        incidentId: m.id,
        priorityTier,
        targetChannel,
        title: priorityTier.replaceAll("_", " ") + " · " + c.caseId,
        body:
          "New report via " +
          m.channel +
          " at " +
          m.receivedAt +
          ". Review and claim this incident in the Control Room.",
        sendEmailNotification: true,
      }),
    ),
  );
}

export function currentAction(c: SupportCase, ctx: ToolContext) {
  const key = ctx && eventKeyFromTurn(ctx);
  const m = c.messages.at(-1);
  return Boolean(
    key &&
    m?.eventKey === key &&
    m.classified &&
    m.intakeStatus !== "Human reviewed" &&
    !c.messages.some((other) => other.eventKey && !other.classified) &&
    !c.orderingConflict &&
    !c.legalHold &&
    c.status !== "closed" &&
    c.status !== "auto_resolved",
  );
}

export function eventKeyFromTurn(ctx: ToolContext) {
  const message = [...ctx.messages].reverse().find((item) => item.role === "user");
  const text =
    typeof message?.content === "string"
      ? message.content
      : Array.isArray(message?.content)
        ? message.content.map((part) => (part.type === "text" ? part.text : "")).join("\n")
        : "";
  return /^\[INBOUND COMPLAINT EVENT\]\neventKey: ([a-f0-9]{64})\n/.exec(text)?.[1];
}

export function findEvent(store: StoreState, key: string | undefined) {
  if (!key) return;
  for (const c of store.cases) {
    const m = c.messages.find((item) => item.eventKey === key);
    if (m) return { c, m };
  }
}

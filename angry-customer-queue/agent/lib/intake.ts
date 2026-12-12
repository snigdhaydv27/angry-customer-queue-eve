import type { ToolContext } from "eve/tools";
import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import { updateStore, type StoreState, type SupportCase, type ChannelType, type CaseMessage } from "./store";
import { escalate } from "./escalations";

export const inboundSchema = z.object({
  text: z.string().trim().min(1).max(30000),
  senderName: z.string().trim().max(250).optional(),
  senderEmail: z
    .email()
    .transform((value) => value.toLowerCase())
    .optional(),
  senderHandle: z
    .string()
    .trim()
    .max(200)
    .transform((value) => value.toLowerCase())
    .optional(),
  orderId: z.string().trim().max(100).optional(),
  followers: z.number().int().nonnegative().optional(),
  likes: z.number().int().nonnegative().optional(),
  attachmentName: z.string().max(500).optional(),
  sourceEventId: z.string().trim().min(1).max(200).optional(),
});
export type InboundPayload = z.infer<typeof inboundSchema>;
export function safetyAdvice(text: string, language = "") {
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
) {
  const candidates = store.cases.filter(
    (c) =>
      c.status !== "closed" &&
      (email ? c.customerEmail?.toLowerCase() === email :
        handle && !c.customerEmail && c.messages.some((m) => m.channel === channel && m.senderHandle?.toLowerCase() === handle)),
  );
  if (orderHint)
    return candidates.find(
      (c) => c.orderId === orderHint || (!c.orderId && c.messages.some((m) => m.orderIdHint === orderHint)),
    );
  return candidates.length === 1 ? candidates[0] : undefined;
}

export function recordIntake(channel: ChannelType, payload: InboundPayload, sourceId: string) {
  const hash = (s: string) => createHash("sha256").update(s).digest("hex");
  const eventKey = hash(JSON.stringify([channel, sourceId]));
  const fingerprint = hash(JSON.stringify({ ...payload, sourceEventId: undefined }));
  return updateStore((store) => {
    for (const c of store.cases) {
      const m = c.messages.find((item) => item.eventKey === eventKey);
      if (m) return { duplicate: true, conflict: m.fingerprint !== fingerprint, c, m };
    }
    const now = new Date().toISOString();
    const publicChannel = channel === "instagram" || channel === "x";
    const email = publicChannel ? null : (payload.senderEmail ?? null);
    const handle = payload.senderHandle ?? null;
    const hint =
      payload.orderId?.replace(/^#/, "").trim() || /\border\s*#\s*([0-9]+)\b/i.exec(payload.text)?.[1] || null;
    const hazard =
      /spark|smoke|gas leak|overheating|burning smell|electric shock|electrocut|caught fire|electric current|current (?:aa|lag)|jalne ki (?:smell|badbu)|चिंगारी|करंट|மின்சாரம்/i.test(
        payload.text,
      );
    const legal = /legal[ _-]+notice|formal[ _-]+notice/i.test(
      payload.text + " " + (payload.attachmentName ?? ""),
    );
    let c = findCase(store, channel, email, handle, hint);
    const m: CaseMessage = {
      id: randomUUID(),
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
      attachmentName: payload.attachmentName,
      followers: payload.followers,
      likes: payload.likes,
      intakeStatus: "Awaiting triage",
    };
    if (!c) {
      c = {
        caseId: "CASE-" + (1001 + store.cases.length),
        version: 1,
        customerName: m.senderName,
        customerEmail: email,
        customerHandles: handle ? [handle] : [],
        orderId: null,
        productCategory: null,
        defectSymptom: null,
        activeIntent: "awaiting_triage",
        priorityTier: "P2_STANDARD",
        tierRank: 2,
        subScore: 0,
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
      store.cases.push(c);
    } else {
      c.version++;
      c.updatedAt = now;
      if (c.status === "auto_resolved") c.status = "open";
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
    if (hazard && !publicChannel && !c.legalHold) m.customerReply = safetyAdvice(m.text);
    c.messages.push(m);
    return { duplicate: false, conflict: false, c, m };
  });
}

export async function alertUrgentCase(c: SupportCase) {
  const routes: Array<["P0_SAFETY" | "P0_LEGAL", "#field-safety" | "#legal-urgent"]> = [];
  if (c.priorityTier === "P0_SAFETY") routes.push(["P0_SAFETY", "#field-safety"]);
  if (c.legalHold) routes.push(["P0_LEGAL", "#legal-urgent"]);
  return Promise.all(
    routes.map(([priorityTier, targetChannel]) =>
      escalate({
        caseId: c.caseId,
        priorityTier,
        targetChannel,
        title: "Urgent case " + c.caseId,
        body: "Review and claim this case in the Control Room.",
        sendEmailNotification: true,
      }),
    ),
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

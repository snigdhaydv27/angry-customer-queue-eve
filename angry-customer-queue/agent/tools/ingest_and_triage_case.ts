import { matchesBuyer } from "../lib/order-identity";
import {
  normalizeDefect,
  refundRequested,
  languageOf,
  cancellationRequested,
  financialIntent,
  simpleRemote,
} from "../lib/signals";
import { deliverSafety } from "../lib/safety-delivery";
import { defineTool } from "eve/tools";
import { z } from "zod";
import { appendAuditLog, updateStore, type InstagramReach, readStore } from "../lib/store";
import { computeDeterministicPriority } from "../lib/priority";
import { callStoreOps } from "../lib/store-ops-client";
import { prepareCriticalEmail, alertUrgentCase, eventKeyFromTurn, findEvent } from "../lib/intake";

export default defineTool({
  description:
    "Assess the current saved event once. Returns the case version, evidence, safety guidance and specialist alert IDs. If superseded, stop without taking further actions.",
  inputSchema: z.object({
    channel: z.enum(["email", "webchat", "instagram", "x"]),
    senderName: z.string(),
    senderEmail: z.string().nullable().optional(),
    senderHandle: z.string().nullable().optional(),
    followers: z.number().int().nonnegative().optional().default(0),
    likes: z.number().int().nonnegative().optional().default(0),
    attachmentName: z.string().nullable().optional(),
    messageText: z.string(),
    languageDetected: z.string(),
    tone: z.enum(["calm", "frustrated", "angry", "abusive", "formal_legal"]),
    toneVsRiskOverride: z.string().nullable().optional(),
    reasoningSummary: z.string(),
    suspectedQueueGaming: z.boolean().optional().default(false),
    dimensions: z.object({
      physicalSafety: z.enum(["none", "possible", "critical"]),
      legalRegulatory: z.enum(["none", "threat", "formal_notice"]),
      staffFraudMisconduct: z.enum(["none", "suspected", "clear"]),
      publicPrRisk: z.enum(["none", "low", "high", "viral"]),
      financialOrStateConflict: z.boolean(),
      simpleSelfService: z.boolean(),
    }),
    extractedEntities: z.object({
      orderId: z.string().nullable().optional(),
      productCategory: z.string().nullable().optional(),
      defectSymptom: z.string().nullable().optional(),
      requestedIntent: z.string(),
    }),
    recordVerification: z.enum(["VERIFIED_MATCH", "CONFLICT_DETECTED", "NOT_FOUND", "UNAVAILABLE"]),
    recordSummary: z.string(),
  }),
  async execute(input, ctx) {
    const eventKey = eventKeyFromTurn(ctx);
    const original = readStore((s) => findEvent(s, eventKey), { tokens: ["event:" + eventKey] });
    if (!original) return { blocked: true, reason: "Use an authenticated inbound event." };
    input.channel = original.m.channel;
    input.followers = original.m.followers ?? 0;
    input.likes = original.m.likes ?? 0;
    input.senderHandle = original.m.senderHandle;
    const priorIncident = original.m.incident;
    if (priorIncident?.safety || priorIncident?.legal || priorIncident?.fraud) input.followers = 0;
    let instagramReach: InstagramReach | undefined;
    if (input.channel === "instagram") {
      const demo = process.env.SUPPORT_DEMO_MODE === "1";
      instagramReach = {
        status: "unknown",
        source: "none",
        followers: null,
        checkedAt: new Date().toISOString(),
      };
      const urgent =
        priorIncident?.safety ||
        priorIncident?.legal ||
        priorIncident?.fraud ||
        input.dimensions.physicalSafety !== "none" ||
        input.dimensions.legalRegulatory === "formal_notice" ||
        input.dimensions.staffFraudMisconduct !== "none";
      if (urgent) instagramReach.reason = "urgent_triage";
      else if (input.senderHandle) {
        try {
          instagramReach = await callStoreOps<InstagramReach>("lookup_instagram_reach", {
            handle: input.senderHandle,
          });
        } catch {
          instagramReach.reason = "mcp_unavailable";
        }
      }
      if (!urgent && demo && instagramReach.status === "unknown" && input.followers > 0) {
        instagramReach = {
          ...instagramReach,
          status: "demo",
          source: "composer",
          followers: input.followers,
        };
      }
    }
    const social = input.channel === "instagram" || input.channel === "x";
    const fixture =
      process.env.SUPPORT_DEMO_MODE === "1" &&
      input.channel === "instagram" &&
      input.senderHandle?.replace(/^@/, "") === "divya.cooks";
    const reach: InstagramReach | undefined =
      social && original.m.trustedMetrics
        ? {
            status: "verified",
            source: "authenticated_adapter",
            followers: input.followers,
            checkedAt: new Date().toISOString(),
          }
        : fixture
          ? {
              status: "demo",
              source: "sample_profile",
              followers: 12000,
              checkedAt: new Date().toISOString(),
            }
          : instagramReach;
    const result = updateStore(
      (store) => {
        const source = findEvent(store, eventKey);
        if (!source || source.c.status === "closed") return;
        const { c, m } = source;
        const latest = c.messages.at(-1)?.id === m.id;
        if (m.classified) return { c, m, latest };
        const incident = (m.incident ??= {});
        const d = { ...input.dimensions };
        if (!incident.legal && /\b(?:no|not a|without a) legal notice\b/i.test(m.text))
          d.legalRegulatory = "none";
        const newlyUrgent =
          (!incident.safety && d.physicalSafety !== "none") ||
          (!incident.legal && d.legalRegulatory === "formal_notice") ||
          (!incident.fraud && d.staffFraudMisconduct !== "none");
        const intakeHazard = incident.safety;
        incident.safety ||= d.physicalSafety !== "none";
        incident.legal ||= d.legalRegulatory === "formal_notice";
        incident.fraud ||= d.staffFraudMisconduct !== "none";
        if (newlyUrgent) {
          c.owner = undefined;
          if (!latest) c.version++;
        }
        c.legalHold ||= incident.legal;
        m.intent = input.extractedEntities.requestedIntent
          .trim()
          .toLowerCase()
          .replace(/[\s-]+/g, "_");
        const cancellation = cancellationRequested(m.text);
        if (cancellation) m.intent = refundRequested(m.text) ? "cancel_refund" : "cancel_order";
        else if (refundRequested(m.text)) m.intent = "refund";
        else if (/cancel|refund/.test(m.intent) || financialIntent(m.text).mention)
          m.intent = "review_request";
        const language = languageOf(m.text, input.languageDetected);
        m.classified = true;
        m.intakeStatus = latest ? "Triaged" : "Earlier message assessed";
        const v = m.verification;
        const order = store.orders.find(
          (o) =>
            o.orderId === v?.orderId &&
            matchesBuyer(o, m.senderEmail, m.senderName) &&
            (!m.orderIdHint || m.orderIdHint === o.orderId),
        );
        if (
          order &&
          v &&
          order.refund?.status === "processed" &&
          (refundRequested(m.text) || /refund/.test(m.intent))
        ) {
          v.status = "CONFLICT_DETECTED";
          v.summary =
            "ERP shows ₹" +
            order.refund.amountInr +
            " processed on " +
            order.refund.processedDate +
            " · " +
            (order.refund.utr ?? "Reference missing") +
            ". Verify receipt with the bank.";
        }
        const product = input.extractedEntities.productCategory?.trim().toLowerCase();
        const symptom = input.extractedEntities.defectSymptom;
        if (
          symptom &&
          product &&
          !/^(unknown|n\/a|none|other)$/i.test(symptom) &&
          !/^(update|follow.?up|status)/i.test(m.intent)
        ) {
          m.defect = {
            product: order?.productName ?? "Unverified " + product,
            symptom: normalizeDefect(symptom),
          };
        }
        const intentFlippedToCancel = cancellation && c.activeIntent !== m.intent;
        const p = computeDeterministicPriority({
          dimensions: {
            ...d,
            simpleSelfService: d.simpleSelfService && simpleRemote(m.text) && language !== "other",
            financialOrStateConflict:
              cancellation ||
              refundRequested(m.text) ||
              (d.financialOrStateConflict &&
                /charged|payment|paid|deduct|money|transaction|receipt|delivered|account|invoice|bank|upi|₹|पैसे|பணம்/i.test(
                  m.text,
                )),
            physicalSafety: incident.safety
              ? !intakeHazard && d.physicalSafety === "possible"
                ? "possible"
                : "critical"
              : "none",
            legalRegulatory: incident.legal ? "formal_notice" : d.legalRegulatory,
            staffFraudMisconduct:
              incident.fraud && d.staffFraudMisconduct === "none" ? "suspected" : d.staffFraudMisconduct,
            suspectedQueueGaming: input.suspectedQueueGaming,
          },
          channel: m.channel,
          followers: reach?.status === "verified" || fixture ? (reach?.followers ?? 0) : 0,
          likes: m.trustedMetrics ? m.likes : 0,
          corroboratedPublicRisk:
            /\b(?:trending|gone viral|going viral|being shared|repost(?:ed|s)|retweets?|many other (?:buyers|customers)|multiple reports)\b/i.test(
              m.text,
            ) ||
            (reach?.status === "verified" && (reach.followers ?? 0) > 1000),
          messageCount: c.messages.length,
          recordConflict: v?.status === "CONFLICT_DETECTED",
          intentFlippedToCancel,
        });
        // Delayed messages may raise risk, never replace a newer request.
        const preserve =
          (c.tierRank === 0 && (p.tierRank > 0 || c.subScore > p.subScore)) ||
          (c.priorityTier === "P1_FRAUD" && p.tierRank > 0 && p.priorityTier !== "P1_FRAUD");
        if (
          !preserve &&
          (latest || p.tierRank < c.tierRank || (p.tierRank === c.tierRank && p.subScore > c.subScore))
        ) {
          c.priorityTier = p.priorityTier;
          c.tierRank = p.tierRank;
          c.subScore = p.subScore;
        }
        if (latest) {
          c.activeIntent = m.intent;
          if (order && !c.orderId) c.orderId = order.orderId;
          if (product) c.productCategory = product;
          if (m.defect) c.defectSymptom = m.defect.symptom;
          const links = new Set(c.trace.possibleRelatedCases);
          c.trace = {
            languageDetected: language,
            tone: input.tone,
            toneVsRiskOverride: input.toneVsRiskOverride ?? null,
            recordVerification: v?.status ?? "NOT_FOUND",
            recordSummary: v?.summary ?? "No ERP evidence recorded.",
            identityLinkStatus: c.trace.identityLinkStatus,
            possibleRelatedCases: [...links],
            guardrailsApplied: preserve
              ? [...c.trace.guardrailsApplied, "OPEN_ESCALATION_PRESERVED"]
              : p.guardrailsApplied,
            reasoningSummary: input.reasoningSummary,
            suspectedQueueGaming: input.suspectedQueueGaming,
            socialReach: reach,
            instagramReach: input.channel === "instagram" ? reach : undefined,
          };
        }
        if (c.legalHold || c.tierRank === 0 || incident.fraud)
          c.status = c.owner ? "in_progress" : "escalated_urgent";
        if (c.legalHold)
          c.trace.guardrailsApplied = [...new Set([...c.trace.guardrailsApplied, "LEGAL_HARD_SILENCE"])];
        c.updatedAt = new Date().toISOString();
        prepareCriticalEmail(store, c);
        return { c, m, latest };
      },
      { tokens: ["event:" + eventKey] },
    );
    if (!result) return { blocked: true, reason: "Missing or closed case" };
    const { c, m, latest } = result;
    appendAuditLog({
      event: "case_triaged",
      caseId: c.caseId,
      messageId: m.id,
      priorityTier: c.priorityTier,
      latest,
    });
    const guidance = m.incident?.safety ? await deliverSafety(c.caseId, m.id) : undefined;
    const alerts = await alertUrgentCase(c, m);
    if (!latest)
      return { superseded: true, reason: "Earlier message assessed. Stop. No customer actions allowed." };
    return {
      caseId: c.caseId,
      version: c.version,
      priorityTier: c.priorityTier,
      legalHold: c.legalHold,
      activeIntent: c.activeIntent,
      ...c.trace,
      internalAlertIds: alerts.map((a) => a.alertId),
      guidance,
    };
  },
});

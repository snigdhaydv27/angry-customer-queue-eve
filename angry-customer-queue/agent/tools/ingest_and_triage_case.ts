import { deliverSafety } from "../lib/safety-delivery";
import { defineTool } from "eve/tools";
import { z } from "zod";
import {
  appendAuditLog,
  detectProductSpikes,
  updateStore,
  type InstagramReach,
  type SupportCase,
} from "../lib/store";
import { computeDeterministicPriority } from "../lib/priority";
import { callStoreOps } from "../lib/store-ops-client";
import { alertUrgentCase, eventKeyFromTurn, findCase, findEvent } from "../lib/intake";

export default defineTool({
  description:
    "Deterministically upsert a complaint into the unified multi-channel queue. Handles exact-key case merging, PII-safe soft-link suggestions, versioned intent superseding (invalidates stale drafts), lexicographic priority scoring, and emerging defect spike detection.",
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
    let instagramReach: InstagramReach | undefined;
    if (input.channel === "instagram") {
      const demo = process.env.SUPPORT_DEMO_MODE === "1" ||
        (!process.env.META_INSTAGRAM_ACCESS_TOKEN && !process.env.META_INSTAGRAM_ACCOUNT_ID);
      instagramReach = { status: "unknown", source: "none", followers: null, checkedAt: new Date().toISOString() };
      const urgent = input.dimensions.physicalSafety !== "none" ||
        input.dimensions.legalRegulatory === "formal_notice" || input.dimensions.staffFraudMisconduct !== "none";
      if (urgent) instagramReach.reason = "urgent_triage";
      else if (input.senderHandle) {
        try {
          instagramReach = await callStoreOps<InstagramReach>("lookup_instagram_reach", { handle: input.senderHandle });
        } catch {
          instagramReach.reason = "mcp_unavailable";
        }
      }
      if (!urgent && demo && instagramReach.status === "unknown" && input.followers > 0) {
        instagramReach = { ...instagramReach, status: "demo", source: "composer", followers: input.followers };
      }
    }
    const result = updateStore(store => {
      const source = findEvent(store, eventKey);
      if (eventKey && !source) throw new Error("Intake record no longer exists.");
      if (source && (source.m.classified || source.c.messages.at(-1)?.id !== source.m.id)) {
        return { savedCase:source.c, intentFlippedToCancel:false, invalidatedDraftIds:[] as string[], spikes:[] as ReturnType<typeof detectProductSpikes> };
      }
      if (source) {
        input.channel = source.m.channel;
        input.senderName = source.m.senderName;
        input.senderEmail = source.m.senderEmail;
        input.senderHandle = source.m.senderHandle;
        input.messageText = source.m.text;
        input.recordVerification = source.m.verification?.status ?? "NOT_FOUND";
        input.recordSummary = source.m.verification?.summary ?? "No matching ERP evidence recorded.";
      }
      const now = new Date().toISOString();
      const orderIdHint = (source?.m.orderIdHint ?? input.extractedEntities.orderId)?.replace(/^#/, "").trim() || null;
      const cleanHandle = input.senderHandle?.trim().toLowerCase() || null;
      const audience = input.channel === "instagram" || input.channel === "x" ? "public" : "private";
      const cleanEmail = audience === "private" ? input.senderEmail?.trim().toLowerCase() || null : null;
      const cleanOrderId = (!source || source.m.verification?.orderId === orderIdHint) && audience === "private" && orderIdHint && cleanEmail &&
        ["VERIFIED_MATCH","CONFLICT_DETECTED"].includes(input.recordVerification) && store.orders.some(order =>
          order.orderId === orderIdHint && order.customerEmail.toLowerCase() === cleanEmail) ? orderIdHint : null;
      const existingCase = source?.c ?? findCase(store,input.channel,cleanEmail,cleanHandle,orderIdHint);

      // Tier 2: Soft Link Suggestion (Same product + overlapping name token within 48h, NEVER auto-merged to avoid PII leak)
      const possibleRelatedCases: string[] = [];
      if (!existingCase) {
        const nameToken = input.senderName.trim().toLowerCase().split(/\s+/)[0];
        const cutoff = Date.now() - 48 * 3600_000;
        for (const c of store.cases) {
          if (new Date(c.updatedAt).getTime() < cutoff) continue;
          const sameProduct =
            input.extractedEntities.productCategory &&
            c.productCategory === input.extractedEntities.productCategory;
          const looseName =
            nameToken.length >= 3 && c.customerName.toLowerCase().includes(nameToken);
          if (sameProduct && looseName) {
            possibleRelatedCases.push(c.caseId);
          }
        }
      }

      const msgObj = {
        id: `MSG-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        channel: input.channel,
        audience: audience as "public" | "private",
        senderName: input.senderName,
        senderHandle: cleanHandle || undefined,
        senderEmail: cleanEmail || undefined,
        followers: instagramReach ? instagramReach.followers ?? undefined : input.followers,
        likes: input.likes,
        attachmentName: input.attachmentName || undefined,
        orderIdHint: cleanOrderId ? undefined : orderIdHint ?? undefined,
        text: input.messageText,
        receivedAt: now,
        intent: input.extractedEntities.requestedIntent,
      };

      let intentFlippedToCancel = false;
      let invalidatedDraftIds: string[] = [];

      if (existingCase) {
        const prevIntent = existingCase.activeIntent;
        const newIntent = input.extractedEntities.requestedIntent;
        intentFlippedToCancel =
          prevIntent !== "cancel_refund" && newIntent === "cancel_refund";

        if (!source) existingCase.version += 1;
        existingCase.updatedAt = now;
        existingCase.activeIntent = newIntent;
        if (cleanOrderId && !existingCase.orderId) existingCase.orderId = cleanOrderId;
        if (cleanEmail && !existingCase.customerEmail) existingCase.customerEmail = cleanEmail;
        if (cleanHandle && !existingCase.customerHandles.includes(cleanHandle)) {
          existingCase.customerHandles.push(cleanHandle);
        }
        if (input.extractedEntities.productCategory) {
          existingCase.productCategory = input.extractedEntities.productCategory;
        }
        if (input.extractedEntities.defectSymptom) {
          existingCase.defectSymptom = input.extractedEntities.defectSymptom;
        }
        if (source) {
          source.m.classified = true;
          source.m.intent = newIntent;
          source.m.intakeStatus = "Triaged";
        } else existingCase.messages.push(msgObj);

        // Invalidate any stale pending HITL approvals if intent flipped!
        if (intentFlippedToCancel || prevIntent !== newIntent) {
          for (const pa of store.pendingActions) {
            if (pa.caseId === existingCase.caseId && pa.status === "pending_approval") {
              pa.status = "superseded";
              pa.staleReason = `Superseded by Case v${existingCase.version} intent change (${prevIntent} -> ${newIntent}).`;
              invalidatedDraftIds.push(pa.actionId);
            }
          }
        }
      }

      const messageCount = existingCase ? existingCase.messages.length : 1;
      const priority = computeDeterministicPriority({
        dimensions: {
          ...input.dimensions,
          suspectedQueueGaming: input.suspectedQueueGaming,
        },
        channel: input.channel,
        followers: instagramReach ? instagramReach.followers ?? 0 : input.followers,
        likes: input.likes,
        messageCount,
        recordConflict: input.recordVerification === "CONFLICT_DETECTED",
        intentFlippedToCancel,
      });

      const identityLinkStatus = existingCase && (!source || existingCase.messages.length > 1)
        ? ("AUTO_MERGED" as const)
        : possibleRelatedCases.length > 0
          ? ("SOFT_LINK_SUGGESTED" as const)
          : ("NEW_CASE" as const);

      const trace = {
        languageDetected: input.languageDetected,
        tone: input.tone,
        toneVsRiskOverride: input.toneVsRiskOverride ?? null,
        recordVerification: input.recordVerification,
        recordSummary: input.recordSummary,
        identityLinkStatus,
        possibleRelatedCases,
        guardrailsApplied: priority.guardrailsApplied,
        reasoningSummary: input.reasoningSummary,
        suspectedQueueGaming: input.suspectedQueueGaming,
        instagramReach,
      };

      let savedCase: SupportCase;
      if (existingCase) {
        const openSafety = existingCase.priorityTier === "P0_SAFETY" && existingCase.status !== "closed";
        if (openSafety && priority.priorityTier !== "P0_SAFETY") {
          trace.guardrailsApplied = [...new Set([...trace.guardrailsApplied, "OPEN_SAFETY_ESCALATION_PRESERVED"])];
        } else if (!existingCase.legalHold || priority.priorityTier === "P0_SAFETY") {
          existingCase.priorityTier = priority.priorityTier;
          existingCase.tierRank = priority.tierRank;
          existingCase.subScore = priority.subScore;
        }
        existingCase.legalHold ||= priority.legalHold;
        existingCase.trace = trace;
        existingCase.status = existingCase.legalHold || existingCase.tierRank === 0 ? "escalated_urgent" : "open";
        savedCase = existingCase;
      } else {
        const nextNum = 1001 + store.cases.length;
        savedCase = {
          caseId: `CASE-${nextNum}`,
          version: 1,
          customerName: input.senderName,
          customerEmail: cleanEmail,
          customerHandles: cleanHandle ? [cleanHandle] : [],
          orderId: cleanOrderId,
          productCategory: input.extractedEntities.productCategory ?? null,
          defectSymptom: input.extractedEntities.defectSymptom ?? null,
          activeIntent: input.extractedEntities.requestedIntent,
          priorityTier: priority.priorityTier,
          tierRank: priority.tierRank,
          subScore: priority.subScore,
          legalHold: priority.legalHold,
          status:
            priority.legalHold || priority.tierRank === 0
              ? "escalated_urgent"
              : "open",
          createdAt: now,
          updatedAt: now,
          messages: [msgObj],
          trace,
        };
        store.cases.push(savedCase);
      }

      const spikes = detectProductSpikes(store.cases, 24, 3);
      return { savedCase, intentFlippedToCancel, invalidatedDraftIds, spikes };
    });
    const { savedCase, intentFlippedToCancel, invalidatedDraftIds, spikes } = result;
    const trace = savedCase.trace;
    appendAuditLog({ event:"case_triaged", caseId:savedCase.caseId, version:savedCase.version, priorityTier:savedCase.priorityTier });
    const message = eventKey ? savedCase.messages.find(m => m.eventKey === eventKey) : savedCase.messages.at(-1);
    const [alerts] = await Promise.all([
      alertUrgentCase(savedCase),
      message && savedCase.priorityTier === "P0_SAFETY" ? deliverSafety(savedCase.caseId,message.id) : undefined,
    ]);
    return {
      caseId: savedCase.caseId,
      version: savedCase.version,
      priorityTier: savedCase.priorityTier,
      tierRank: savedCase.tierRank,
      subScore: savedCase.subScore,
      legalHold: savedCase.legalHold,
      identityLinkStatus: trace.identityLinkStatus,
      possibleRelatedCases: trace.possibleRelatedCases,
      intentFlippedToCancel,
      invalidatedDraftIds,
      guardrailsApplied: trace.guardrailsApplied,
      instagramReach,
      internalAlertIds: alerts.map((alert) => alert.alertId),
      emergingProductSpikes: spikes,
    };
  },
});

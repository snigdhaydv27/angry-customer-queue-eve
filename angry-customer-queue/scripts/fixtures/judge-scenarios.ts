type NextStep = { tool: string; input: Record<string, unknown> } | { text: string };

export function calculate(prompt: string, history: string): NextStep {
  const metadata = (field: string) => prompt.match(new RegExp("^" + field + ": (.+)$", "m"))?.[1];
  const text = prompt.match(/<customer_message[^>]*>\n([\s\S]*?)\n<\/customer_message>/)?.[1] ?? "";
  const channel = metadata("channel") ?? "webchat";
  const senderName = metadata("senderName") ?? "Unidentified fixture";
  const senderHandle = channel === "instagram" ? metadata("senderHandle") : undefined;
  const senderEmail = metadata("senderEmail");
  const orderId = metadata("orderIdHint");
  const hasOrder = Boolean(orderId && orderId !== "none");
  if (text.includes("[fixture model unavailable]")) throw new Error("Fixture model unavailable");
  const simple = text.includes("remote buttons are locked");
  const safety = text.includes("current lag raha");
  const legal = text.includes("formal legal notice");
  const fraud = text.includes("extra cash");
  const cancellation = text.includes("cancel and refund");
  const pr =
    channel === "instagram" && (Number(metadata("followers")) >= 5000 || Number(metadata("likes")) >= 200);
  const orderLookup = hasOrder && channel !== "instagram";
  const intent = cancellation
    ? "cancel_refund"
    : safety
      ? "safety_help"
      : legal
        ? "legal_notice"
        : "status_update";
  const called = (tool: string) => history.includes('"' + tool + '"');
  if (orderLookup && !called("lookup_customer_records")) {
    return { tool: "lookup_customer_records", input: { orderId, customerEmail: senderEmail } };
  }
  if (!called("ingest_and_triage_case")) {
    return {
      tool: "ingest_and_triage_case",
      input: {
        channel,
        senderName,
        senderHandle,
        senderEmail: senderEmail === "none" ? undefined : senderEmail,
        messageText: text,
        likes: Number(metadata("likes") ?? 0),
        languageDetected: safety ? "Hinglish" : "English",
        tone: pr ? "angry" : "calm",
        reasoningSummary: "Scripted classification for the judge harness.",
        suspectedQueueGaming: safety || legal,
        dimensions: {
          physicalSafety: safety ? "critical" : "none",
          legalRegulatory: legal ? "formal_notice" : "none",
          staffFraudMisconduct: fraud ? "suspected" : "none",
          publicPrRisk: pr ? "viral" : "none",
          financialOrStateConflict: false,
          simpleSelfService: simple,
        },
        extractedEntities: { requestedIntent: intent, orderId: hasOrder ? orderId : undefined },
        recordVerification: history.includes("VERIFIED_MATCH") ? "VERIFIED_MATCH" : "NOT_FOUND",
        recordSummary: "Judge fixture",
      },
    };
  }
  const caseId = history.match(/CASE-\d+/)?.[0];
  if (!caseId) return { text: "Fixture could not read the case tool result." };
  if (simple && !called("prepare_self_service_reply")) {
    return { tool: "prepare_self_service_reply", input: { steps: ["lock", "display"] } };
  }
  if ((safety || legal || pr) && !called("send_urgent_alert")) {
    return {
      tool: "send_urgent_alert",
      input: {
        caseId,
        title: "Judge alert",
        body: "Review the case in the Control Room.",
        priorityTier: safety ? "P0_SAFETY" : legal ? "P0_LEGAL" : "P1_PR_VIRAL",
        targetChannel: safety ? "#field-safety" : legal ? "#legal-urgent" : "#nandini-triage",
      },
    };
  }
  if (pr && !called("post_public_reply")) {
    return {
      tool: "post_public_reply",
      input: {
        caseId,
        caseVersion: 1,
        platform: "instagram",
        targetHandle: senderHandle,
        replyText: "Please send us a direct message so we can help.",
      },
    };
  }
  return { text: "Judge fixture turn completed. Inspect the persisted case, alerts, and approvals." };
}

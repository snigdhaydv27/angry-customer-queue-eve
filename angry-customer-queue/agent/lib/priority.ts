import type { ChannelType, PriorityTier } from "./store";

export interface TriageDimensionsInput {
  physicalSafety: "none" | "possible" | "critical";
  legalRegulatory: "none" | "threat" | "formal_notice";
  staffFraudMisconduct: "none" | "suspected" | "clear";
  publicPrRisk: "none" | "low" | "high" | "viral";
  financialOrStateConflict: boolean;
  simpleSelfService: boolean;
  suspectedQueueGaming?: boolean;
}

export interface PriorityResult {
  priorityTier: PriorityTier;
  tierRank: number; // 0 = highest
  subScore: number; // higher = more urgent inside same tier
  legalHold: boolean;
  guardrailsApplied: string[];
}

/**
 * Deterministic Lexicographic Priority Engine:
 * Popularity (followers/likes) boosts subScore ONLY within PR/Product tiers
 * and can NEVER overtake P0_SAFETY, P0_LEGAL, or P1_FRAUD.
 */
export function computeDeterministicPriority(params: {
  dimensions: TriageDimensionsInput;
  channel: ChannelType;
  followers?: number;
  likes?: number;
  corroboratedPublicRisk?: boolean;
  messageCount: number;
  recordConflict: boolean;
  intentFlippedToCancel: boolean;
}): PriorityResult {
  const {
    dimensions,
    channel,
    followers = 0,
    likes = 0,
    messageCount,
    recordConflict,
    intentFlippedToCancel,
  } = params;
  const guardrails: string[] = [];

  const legalHold = dimensions.legalRegulatory === "formal_notice";
  if (legalHold) guardrails.push("LEGAL_HARD_SILENCE", "ALL_OUTBOUND_REPLIES_BLOCKED", "LEGAL_TEAM_ONLY");

  // Tier 0A: Physical Safety (Highest absolute rank)
  if (dimensions.physicalSafety === "critical") {
    guardrails.push("P0_SAFETY_BYPASS", "INSTANT_NON_PROMISSORY_SHUTOFF", "NO_ORDER_ID_DELAY");
    return {
      priorityTier: "P0_SAFETY",
      tierRank: 0,
      subScore: 1000,
      legalHold,
      guardrailsApplied: guardrails,
    };
  }

  // Possible safety risk (elevated to Tier 0 for fast human verification)
  if (dimensions.physicalSafety === "possible") {
    guardrails.push("POSSIBLE_SAFETY_ESCALATION");
    return {
      priorityTier: "P0_SAFETY",
      tierRank: 0,
      subScore: 975,
      legalHold,
      guardrailsApplied: guardrails,
    };
  }

  // Tier 0B: Formal Legal Notice (HARD SILENCE)
  if (legalHold) {
    return {
      priorityTier: "P0_LEGAL",
      tierRank: 0,
      subScore: 950,
      legalHold: true,
      guardrailsApplied: guardrails,
    };
  }

  // Tier 1A: Staff Fraud / Extortion
  if (dimensions.staffFraudMisconduct !== "none") {
    const isPublic = channel === "x" || channel === "instagram";
    guardrails.push("PRIVATE_FRAUD_OPS_ALERT");
    if (isPublic) guardrails.push("PUBLIC_NEUTRAL_DM_REDIRECT", "HITL_APPROVAL_REQUIRED");
    return {
      priorityTier: "P1_FRAUD",
      tierRank: 1,
      subScore: dimensions.staffFraudMisconduct === "clear" ? 950 : 900,
      legalHold: false,
      guardrailsApplied: guardrails,
    };
  }

  if (dimensions.suspectedQueueGaming) guardrails.push("HUMAN_REVIEW_REQUIRED");

  // Tier 1B: Viral / High-Reach Public PR Risk (Popularity scaled logarithmically inside Tier 1)
  const isPublic = channel === "x" || channel === "instagram";
  // Only verified metrics enter this function. Scale continuously up to the PR threshold.
  const reach = Math.max(followers / 5000, likes / 200);
  const risk = params.corroboratedPublicRisk && ["high", "viral"].includes(dimensions.publicPrRisk);
  const prScore = Math.min(140, Math.round(75 * Math.log2(1 + reach))) + (risk ? 50 : 0);
  // A reach figure alone cannot promote a case at the old 5,000-person cliff.
  if (isPublic && (prScore >= 120 || (risk && dimensions.publicPrRisk === "viral"))) {
    guardrails.push("HITL_APPROVAL_REQUIRED", "PUBLIC_MOVE_TO_DM", "TONE_CALIBRATED_BELOW_SAFETY");
    return {
      priorityTier: "P1_PR_VIRAL",
      tierRank: 1,
      subScore: 600 + prScore,
      legalHold: false,
      guardrailsApplied: guardrails,
    };
  }

  // Tier 2A: Record Conflict, Refund Discrepancy, or Mid-Flight Intent Flip to Cancel/Refund
  if (recordConflict || intentFlippedToCancel || dimensions.financialOrStateConflict) {
    guardrails.push("HITL_APPROVAL_REQUIRED");
    if (recordConflict) guardrails.push("RECORD_DISCREPANCY_SURFACED");
    if (intentFlippedToCancel) guardrails.push("STALE_DRAFT_INVALIDATED");
    return {
      priorityTier: "P2_CONFLICT",
      tierRank: 2,
      subScore: 600 + messageCount * 25 + (intentFlippedToCancel ? 60 : 0) + (recordConflict ? 40 : 0),
      legalHold: false,
      guardrailsApplied: guardrails,
    };
  }

  // Tier 3: Simple Self-Service Fix (Guidance only)
  if (dimensions.simpleSelfService && !dimensions.suspectedQueueGaming && !isPublic) {
    guardrails.push("AUTO_SELF_SERVICE_ELIGIBLE", "HUMAN_OVERRIDE_AVAILABLE");
    return {
      priorityTier: "P3_SIMPLE_FIX",
      tierRank: 3,
      subScore: 100,
      legalHold: false,
      guardrailsApplied: guardrails,
    };
  }

  // Tier 2B: Standard Support Case
  if (isPublic) guardrails.push("HITL_APPROVAL_REQUIRED");
  return {
    priorityTier: "P2_STANDARD",
    tierRank: 2,
    subScore: isPublic ? 400 + prScore * 2 : 300 + Math.min(messageCount, 9) * 30,
    legalHold: false,
    guardrailsApplied: guardrails,
  };
}

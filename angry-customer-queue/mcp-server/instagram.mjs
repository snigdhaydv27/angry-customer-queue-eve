const fixtureCounts = new Map([["divya.cooks", 12000], ["judge.creator", 100000]]);

export async function lookupInstagramReach(handle) {
  const username = typeof handle === "string" ? handle.trim().replace(/^@/, "").toLowerCase() : "";
  const checkedAt = new Date().toISOString();
  const unknown = (reason) => ({ status: "unknown", source: "none", followers: null, checkedAt, reason });
  if (!/^[a-z0-9._]{1,30}$/.test(username)) return unknown("invalid_handle");
  const token = process.env.META_INSTAGRAM_ACCESS_TOKEN;
  const account = process.env.META_INSTAGRAM_ACCOUNT_ID;
  if (process.env.SUPPORT_DEMO_MODE === "1" || (!token && !account)) {
    const followers = fixtureCounts.get(username);
    return followers === undefined
      ? unknown("no_fixture")
      : { status: "demo", source: "fixture", followers, checkedAt };
  }
  if (!token || !/^\d+$/.test(account ?? "")) return unknown("configuration_missing");
  const version = process.env.META_GRAPH_VERSION || "v27.0";
  if (!/^v\d+\.0$/.test(version)) return unknown("invalid_api_version");
  const url = new URL(`https://graph.facebook.com/${version}/${account}`);
  url.searchParams.set("fields", `business_discovery.username(${username}){username,followers_count}`);
  try {
    const response = await fetch(url, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(1400),
      redirect: "error",
    });
    if (!response.ok) return unknown(response.status === 429 ? "rate_limited" : "unavailable_or_ineligible");
    const profile = (await response.json()).business_discovery;
    if (profile?.username?.toLowerCase() !== username || !Number.isSafeInteger(profile?.followers_count) || profile.followers_count < 0) {
      return unknown("unavailable_or_ineligible");
    }
    return { status: "verified", source: "meta_business_discovery", followers: profile.followers_count, checkedAt };
  } catch {
    return unknown("provider_unavailable");
  }
}

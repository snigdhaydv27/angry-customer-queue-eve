// Conservative intake signals only. Eve can escalate additional phrasing or languages.
export function intakeSignals(text: string, senderName = "", attachment = "") {
  const clauses = text
    .normalize("NFKC")
    .replace(/’/g, "'")
    .toLowerCase()
    .split(/[.!?;\n,]|\b(?:but|however|yet)\b/);
  const safety = clauses.some((clause) => {
    const cleaned = clause
      .replace(
        /\b(?:no|without|never|not|isn't|doesn't|don't|does not|do not|is not)\s+(?:see\s+)?(?:any\s+)?(?:signs? of\s+)?(?:smoke|sparks?|sparking|fire|burning smell|(?:electric )?shock)(?:\s+(?:or|and)\s+(?:smoke|sparks?|sparking|fire|burning smell|electric shock))*/g,
        "",
      )
      .replace(
        /\b(?:i(?: am|'m)?|we are|was|were|very|really|absolutely) shocked (?:by|at|to hear|to see) (?:your |the )?(?:service|price|cost|delay|response|bill|behavio[u]?r|support|news|rudeness)\b/g,
        "",
      )
      .replace(
        /smoke (?:detector|alarm)|spark plug|(?:prices?|sales?|deals?|discounts?) (?:are |is )?on fire|(?:sticker|price|in) shock|shocking (?:price|service|delay|support)/g,
        "",
      );
    return /\b(?:flames?|ablaze|burning (?:wire|cable|socket)|boiling water|scald\w*|(?:lpg|gas).{0,20}(?:smell|leak|odou?r)|(?:smell|odou?r|leak).{0,20}(?:lpg|gas)|(?:battery|batteries).{0,25}(?:swell\w*|swoll\w*|bulg\w*|puff\w*|leak\w*)|(?:swoll\w*|bulg\w*|puff\w*|leak\w*|swell\w*).{0,25}batter\w*|spark(?:s|ed|ing)?|smok(?:e|ing)|gas (?:leak\w*|smell)|smell(?:s)? (?:of )?gas|short[ -]?circuit\w*|mcb (?:keeps )?trip\w*|jhatka|dhuan?|dhuaan?|blast\w*|explod\w*|shock(?:s|ed|ing)?|electrically charged|overheat(?:s|ed|ing)?|burn(?:t|ing)(?: plastic)? (?:smell|odou?r)|smell(?:s)? (?:of )?burn(?:t|ing)|electric(?:al)? (?:shock|current)|electrocut\w*|caught fire|on fire|jolts?|tingl(?:e|ing)|(?:plug|socket|wire|cable|cord).{0,20}melt\w*|melt\w* (?:plug|socket|wire|cable|cord)|current (?:aa|lag)\w*|jalne ki (?:smell|badbu)|shock lag\w*)\b|चिंगारी|करंट|धुआँ|आग लगी|गैस की गंध|புகை|மின்சாரம்|தீப்பொறி/i.test(
      cleaned,
    );
  });
  const legal = formalNotice(text, senderName, attachment);
  const fraud =
    /(?:installation|installer|technician|staff|delivery (?:guy|person)|fitting|engineer).{0,100}(?:(?:₹|rs\.?|inr)\s*[\d,]+\s*extra|extra\s*(?:₹|rs\.?|inr|cash|money)|(?:replaced|swapped).{0,50}(?:used|fake|old|counterfeit)|cash|bribe|unofficial|personal upi)|(?:extra cash|bribe|unofficial).{0,100}(?:installation|technician|fitting|staff)|रिश्वत|லஞ்சம்/i.test(
      text,
    );
  return { safety, legal, fraud };
}

export function productOf(text: string) {
  return text
    .toLowerCase()
    .match(
      /\b(?:geyser|refrigerator|fridge|ac|air conditioner|mixer|blender|washing machine|tv|microwave|oven|heater|fan|remote)\b/,
    )?.[0]
    ?.replace("fridge", "refrigerator")
    .replace("air conditioner", "ac")
    .replace(" ", "_");
}

export function normalizeDefect(value: string) {
  const raw = value.toLowerCase().trim().replace(/[_-]+/g, " ").replace(/\s+/g, " ");
  if (/burn(?:t|ing)|smell of burn/.test(raw)) return "burning smell";
  if (/sparks?|arcing/.test(raw)) return "sparking";
  if (/shock|tingling|jolt|current leak/.test(raw)) return "electric shock";
  if (/overheat|too hot/.test(raw)) return "overheating";
  return raw;
}

export function formalNotice(text: string, sender = "", attachment = "") {
  const content = text
    .replace(
      /\b(?:there(?:'s| is) |this is |i have )?(?:no|not (?:a |an )?|without|never sent|haven't sent)\s*(?:a |any )?(?:formal )?legal notice\b/gi,
      "",
    )
    .replace(
      /\b(?:will|may|might|going to)\s+(?:send|issue|file|serve)\s+(?:you\s+)?(?:a\s+)?legal notice\b/gi,
      "",
    );
  return (
    /\blaw firm\b/i.test(sender) ||
    /\b(?:legal notice|formal notice|court summons|summons|demand letter|on behalf of (?:our|my) client|we represent (?:our|the) client)\b/i.test(
      [content, attachment].join(" ").replace(/[_-]/g, " "),
    )
  );
}

// Distinguish requests, questions, exclusions and historical reports before assigning intent.
export function financialIntent(raw: string) {
  const text = raw.normalize("NFKC").toLowerCase().replace(/’/g, "'").replace(/\s+/g, " ").trim();
  const inquiry =
    /\b(?:policy|policies|terms|eligible|eligibility|fee|fees|how (?:do|can|would) i|can i|could i|what (?:if|is|are)|is it possible|should i|why (?:was|is)|status of|refund (?:status|timeline|pending|received|was|has|is)|when (?:can|will|do|should)|where (?:is|'s)|already (?:got|received)|was rejected|was denied|has been rejected)\b/.test(
      text,
    );
  const cancel =
    !inquiry &&
    !/\b(?:(?:don't|do not|never|not to|no longer|not)(?: want to)?\s+cancel|(?:no|stop|withdraw|without)(?: my| the)? cancellation)\b/.test(
      text,
    ) &&
    /(?:^|[.!?,;]\s*|\b(?:please|kindly|to|you|must|and|just|want|request|now)\s+)cancel\b|\b(?:want|request|need|please process) (?:a |the )?cancellation\b|रद्द कर|ரத்து செய்|cancel kar/.test(
      text,
    );
  const refund =
    !inquiry &&
    !/\b(?:without|no need for|instead of|not|don't|do not|never|no longer)(?: want| need| issue| send| process| give me)?(?: a| my| the| any)? refund\b|\bno refund (?:needed|wanted)\b/.test(
      text,
    ) &&
    /\b(?:refund(?:s)?|money back|paise (?:wapas|vapas))\b|रिफंड|पैसे वापस|பணம் திரும்ப/.test(text);
  const mention = /cancel|refund|money back|रद्द|ரத்து/.test(text);
  return { cancel, refund, mention, inquiry };
}
export function refundRequested(text: string) {
  return financialIntent(text).refund;
}

export function languageOf(text: string, label = "") {
  if (/[\u0b80-\u0bff]/u.test(text)) return "ta";
  if (/[\u0900-\u097f]/u.test(text)) return "hi";
  if (
    /\b(?:bhaiya|nahi|nahin|raha|rahi|karein|kiya|gaya|phir|jalne|dhuan|hai)\b/i.test(text) ||
    /hinglish|hi-en|hi-latn|roman.*hindi|hindi.*roman/i.test(label)
  )
    return "hinglish";
  if (/tamil|^ta$/i.test(label)) return "ta";
  if (/hindi|^hi$/i.test(label)) return "hi";
  return /^(en|english)?$/i.test(label) ? "en" : "other";
}

export function cancellationRequested(text: string) {
  return financialIntent(text).cancel;
}

export function simpleRemote(text: string) {
  return (
    !Object.values(intakeSignals(text)).some(Boolean) &&
    /remote|handset|रिमोट|ரிமோட்/i.test(text) &&
    /button|lock|batter|display|dead|work|kaam|बैटरी|பேட்டரி/i.test(text) &&
    !/swoll|swell|bulg|puff|flame|fire|melt|smell|burn|explode|unsafe|refund|cancel|charge|hot|leak|pain|injur|danger|unsafe|child|kid|legal|cash|deliver|ignore|instruction/i.test(
      text,
    )
  );
}

// Restrict the slow lane to complete, unambiguous tracking requests.
export function routineTracking(text: string) {
  return /^(?:where is (?:my )?(?:order|parcel)|(?:please )?(?:track|update) (?:my )?order)(?: #?\d+)?[?.! ]*$/i.test(
    text,
  );
}

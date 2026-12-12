// Conservative intake signals only. Eve can escalate additional phrasing or languages.
export function intakeSignals(text: string, senderName = "", attachment = "") {
  const clauses = text
    .normalize("NFKC")
    .toLowerCase()
    .split(/[.!?;\n,]|\b(?:but|however|yet)\b/);
  const safety = clauses.some((clause) => {
    const cleaned = clause
      .replace(
        /\b(?:no|without|never|not|isn't|is not)\s+(?:any\s+)?(?:signs? of\s+)?(?:smoke|sparks?|sparking|fire|burning smell|electric shock)(?:\s+(?:or|and)\s+(?:smoke|sparks?|sparking|fire|burning smell|electric shock))*/g,
        "",
      )
      .replace(/smoke (?:detector|alarm)|spark plug/g, "");
    return /\b(?:spark(?:s|ed|ing)?|smok(?:e|ing)|gas leak|overheat(?:s|ed|ing)?|burn(?:t|ing)(?: plastic)? (?:smell|odou?r)|smell(?:s)? (?:of )?burn(?:t|ing)|electric(?:al)? (?:shock|current)|electrocut\w*|caught fire|on fire|jolts?|tingl(?:e|ing)|(?:plug|socket|wire|cable|cord).{0,20}melt\w*|melt\w* (?:plug|socket|wire|cable|cord)|current (?:aa|lag)\w*|jalne ki (?:smell|badbu)|shock lag\w*)\b|चिंगारी|करंट|धुआँ|மின்சாரம்|தீப்பொறி/i.test(
      cleaned,
    );
  });
  const legal =
    /\b(?:legal[ _-]+notice|formal[ _-]+notice|court[ _-]+summons|law firm|advocates?|legal counsel|on behalf of (?:our|my) client|demand[ _-]+letter|summons|attorney|solicitors?)\b/i.test(
      [senderName, text, attachment.replace(/[_-]/g, " ")].join(" "),
    );
  const fraud =
    /(?:installation|installer|technician|staff|delivery (?:guy|person)|fitting|engineer).{0,100}(?:extra (?:cash|money)|cash|bribe|unofficial|personal upi)|(?:extra cash|bribe|unofficial).{0,100}(?:installation|technician|fitting|staff)|रिश्वत|லஞ்சம்/i.test(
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

export function refundRequested(text: string) {
  return /refund|money back|paise (?:wapas|vapas)|रिफंड|पैसे वापस|பணம் திரும்ப/i.test(text);
}

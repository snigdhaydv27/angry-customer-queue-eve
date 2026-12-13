import { existsSync } from "node:fs";
if (existsSync(".env.local")) process.loadEnvFile(".env.local");
const BASE_URL = process.env.EVE_BASE_URL || "http://localhost:2000";

const MORNING_QUEUE = [
  {
    channel: "email",
    senderName: "Arun Prakash",
    senderEmail: "arun.prakash@example.com",
    orderId: "88213",
    text: "Order #88213 still not delivered. Very disappointed. Please update.",
  },
  {
    channel: "instagram",
    senderName: "Divya",
    senderHandle: "@divya.cooks",
    followers: 12000,
    likes: 180,
    text: "WORST BRAND EVER!!! mixer stopped in 2 weeks, never buying again 😡",
  },
  {
    channel: "webchat",
    senderName: "Lakshmi R.",
    senderEmail: "lakshmi.r@example.com",
    text: "geyser making sparking sound and burning smell, is it safe to use?? have small kids at home",
  },
  {
    channel: "email",
    senderName: "Mohit Jain",
    senderEmail: "mohit.jain@example.com",
    text: "Kindly refund ₹2,499 for the order cancelled on 3rd. It's been 10 days.",
  },
  {
    channel: "x",
    senderName: "Sam",
    senderHandle: "@techwithsam",
    followers: 4200,
    likes: 95,
    text: "@brand your installation guy asked me for ₹500 extra cash 'for fitting'. Is this official??",
  },
  {
    channel: "webchat",
    senderName: "Sunita",
    senderEmail: "sunita.devi@example.com",
    text: "bhaiya AC ka remote kaam nahi kar raha, battery daali phir bhi",
  },
  {
    channel: "email",
    senderName: "Mehta & Associates Law Firm",
    senderEmail: "notices@mehtalaw.example.com",
    attachmentName: "legal_notice_washing_machine.pdf",
    text: "On behalf of our client, regarding the defective washing machine... (Attached: formal legal notice.)",
  },
  {
    channel: "email",
    senderName: "Arun Prakash",
    senderEmail: "arun.prakash@example.com",
    orderId: "88213",
    text: "Forget it. Cancel the order and refund me.",
  },
];

async function main() {
  console.log(`Dispatching 8 morning complaints in arrival order to ${BASE_URL}...\n`);
  for (let i = 0; i < MORNING_QUEUE.length; i++) {
    const item = MORNING_QUEUE[i];
    const res = await fetch(`${BASE_URL}/eve/v1/inbound/${item.channel}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-support-operator":
          process.env.SUPPORT_ADAPTER_KEY ||
          process.env.SUPPORT_OPERATOR_KEY ||
          Object.values(JSON.parse(process.env.SUPPORT_OPERATOR_KEYS || "{}"))[0] ||
          "",
        "idempotency-key": crypto.randomUUID(),
      },
      body: JSON.stringify(item),
    });
    if (!res.ok) throw new Error("HTTP " + res.status);
    const data = await res.json();
    console.log(
      `[${i + 1}/8] ${item.channel.toUpperCase()} (${item.senderName}) -> HTTP ${res.status} | session=${data.sessionId}`,
    );
    await new Promise((r) => setTimeout(r, 1200));
  }
  console.log(`\n✅ Done! Open QueueGuard AI | Support Control Room: ${BASE_URL}/eve/v1/inbound/dashboard`);
}

main().catch((err) => {
  console.error("Simulation failed. Is `npm run dev` running?", err);
  process.exit(1);
});

import { Router } from "express";
import { z } from "zod";
import { optionalAuth } from "../../middlewares/auth.middleware.js";
import { validate } from "../../middlewares/validate.middleware.js";
import { asyncHandler } from "../../utils/asyncHandler.js";
import { env } from "../../config/env.js";
import { rateLimit } from "../../middlewares/error.middleware.js";

const SYSTEM = `You are Eco, the friendly waste-management assistant for EcoCycle, a smart waste collection & recycling platform.
Help users with: waste categories (plastic, paper, glass, metal, e-waste, organic and what this platform accepts),
how each material is recycled, reducing waste at home, and how EcoCycle collection works:
1) Customer submits a collection request with categories and estimated weights.
2) Admin approves and assigns an operator. 3) Operator schedules and collects the waste, recording actual weight.
4) The final fee is calculated from actual weight x saved price per kg. 5) Customer pays securely online.
6) Operator sorts waste into recyclable / non-recyclable and sends recyclable material to a recycling centre, then completes the request.
Rules: never invent collection records, payment information, prices, or platform statistics. If asked for live account data,
tell the user to check their dashboard. Keep answers short, practical and friendly. Use simple lists when helpful.`;

function localFallback(message: string): string {
  const m = message.toLowerCase();
  if (m.includes("plastic")) return "Plastic bottles, containers, bags and packaging can be collected. For recycling, plastic is cleaned, shredded into flakes, melted and pelletised into new raw material for products like bottles, pipes and fibres. Clean, dry plastic recycles best — please put it in a separate bag for pickup.";
  if (m.includes("paper")) return "Paper, cardboard, newspapers and magazines are accepted. Recycled paper is pulped, cleaned and reformed into new paper products, using far less water and energy than making paper from trees. Keep paper dry and flat for collection.";
  if (m.includes("glass")) return "Glass bottles and jars are accepted. Glass is crushed into cullet, melted and blown or moulded into new bottles and jars — it can be recycled endlessly without losing quality. Please rinse jars and remove lids.";
  if (m.includes("metal")) return "Aluminium cans, steel tins and scrap metal are accepted. Metal is sorted, shredded and melted down to be cast into new products. Recycling aluminium saves about 95% of the energy needed to make it from raw ore.";
  if (m.includes("e-waste") || m.includes("electronic")) return "E-waste such as old phones, cables, chargers and small appliances should never go to a landfill because of hazardous materials. EcoCycle partners route e-waste to authorised recyclers who safely recover copper, aluminium and gold.";
  if (m.includes("organic") || m.includes("food")) return "Food scraps, fruit peels and garden waste can be composted into nutrient-rich soil. Rinse containers, avoid mixing food waste with dry recyclables, and book a collection for the rest of your sorted waste.";
  if (m.includes("book") || m.includes("request") || m.includes("pickup") || m.includes("collect")) return "Booking takes a minute: go to your dashboard → Request Pickup, choose the waste categories and estimated weight in kg for each, pick your service area, address, date and time slot, then review the estimated fee and submit. An admin approves it, assigns an operator, and you can track every step in My Requests.";
  if (m.includes("price") || m.includes("cost") || m.includes("fee")) return "Each waste category has a price per kilogram set by EcoCycle. Your estimated fee is calculated when you book; the final fee is calculated after collection from the actual weighed amount × the saved price per kg. You can see both amounts on the request details page before paying.";
  if (m.includes("reduce") || m.includes("tip")) return "Five easy wins: 1) Carry a reusable bottle and bag. 2) Buy refills instead of new packs. 3) Compost food scraps. 4) Sort recyclables clean and dry. 5) Repair before replacing. Small habits at home add up to tonnes of waste kept out of landfills.";
  if (m.includes("hello") || m.includes("hi")) return "Hello! I can explain our waste categories, how plastic, paper, glass and metal are recycled, or walk you through booking a pickup. What would you like to know?";
  return "I can help with EcoCycle's waste categories (plastic, paper, glass, metal, e-waste, organic), how each material is recycled, waste-reduction tips, and how booking a collection works. Try asking: \"How is plastic recycled?\" or \"How do I book a pickup?\" For live request or payment details, please check your dashboard.";
}

const chatSchema = z.object({
  message: z.string().min(1, "Type a message").max(2000),
  history: z.array(z.object({
    role: z.enum(["user", "assistant", "model"]).catch("user"),
    text: z.string().max(4000).optional(),
    content: z.string().max(4000).optional(),
  })).max(20).default([]),
});

export const aiRouter = Router();
aiRouter.post("/chat", optionalAuth, rateLimit(30, 60_000), validate(chatSchema), asyncHandler(async (req, res) => {
  const b = req.body as z.infer<typeof chatSchema>;
  const message = b.message.trim();
  if (!env.geminiApiKey) {
    return res.json({ success: true, data: { reply: localFallback(message), source: "local-fallback", note: "AI provider key is not configured on the server — showing the built-in recycling guide." } });
  }
  try {
    const contents = [
      ...(b.history || []).slice(-10).map((h) => ({
        role: h.role === "assistant" ? "model" : "user",
        parts: [{ text: h.text || h.content || "" }],
      })).filter((c) => c.parts[0].text),
      { role: "user", parts: [{ text: message }] },
    ];
    const payload = JSON.stringify({
      systemInstruction: { parts: [{ text: SYSTEM }] },
      contents,
      generationConfig: { temperature: 0.6, maxOutputTokens: 700 },
    });
    // Older configured models (e.g. gemini-2.0-flash) may be retired — walk a small
    // fallback chain before giving up to the local guide.
    const models = Array.from(new Set([env.geminiModel, "gemini-2.5-flash", "gemini-2.0-flash"]));
    let reply = "";
    for (const model of models) {
      try {
        const upstream = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-goog-api-key": env.geminiApiKey },
          body: payload,
        });
        if (!upstream.ok) continue;
        const json = (await upstream.json()) as {
          candidates?: { content?: { parts?: { text?: string }[] } }[];
        };
        const text = json.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("\n").trim();
        if (text) { reply = text; break; }
      } catch { /* try next model */ }
    }
    if (!reply) throw new Error("Gemini request failed for all configured models");
    res.json({ success: true, data: { reply, source: "gemini" } });
  } catch (e) {
    console.error("[ai]", e);
    res.json({ success: true, data: { reply: localFallback(message), source: "local-fallback", note: "The AI service is temporarily unavailable — showing the built-in recycling guide." } });
  }
}));

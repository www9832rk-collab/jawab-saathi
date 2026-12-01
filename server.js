import "dotenv/config";
import express from "express";
import cors from "cors";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
app.use(cors());
app.use(express.json({ limit: "10kb" }));

const GEMINI_MODEL = process.env.GEMINI_MODEL || "gemini-2.5-flash";
const GROQ_MODEL = process.env.GROQ_MODEL || "llama-3.3-70b-versatile";

const TONES = {
  friendly: "friendly and warm",
  funny: "light, playful and funny",
  caring: "caring and supportive",
};

const LANGS = {
  hinglish: "Hinglish (Hindi written in English letters)",
  en: "English",
  es: "Spanish",
  pt: "Portuguese",
  fr: "French",
  id: "Indonesian",
  ar: "Arabic",
  ru: "Russian",
  vi: "Vietnamese",
  th: "Thai",
  ne: "Nepali",
  fil: "Filipino (Tagalog)",
};

function systemPrompt(tone, lang) {
  return (
    "You help a young man reply to a message from a girl he is talking to. " +
    "Write ONE short reply (1-2 sentences) in " + (LANGS[lang] || LANGS.en) + ". " +
    "Tone: " + (TONES[tone] || TONES.friendly) + ". " +
    "Be respectful, honest and natural. No pickup lines, no manipulation, no pressure. " +
    "Output only the reply text, nothing else."
  );
}

async function askGemini(message, tone, lang) {
  const r = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": process.env.GEMINI_API_KEY,
      },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemPrompt(tone, lang) }] },
        contents: [{ role: "user", parts: [{ text: message }] }],
      }),
    }
  );if (!r.ok) { console.log("Gemini error", r.status, await r.text()); throw new Error("Gemini error " + r.status); }
const data = await r.json();
const parts = data?.candidates?.[0]?.content?.parts || [];
const text = parts.map(p => p.text || "").join("").trim();
if (!text) { console.log("Gemini empty", JSON.stringify(data).slice(0, 500)); throw new Error("Gemini empty"); }
return text;
  
}

async function askGroq(message, tone, lang) {
  const r = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + process.env.GROQ_API_KEY,
    },
    body: JSON.stringify({
      model: GROQ_MODEL,
      messages: [
        { role: "system", content: systemPrompt(tone, lang) },
        { role: "user", content: message },
      ],
    }),
  });
  if (!r.ok) throw new Error("Groq error " + r.status);
  const data = await r.json();
  return data.choices[0].message.content.trim();
}

// Add more AIs here later (OpenRouter, ChatGPT, Claude...)
const PROVIDERS = [
  { name: "Gemini", key: "GEMINI_API_KEY", ask: askGemini },
  { name: "Groq (Llama)", key: "GROQ_API_KEY", ask: askGroq },
];

app.post("/api/reply", async (req, res) => {
  const message = String(req.body?.message || "").trim().slice(0, 500);
  const tone = String(req.body?.tone || "friendly");
  const lang = LANGS[req.body?.lang] ? req.body.lang : "en";
  if (!message) return res.status(400).json({ error: "message is empty" });

  const active = PROVIDERS.filter((p) => process.env[p.key]);
  const results = await Promise.allSettled(active.map((p) => p.ask(message, tone, lang)));

  const replies = results.map((r, i) => ({
    name: active[i].name,
    text: r.status === "fulfilled" ? r.value : null,
    error: r.status === "rejected" ? "failed" : null,
  }));
  res.json({ replies });
});

// Serve the app page and its small files
for (const [route, file] of [
  ["/", "index.html"],
  ["/manifest.json", "manifest.json"],
  ["/icon.svg", "icon.svg"],
]) {
  app.get(route, (_req, res) => res.sendFile(path.join(__dirname, file)));
}

app.get("/health", (_req, res) => res.send("Jawab Saathi server chal raha hai"));

const port = process.env.PORT || 3000;
app.listen(port, () => console.log("Server ready on port " + port));

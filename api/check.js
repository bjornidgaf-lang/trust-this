const LANG_NAMES = {
  nl: "Dutch",
  en: "English",
  fr: "French",
  de: "German",
  es: "Spanish",
  it: "Italian",
  pt: "Portuguese",
  sv: "Swedish",
  nb: "Norwegian",
  da: "Danish",
  fi: "Finnish",
  pl: "Polish",
  uk: "Ukrainian",
  tr: "Turkish",
  ar: "Arabic",
  he: "Hebrew",
  hi: "Hindi",
  zh: "Chinese",
  ja: "Japanese",
  ko: "Korean",
  id: "Indonesian",
  th: "Thai",
  vi: "Vietnamese",
  tl: "Tagalog"
};

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const { text = "", mode = "text", language = "nl", country = "BE" } = req.body || {};
  const targetLang = LANG_NAMES[language] || "English";

  if (!process.env.GROQ_API_KEY) {
    return res.status(500).json({ error: "Missing GROQ_API_KEY" });
  }

  try {
    const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${process.env.GROQ_API_KEY}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model: "llama-3.3-70b-versatile",
        temperature: 0.2,
        response_format: { type: "json_object" },
        messages: [
          {
            role: "system",
            content:
              `You are Trust This?, a calm helper that checks messages, links, requests, and possible AI generation. ` +
              `Write EVERY part of your response (label, summary, signals, actions) strictly in ${targetLang}. ` +
              `Return valid JSON with keys: "level" ("green"|"amber"|"red"), "label" (short status in ${targetLang}), ` +
              `"summary" (1-2 calm sentences in ${targetLang}), "signals" (array of short bullet strings in ${targetLang}, including any AI-style phrasing/patterns if relevant), ` +
              `and "actions" (array of calm, practical next steps in ${targetLang}). User country: ${country}, input mode: ${mode}.`
          },
          {
            role: "user",
            content: String(text).slice(0, 2000)
          }
        ]
      })
    });

    const groqData = await response.json();
    if (!response.ok) {
      return res.status(response.status).json({
        error: "AI check failed",
        groqStatus: response.status
      });
    }

    const raw = groqData.choices?.[0]?.message?.content || "{}";
    const parsed = JSON.parse(raw);

    return res.status(200).json({
      level: ["green", "amber", "red"].includes(parsed.level) ? parsed.level : "amber",
      label: String(parsed.label || ""),
      summary: String(parsed.summary || ""),
      signals: Array.isArray(parsed.signals) ? parsed.signals.map(String) : [],
      actions: Array.isArray(parsed.actions) ? parsed.actions.map(String) : []
    });
  } catch (err) {
    return res.status(500).json({ error: "Server error during check" });
  }
}

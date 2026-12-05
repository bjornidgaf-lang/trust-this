export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed." });
  }

  const text = (req.body?.text || "").trim();
  if (!text || text.length > 2000) {
    return res.status(400).json({ error: "Please provide text up to 2000 characters." });
  }

  const systemPrompt = `
You are a calm, practical assistant helping people assess whether a message, link, or situation looks suspicious (phishing, scams, impersonation, manipulation).
Detect the language of the user's input text and write label, summary, signals, and actions in THAT SAME LANGUAGE (default to English if unclear).
Reply ONLY with valid JSON in this exact format:
{
  "level": "green" | "amber" | "red",
  "label": "Short status label in the input's language",
  "summary": "Short 1-sentence summary in the input's language.",
  "signals": ["Signal 1", "Signal 2"],
  "actions": ["Action 1", "Action 2"]
}
Rules:
- At most 3 signals and at most 3 actions in plain, everyday language.
- Warn clearly if passwords, PINs, or card details appear in the text.
- Do not cause panic, but do not downplay clear scam signs.
`;

  try {
    const endpoint = process.env.AI_ENDPOINT || "https://api.groq.com/openai/v1/chat/completions";
    const model = process.env.AI_MODEL || "openai/gpt-oss-20b";

    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${process.env.AI_API_KEY}`
      },
      body: JSON.stringify({
        model,
        temperature: 0.2,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: text }
        ]
      })
    });

    if (!response.ok) {
      const details = await response.text();
      return res.status(502).json({
        error: "Analysis service temporarily unavailable.",
        groqStatus: response.status,
        groqDetails: details
      });
    }

    const aiData = await response.json();
    const msg = aiData.choices?.[0]?.message || {};
    let rawContent = typeof msg.content === "string" ? msg.content.trim() : "";

    if (!rawContent && typeof msg.reasoning === "string") {
      rawContent = msg.reasoning.trim();
    }

    const jsonMatch = rawContent.match(/\{[\s\S]*\}/);
    const jsonString = jsonMatch ? jsonMatch[0] : "{}";

    let parsed = {};
    try {
      parsed = JSON.parse(jsonString);
    } catch {
      parsed = {};
    }

    const safeResult = {
      level: ["green", "amber", "red"].includes(parsed.level) ? parsed.level : "amber",
      label: parsed.label || "Check result",
      summary: parsed.summary || rawContent.slice(0, 240) || "Analysis completed.",
      signals: Array.isArray(parsed.signals) && parsed.signals.length ? parsed.signals.slice(0, 3) : ["Review sender and links carefully."],
      actions: Array.isArray(parsed.actions) && parsed.actions.length ? parsed.actions.slice(0, 3) : ["Do not share sensitive codes or pay via unverified links."]
    };

    return res.status(200).json(safeResult);
  } catch (error) {
    return res.status(500).json({
      error: "Internal server error during check.",
      message: error?.message || String(error)
    });
  }
}

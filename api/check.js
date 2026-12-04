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
    const model = process.env.AI_MODEL || "llama-3.1-8b-instant";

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
    const rawContent = aiData.choices?.[0]?.message?.content || "{}";
    const parsed = JSON.parse(rawContent);
    return res.status(200).json(parsed);
  } catch (error) {
    return res.status(500).json({
      error: "Internal server error during check.",
      message: error?.message || String(error)
    });
  }
}

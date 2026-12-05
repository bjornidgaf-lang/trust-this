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

function buildFallbackResponse(text, language = "nl") {
  const clean = String(text || "");
  const lower = clean.toLowerCase();
  const isNl = language === "nl";

  const hasUrgency = /(dringend|spoed|vandaag|binnen \d+ uur|direct|onmiddellijk|urgent|immediately|today|expires|suspended|blocked)/i.test(lower);
  const hasMoney = /(€|\$|euro|betaling|betaal|douane|pakket|pincode|pin|wachtwoord|password|bank|kaart|credit|invoice|factuur|fee)/i.test(lower);
  const hasLink = /(https?:\/\/|www\.|\.[a-z]{2,}\/)/i.test(lower);
  const hasAiPattern = /(ik begrijp|het spijt me|belangrijk om te weten|samenvattend|hier zijn enkele|as an ai|furthermore|in conclusion|delve|crucial)/i.test(lower);

  const signals = [];
  if (hasUrgency) signals.push(isNl ? "Dringende toon of tijdsdruk om snel te reageren" : "Urgent tone or time pressure");
  if (hasMoney) signals.push(isNl ? "Verwijzing naar geld, betaling, bank of inloggegevens" : "Mentions payment, money, banking, or login info");
  if (hasLink) signals.push(isNl ? "Bevat een link of webadres" : "Contains a link or web address");
  if (hasAiPattern) signals.push(isNl ? "Formulering doet mogelijk AI-achtig of standaard aan" : "Ph phrasing may look AI-generated or template-like");
  if (signals.length === 0) {
    signals.push(isNl ? "Geen directe risicosignalen herkend in de tekst" : "No obvious risk signals detected in the text");
  }

  let level = "green";
  let label = isNl ? "Lijkt rustig en aannemelijk" : "Looks calm and reasonable";
  let summary = isNl
    ? "Er zijn geen sterke oplichtingssignalen gezien in deze tekst. Blijf toch rustig en alert."
    : "No strong warning signs were seen in this text. Still stay calm and cautious.";

  if ((hasMoney && hasLink) || (hasUrgency && hasMoney) || signals.length >= 3) {
    level = "red";
    label = isNl ? "Sterke waarschuwingssignalen" : "Strong warning signs";
    summary = isNl
      ? "Dit bericht bevat combinaties die vaak bij oplichting of misleiding voorkomen."
      : "This text contains combinations often seen in scams or misleading messages.";
  } else if (hasUrgency || hasMoney || hasLink || hasAiPattern) {
    level = "amber";
    label = isNl ? "Wees even extra voorzichtig" : "Take a moment and stay cautious";
    summary = isNl
      ? "Er zitten enkele aandachtspunten in dit bericht die het waard zijn om rustig na te gaan."
      : "There are a few points worth checking calmly before acting.";
  }

  return {
    level,
    label,
    summary,
    signals,
    actions: isNl
      ? [
          "Klik niet zomaar op links en deel nooit pincodes, wachtwoorden of bankgegevens.",
          "Controleer de afzender via een kanaal dat je zelf vertrouwt.",
          "Twijfel je nog steeds? Bespreek het even met iemand die je vertrouwt."
        ]
      : [
          "Do not rush links and never share PINs, passwords, or payment details.",
          "Verify the sender through an official channel you look up yourself.",
          "Still unsure? Ask someone you trust for a second look."
        ]
  };
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const { text = "", mode = "text", language = "nl", country = "BE" } = req.body || {};
  const targetLang = LANG_NAMES[language] || "English";

  if (!process.env.GROQ_API_KEY) {
    return res.status(200).json(buildFallbackResponse(text, language));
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
      return res.status(200).json(buildFallbackResponse(text, language));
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
    return res.status(200).json(buildFallbackResponse(text, language));
  }
}

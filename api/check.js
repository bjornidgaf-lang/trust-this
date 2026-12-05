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

const FALLBACK_COPY = {
  nl: {
    greenLabel: "Lijkt rustig en aannemelijk",
    amberLabel: "Wees even extra voorzichtig",
    redLabel: "Sterke waarschuwingssignalen",
    greenSummary: "Er zijn geen directe oplichtingssignalen gevonden in dit bericht. Blijf toch alert bij links of verzoeken om persoonlijke gegevens.",
    amberSummary: "Dit bericht bevat een paar punten waar je even rustig bij moet stilstaan voordat je actie onderneemt.",
    redSummary: "Dit bericht vertoont meerdere signalen die vaak bij oplichting of misleidende verzoeken voorkomen.",
    signalUrgency: "Dringende toon of tijdsdruk om snel te reageren",
    signalMoney: "Verzoek om geld, betaling, pincode, wachtwoord of kaartgegevens",
    signalLink: "Bevat een link of verwijzing naar een externe pagina",
    signalAi: "Vlotte of sjabloonachtige formulering die mogelijk (deels) door AI is geschreven",
    signalCalm: "Geen opvallende spoed- of betaaldruk herkend in de tekst",
    actionStop: "Klik niet zomaar op links en deel nooit pincodes, wachtwoorden of bankgegevens.",
    actionVerify: "Controleer de afzender via een officieel kanaal dat je zelf opzoekt.",
    actionPause: "Neem even rustig afstand en bespreek het bericht eventueel met iemand die je vertrouwt."
  },
  en: {
    greenLabel: "Looks calm and reasonable",
    amberLabel: "Take a moment and stay cautious",
    redLabel: "Strong warning signs detected",
    greenSummary: "No obvious scam signals were found in this message. Still stay careful with links or requests for personal info.",
    amberSummary: "This message has a few details worth checking calmly before you take action.",
    redSummary: "This message shows several signs commonly seen in scams or misleading requests.",
    signalUrgency: "Urgent tone or time pressure to act quickly",
    signalMoney: "Mentions payment, money, PIN, password, or card details",
    signalLink: "Includes a link or reference to an external site",
    signalAi: "Smooth or template-like phrasing that may be partly AI-generated",
    signalCalm: "No obvious urgency or payment pressure detected in the text",
    actionStop: "Do not rush links and never share PINs, passwords, or payment details.",
    actionVerify: "Verify the sender through an official channel you look up yourself.",
    actionPause: "Take a calm pause and check with someone you trust if unsure."
  }
};

function buildFallbackResponse(text, language) {
  const clean = String(text || "");
  const lower = clean.toLowerCase();
  const c = FALLBACK_COPY[language] || FALLBACK_COPY.en;

  const hasUrgency = /(dringend|spoed|vandaag|binnen \d+ uur|direct|onmiddellijk|urgent|immediately|today|expires|suspended|blocked|account)/i.test(lower);
  const hasMoney = /(€|\$|euro|betaling|betaal|douane|pakket|pincode|pin|wachtwoord|password|bank|kaart|credit|invoice|factuur|fee)/i.test(lower);
  const hasLink = /(https?:\/\/|www\.|\.[a-z]{2,}\/)/i.test(lower);
  const hasAiPattern = /(ik begrijp|het spijt me|belangrijk om te weten|samenvattend|hier zijn enkele|as an ai|furthermore|in conclusion|delve|crucial)/i.test(lower);

  const signals = [];
  if (hasUrgency) signals.push(c.signalUrgency);
  if (hasMoney) signals.push(c.signalMoney);
  if (hasLink) signals.push(c.signalLink);
  if (hasAiPattern) signals.push(c.signalAi);
  if (signals.length === 0) signals.push(c.signalCalm);

  let level = "green";
  let label = c.greenLabel;
  let summary = c.greenSummary;

  if ((hasMoney && hasLink) || (hasUrgency && hasMoney) || signals.length >= 3) {
    level = "red";
    label = c.redLabel;
    summary = c.redSummary;
  } else if (hasUrgency || hasMoney || hasLink || hasAiPattern) {
    level = "amber";
    label = c.amberLabel;
    summary = c.amberSummary;
  }

  return {
    level,
    label,
    summary,
    signals,
    actions: [c.actionStop, c.actionVerify, c.actionPause]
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

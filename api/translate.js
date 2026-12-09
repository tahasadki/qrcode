const MODEL = 'google/gemma-2-9b-it:free';
const ALLOWED_ORIGIN = process.env.ALLOWED_ORIGIN || '*';

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', ALLOWED_ORIGIN);
  res.setHeader('Access-Control-Allow-Methods', 'POST, GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  // Support GET or POST
  let text = '';
  let from = 'ar';
  let to = 'en';

  if (req.method === 'POST') {
    const body = req.body || {};
    text = body.text;
    from = body.from || 'ar';
    to = body.to || 'en';
  } else if (req.method === 'GET') {
    text = req.query.text;
    from = req.query.from || 'ar';
    to = req.query.to || 'en';
  } else {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  if (!text || typeof text !== 'string') {
    return res.status(400).json({ error: 'Missing or invalid text' });
  }

  // 1. Try OpenRouter if API key is configured
  const apiKey = process.env.OPENROUTER_API_KEY;
  if (apiKey) {
    try {
      const prompt = `You are a translator for a Moroccan Riad hotel. Translate the following text from ${from} to ${to}. If the source is Moroccan Arabic (Darija), understand its Moroccan meaning accurately and translate naturally. Return ONLY the translated text, with no explanations, no quotes:\n\n${text}`;
      const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          'HTTP-Referer': 'https://riad-dar-nakhil.com',
          'X-Title': 'Riad Dar Nakhil Translator'
        },
        body: JSON.stringify({
          model: MODEL,
          messages: [{ role: 'user', content: prompt }],
          temperature: 0.3,
          max_tokens: 300
        })
      });

      if (response.ok) {
        const data = await response.json();
        const translated = data.choices?.[0]?.message?.content?.trim();
        if (translated) {
          return res.status(200).json({ original: text, translated, from, to, engine: 'openrouter' });
        }
      }
    } catch (err) {
      console.warn('[translate] OpenRouter failed, falling back to MyMemory:', err.message);
    }
  }

  // 2. Free Fallback: MyMemory API
  try {
    const langFrom = from === 'ar-MA' ? 'ar' : from;
    const langTo = to === 'ar-MA' ? 'ar' : to;
    const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(text)}&langpair=${langFrom}|${langTo}`;
    const mmRes = await fetch(url);
    if (mmRes.ok) {
      const mmData = await mmRes.json();
      const translated = mmData?.responseData?.translatedText || text;
      return res.status(200).json({ original: text, translated, from, to, engine: 'mymemory' });
    }
  } catch (err) {
    console.error('[translate] MyMemory fallback error:', err.message);
  }

  // Return original text if translation fails completely
  return res.status(200).json({ original: text, translated: text, from, to, engine: 'passthrough' });
}

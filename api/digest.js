module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  const key = process.env.GEMINI_API_KEY;
  if (!key) return res.status(500).json({ error: 'missing key' });

  const { audio, text } = req.body || {};
  if (!audio && !text) return res.status(400).json({ error: 'nothing to read' });
  if ((audio || '').length > 3500000) return res.status(413).json({ error: 'too long' });

  const prompt = `You turn a rambling brain-dump into a calm, clear to-do list.
Return ONLY JSON in this shape:
{"items":[{"task":"short action in plain words","priority":"urgent|important|later"}],
 "to_text":[{"person":"name","about":"what to say or ask"}]}
Rules: urgent = due today or tomorrow or time-sensitive; important = matters but has slack; later = someday or thinking tasks.
Messages to send to people go in to_text, not items. Keep the speaker's own words where possible.
Never give medical, legal or financial advice. If nothing actionable was said, return empty arrays.`;

  const parts = [];
  if (audio) parts.push({ inline_data: { mime_type: 'audio/wav', data: audio } });
  if (text) parts.push({ text: 'Brain dump: ' + text });
  parts.push({ text: prompt });

    const model = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
  try {
    const r = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify({
          contents: [{ parts }],
          generationConfig: { responseMimeType: 'application/json', temperature: 0.2 }
        })
      }
    );
         if (!r.ok) { const detail = (await r.text()).slice(0, 300); console.error('Gemini error', r.status, detail); return res.status(502).json({ error: 'busy', status: r.status, detail }); }
    const data = await r.json();
    const raw = data.candidates?.[0]?.content?.parts?.[0]?.text || '{}';
    const out = JSON.parse(raw);
    return res.status(200).json({ items: out.items || [], to_text: out.to_text || [] });
   } catch (e) {
    console.error('digest failed', e);
    return res.status(502).json({ error: 'busy', detail: String(e).slice(0, 300) });
  }
};

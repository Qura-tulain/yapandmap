module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  const key = process.env.GEMINI_API_KEY;
  if (!key) return res.status(500).json({ error: 'missing key' });

  const { audio, text, image } = req.body || {};
  if (!audio && !text && !image) return res.status(400).json({ error: 'nothing to read' });
  if ((audio || '').length > 3500000 || (image || '').length > 3500000) return res.status(413).json({ error: 'too long' });
  if ((text || '').length > 6000) return res.status(413).json({ error: 'too long' });

  const prompt = `You turn a messy input into a calm, clear to-do list.
The input may be a spoken brain-dump, typed text, or a screenshot.
Return ONLY JSON in this shape:
{"items":[{"task":"short action in plain words","priority":"urgent|important|later"}],
 "to_text":[{"person":"name","about":"what to say or ask"}]}
Rules: urgent = due today or tomorrow or time-sensitive; important = matters but has slack; later = someday or thinking tasks.
Messages to send to people go in to_text, not items. Keep the speaker's own words where possible.
For a screenshot, pull out anything actionable: opportunities to apply for, events, deadlines, things to buy or reply to. Put the deadline and what is needed inside the task text, for example "Apply for the scholarship by Jan 10 (needs CV and one reference)". Ignore ads and decoration.
Never give medical, legal or financial advice. If nothing actionable is there, return empty arrays.`;

  const parts = [];
  if (audio) parts.push({ inline_data: { mime_type: 'audio/wav', data: audio } });
  if (image) parts.push({ inline_data: { mime_type: 'image/jpeg', data: image } });
  if (text) parts.push({ text: 'Brain dump: ' + text });
  parts.push({ text: prompt });

  const models = [process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite'];
  if (process.env.GEMINI_MODEL_BACKUP) models.push(process.env.GEMINI_MODEL_BACKUP);

  let lastDetail = '';
  for (const model of models) {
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
      if (!r.ok) {
        lastDetail = model + ' ' + r.status + ' ' + (await r.text()).slice(0, 200);
        console.error('Gemini error', lastDetail);
        continue;
      }
      const data = await r.json();
      const raw = data.candidates?.[0]?.content?.parts?.[0]?.text || '{}';
      const out = JSON.parse(raw);
      return res.status(200).json({ items: out.items || [], to_text: out.to_text || [] });
    } catch (e) {
      lastDetail = model + ' ' + String(e).slice(0, 200);
      console.error('digest failed', lastDetail);
    }
  }
  return res.status(502).json({ error: 'busy', detail: lastDetail });
};

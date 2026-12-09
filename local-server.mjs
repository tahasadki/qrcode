import http from 'http';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 5000;

const mime = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon'
};

function readJsonBody(req) {
  return new Promise((resolve) => {
    let raw = '';
    req.on('data', chunk => { raw += chunk; });
    req.on('end', () => {
      try { resolve(raw ? JSON.parse(raw) : {}); }
      catch { resolve({}); }
    });
  });
}

async function handleTurn(req, res) {
  const iceServers = [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' }
  ];
  const turnUrl = process.env.TURN_URL;
  const turnUsername = process.env.TURN_USERNAME;
  const turnCredential = process.env.TURN_CREDENTIAL;

  if (turnUrl && turnUsername && turnCredential) {
    iceServers.push({
      urls: turnUrl,
      username: turnUsername,
      credential: turnCredential
    });
  }

  res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify({ iceServers }));
}

async function handleTranslate(req, res, urlObj) {
  let text = '';
  let from = 'ar';
  let to = 'en';

  if (req.method === 'POST') {
    const body = await readJsonBody(req);
    text = body.text || '';
    from = body.from || 'ar';
    to = body.to || 'en';
  } else {
    text = urlObj.searchParams.get('text') || '';
    from = urlObj.searchParams.get('from') || 'ar';
    to = urlObj.searchParams.get('to') || 'en';
  }

  if (!text || typeof text !== 'string') {
    res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ error: 'Missing or invalid text' }));
    return;
  }

  const apiKey = process.env.OPENROUTER_API_KEY;
  if (apiKey) {
    try {
      const prompt = `You are a translator for a Moroccan Riad hotel. Translate from ${from} to ${to}. Return ONLY the translated text:\n\n${text}`;
      const r = await fetch('https://openrouter.ai/api/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${apiKey}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          model: 'google/gemma-2-9b-it:free',
          messages: [{ role: 'user', content: prompt }],
          temperature: 0.3,
          max_tokens: 300
        })
      });
      if (r.ok) {
        const data = await r.json();
        const translated = data.choices?.[0]?.message?.content?.trim();
        if (translated) {
          res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ original: text, translated, from, to, engine: 'openrouter' }));
          return;
        }
      }
    } catch (_) {}
  }

  try {
    const langFrom = from === 'ar-MA' ? 'ar' : from;
    const langTo = to === 'ar-MA' ? 'ar' : to;
    const mmUrl = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(text)}&langpair=${langFrom}|${langTo}`;
    const mmRes = await fetch(mmUrl);
    if (mmRes.ok) {
      const mmData = await mmRes.json();
      const translated = mmData?.responseData?.translatedText || text;
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ original: text, translated, from, to, engine: 'mymemory' }));
      return;
    }
  } catch (_) {}

  res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify({ original: text, translated: text, from, to, engine: 'passthrough' }));
}

const server = http.createServer(async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');

  if (req.method === 'OPTIONS') {
    res.writeHead(200);
    res.end();
    return;
  }

  const urlObj = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  let reqPath = urlObj.pathname;

  if (reqPath === '/api/turn') {
    await handleTurn(req, res);
    return;
  }
  if (reqPath === '/api/translate') {
    await handleTranslate(req, res, urlObj);
    return;
  }

  if (reqPath === '/' || reqPath === '') reqPath = '/index.html';
  if (reqPath === '/call') reqPath = '/call.html';
  if (reqPath === '/owner') reqPath = '/owner.html';
  if (reqPath === '/contact') reqPath = '/contact.html';
  if (reqPath === '/qr') reqPath = '/qr.html';

  const safePath = path.normalize(reqPath).replace(/^(\.\.[/\\])+/, '');
  const filePath = path.join(__dirname, safePath);

  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('404 Not Found');
      return;
    }
    const ext = path.extname(filePath);
    res.writeHead(200, { 'Content-Type': mime[ext] || 'text/plain' });
    res.end(data);
  });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Server running on http://localhost:${PORT} (0.0.0.0:${PORT})`);
});

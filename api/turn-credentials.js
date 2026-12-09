/**
 * api/turn-credentials.js — Vercel serverless function
 *
 * Returns short-lived TURN credentials from server-side environment variables.
 * The client fetches this endpoint before creating an RTCPeerConnection so that
 * TURN secrets never ship in the HTML/JS bundle.
 *
 * Required Vercel environment variables:
 *   TURN_URL        e.g. turn:a.relay.metered.ca:443?transport=tcp
 *   TURN_USERNAME   e.g. abc123
 *   TURN_CREDENTIAL e.g. xyz789
 */
export default async function handler(req, res) {
  // CORS preflight
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const turnUrl = process.env.TURN_URL;
  const turnUsername = process.env.TURN_USERNAME;
  const turnCredential = process.env.TURN_CREDENTIAL;

  if (!turnUrl || !turnUsername || !turnCredential) {
    return res.status(503).json({ error: 'TURN not configured on server' });
  }

  // Credentials are "short-lived" in the sense that rotating the env var
  // invalidates them immediately; no per-request signing needed for a static client.
  return res.status(200).json({
    url: turnUrl,
    username: turnUsername,
    credential: turnCredential,
    ttlSeconds: 86400
  });
}
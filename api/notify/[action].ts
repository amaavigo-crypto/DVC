import { routeNotify } from '../_lib/notifyApi.js';

export default async function handler(req: any, res: any) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  if (req.method === 'OPTIONS') return res.status(200).end();

  try {
    const { status, json } = await routeNotify({
      method: req.method,
      action: String(req.query?.action || ''),
      body: req.body,
      headers: req.headers,
    });
    return res.status(status).json(json);
  } catch (err: any) {
    console.error('[Vercel Serverless API] Error in /api/notify:', err);
    return res.status(500).json({ success: false, error: err?.message || 'Notification request failed' });
  }
}

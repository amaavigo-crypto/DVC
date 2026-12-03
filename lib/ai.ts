import { HttpError, type Context } from './server';

/** Settings: OPENAI_API_KEY (required), OPENAI_MODEL (default gpt-4o-mini), OPENAI_BASE_URL, AI_MONTHLY_CALLS (default 500 questions per company). */
export const aiKey = () => {
  const key = (process.env.OPENAI_API_KEY || '').trim();
  return !key || key === 'MY_OPENAI_API_KEY' ? '' : key;
};
export const aiEnabled = () => !!aiKey();
export const monthlyCap = () => { const value = Number(process.env.AI_MONTHLY_CALLS); return Number.isFinite(value) && value >= 0 ? Math.floor(value) : 500; };
const month = () => new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 7);
const usage = (ctx: Context) => ctx.db.collection<{ _id: string; companyId: string; month: string; calls: number }>('aiUsage');

export async function aiUsage(ctx: Context, companyId: string) {
  const row = await usage(ctx).findOne({ _id: `${companyId}:${month()}` });
  return { month: month(), used: row?.calls || 0, cap: monthlyCap(), enabled: aiEnabled() };
}

/** Counts one question against the company's monthly limit. Returns '' when allowed, otherwise the reason. Safe under parallel requests. */
export async function reserveAiQuestion(ctx: Context, companyId: string) {
  const _id = `${companyId}:${month()}`;
  try { await usage(ctx).updateOne({ _id }, { $setOnInsert: { companyId, month: month(), calls: 0 } }, { upsert: true }); }
  catch (error) { if ((error as { code?: number }).code !== 11000) throw error; }
  const cap = monthlyCap();
  const result = await usage(ctx).updateOne({ _id, calls: { $lt: cap } }, { $inc: { calls: 1 } });
  return result.matchedCount ? '' : `This month's limit of ${cap} AI questions for your company has been reached. It resets next month.`;
}

export type ChatMessage =
  | { role: 'system' | 'user'; content: string }
  | { role: 'assistant'; content: string | null; tool_calls?: { id: string; type: 'function'; function: { name: string; arguments: string } }[] }
  | { role: 'tool'; tool_call_id: string; content: string };

export async function complete(messages: ChatMessage[], tools: { name: string; description: string; parameters: Record<string, unknown> }[]) {
  const base = (process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(/\/$/, '');
  let response: Response;
  try {
    response = await fetch(`${base}/chat/completions`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${aiKey()}` }, signal: AbortSignal.timeout(50_000),
      body: JSON.stringify({ model: process.env.OPENAI_MODEL || 'gpt-4o-mini', temperature: 0.2, max_tokens: 700, messages,
        ...(tools.length ? { tools: tools.map((tool) => ({ type: 'function', function: tool })), tool_choice: 'auto' } : {}) }),
    });
  } catch { throw new HttpError(504, 'The assistant took too long to answer. Try again.'); }
  if (!response.ok) { console.error('[DVC] AI request failed with status', response.status); throw new HttpError(502, 'The assistant could not answer right now.'); }
  const body = await response.json().catch(() => null) as { choices?: { message?: Extract<ChatMessage, { role: 'assistant' }> }[] } | null;
  const message = body?.choices?.[0]?.message;
  if (!message) throw new HttpError(502, 'The assistant could not answer right now.');
  return message;
}

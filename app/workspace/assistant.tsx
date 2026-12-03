'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Check, FileText, Loader2, RotateCcw, Send, Sparkles, ThumbsDown, ThumbsUp, X } from 'lucide-react';
import { request } from '@/lib/client';
import { can, type Person } from '@/lib/model';

interface Source { documentId: string; title: string; code: string; version?: string }
interface Card { id: string; title: string; lines: string[]; confirmLabel: string; state?: 'working' | 'DONE' | 'FAILED' | 'DISMISSED'; message?: string }
interface Msg { role: 'user' | 'assistant'; content: string; sources?: Source[]; cards?: Card[]; rated?: boolean; error?: boolean }
interface Status { enabled: boolean; used: number; cap: number }

const storeKey = (userId: string) => `ask-dvc:${userId}`;

function starters(person: Person) {
  const list = ['What do I still need to acknowledge?', 'Where do I find the travel policy?'];
  if (can(person, 'doc.review', 'doc.publish')) list.unshift('What is waiting for my review?', 'Which documents are overdue for review?');
  if (can(person, 'compliance.remind', 'compliance.signoff')) list.push('Who has not acknowledged documents yet?');
  if (can(person, 'audit.view')) list.push('What happened to documents this week?');
  return list.slice(0, 4);
}

const post = async <T,>(body: Record<string, unknown>) => (await request('/api/assistant', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })).json() as Promise<T>;

export function AskDvc({ person, open, changed, preset }: { person: Person; open: (documentId: string) => void; changed: () => void; preset?: { n: number; text: string } }) {
  const [shown, setShown] = useState(false);
  const [msgs, setMsgs] = useState<Msg[]>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(storeKey(person._id)) || '[]');
      // A card that was mid-click when the page closed goes back to a plain card; the server decides if it is still valid.
      return Array.isArray(saved) ? saved.slice(-20).map((item: Msg) => ({ ...item, cards: item.cards?.map((card) => card.state === 'working' ? { ...card, state: undefined } : card) })) : [];
    } catch { return []; }
  });
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<Status>();
  const end = useRef<HTMLDivElement>(null);
  const sent = useRef(0);
  useEffect(() => { try { localStorage.setItem(storeKey(person._id), JSON.stringify(msgs.slice(-20))); } catch { /* storage unavailable */ } }, [msgs, person._id]);
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [msgs, busy, shown]);
  useEffect(() => {
    if (!shown) return;
    request('/api/assistant').then((response) => response.json()).then(setStatus).catch(() => undefined);
  }, [shown, msgs.length]);

  async function send(question: string) {
    const trimmed = question.trim();
    if (!trimmed || busy) return;
    const history = msgs.filter((item) => !item.error).slice(-10).map(({ role, content }) => ({ role, content }));
    setMsgs((previous) => [...previous, { role: 'user', content: trimmed }]);
    setInput(''); setBusy(true);
    try {
      const reply = await post<{ answer: string; sources: Source[]; cards: Card[] }>({ action: 'ask', question: trimmed, history });
      setMsgs((previous) => [...previous, { role: 'assistant', content: reply.answer, sources: reply.sources, cards: reply.cards }]);
    } catch (failure) {
      setMsgs((previous) => [...previous, { role: 'assistant', content: failure instanceof Error ? failure.message : 'The assistant could not answer.', error: true }]);
    } finally { setBusy(false); }
  }

  // A question typed into the top bar opens the panel and asks it.
  useEffect(() => {
    if (!preset || preset.n === sent.current) return;
    sent.current = preset.n; setShown(true); void send(preset.text);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preset]);

  const patchCard = (cardId: string, changes: Partial<Card>) => setMsgs((previous) => previous.map((item) => ({ ...item, cards: item.cards?.map((card) => card.id === cardId ? { ...card, ...changes } : card) })));
  async function decide(card: Card, confirm: boolean) {
    patchCard(card.id, { state: 'working' });
    try {
      if (confirm) { patchCard(card.id, { state: 'DONE', message: (await post<{ message: string }>({ action: 'confirm', cardId: card.id })).message }); changed(); }
      else { await post({ action: 'dismiss', cardId: card.id }); patchCard(card.id, { state: 'DISMISSED' }); }
    } catch (failure) { patchCard(card.id, { state: 'FAILED', message: failure instanceof Error ? failure.message : 'That did not work.' }); }
  }
  async function rate(index: number, helpful: boolean) {
    const item = msgs[index];
    setMsgs((previous) => previous.map((entry, at) => at === index ? { ...entry, rated: true } : entry));
    const question = [...msgs.slice(0, index)].reverse().find((entry) => entry.role === 'user')?.content || '';
    await post({ action: 'feedback', helpful, question, answer: item.content }).catch(() => undefined);
  }

  if (!shown) return <button type="button" className="fixed bottom-5 right-5 z-40 flex items-center gap-2 rounded-full bg-[#6d4cf0] px-5 py-3 text-sm font-bold text-white shadow-[0_8px_24px_rgba(109,76,240,0.4)] hover:bg-[#5b3fd6]" onClick={() => setShown(true)}>
    <Sparkles size={18}/> Ask DVC</button>;

  return <section aria-label="Ask DVC" className="fixed bottom-5 right-5 z-40 flex h-[min(620px,calc(100vh-2.5rem))] w-[400px] max-w-[calc(100vw-2rem)] flex-col rounded-2xl border border-slate-200 bg-white shadow-2xl">
    <header className="flex items-center justify-between rounded-t-2xl bg-gradient-to-r from-[#1a1b36] to-[#2a2560] px-4 py-3">
      <div><strong className="block text-sm text-white">Ask DVC</strong><small className="text-xs text-slate-300">Documents, versions, reviews and acknowledgements</small></div>
      <div className="flex items-center gap-1">
        {msgs.length > 0 && <button type="button" className="rounded-full p-1.5 text-slate-300 hover:bg-white/10" aria-label="Clear chat" title="Clear chat" onClick={() => setMsgs([])}><RotateCcw size={16}/></button>}
        <button type="button" className="rounded-full p-1.5 text-slate-300 hover:bg-white/10" aria-label="Close" onClick={() => setShown(false)}><X size={18}/></button>
      </div>
    </header>
    <div className="flex-1 space-y-3 overflow-y-auto px-4 py-4" aria-live="polite">
      {status && !status.enabled && <div className="notice">The assistant is not set up yet. An administrator needs to add an OpenAI key (OPENAI_API_KEY) to the server.</div>}
      {!msgs.length && <div className="space-y-2.5">
        <p className="text-sm text-gray-600">Ask about policies, versions, reviews or acknowledgements. I only show what you are allowed to see.</p>
        <div className="flex flex-col gap-2">{starters(person).map((question) => <button key={question} type="button" disabled={status?.enabled === false} className="rounded-xl border border-gray-200 px-3.5 py-2 text-left text-sm text-gray-700 hover:border-brand-300 hover:bg-brand-tint disabled:opacity-50" onClick={() => void send(question)}>{question}</button>)}</div>
      </div>}
      {msgs.map((item, index) => <div key={index} className={item.role === 'user' ? 'flex justify-end' : 'flex'}>
        <div className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 text-sm ${item.role === 'user' ? 'bg-[#6d4cf0] text-white' : item.error ? 'bg-red-50 text-red-800' : 'bg-gray-100 text-gray-900'}`}>
          <p className="m-0 whitespace-pre-wrap break-words">{item.content}</p>
          {item.sources && item.sources.length > 0 && <div className="mt-2 flex flex-wrap gap-1.5">{item.sources.map((source) => <button key={source.documentId} type="button" onClick={() => open(source.documentId)}
            className="flex items-center gap-1 rounded-full border border-gray-300 bg-white px-2 py-0.5 text-[11px] font-medium text-gray-700 hover:border-brand-400"><FileText size={11}/>{source.code}{source.version ? ` v${source.version}` : ''}</button>)}</div>}
          {item.cards?.map((card) => <div key={card.id} className="mt-2.5 rounded-xl border border-gray-200 bg-white p-3 text-gray-900">
            <strong className="block text-sm">{card.title}</strong>
            <ul className="m-0 mt-1.5 list-none space-y-0.5 p-0 text-xs text-gray-600">{card.lines.map((line) => <li key={line}>{line}</li>)}</ul>
            {card.state === 'DONE' ? <p className="m-0 mt-2 flex items-center gap-1 text-xs font-semibold text-emerald-700"><Check size={14}/> {card.message}</p>
              : card.state === 'DISMISSED' ? <p className="m-0 mt-2 text-xs text-gray-500">Dismissed.</p>
              : <>{card.state === 'FAILED' && <p className="m-0 mt-2 text-xs text-red-700">{card.message}</p>}
                {card.state !== 'FAILED' && <div className="mt-2.5 flex gap-2"><button type="button" className="button primary" disabled={card.state === 'working'} onClick={() => void decide(card, true)}>{card.state === 'working' ? <Loader2 size={14} className="animate-spin"/> : card.confirmLabel}</button>
                  <button type="button" className="button secondary" disabled={card.state === 'working'} onClick={() => void decide(card, false)}>Dismiss</button></div>}</>}
          </div>)}
          {item.role === 'assistant' && !item.error && !item.rated && index === msgs.length - 1 && <div className="mt-2 flex gap-1 text-gray-400">
            <button type="button" aria-label="Helpful" className="rounded p-1 hover:bg-white hover:text-gray-700" onClick={() => void rate(index, true)}><ThumbsUp size={13}/></button>
            <button type="button" aria-label="Not helpful" className="rounded p-1 hover:bg-white hover:text-gray-700" onClick={() => void rate(index, false)}><ThumbsDown size={13}/></button></div>}
        </div>
      </div>)}
      {busy && <div className="flex items-center gap-2 text-sm text-gray-500"><Loader2 size={15} className="animate-spin"/> Looking through your documents…</div>}
      <div ref={end}/>
    </div>
    <form className="border-t border-gray-100 p-3" onSubmit={(event: FormEvent) => { event.preventDefault(); void send(input); }}>
      <div className="flex items-end gap-2">
        <textarea className="max-h-28 min-h-10 flex-1 resize-none rounded-xl border border-gray-300 px-3 py-2 text-sm outline-none focus:border-brand-500" rows={1} maxLength={1000} placeholder="Ask about a document…" aria-label="Your question"
          value={input} disabled={status?.enabled === false} onChange={(event) => setInput(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); void send(input); } }}/>
        <button className="button primary h-10" disabled={busy || !input.trim() || status?.enabled === false} aria-label="Send"><Send size={16}/></button>
      </div>
      {status?.enabled && status.cap > 0 && status.used / status.cap >= 0.8 && <p className="m-0 mt-1.5 text-[11px] text-gray-500">{status.used} of {status.cap} questions used this month.</p>}
    </form>
  </section>;
}

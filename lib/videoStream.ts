import 'server-only';
import { adminDb } from './db';

const TYPES: Record<string, string> = { mp4: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm', m4v: 'video/x-m4v', '3gp': 'video/3gpp' };
const BUCKET = 'movematch-videos';
/** Largest slice served for an open-ended range ("bytes=N-"), so each request stays short. Browsers ask again for the rest. */
const MAX_SLICE = 8 * 1024 * 1024;

/** Parse a single "bytes=a-b" / "bytes=a-" / "bytes=-n" range. null = no (usable) range, 'bad' = unsatisfiable. */
function parseRange(h: string | null, total: number): { start: number; end: number } | null | 'bad' {
  const m = h?.match(/^bytes=(\d*)-(\d*)$/);
  if (!m || (!m[1] && !m[2])) return null;
  let start: number, end: number;
  if (!m[1]) { start = Math.max(0, total - Number(m[2])); end = total - 1; }
  else {
    start = Number(m[1]);
    end = m[2] ? Math.min(Number(m[2]), total - 1) : Math.min(total - 1, start + MAX_SLICE - 1);
  }
  if (start >= total || end < start) return 'bad';
  return { start, end };
}

/** Serve a stored clip: single files redirect to a short-lived signed URL (supports seeking);
 *  multi-part uploads are stitched back together and streamed, with HTTP Range support so
 *  iPhone Safari can play them and every player can seek. */
export async function videoResponse(path: string, parts: number, download = false, rangeHeader: string | null = null): Promise<Response> {
  if (!/^[0-9a-f-]{36}\/[\w.-]+$/.test(path)) return new Response('bad path', { status: 400 });
  parts = Math.min(50, Math.max(1, parts || 1));
  const names = parts === 1 ? [path] : Array.from({ length: parts }, (_, i) => `${path}.p${i}`);
  const store = adminDb().storage.from(BUCKET);
  const { data, error } = await store.createSignedUrls(names, 60 * 60 * 6, download ? { download: true } : undefined);
  if (error || !data || data.some((d) => !d.signedUrl)) return new Response('not found', { status: 404 });
  if (parts === 1) return Response.redirect(data[0].signedUrl!, 302);

  // Real size of every part, read from storage (not assumed from the upload chunk size).
  const [dir, base] = path.split('/');
  const { data: listed, error: listErr } = await store.list(dir, { search: `${base}.p`, limit: 100 });
  if (listErr || !listed) return new Response('not found', { status: 404 });
  const sizeOf = new Map(listed.map((o) => [o.name, Number((o.metadata as { size?: number } | null)?.size)]));
  const sizes = names.map((n) => sizeOf.get(n.split('/')[1]) ?? NaN);
  if (sizes.some((s) => !Number.isFinite(s) || s <= 0)) return new Response('not found', { status: 404 });
  const total = sizes.reduce((a, b) => a + b, 0);

  const ext = path.split('.').pop() || 'mp4';
  const headers: Record<string, string> = {
    'Content-Type': TYPES[ext] || 'video/mp4',
    'Content-Disposition': `${download ? 'attachment' : 'inline'}; filename="${path.split('/').pop()}"`,
    'Cache-Control': 'private, no-store',
    'Accept-Ranges': 'bytes',
  };

  const range = download ? null : parseRange(rangeHeader, total);
  if (range === 'bad') return new Response('range not satisfiable', { status: 416, headers: { ...headers, 'Content-Range': `bytes */${total}` } });
  const start = range ? range.start : 0;
  const end = range ? range.end : total - 1;

  // Which byte span of which part covers [start, end].
  const pieces: { url: string; from: number; to: number }[] = [];
  let offset = 0;
  sizes.forEach((size, i) => {
    const pStart = offset, pEnd = offset + size - 1;
    offset += size;
    if (pEnd < start || pStart > end) return;
    pieces.push({ url: data[i].signedUrl as string, from: Math.max(start, pStart) - pStart, to: Math.min(end, pEnd) - pStart });
  });

  const abort = new AbortController();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        for (const p of pieces) {
          const r = await fetch(p.url, { headers: { Range: `bytes=${p.from}-${p.to}` }, signal: abort.signal });
          if (!r.ok || !r.body) throw new Error(`part ${r.status}`);
          const reader = r.body.getReader();
          for (;;) { const { done, value } = await reader.read(); if (done) break; controller.enqueue(value); }
        }
        controller.close();
      } catch (e) { if (!abort.signal.aborted) controller.error(e); }
    },
    cancel() { abort.abort(); },
  });

  headers['Content-Length'] = String(end - start + 1);
  if (!range) return new Response(stream, { status: 200, headers });
  headers['Content-Range'] = `bytes ${start}-${end}/${total}`;
  return new Response(stream, { status: 206, headers });
}

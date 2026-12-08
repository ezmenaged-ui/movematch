import { NextRequest, NextResponse, after } from 'next/server';
import { db, LeadRow, phoneRecent } from '@/lib/db';
import { notifyLead } from '@/lib/notify';
import { onLeadComplete } from '@/lib/automations';
import { cleanLeadInput } from '@/lib/sanitize';
import { funnelOf, markQualified } from '@/lib/qualify';
import { isConcierge } from '@/lib/validate';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return NextResponse.json({ error: 'bad json' }, { status: 400 }); }
  const token = String(body.token || '');
  if (!UUID.test(id) || !UUID.test(token)) return NextResponse.json({ error: 'bad id' }, { status: 400 });
  const p = cleanLeadInput(body);
  if (p.add_video && !(p.add_video as { path: string }).path.startsWith(id + '/')) delete p.add_video;

  const { data, error } = await db().rpc('mm_update_lead', { p_id: id, p_token: token, p });
  const recent = phoneRecent(error);
  if (recent) return NextResponse.json({ error: 'phone_recent', until: recent.until }, { status: 409 });
  if (error || !data) return NextResponse.json({ error: 'not found' }, { status: 404 });
  const row = data as LeadRow;

  // Funnels H, I and J (concierge): the operator was alerted (SMS + email) when the lead was created with name and phone; it never goes to movers.
  if (p.status === 'complete' && !isConcierge(row.variant)) after(() => onLeadComplete(row, { pingMovers: row.variant !== 'a' }));
  else if (p.add_video && row.status === 'complete') after(() => notifyLead('video', row));
  // Completing the request: the backend decides whether it is a qualified lead (lib/qualify.ts) and reports it once
  // (new_qualified is true only the first time), so the page fires qualify_lead only on the backend's word.
  const q = p.status === 'complete' ? await markQualified(row) : null;
  return NextResponse.json({
    ok: true, status: row.status, furthest_step: row.furthest_step, lead_id: row.id, funnel: funnelOf(row.variant), theme: row.theme || 'photo',
    ...(q ? { qualified: q.qualified, new_qualified: q.newly, missing: q.missing, has_inventory: q.has_inventory } : {}),
  });
}

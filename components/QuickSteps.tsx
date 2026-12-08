'use client';
import { Check } from 'lucide-react';
import { FormEvent, useEffect, useId, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { clearHandoff, liveHandoff, loadHandoff } from '@/lib/handoff';
import { createLead, funnelParams, LeadGoneError, LeadRef, PhoneRecentError, trackLeadSaved, trackOnce, trackStep, updateLead } from '@/lib/client';
import { Address, isValidName, isValidPhone, msgs, normalizePhone, phoneRecentMsg, ROOMS_OPTIONS, Rooms } from '@/lib/validate';
import { clearQuick, emptyQuickAddress, isConciergeFunnel, loadQuick, QUICK, quickAddr, type QuickFunnel, saveQuick, validateQuick } from '@/lib/quick';
import { FlowShell } from './themed/FlowShell';
import { useT } from './Locale';
import { QuickAddress } from './QuickAddress';
import { Field, PhoneField } from './fields';
import { LegalNote } from './LegalNote';
import { Blueprint, Corners, Spinner } from './ui';

const S_TO = 2, S_ROOMS = 3, S_CONTACT = 4, S_DONE = 5, TOTAL = 5;
const STEP_NAMES = ['from', 'to', 'rooms', 'contact', 'done'];
const THEME = 'photo';

/** Home size as one dropdown (same values as the tiles in the other funnels). */
function RoomsSelect({ value, onChange, error }: { value: Rooms | '' | undefined; onChange: (v: Rooms) => void; error?: string }) {
  const id = useId();
  const d = useT();
  return (
    <div className="field">
      <label htmlFor={id}>{d.quick.roomsQ}</label>
      <select id={id} className="input" value={value || ''} onChange={(e) => onChange(e.target.value as Rooms)}
        aria-invalid={error ? 'true' : undefined} aria-describedby={error ? id + '-e' : undefined}>
        <option value="" disabled>{d.quick.roomsPick}</option>
        {ROOMS_OPTIONS.map((o) => <option key={o.v} value={o.v}>{d.opts.rooms[o.v]?.label || o.label}</option>)}
      </select>
      <div className="small muted" style={{ marginTop: 6 }}>{d.quick.roomsHint}</div>
      {error && <div className="field-error" id={id + '-e'} role="alert">{error}</div>}
    </div>
  );
}

/**
 * Funnel G after the landing card (lib/quick.ts): 2 to → 3 rooms → 4 name + phone (creates and completes the lead) → 5 done.
 * Resume (/t/<code>/continue on a G lead left partial, e.g. the completing call failed): the details are saved, so it just completes it.
 * funnel 'h' (concierge, /h/steps): the same steps with H's wording (T.concierge.quick over T.quick), variant 'concierge',
 * and H's consent line. Its lead goes to the operator only (app/api/leads/route.ts). Funnels 'i' and 'j' are the same as 'h'
 * with their own variant ('concierge_i', 'call') and draft.
 */
export function QuickSteps({ funnel = 'g' }: { funnel?: QuickFunnel }) {
  const FUNNEL = funnel, CFG = QUICK[funnel];
  const T = useT(), w = T.wiz, MSG = msgs('he');
  const ch = isConciergeFunnel(funnel); // H, I and J share H's wording
  const q = ch ? { ...T.quick, ...T.concierge.quick } : T.quick;
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [landing, setLanding] = useState<string>(CFG.landing);
  const [step, setStep] = useState(S_TO);
  const [from, setFrom] = useState<Address | null>(null);
  const [to, setTo] = useState<Address>(emptyQuickAddress);
  const [addrErr, setAddrErr] = useState<Partial<Record<keyof Address, string>>>({});
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [hp, setHp] = useState('');
  const [err, setErr] = useState<Record<string, string>>({});
  const [fail, setFail] = useState('');
  const [busy, setBusy] = useState(false);
  const [ref, setRef] = useState<LeadRef | null>(null);
  const stepRef = useRef(step);
  stepRef.current = step;

  async function complete(r: LeadRef, details: Record<string, unknown>) {
    const res = await updateLead(r, { ...details, status: 'complete', furthest_step: S_DONE, video_skipped: false }); // G never asks for a video: not "skipped"
    const ev = { ...funnelParams(FUNNEL, THEME), has_video: false, has_items: false };
    trackOnce('lead_details_complete', r.id, ev);
    if (res?.new_qualified) trackOnce('qualify_lead', r.id, { ...ev, has_inventory: !!res.has_inventory });
    clearQuick(funnel); clearHandoff();
  }

  useEffect(() => {
    const d = loadQuick(funnel);
    if (d && !Object.keys(validateQuick(d.from, 'he')).length) {
      setFrom(d.from); setTo(d.to || emptyQuickAddress()); setLanding(d.landing || CFG.landing);
      setStep(Math.max(S_TO, Math.min(d.step || S_TO, S_CONTACT)));
      setReady(true);
      return;
    }
    const h0 = loadHandoff(funnel);
    if (!h0) { router.replace(CFG.landing + window.location.search); return; }
    (async () => {
      const h = await liveHandoff(h0);
      if (!h) { router.replace(CFG.landing + window.location.search); return; }
      try { await complete(h.ref, {}); setStep(S_DONE); setReady(true); }
      catch { router.replace(CFG.landing + window.location.search); }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keep the draft so a reload comes back to the same step.
  useEffect(() => {
    if (ready && from && step < S_DONE) saveQuick({ from, to, step, theme: THEME, landing }, funnel);
  }, [ready, from, to, step, landing, funnel]);

  // One funnel_step event per step shown (0_landing and 1_from are sent by the landing card).
  useEffect(() => { if (ready && from) trackStep(FUNNEL, THEME, step, STEP_NAMES[step - 1]); }, [ready, from, step, FUNNEL]);

  const show = (n: number) => { setStep(n); setFail(''); setErr({}); setAddrErr({}); window.scrollTo({ top: 0 }); };
  /** Each step gets its own history entry, so the phone's Back button goes to the previous step. */
  const go = (n: number) => {
    if (n !== stepRef.current) { try { window.history.pushState({ ...(window.history.state || {}), mmStep: n }, ''); } catch { /* ignore */ } }
    show(n);
  };
  useEffect(() => {
    if (!ready) return;
    try { window.history.replaceState({ ...(window.history.state || {}), mmStep: stepRef.current }, ''); } catch { /* ignore */ }
    const onPop = (e: PopStateEvent) => {
      if (stepRef.current >= S_DONE) { router.replace(landing + window.location.search); return; }
      const n = Number((e.state as { mmStep?: unknown } | null)?.mmStep);
      if (Number.isInteger(n) && n >= S_TO && n < S_DONE) show(n);
      else router.replace(landing + window.location.search); // Back from step 2: the landing card (answers kept)
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);

  async function next(e?: FormEvent) {
    e?.preventDefault();
    setFail('');
    if (!from) return;
    if (step === S_TO) {
      const er = validateQuick(to, 'he');
      setAddrErr(er);
      if (!Object.keys(er).length) go(S_ROOMS);
      return;
    }
    if (step === S_ROOMS) {
      if (!from.rooms) { setAddrErr({ rooms: MSG.rooms }); return; }
      go(S_CONTACT);
      return;
    }
    if (step === S_CONTACT) {
      const er: Record<string, string> = {};
      if (!isValidName(name)) er.name = MSG.name;
      if (!isValidPhone(phone)) er.phone = MSG.phone;
      setErr(er);
      if (Object.keys(er).length) return;
      // Reached by Back/Forward without the earlier checks: send them to the step that is missing.
      if (Object.keys(validateQuick(to, 'he')).length) { go(S_TO); setAddrErr(validateQuick(to, 'he')); return; }
      if (!from.rooms) { go(S_ROOMS); setAddrErr({ rooms: MSG.rooms }); return; }
      setBusy(true);
      try {
        const fields = { name: name.trim(), phone: normalizePhone(phone) };
        const details = { move_from: quickAddr(from), move_to: quickAddr(to) };
        const fromCity = details.move_from.city;
        let r = ref;
        if (r) { try { await updateLead(r, fields); } catch (x) { if (!(x instanceof LeadGoneError)) throw x; r = null; } }
        if (!r) {
          // landing_path: G saves the lead on /g/steps, so name the landing page the visitor actually came in on (/g/photo).
          r = await createLead(CFG.variant, { ...fields, ...details, city: fromCity, theme: THEME, status: 'partial', furthest_step: S_CONTACT, landing_path: landing }, hp);
          setRef(r);
          const fp = funnelParams(FUNNEL, THEME);
          trackLeadSaved(r.id, fp); // generate_lead + lead_complete: the phone is saved
        }
        await complete(r, details);
        go(S_DONE);
      } catch (x) {
        if (x instanceof PhoneRecentError) setErr({ phone: phoneRecentMsg(x.until) });
        else setFail(T.common.fail);
      } finally { setBusy(false); }
    }
  }

  if (!ready) return <FlowShell theme={null} />;
  const roomsLabel = (v?: string) => (v ? T.opts.rooms[v]?.label || '' : '');
  const addrLine = (a: Address) => [a.address, a.floor && w.floorN(a.floor), a.elevator === true ? T.fields.hasElevator : a.elevator === false ? T.fields.stairsOnly : ''].filter(Boolean).join(' · ');

  return (
    <FlowShell theme={THEME} progress={from ? `${step}/${TOTAL}` : undefined} strip quick>
      <div className="wiz">
        {from && step < S_DONE && (
          <div className="progress progress-labeled" style={{ gridTemplateColumns: `repeat(${TOTAL}, 1fr)` }} aria-label={q.stepAria(step, TOTAL)}>
            {q.labels.map((l, i) => {
              const n = i + 1;
              const body = <><i className={`seg ${n <= step ? 'on' : ''}`} /><b><span>{l}{n < step && <Check size={13} strokeWidth={2} />}</span></b></>;
              const cls = `item ${n < step ? 'done' : ''} ${n === step ? 'cur' : ''}`;
              if (n === 1) return <button key={l} type="button" className={`${cls} item-btn`} onClick={() => router.push(landing + window.location.search)} aria-label={q.editFrom}>{body}</button>;
              if (n < step) return <button key={l} type="button" className={`${cls} item-btn`} onClick={() => go(n)} aria-label={w.jumpAria(l)}>{body}</button>;
              return <div key={l} className={cls} aria-current={n === step ? 'step' : undefined}>{body}</div>;
            })}
          </div>
        )}

        <Blueprint className="wiz-card">
          <form onSubmit={next} noValidate key={step} className="step-anim">
            <h1 className="visually-hidden">{q.hiddenH1}</h1>

            {step === S_TO && (
              <>
                <h2>{q.toH}</h2>
                <QuickAddress value={to} onChange={(a) => { setTo(a); setAddrErr({}); }} errors={addrErr} />
              </>
            )}

            {step === S_ROOMS && from && (
              <>
                <h2>{q.roomsTitle}</h2>
                <RoomsSelect value={from.rooms} onChange={(v) => {
                  setFrom({ ...from, rooms: v }); setAddrErr({});
                  // Picking an answer moves on by itself after a short pause (so the choice is seen); "המשך" stays for anyone who waits.
                  setTimeout(() => { if (stepRef.current === S_ROOMS) go(S_CONTACT); }, 350);
                }} error={addrErr.rooms} />
              </>
            )}

            {step === S_CONTACT && (
              <>
                <h2>{q.contactTitle}</h2>
                <p className="lead-sub">{q.contactSub}</p>
                {/* Name and phone side by side, consent text under the send button: the button must stay above the fold on phones. */}
                <div className="row-2 q-contact">
                  <Field label={q.name} value={name} onChange={(v) => { setName(v); setErr((x) => ({ ...x, name: '' })); }} error={err.name} autoComplete="name" name="name" />
                  <PhoneField value={phone} onChange={(v) => { setPhone(v); setErr((x) => ({ ...x, phone: '' })); }} error={err.phone} name="phone" />
                </div>
                {/* Bot trap: no name or label an autofill could match (a filled trap makes the server drop the lead silently). */}
                <input className="visually-hidden" tabIndex={-1} autoComplete="new-password" aria-hidden data-lpignore="true" data-1p-ignore value={hp} onChange={(e) => setHp(e.target.value)} />
              </>
            )}

            {step === S_DONE && (
              <div className="done-wrap">
                <span className="done-icon blueprint"><Corners /><Check size={28} strokeWidth={1.5} /></span>
                <h2 style={{ marginBottom: 14 }}>{q.doneTitle}</h2>
                <p className="muted" style={{ maxWidth: 420, marginInline: 'auto' }}>{q.doneBody}</p>
                {from && (
                  <table className="summary"><tbody>
                    <tr><td>{w.sumFrom}</td><td>{addrLine(from)}</td></tr>
                    <tr><td>{w.sumTo}</td><td>{addrLine(to)}</td></tr>
                    <tr><td>{q.sumRooms}</td><td>{roomsLabel(from.rooms)}</td></tr>
                  </tbody></table>
                )}
              </div>
            )}

            {fail && <div className="field-error" role="alert" style={{ marginTop: 16 }}>{fail}</div>}

            {step < S_DONE && (
              <div className="wiz-actions">
                {step > S_TO
                  ? <button type="button" className="btn-link" onClick={() => go(step - 1)}>{T.common.back}</button>
                  : <button type="button" className="btn-link" onClick={() => router.push(landing + window.location.search)}>{T.common.back}</button>}
                <button type="submit" className="btn btn-primary btn-lg blueprint" disabled={busy} aria-busy={busy}>
                  <Corners />{busy && <Spinner />} {step === S_CONTACT ? q.send : T.common.next}
                </button>
              </div>
            )}
            {/* Consent ("בלחיצה…") right under the send button, still before the client presses it. */}
            {step === S_CONTACT && <LegalNote className="q-legal" text={ch ? T.concierge.consent : undefined} />}
          </form>
        </Blueprint>
      </div>
    </FlowShell>
  );
}

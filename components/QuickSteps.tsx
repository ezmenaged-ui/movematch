'use client';
import { Check } from 'lucide-react';
import { FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { clearHandoff, liveHandoff, loadHandoff } from '@/lib/handoff';
import { createLead, fmtDuration, funnelParams, LeadRef, PhoneRecentError, track, trackOnce, trackStep, updateLead } from '@/lib/client';
import { Address, emptyWhen, isValidName, isValidPhone, msgs, normalizePhone, phoneRecentMsg, validateWhen, When, whenText } from '@/lib/validate';
import { clearQuick, loadQuick, quickAddr, saveQuick, UPLOAD_WAIT_MS, validateQuick } from '@/lib/quick';
import { FlowShell } from './themed/FlowShell';
import { useT } from './Locale';
import { PriorityScale } from './PriorityScale';
import { WhenFields } from './WhenFields';
import { Field, PhoneField } from './fields';
import { useUploads } from './useUploads';
import { ClipList, VideoButtons, VideoGuide } from './VideoUploader';
import { LegalNote } from './LegalNote';
import { Blueprint, Corners, Spinner } from './ui';

const S_WHEN = 2, S_VIDEO = 3, S_CONTACT = 4, S_DONE = 5, TOTAL = 5;
const STEP_NAMES = ['route', 'when', 'video', 'contact', 'done'];
const FUNNEL = 'g', THEME = 'photo';
type Mode = 'new' | 'resume';

/**
 * Funnel G, after the landing card (lib/quick.ts): 2 when → 3 video → 4 name + phone → 5 done.
 * The video is kept in the browser until step 4 creates the lead; then it uploads and the lead is marked complete
 * (movers are alerted with the video attached). If the upload takes longer than UPLOAD_WAIT_MS the lead is completed
 * anyway and the video follows onto it. If the client closes the page before that, the lead stays partial with every
 * detail and the operator gets the usual "didn't finish" email after 15 minutes.
 * Resume mode (/t/<code>/continue on a partial G lead): the addresses and date are already saved, so only the video is asked.
 */
export function QuickSteps() {
  const T = useT(), q = T.quick, w = T.wiz, MSG = msgs('he');
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [mode, setMode] = useState<Mode>('new');
  const [landing, setLanding] = useState('/g/photo');
  const [step, setStep] = useState(S_WHEN);
  const [from, setFrom] = useState<Address | null>(null);
  const [to, setTo] = useState<Address | null>(null);
  const [when, setWhen] = useState<When>(emptyWhen);
  const [priority, setPriority] = useState(3);
  const [whenErr, setWhenErr] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [hp, setHp] = useState('');
  const [err, setErr] = useState<Record<string, string>>({});
  const [fail, setFail] = useState('');
  const [busy, setBusy] = useState(false);
  const [sending, setSending] = useState(false); // lead created, waiting for the video upload before completing it
  const [ref, setRef] = useState<LeadRef | null>(null);
  const up = useUploads();
  const finishing = useRef(false);
  const stepRef = useRef(step);
  stepRef.current = step;

  // Start: the browser draft from the landing card, or (resume) a partial G lead handed over by the tender page.
  useEffect(() => {
    const d = loadQuick();
    if (d && !Object.keys(validateQuick(d.from, true)).length && !Object.keys(validateQuick(d.to, false)).length) {
      setFrom(d.from); setTo(d.to); setWhen(d.when); setPriority(d.priority); setLanding(d.landing || '/g/photo');
      setStep(Math.max(S_WHEN, Math.min(d.step || S_WHEN, S_CONTACT)));
      setReady(true);
      return;
    }
    const h0 = loadHandoff('g');
    if (!h0) { router.replace('/g/photo' + window.location.search); return; }
    (async () => {
      const h = await liveHandoff(h0);
      if (!h) { router.replace('/g/photo' + window.location.search); return; }
      setMode('resume'); setRef(h.ref); setName(h.name); setPhone(h.phone); up.attach(h.ref); setStep(S_VIDEO);
      setReady(true);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keep the draft (new mode) so a reload comes back to the same step. The video itself can't be kept across a reload.
  useEffect(() => {
    if (!ready || mode !== 'new' || !from || !to || step >= S_DONE) return;
    saveQuick({ from, to, when, priority, step, theme: THEME, landing });
  }, [ready, mode, from, to, when, priority, step, landing]);

  // One funnel_step event per step shown (1_route is sent by the landing card).
  useEffect(() => {
    if (ready && mode === 'new') trackStep(FUNNEL, THEME, step, STEP_NAMES[step - 1]);
  }, [ready, mode, step]);

  const show = (n: number) => { setStep(n); setFail(''); setErr({}); setWhenErr(''); window.scrollTo({ top: 0 }); };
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
      if (Number.isInteger(n) && n >= S_WHEN && n < S_DONE) show(n);
      else router.replace(landing + window.location.search); // Back from the first step: the landing card (answers kept)
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);

  const hasVideo = up.usable.length > 0;
  const uploading = up.clips.some((c) => c.state === 'uploading' || c.state === 'queued');

  /** Mark the lead complete (once). Called when the video upload has settled, or after UPLOAD_WAIT_MS. */
  const finish = useCallback(async () => {
    if (finishing.current || !ref) return;
    finishing.current = true;
    try {
      const details = mode === 'new' && from && to ? { move_from: quickAddr(from), move_to: quickAddr(to), move_when: when, priority } : {};
      const res = await updateLead(ref, { ...details, status: 'complete', furthest_step: S_DONE, video_skipped: false });
      const ev = { ...funnelParams(FUNNEL, THEME), has_video: true, has_items: false };
      trackOnce('lead_complete', ref.id, ev);
      if (res?.new_qualified) trackOnce('qualify_lead', ref.id, { ...ev, has_inventory: !!res.has_inventory });
      clearQuick(); clearHandoff();
      setSending(false);
      go(S_DONE);
    } catch {
      finishing.current = false;
      setSending(false);
      setFail(T.common.fail);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ref, mode, from, to, when, priority]);

  // While sending: complete as soon as no clip is still waiting or uploading (failed clips don't hold the lead back).
  useEffect(() => {
    if (sending && !uploading) finish();
  }, [sending, uploading, finish]);
  useEffect(() => {
    if (!sending) return;
    const id = setTimeout(() => finish(), UPLOAD_WAIT_MS);
    return () => clearTimeout(id);
  }, [sending, finish]);

  async function next(e?: FormEvent) {
    e?.preventDefault();
    setFail('');
    if (step === S_WHEN) {
      const er = validateWhen(when);
      setWhenErr(er.date || '');
      if (!er.date) go(S_VIDEO);
      return;
    }
    if (step === S_VIDEO) {
      if (!hasVideo) { setFail(q.errNeedVideo); return; }
      if (mode === 'resume') { setSending(true); return; } // the lead exists: uploads already run, complete when they finish
      go(S_CONTACT);
      return;
    }
    if (step === S_CONTACT) {
      const er: Record<string, string> = {};
      if (!isValidName(name)) er.name = MSG.name;
      if (!isValidPhone(phone)) er.phone = MSG.phone;
      setErr(er);
      if (Object.keys(er).length) return;
      // Reached by Back/Forward without the earlier checks, or the video was lost in a reload: send them back to it.
      if (!from || !to) { router.replace(landing); return; }
      if (validateWhen(when).date) { go(S_WHEN); setWhenErr(validateWhen(when).date || ''); return; }
      if (!hasVideo) { go(S_VIDEO); setFail(q.errVideoLost); return; }
      setBusy(true);
      try {
        const fields = { name: name.trim(), phone: normalizePhone(phone) };
        let r = ref;
        if (!r) {
          r = await createLead('quick', { ...fields, city: from.city.trim(), theme: THEME, status: 'partial', furthest_step: S_CONTACT, move_from: quickAddr(from), move_to: quickAddr(to) }, hp);
          setRef(r);
          const fp = funnelParams(FUNNEL, THEME);
          track('lead_created', fp);
          trackOnce('generate_lead', r.id, fp);
        } else await updateLead(r, fields);
        // The date is not taken by the create call: save it (and everything else) on the lead right away.
        await updateLead(r, { move_from: quickAddr(from), move_to: quickAddr(to), move_when: when, priority, furthest_step: S_CONTACT });
        up.attach(r); // the held video starts uploading now
        setSending(true);
      } catch (e) {
        if (e instanceof PhoneRecentError) setErr({ phone: phoneRecentMsg(e.until) });
        else setFail(T.common.fail);
      } finally { setBusy(false); }
    }
  }

  if (!ready) return <FlowShell theme={null} />;

  const fmtMin = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;
  const progressBar = mode === 'new' && step < S_DONE;

  return (
    <FlowShell theme={THEME} progress={mode === 'new' ? `${step}/${TOTAL}` : undefined}>
      <div className="wiz">
        {progressBar && (
          <div className="progress progress-labeled" style={{ gridTemplateColumns: `repeat(${TOTAL}, 1fr)` }} aria-label={q.stepAria(step, TOTAL)}>
            {q.labels.map((l, i) => {
              const n = i + 1;
              const body = <><i className={`seg ${n <= step ? 'on' : ''}`} /><b><span>{l}{n < step && <Check size={13} strokeWidth={2} />}</span></b></>;
              const cls = `item ${n < step ? 'done' : ''} ${n === step ? 'cur' : ''}`;
              if (n === 1) return <button key={l} type="button" className={`${cls} item-btn`} onClick={() => router.push(landing + window.location.search)} aria-label={q.editAddresses}>{body}</button>;
              if (n < step) return <button key={l} type="button" className={`${cls} item-btn`} onClick={() => go(n)} aria-label={w.jumpAria(l)}>{body}</button>;
              return <div key={l} className={cls} aria-current={n === step ? 'step' : undefined}>{body}</div>;
            })}
          </div>
        )}

        <Blueprint className="wiz-card">
          <form onSubmit={next} noValidate key={step} className="step-anim">
            <h1 className="visually-hidden">{q.hiddenH1}</h1>

            {step === S_WHEN && (
              <>
                <h2>{q.whenQ}</h2>
                <WhenFields value={when} onChange={(v) => { setWhen(v); setWhenErr(''); }} error={whenErr} />
                <PriorityScale value={priority} onChange={setPriority} />
              </>
            )}

            {step === S_VIDEO && (
              <>
                <h2>{mode === 'resume' ? q.resumeTitle : q.videoTitle}</h2>
                <p className="lead-sub">{mode === 'resume' ? q.resumeSub : q.videoSub}</p>
                <div className="stack">
                  <VideoGuide />
                  {up.usable.length > 0 && up.totalDuration > 0 && (
                    <div className="e-meter ok" aria-live="polite"><span>{w.meterE('')[0]}<b>{fmtMin(up.totalDuration)}</b></span></div>
                  )}
                  <ClipList clips={up.clips} onRemove={up.remove} />
                  {up.clips.some((c) => c.state === 'error') && (
                    <button type="button" className="btn-link" onClick={up.retryFailed} style={{ alignSelf: 'flex-start' }}>{T.common.retryUpload}</button>
                  )}
                  <VideoButtons onFiles={(f) => { up.add(f); setFail(''); }} more={hasVideo} />
                  {hasVideo && mode === 'new' && <p className="small muted" style={{ margin: 0 }}>{q.videoHeld}</p>}
                  {sending && <p className="small" role="status" style={{ margin: 0 }}><Spinner /> {q.sending}</p>}
                </div>
              </>
            )}

            {step === S_CONTACT && (
              <>
                <h2>{q.contactTitle}</h2>
                <p className="lead-sub">{q.contactSub}</p>
                <div className="stack">
                  <Field label={q.name} value={name} onChange={(v) => { setName(v); setErr((x) => ({ ...x, name: '' })); }} error={err.name} autoComplete="name" name="name" />
                  <PhoneField value={phone} onChange={(v) => { setPhone(v); setErr((x) => ({ ...x, phone: '' })); }} error={err.phone} name="phone" />
                  <input className="visually-hidden" tabIndex={-1} autoComplete="off" aria-hidden name="website" value={hp} onChange={(e) => setHp(e.target.value)} />
                  <LegalNote />
                  {sending && (
                    <div role="status" aria-live="polite">
                      <p style={{ margin: '0 0 4px', fontWeight: 700 }}><Spinner /> {q.sending}</p>
                      <p className="small muted" style={{ margin: '0 0 8px' }}>{q.sendingSub}</p>
                      <ClipList clips={up.clips} onRemove={() => {}} />
                    </div>
                  )}
                </div>
              </>
            )}

            {step === S_DONE && (
              <div className="done-wrap">
                <span className="done-icon blueprint"><Corners /><Check size={28} strokeWidth={1.5} /></span>
                <h2 style={{ marginBottom: 14 }}>{q.doneTitle}</h2>
                <p className="muted" style={{ maxWidth: 420, marginInline: 'auto' }}>{q.doneBody}</p>
                {uploading && <p className="small" style={{ color: 'var(--color-accent-700)' }}>{w.stillUploading}</p>}
                {uploading && <ClipList clips={up.clips} onRemove={up.remove} />}
                {mode === 'new' && from && to && (
                  <table className="summary"><tbody>
                    <tr><td>{w.sumFrom}</td><td>{[from.city, from.floor && w.floorN(from.floor)].filter(Boolean).join(' · ')}</td></tr>
                    <tr><td>{w.sumTo}</td><td>{[to.city, to.floor && w.floorN(to.floor)].filter(Boolean).join(' · ')}</td></tr>
                    <tr><td>{w.sumWhen}</td><td>{whenText(when) || '—'}</td></tr>
                    <tr><td>{w.sumVideo}</td><td>{up.totalDuration ? fmtDuration(up.totalDuration) : w.videosN(up.usable.length)}</td></tr>
                  </tbody></table>
                )}
              </div>
            )}

            {fail && <div className="field-error" role="alert" style={{ marginTop: 16 }}>{fail}</div>}

            {step < S_DONE && (
              <div className="wiz-actions">
                {step > S_WHEN && mode === 'new' && !sending
                  ? <button type="button" className="btn-link" onClick={() => go(step - 1)}>{T.common.back}</button>
                  : <span />}
                <button type="submit" className="btn btn-primary btn-lg blueprint" disabled={busy || sending} aria-busy={busy || sending}>
                  <Corners />{(busy || sending) && <Spinner />} {step === S_CONTACT || mode === 'resume' ? q.send : T.common.next}
                </button>
              </div>
            )}
          </form>
        </Blueprint>
      </div>
    </FlowShell>
  );
}

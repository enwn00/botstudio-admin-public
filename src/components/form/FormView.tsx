'use client';

// 입력 폼 카드를 그린다 — 고객 채팅창(botstudio-chat), 관리자 테스트 탭 · 입력 폼 설정 창의 미리보기(botstudio-admin)가 같은 사본을 쓴다(check-shared-code.sh).
// 값을 검사하고 저장하는 것은 서버다(실행 서비스가 다시 본다). 여기서는 고객이 틀리지 않게 돕기만 한다: 보이는 조건(서버와 같은 함수 · 서버가 판정한 값),
// 상위값에 맞는 보기만 보이기, 글자 수 · 자릿수 미리 막기, 펼침 목록(8개 이상이면 찾기), 폼 안 달력, 첫 오류로 포커스, 인증 전 [확인] 잠금 · 남은 시간 · 다시 받기 간격.
// API 로 보기를 불러오는 항목은 쓰는 항목이 다 차면 loadOptions 로 부르게 하고, 받은 결과(m.remote)를 그린다(판정은 remote.ts).
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { visibleOf, type Visible } from '@/lib/cond';
import { ADDRESS_QUERY_MAX, ADDRESS_TEXT, BUSY, addressQuery, apiDates, dateBounds, descendantsOf, remoteShow, remoteSig, remoteValues, staleRemoteValues, type AddressView, type RemoteShow, type RemoteView } from './remote';
import { SheetFrame } from '../rich/SheetFrame';
import { nearestShown, shownSteps, stepIndex, stepOnMessage, type StepView } from './steps';
import { IDV_TEXT, LIST_TEXT, asRemoteField, idvDone, idvText, idvTx, idvWindowUrl, isIdvSignal, listChosen, listMessage, listRemotes, type FormIdvView, type FormListView } from './listIdv';
import { ListView } from '../rich/ListView';
import './form.css';

export interface FormChoice { value: string; label: string; parent?: string; wide?: boolean }
/** 실행 서비스의 폼 항목(botstudio-runtime/src/conversation.ts 의 FieldSpec) */
export interface FormFieldView {
  key: string; label: string; type: string; required?: boolean; options?: string[]; choices?: FormChoice[]; parent?: string;
  hint?: string; maxLength?: number; digits?: { min: number; max: number } | null; range?: 'any'; columns?: number; visible?: Visible | null;
  /** 여러 개 고르기(checkbox) — 최소 · 최대 개수(최대가 없으면 제한 없음). 값은 고른 저장값들을 쉼표로 이은 글(보기 순서) */
  min?: number; max?: number;
  /** 보기를 API 로 불러오는 항목(choices · options 는 오지 않는다) · 조회에 쓰는 이 폼 항목 · 0건 문구 */
  remote?: true; remoteInputs?: string[]; emptyText?: string;
  /** 주소 찾기 도구가 있는 주소 항목 — 찾기는 searchAddress(form_address), 결과는 m.address[key] */
  search?: true;
  /** 목록 항목 — 누르면 동작 · API 로 불러오는가 · 불러올 때 쓰는 이 폼 항목. 그린 줄은 m.lists[key] */
  list?: { tap: 'select' | 'submit' | 'next'; remote?: true; remoteInputs?: string[] };
  /** 본인인증 항목 — 버튼 문구 · 쓸 수 없음. 상태는 m.idv[key] */
  idv?: { button: string; unavailable?: true };
}
export interface FormVerifyView { sent: boolean; ok: boolean; tries?: number; testCode?: string; until?: number; left?: number; wait?: number }
/** 실행 서비스의 폼 메시지(ViewMessage form) */
export interface FormMessage {
  index: number; type: 'form'; title: string; desc: string; submitLabel?: string; fields: FormFieldView[];
  values: Record<string, string>; errors: Record<string, string>; verify: Record<string, FormVerifyView>; done: boolean; abandoned: boolean; fixed?: Record<string, boolean>;
  /** 제출 시 검증의 실패 문구(업무 실패 check · 시스템 오류 system) · 확인 버튼이 바깥 API 로 확인하는가 */
  formError?: { kind: 'check' | 'system'; text: string }; checking?: boolean;
  /** API 로 불러온 보기 — 항목 key 마다(끝난 폼에는 오지 않는다) */
  remote?: Record<string, RemoteView>;
  /** 주소 찾기 결과 — 항목 key 마다(끝난 폼에는 오지 않는다) */
  address?: Record<string, AddressView>;
  /** 닫힌 까닭 — 예전 대화에는 없다 */
  closedBy?: 'done' | 'exit' | 'check_fail' | 'verify_fail' | 'abandoned';
  /** 표시 방식 — 없으면 카드(옛 폼). sheet 면 채팅에는 입구 카드, 누르면 전체 화면 시트 */
  display?: 'card' | 'sheet';
  /** 시트가 열리는 방식 — 없으면 button([작성하기]). auto 면 처음 그려질 때 한 번 자동으로 연다 */
  open?: 'button' | 'auto';
  /** 단계형(시트만) — 단계마다 제목 · 안내 · 항목 key. 없으면 한 화면 */
  steps?: StepView[];
  /** 서버가 아는 지금 단계(0부터) */
  step?: number;
  /** 단계 검증이 고쳐 넣은 항목 key */
  adjusted?: string[];
  /** 목록 항목의 그린 줄 — 항목 key 마다(끝난 폼에는 오지 않는다) */
  lists?: Record<string, FormListView>;
  /** 본인인증 상태 — 항목 key 마다(끝난 폼에는 오지 않는다) */
  idv?: Record<string, FormIdvView>;
}
export type FormInput = { type: 'form'; values: Record<string, string> } | { type: 'form_step'; step: number; values: Record<string, string> } | { type: 'form_exit' } | { type: 'send_code'; field: string; phone: string } | { type: 'check_code'; field: string; code: string }
  /** 목록 항목의 줄을 고른다 — 고른 줄은 서버가 정하고, values 는 폼 전체 값(누르면 동작이 제출 · 다음 단계면 그 값으로 처리) */
  | { type: 'form_pick'; field: string; index: number; values: Record<string, string> }
  /** 본인인증 창을 연다 · 창이 끝났다고 알렸거나(closed 없음) 신호 없이 닫혔다(closed) */
  | { type: 'idv_start'; field: string; values?: Record<string, string> } | { type: 'idv_status'; field: string; closed?: boolean };

const HINTS: Record<string, string> = { bizno: '숫자 10자리', date: '내일, 12월 3일', time: '오후 2시, 14:30' };
const PICK = ['radio', 'select'];
const choicesOf = (f: FormFieldView): FormChoice[] => f.choices ?? (f.options ?? []).map((o) => ({ value: o, label: o }));
/** 화면이 내는 값의 열쇠 — 주소는 상세 · 우편번호 칸까지 */
const keysOf = (f: FormFieldView): string[] => (f.type === 'address' ? [f.key, `${f.key}_detail`, `${f.key}_zip`] : [f.key]);
const pad = (n: number) => String(n).padStart(2, '0');
const isoOf = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

const Check = () => <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m5 12 5 5 9-10" /></svg>;
/** 닫힌 카드 문구 — closedBy 가 없는 예전 대화는 abandoned · done 으로 판단한다 */
const CLOSED: Record<NonNullable<FormMessage['closedBy']>, { text: string; tone: '' | 'ok' | 'warn' }> = {
  done: { text: '입력을 마쳤어요', tone: 'ok' }, exit: { text: '입력을 그만뒀어요', tone: '' }, check_fail: { text: '확인하지 못해 닫았어요', tone: 'warn' },
  verify_fail: { text: '인증하지 못해 닫았어요', tone: 'warn' }, abandoned: { text: '다른 문의로 넘어가 닫았어요', tone: '' },
};
/** 자동으로 연 시트 — 같은 폼을 다시 그려도(탭 이동) · 새로 고쳐도(sessionStorage) 또 열지 않는다 */
const autoOpened = new Set<string>();
const AUTO_KEY = (k: string) => `fv-auto:${k}`;
const wasOpened = (k: string) => { if (autoOpened.has(k)) return true; try { return sessionStorage.getItem(AUTO_KEY(k)) === '1'; } catch { return false; } };
const markOpened = (k: string) => { autoOpened.add(k); try { sessionStorage.setItem(AUTO_KEY(k), '1'); } catch { /* 저장소를 못 쓰면 이 화면에서만 기억 */ } };
const Alert = () => <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 7v6M12 16.5h.01" /></svg>;

export interface FormViewProps {
  m: FormMessage;
  /** 지금 이 폼을 기다리는가 — 아니면 닫힌 카드(완료 · 닫힘) */
  active: boolean;
  busy?: boolean;
  /** 치는 중인 값 · 인증번호(앱이 들고 있다 — 다시 그려도 남게) */
  values: Record<string, string>;
  codes: Record<string, string>;
  onValue: (key: string, value: string) => void;
  onCode: (key: string, code: string) => void;
  /** 서버 오류를 받은 뒤 고친 항목 — 그 오류는 숨긴다 */
  edited?: Record<string, boolean>;
  /** 서버로 보낸다. 없으면(설정 창 미리보기) 보내지 않고 화면 검사만 한다 */
  send?: (input: FormInput) => unknown;
  /**
   * API 항목의 보기를 부른다(form_options). 한 번에 하나씩 보내는 것과 낡은 응답을 버리는 것은 앱이 한다.
   * 결과가 이 폼에 반영되지 않았으면(그 사이 대화가 바뀜) false, 보내지 못했으면 거부. 없으면(설정 창 미리보기) 자리 글만 그린다
   */
  loadOptions?: (field: string, values: Record<string, string>) => Promise<boolean>;
  /** 주소 찾기(form_address) — 결과가 이 폼에 반영되면 true. 없으면(설정 창 미리보기) 찾기를 누를 수 없다 */
  searchAddress?: (field: string, query: string) => Promise<boolean>;
  /** 시트를 「바로」 열어도 되는 새 메시지일 때만 준다(대화 ID + 순번). 대화 기록 · 미리보기는 주지 않는다 */
  autoKey?: string;
  /** 시트를 화면 전체가 아니라 그 자리에 펼쳐 보인다(설정 창의 미리보기) */
  inline?: boolean;
  /** 미리보기에서 보일 단계(설정 창이 펼친 단계) — 주면 이 단계를 보인다 */
  previewStep?: number;
}

export function FormView({ m, active, busy = false, values, codes, onValue, onCode, edited = {}, send, loadOptions, searchAddress, autoKey, inline = false, previewStep }: FormViewProps): ReactNode {
  const box = useRef<HTMLDivElement>(null);
  const sheet = m.display === 'sheet';
  const [sheetOpen, setSheetOpen] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const entry = useRef<HTMLButtonElement>(null);
  const stay = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const live = sheet && active && !m.done;
  useEffect(() => {
    if (!live || inline || m.open !== 'auto' || !autoKey || wasOpened(autoKey)) return;
    // 다음 틀에서 열고, 연 때에 「열었음」을 남긴다(개발 모드가 효과를 두 번 돌려 첫 번째를 취소해도 두 번째가 연다)
    const id = setTimeout(() => { markOpened(autoKey); setSheetOpen(true); }, 0);
    return () => clearTimeout(id);
  }, [live, inline, m.open, autoKey]);
  useEffect(() => { if (confirming) stay.current?.focus(); }, [confirming]);
  const [now, setNow] = useState(() => Date.now());
  const [note, setNote] = useState('');
  const [tried, setTried] = useState<Record<string, string>>({});
  const [checked, setChecked] = useState<Record<string, string>>({});
  // 메시지가 새로 오면(서버 답) 다시 받기까지 남은 초를 처음부터 센다(앞 렌더의 메시지와 견줘 바꾼다 — 효과 안에서 상태를 바꾸지 않는다)
  const [seen, setSeen] = useState(m);
  const [ticks, setTicks] = useState(0);
  // 단계형 — 보이는 단계(cur)는 화면이 들고, 서버 답(step · 오류)이 오면 맞춘다. [이전]은 화면만 바꾼다
  const steps = m.display === 'sheet' && m.steps?.length ? m.steps : null;
  const at = useMemo(() => (steps ? stepIndex(steps, m.fields.map((f) => f.key)) : {}), [steps, m.fields]);
  const [cur, setCur] = useState(() => m.step ?? 0);
  // 방금 [다음](form_step)을 보냈는가 — 답이 오면 서버 단계로 옮긴다
  const [sentNext, setSentNext] = useState(false);
  if (seen !== m) { setSeen(m); setTicks(0); setChecked({}); if (steps) { setCur(stepOnMessage(seen, m, cur, at, sentNext)); setSentNext(false); } }
  const counting = Object.values(m.verify).some((v) => (v.until && !v.ok) || v.wait);
  useEffect(() => {
    if (!counting || !active) return;
    const t = setInterval(() => { setNow(Date.now()); setTicks((n) => n + 1); }, 1000);
    return () => clearInterval(t);
  }, [counting, active]);
  // 서버가 오류를 돌려주면 첫 오류 항목으로 포커스를 옮긴다
  const errorKey = Object.keys(m.errors).join(',');
  useEffect(() => {
    if (!active || !errorKey || (sheet && !inline && !sheetOpen)) return;
    const first = m.fields.find((f) => m.errors[f.key]);
    box.current?.querySelector<HTMLElement>(`[data-field="${first?.key}"] :is(input, button)`)?.focus();
  }, [errorKey, active, m.fields, m.errors, sheet, inline, sheetOpen]);

  // 여러 개 고르기 항목을 보는 조건은 고른 값 단위로 판정한다(서버와 같은 함수)
  const visible = useMemo(() => { const multi = m.fields.filter((f) => f.type === 'checkbox').map((f) => f.key); return m.fields.filter((f) => visibleOf(f, values, {}, m.fixed, multi)); }, [m.fields, values, m.fixed]);

  // API 항목 — 같은 입력값을 보내는 중에는 다시 보내지 않고(sending), 보내지 못한 입력값은 오류로 보인다(failed).
  // 서버는 항목마다 마지막 결과 하나만 실어 주므로, 앞서 부른 입력값으로 돌아오면 다시 부른다(같은 입력이면 서버가 보관분을 그대로 돌려준다).
  // 응답이 반영됐는데도 지금 값의 결과가 아니면(landed) 되풀이해 부르지 않고 오류로 보인다
  const sending = useRef(new Set<string>());
  const landed = useRef<Record<string, string>>({});
  const [failed, setFailed] = useState<Record<string, string>>({});
  const [again, setAgain] = useState(0);
  const load = (f: FormFieldView, force = false) => {
    if (!loadOptions) return;
    const sig = remoteSig(f, values);
    if (!force && sending.current.has(sig)) return;
    sending.current.add(sig);
    delete landed.current[f.key];
    setFailed((x) => { const { [f.key]: _, ...rest } = x; void _; return rest; });
    loadOptions(f.key, remoteValues(f, values)).then(
      (applied) => { sending.current.delete(sig); if (applied) landed.current[f.key] = sig; else setAgain((n) => n + 1); },
      (e: unknown) => { sending.current.delete(sig); const limited = (e as { status?: unknown } | null)?.status === 429; setFailed((x) => ({ ...x, [f.key]: limited ? BUSY + sig : sig })); },
    );
  };
  const canLoad = active && !m.done && !!loadOptions;
  // 목록 항목의 API 결과는 선택지 API 결과 모양으로 바꿔 같은 판정을 쓴다
  const rm = useMemo(() => (m.lists ? { ...m, remote: { ...m.remote, ...listRemotes(m) } } : m), [m]);
  useEffect(() => {
    if (!canLoad) return;
    visible.map(asRemoteField).filter((f) => f.remote).forEach((f) => {
      const kind = remoteShow(f, rm, values, failed[f.key]).kind;
      if (kind !== 'loading') { delete landed.current[f.key]; return; }
      const sig = remoteSig(f, values);
      if (landed.current[f.key] === sig) { delete landed.current[f.key]; setFailed((x) => ({ ...x, [f.key]: sig })); return; }
      load(f);
    });
    // 새 목록에 없는 값은 지운다(하위의 하위까지)
    const stale = staleRemoteValues(visible.filter((f) => f.type !== 'list'), m, values);
    new Set(stale.flatMap((k) => [k, ...descendantsOf(m.fields, k)])).forEach((k) => { if (values[k]) onValue(k, ''); });
    // load · onValue 는 그릴 때마다 새로 만들어지는 함수라 넣지 않는다 — 다시 부를지는 값 · 받은 결과 · 실패로만 정한다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canLoad, m, rm, values, visible, failed, again]);

  if (m.done || !active) {
    const closed = m.closedBy ? CLOSED[m.closedBy] : undefined;
    if (closed) return <div className="fv fv-done"><b>{m.title}</b><span className={closed.tone}>{closed.tone === 'ok' ? <Check /> : closed.tone === 'warn' ? <Alert /> : null}{closed.text}</span></div>;
    return <div className="fv fv-done"><b>{m.title}</b><span className="ok"><Check />{m.abandoned ? '다른 문의로 넘어가 닫았어요' : m.done ? '입력을 마쳤어요' : '닫힌 입력이에요'}</span></div>;
  }

  /** 값을 바꾼다 — 상위 항목이 바뀌면 맞지 않게 된 하위 항목의 값을 지운다(그 아래 항목까지). API 로 불러온 하위 보기는 상위가 바뀌면 늘 지운다 */
  const change = (key: string, v: string) => {
    onValue(key, v);
    setNote('');
    m.fields.filter((f) => f.parent === key && values[f.key] && (f.remote || !choicesOf(f).some((c) => c.parent === v && c.value === values[f.key])))
      .forEach((f) => [f.key, ...descendantsOf(m.fields, f.key)].forEach((k) => { if (values[k]) onValue(k, ''); }));
  };
  const shown = steps ? shownSteps(steps, at, visible.map((f) => f.key)) : [];
  const step = steps ? nearestShown(shown, previewStep ?? cur) : 0;
  const pos = steps ? Math.max(0, shown.indexOf(step)) : 0;
  const last = !steps || pos >= shown.length - 1;
  const here = steps ? visible.filter((f) => at[f.key] === step) : visible;
  const unverified = here.some((f) => f.type === 'phone_verify' && !m.verify[f.key]?.ok);
  // 본인인증 창이 열려 있는 동안은 [확인] · [다음]을 잠근다
  const idvOpen = here.some((f) => f.type === 'idv' && m.idv?.[f.key]?.state === 'open');
  // 「누르면 이동」 목록이 있는 카드는 [확인]을 숨긴다 — 줄을 누르면 낸다
  const tapSubmit = !sheet && visible.some((f) => f.type === 'list' && f.list?.tap === 'submit');
  const valuesOut = () => {
    const out: Record<string, string> = {};
    visible.forEach((f) => keysOf(f).forEach((k) => { if (values[k] !== undefined) out[k] = values[k]; }));
    return out;
  };
  const submit = () => {
    if (!send) { setNote('미리보기에서는 보내지 않아요 — 테스트 탭에서 실제로 보내 볼 수 있어요.'); return; }
    void send({ type: 'form', values: valuesOut() });
  };
  /** [다음] — 서버가 이 단계만 검사하고 다음 단계로 옮긴다(오류면 그 단계에 남음). 미리보기는 화면만 넘긴다 */
  const next = () => {
    setNote('');
    if (!send) { setCur(shown[pos + 1] ?? step); return; }
    setSentNext(true);
    void send({ type: 'form_step', step, values: valuesOut() });
  };
  const prev = () => { setNote(''); setCur(shown[pos - 1] ?? step); setTimeout(() => box.current?.querySelector<HTMLElement>('h2')?.focus(), 0); };
  const filled = here.every((f) => !f.required || (f.type === 'list' ? listChosen(m, f.key) : f.type === 'idv' ? idvDone(m, f.key) : keysOf(f).slice(0, 1).every((k) => (values[k] ?? '').trim())));
  /** 목록 줄을 누른다 — 고르기만 · 누르면 제출 · 누르면 다음 단계는 서버가 항목 설정으로 가른다 */
  const pickRow = (f: FormFieldView, index: number) => {
    if (!send) { setNote('미리보기에서는 보내지 않아요 — 테스트 탭에서 실제로 골라 볼 수 있어요.'); return; }
    setNote('');
    if (f.list?.tap === 'next') setSentNext(true);
    void send({ type: 'form_pick', field: f.key, index, values: valuesOut() });
  };

  const exit = () => (send ? void send({ type: 'form_exit' }) : setNote('미리보기에서는 보내지 않아요.'));
  const fields = (
    <>
      {here.map((f) => {
        const error = m.errors[f.key] && !edited[f.key] ? m.errors[f.key] : '';
        const vs = m.verify[f.key] || { sent: false, ok: false };
        const left = vs.until && !vs.ok ? Math.max(0, Math.round((vs.until - now) / 1000)) : 0;
        return (
          <div key={f.key} className={'fv-field' + (error ? ' has-error' : '')} data-field={f.key}>
            {f.type !== 'consent' && (
              <span className="fv-lab">{f.label}{f.required && <i>필수</i>}{f.type === 'phone_verify' && vs.sent && !vs.ok && left > 0 && <small className="fv-timer" aria-live="off">남은 시간 {Math.floor(left / 60)}:{pad(left % 60)}</small>}</span>
            )}
            <FieldInput f={f} values={values} change={change} busy={busy} vs={vs} code={codes[f.key] || ''} onCode={(c) => onCode(f.key, c)} parentLabel={m.fields.find((x) => x.key === f.parent)?.label}
              remote={f.remote ? (loadOptions ? remoteShow(f, m, values, failed[f.key]) : null) : undefined} retry={() => load(asRemoteField(f), true)}
              address={m.address?.[f.key]} searchAddress={searchAddress}
              list={f.type === 'list' ? { view: m.lists?.[f.key], index: m.index, show: f.list?.remote && loadOptions ? remoteShow(asRemoteField(f), rm, values, failed[f.key]) : undefined, preview: !send, pick: (j) => pickRow(f, j) } : undefined}
              idv={f.type === 'idv' ? { view: m.idv?.[f.key], id: `${m.index}:${f.key}` } : undefined}
              wait={Math.max(0, (vs.wait ?? 0) - ticks)} tried={tried[f.key]} checked={checked[f.key]}
              send={send ? (input) => { if (input.type === 'check_code') { setTried({ ...tried, [f.key]: input.code }); setChecked({ ...checked, [f.key]: input.code }); } return send(input); } : undefined} />
            {error && <p className="fv-err" role="alert"><Alert />{error}</p>}
            {!error && m.adjusted?.includes(f.key) && <p className="fv-ok fv-adjusted" role="status"><Check />확인 후 바뀌었어요</p>}
          </div>
        );
      })}
      {unverified && <p className="fv-note">휴대폰 인증을 마치면 [{m.submitLabel || '확인'}]을 누를 수 있어요.</p>}
      {idvOpen && <p className="fv-note" role="status">{IDV_TEXT.open}</p>}
      {note && <p className="fv-note" role="status">{note}</p>}
      {m.formError && !busy && <p className="fv-err" role="alert"><Alert />{m.formError.text}</p>}
    </>
  );
  const ok = tapSubmit ? null : <button type="button" className="fv-btn pri" disabled={busy || unverified || idvOpen} onClick={submit}>{busy && m.checking ? '확인하는 중…' : m.submitLabel || '확인'}</button>;

  if (!sheet) {
    return (
      <div className="fv fv-card" ref={box}>
        <b className="fv-title">{m.title}</b>
        {m.desc && <p className="fv-desc">{m.desc}</p>}
        {fields}
        <div className="fv-btns">
          <button type="button" className="fv-btn" disabled={busy} onClick={exit}>나가기</button>
          {ok}
        </div>
      </div>
    );
  }

  // 전체 화면 시트 — 채팅에는 입구 카드. 닫기(×)는 잠시 닫기(값은 앱이 들고 있어 다시 열면 그대로), [취소]는 「그만둘까요?」 뒤 나가기
  const started = visible.some((f) => keysOf(f).some((k) => values[k]) || listChosen(m, f.key) || idvDone(m, f.key));
  const needs = Object.keys(m.errors).length > 0 || !!m.formError;
  const close = () => { setSheetOpen(false); setConfirming(false); setTimeout(() => entry.current?.focus(), 0); };
  const foot = confirming ? (
    <div className="fv-confirm" role="alertdialog" aria-label="그만둘까요?">
      <p>그만둘까요? 적은 내용은 저장되지 않아요.</p>
      <div className="fv-btns">
        <button ref={stay} type="button" className="fv-btn" onClick={() => setConfirming(false)}>계속 작성</button>
        <button type="button" className="fv-btn pri" disabled={busy} onClick={() => { setConfirming(false); exit(); }}>그만두기</button>
      </div>
    </div>
  ) : (
    <div className="fv-btns">
      {steps && pos > 0
        ? <button type="button" className="fv-btn" disabled={busy} onClick={prev}>이전</button>
        : <button type="button" className="fv-btn" disabled={busy} onClick={() => setConfirming(true)}>취소</button>}
      {steps && !last
        ? <button type="button" className={'fv-btn pri' + (filled ? '' : ' dim')} disabled={busy || unverified || idvOpen} onClick={next}>{busy ? '확인하는 중…' : '다음'}</button>
        : steps ? <button type="button" className="fv-btn pri" disabled={busy || unverified || idvOpen} onClick={submit}>{busy && m.checking ? '확인하는 중…' : m.submitLabel || '저장'}</button> : ok}
    </div>
  );
  const body = (
    <div className="fv-sheet-body" ref={box}>
      <h2 className="fv-title fv-sheet-title" id={titleId} tabIndex={-1}>{m.title}</h2>
      {steps ? (
        <div className="fv-step-head">
          <div className="fv-progress" role="progressbar" aria-label="진행" aria-valuemin={1} aria-valuemax={shown.length} aria-valuenow={pos + 1}><span style={{ width: `${((pos + 1) / Math.max(1, shown.length)) * 100}%` }} /></div>
          <p className="fv-step-no" aria-live="polite">{pos + 1} / {shown.length}단계{steps[step]?.title ? <> · <b>{steps[step].title}</b></> : null}</p>
          {steps[step]?.desc && <p className="fv-desc">{steps[step].desc}</p>}
        </div>
      ) : m.desc && <p className="fv-desc">{m.desc}</p>}
      {fields}
    </div>
  );
  return (
    <>
      <div className="fv fv-entry">
        <div className="fv-entry-head">
          <b className="fv-title">{m.title}</b>
          <span className={'fv-chip' + (needs ? ' warn' : started ? ' on' : '')}>{needs ? '확인 필요' : started ? '작성 중' : '작성 전'}</span>
        </div>
        <span className="fv-entry-meta">{steps ? `${shown.length}단계 · ` : ''}입력 항목 {m.fields.length}개</span>
        <button ref={entry} type="button" className="fv-btn pri" aria-haspopup="dialog" disabled={inline} onClick={() => setSheetOpen(true)}>{started ? '이어서 작성' : '작성하기'}</button>
      </div>
      {inline && <div className="fv fv-inline-sheet" aria-label="시트로 열렸을 때">{body}<div className="fv-inline-foot">{foot}</div></div>}
      {sheetOpen && !inline && <SheetFrame labelledBy={titleId} className="fv fv-sheet" onClose={close} foot={foot}>{body}</SheetFrame>}
    </>
  );
}

/** 여러 개 고르기의 안내 — 「2~3개 골라 주세요」 · 「2개 이상 골라 주세요」 · 「3개까지 고를 수 있어요」. 개수 제한이 없으면 없음 */
export function multiHint(f: Pick<FormFieldView, 'min' | 'max'>): string {
  const min = f.min ?? 0, max = f.max ?? 0;
  if (max) return min > 1 ? (min === max ? `${min}개 골라 주세요` : `${min}~${max}개 골라 주세요`) : `${max}개까지 고를 수 있어요`;
  return min > 1 ? `${min}개 이상 골라 주세요` : '';
}

/** 여러 개 고르기 — 보기마다 체크 상자 줄(줄 전체가 눌림 영역, Space 로 고르기). 최대에 닿으면 남은 줄은 흐리게. 값은 보기 순서로 쉼표로 잇는다 */
function MultiPick({ f, value, choices, waitParent, change }: { f: FormFieldView; value: string; choices: FormChoice[]; waitParent: string; change: (key: string, v: string) => void }): ReactNode {
  if (waitParent) return <p className="fv-wait">먼저 「{waitParent}」을 골라 주세요.</p>;
  const got = new Set(value.split(',').filter(Boolean));
  const full = !!f.max && choices.filter((c) => got.has(c.value)).length >= f.max;
  const hint = multiHint(f);
  const toggle = (c: FormChoice, on: boolean) => { if (on) got.add(c.value); else got.delete(c.value); change(f.key, choices.filter((x) => got.has(x.value)).map((x) => x.value).join(',')); };
  return (
    <div className="fv-multi" role="group" aria-label={hint ? `${f.label} — ${hint}` : f.label}>
      {hint && <p className="fv-multi-hint">{hint}</p>}
      <div className={'fv-multi-opts' + (f.columns ? ` cols-${f.columns}` : '')}>
        {choices.map((c) => {
          const on = got.has(c.value), off = full && !on;
          return (
            <label key={c.value} className={'fv-consent fv-multi-row' + (on ? ' on' : '') + (off ? ' off' : '') + (c.wide && (f.columns ?? 0) > 1 ? ' wide' : '')}>
              <input type="checkbox" checked={on} disabled={off} onChange={(e) => toggle(c, e.target.checked)} />
              <span>{c.label}</span>
            </label>
          );
        })}
      </div>
    </div>
  );
}

function FieldInput({ f, values, change, busy, vs, code, onCode, parentLabel, wait, tried, checked, send, remote, retry, address, searchAddress, list, idv }: {
  f: FormFieldView; values: Record<string, string>; change: (key: string, v: string) => void; busy: boolean; vs: FormVerifyView; code: string; onCode: (c: string) => void;
  parentLabel?: string; wait: number; tried?: string; checked?: string; send?: (input: FormInput) => unknown;
  /** API 항목의 모습 — null 이면 부를 수 없는 곳(설정 창 미리보기) */
  remote?: RemoteShow | null; retry?: () => void;
  address?: AddressView; searchAddress?: (field: string, query: string) => Promise<boolean>;
  list?: { view?: FormListView; index: number; show?: RemoteShow; preview: boolean; pick: (index: number) => void };
  idv?: { view?: FormIdvView; id: string };
}): ReactNode {
  const v = values[f.key] || '';
  if (f.type === 'list' && list) {
    if (list.show && list.show.kind !== 'ok') return <RemoteState s={list.show} retry={retry} />;
    const l = list.view;
    if (!l) return <p className="fv-wait">{LIST_TEXT.preview}</p>;
    if (l.state !== 'ok') {
      if (l.state === 'error') return <div className="fv-remote-err"><p className="fv-err" role="alert"><Alert />{l.text || LIST_TEXT.error}</p>{f.list?.remote && l.retry !== false && retry && <button type="button" className="fv-btn" onClick={retry}>다시 시도</button>}</div>;
      return <p className="fv-wait" role="status">{l.text || LIST_TEXT.empty}</p>;
    }
    return (
      <div className="fv-list-field" aria-label={f.label}>
        <ListView m={listMessage(list.index, f, l)} waiting busy={busy} onPick={list.pick} />
        {l.chosen != null && f.list?.tap === 'select' && <p className="fv-ok" role="status"><Check />「{l.names[l.chosen] || `${l.chosen + 1}번째 항목`}」을 골랐어요</p>}
      </div>
    );
  }
  if (f.type === 'idv' && idv) return <IdvInput f={f} view={idv.view} id={idv.id} busy={busy} send={send} values={values} />;
  const hint = f.hint || HINTS[f.type];
  if (PICK.includes(f.type)) {
    if (remote === null) return <p className="fv-wait">API 로 불러온 보기는 테스트 탭에서 보입니다.</p>;
    if (remote && remote.kind !== 'ok') return <RemoteState s={remote} retry={retry} />;
    const all = remote ? remote.choices : choicesOf(f);
    const choices = f.parent && !remote ? all.filter((c) => c.parent === (values[f.parent!] ?? '')) : all;
    if (f.parent && !remote && !values[f.parent]) return <p className="fv-wait">먼저 「{parentLabel || f.parent}」을 골라 주세요.</p>;
    if (f.type === 'radio') {
      const cols = f.columns || 0;
      return (
        <div className={'fv-opts' + (cols ? ` cols-${cols}` : '')} role="radiogroup" aria-label={f.label}>
          {choices.map((c) => <button key={c.value} type="button" role="radio" aria-checked={v === c.value} className={(v === c.value ? 'on' : '') + (c.wide && cols > 1 ? ' wide' : '')} onClick={() => change(f.key, c.value)}>{c.label}</button>)}
        </div>
      );
    }
    return <Select label={f.label} value={v} choices={choices} onPick={(x) => change(f.key, x)} />;
  }
  if (f.type === 'checkbox') return <MultiPick f={f} value={v} choices={f.parent ? choicesOf(f).filter((c) => c.parent === (values[f.parent!] ?? '')) : choicesOf(f)} waitParent={f.parent && !values[f.parent] ? parentLabel || f.parent : ''} change={change} />;
  if (f.type === 'consent') {
    return (
      <label className="fv-consent">
        <input type="checkbox" checked={v === '예'} onChange={(e) => change(f.key, e.target.checked ? '예' : '')} />
        <span>{f.label}{f.required && <i>필수</i>}</span>
      </label>
    );
  }
  if (f.type === 'address' && f.search) return <AddressSearch f={f} values={values} change={change} view={address} search={searchAddress} />;
  if (f.type === 'address') {
    return (
      <div className="fv-addr">
        <input value={v} maxLength={200} onChange={(e) => change(f.key, e.target.value)} placeholder={hint || '도로명 · 지번 주소'} aria-label={`${f.label} 기본주소`} autoComplete="street-address" />
        <div className="fv-inline">
          <input value={values[`${f.key}_detail`] || ''} maxLength={200} onChange={(e) => change(`${f.key}_detail`, e.target.value)} placeholder="상세주소(동 · 호수)" aria-label={`${f.label} 상세주소`} />
          <input className="zip" value={values[`${f.key}_zip`] || ''} maxLength={10} inputMode="numeric" onChange={(e) => change(`${f.key}_zip`, e.target.value.replace(/[^0-9-]/g, ''))} placeholder="우편번호" aria-label={`${f.label} 우편번호`} autoComplete="postal-code" />
        </div>
      </div>
    );
  }
  if (f.type === 'date' && f.remote) {
    if (remote === null) return <p className="fv-wait">API 로 불러온 날짜는 테스트 탭에서 보입니다.</p>;
    if (remote && remote.kind !== 'ok') return <RemoteState s={remote} retry={retry} />;
    return <ApiDateInput f={f} value={v} dates={apiDates(remote?.choices ?? [])} onChange={(x) => change(f.key, x)} />;
  }
  if (f.type === 'date') return <DateInput f={f} value={v} hint={hint} onChange={(x) => change(f.key, x)} />;
  if (f.type === 'phone_verify') {
    const wrongAgain = !!checked && code === tried && !vs.ok;
    return (
      <>
        <div className="fv-inline">
          <input inputMode="numeric" placeholder="01012345678" value={v} readOnly={vs.ok} maxLength={13} onChange={(e) => change(f.key, e.target.value.replace(/[^0-9-]/g, ''))} aria-label={f.label} autoComplete="tel" />
          {!vs.ok && <button type="button" className="fv-btn" disabled={busy || (vs.sent && wait > 0)} onClick={() => send?.({ type: 'send_code', field: f.key, phone: v })}>{vs.sent ? (wait > 0 ? `다시 받기 (${wait}초)` : '다시 받기') : '인증번호 받기'}</button>}
        </div>
        {/* 문자를 실제로 보내지 못하는 동안은 서버가 만든 인증번호를 그대로 보여 준다 — 보여 주지 않으면 인증을 마칠 길이 없다 */}
        {!vs.ok && vs.sent && vs.testCode && <p className="fv-code" role="note">시험 환경이라 문자를 보내지 않아요. 인증번호 <b>{vs.testCode}</b></p>}
        {vs.ok ? <p className="fv-ok"><Check />인증을 마쳤어요</p> : vs.sent && (
          <div className="fv-inline">
            <input inputMode="numeric" maxLength={6} placeholder="인증번호 6자리" value={code} onChange={(e) => onCode(e.target.value.replace(/\D/g, ''))} aria-label="인증번호" autoComplete="one-time-code" />
            {/* 방금 틀린 번호 그대로는 다시 누를 수 없다 — 남은 횟수를 지킨다 */}
            <button type="button" className="fv-btn" disabled={busy || code.length < 6 || wrongAgain} onClick={() => send?.({ type: 'check_code', field: f.key, code })}>확인</button>
          </div>
        )}
      </>
    );
  }
  const numeric = f.type === 'number' || f.type === 'bizno';
  return (
    <input value={v} inputMode={numeric ? 'numeric' : undefined} placeholder={hint} aria-label={f.label}
      maxLength={f.type === 'text' ? f.maxLength : f.type === 'number' ? f.digits?.max : undefined}
      onChange={(e) => change(f.key, f.type === 'number' ? e.target.value.replace(/\D/g, '') : e.target.value)} />
  );
}

/** API 항목의 기다림 · 불러오는 중 · 0건 · 오류 */
function RemoteState({ s, retry }: { s: Exclude<RemoteShow, { kind: 'ok' }>; retry?: () => void }): ReactNode {
  if (s.kind === 'loading') return <div className="fv-skel" aria-busy="true" aria-label="보기를 불러오는 중"><span /><span /><span /></div>;
  if (s.kind === 'error') {
    return (
      <div className="fv-remote-err">
        <p className="fv-err" role="alert"><Alert />{s.text}</p>
        {s.retry && retry && <button type="button" className="fv-btn" onClick={retry}>다시 시도</button>}
      </div>
    );
  }
  return <p className="fv-wait" role="status">{s.text}</p>;
}

/** 펼침 목록 — 브라우저 기본 목록 대신 폼 안에서 아래로 펼친다. 보기가 8개 이상이면 찾기 칸(손가락 기기는 저절로 포커스하지 않음). ↑ ↓ · Enter · Esc */
function Select({ label, value, choices, onPick }: { label: string; value: string; choices: FormChoice[]; onPick: (v: string) => void }): ReactNode {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [at, setAt] = useState(0);
  const wrap = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const listId = useId();
  const shown = choices.filter((c) => !query || c.label.includes(query));
  const current = choices.find((c) => c.value === value);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (!e.composedPath().includes(wrap.current!)) setOpen(false); };
    document.addEventListener('mousedown', close);
    if (choices.length >= 8 && !window.matchMedia('(pointer: coarse)').matches) search.current?.focus({ preventScroll: true });
    // 시트 · 카드의 스크롤 안에서 펼친 목록이 바닥(시트의 버튼 줄)에 가리지 않게 목록이 다 보이는 곳까지 스크롤한다
    box.current?.scrollIntoView?.({ block: 'nearest' });
    return () => document.removeEventListener('mousedown', close);
  }, [open, choices.length]);
  const pick = (c: FormChoice | undefined) => { if (c) onPick(c.value); setOpen(false); setQuery(''); };
  const keys = (e: KeyboardEvent) => {
    if (e.key === 'Escape') { if (open) { e.preventDefault(); e.stopPropagation(); setOpen(false); } return; }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (!open) { setOpen(true); setAt(Math.max(0, shown.findIndex((c) => c.value === value))); return; } setAt((i) => (e.key === 'ArrowDown' ? Math.min(shown.length - 1, i + 1) : Math.max(0, i - 1))); }
    if (e.key === 'Enter' && open) { e.preventDefault(); pick(shown[at]); }
  };
  return (
    <div className="fv-select" ref={wrap} onKeyDown={keys}>
      <button type="button" className={'fv-select-btn' + (current ? '' : ' empty')} aria-haspopup="listbox" aria-expanded={open} aria-controls={listId} aria-label={`${label}: ${current?.label ?? '골라 주세요'}`} onClick={() => { setOpen(!open); setAt(Math.max(0, choices.findIndex((c) => c.value === value))); }}>
        <span>{current?.label ?? '골라 주세요'}</span><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
      </button>
      {open && (
        <div className="fv-list" ref={box}>
          {choices.length >= 8 && <input ref={search} className="fv-search" value={query} onChange={(e) => { setQuery(e.target.value); setAt(0); }} placeholder="찾기" aria-label={`${label} 찾기`} />}
          <ul role="listbox" id={listId} aria-label={label}>
            {shown.map((c, i) => (
              <li key={c.value} role="option" aria-selected={c.value === value} className={(i === at ? 'at ' : '') + (c.value === value ? 'on' : '')} onMouseDown={(e) => { e.preventDefault(); pick(c); }}>
                {c.label}{c.value === value && <Check />}
              </li>
            ))}
            {!shown.length && <li className="none">맞는 보기가 없어요</li>}
          </ul>
        </div>
      )}
    </div>
  );
}

const WEEK = ['일', '월', '화', '수', '목', '금', '토'];
/** 날짜 — 말로 적거나(「내일」 · 「12월 3일」) 폼 안 달력에서 고른다. 달력은 늘 오늘이 있는 달로 열고, 「오늘부터」면 지난 날은 누를 수 없다 */
function DateInput({ f, value, hint, onChange }: { f: FormFieldView; value: string; hint?: string; onChange: (v: string) => void }): ReactNode {
  const [open, setOpen] = useState(false);
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const [month, setMonth] = useState(() => new Date(today.getFullYear(), today.getMonth(), 1));
  const wrap = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (!e.composedPath().includes(wrap.current!)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);
  const first = month.getDay(), days = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const cells: (Date | null)[] = [...Array(first).fill(null), ...Array.from({ length: days }, (_, i) => new Date(month.getFullYear(), month.getMonth(), i + 1))];
  const past = (d: Date) => f.range !== 'any' && d < today;
  const move = (by: number) => setMonth(new Date(month.getFullYear(), month.getMonth() + by, 1));
  const canBack = f.range === 'any' || month > new Date(today.getFullYear(), today.getMonth(), 1);
  return (
    <div className="fv-date" ref={wrap} onKeyDown={(e) => { if (e.key === 'Escape' && open) { e.preventDefault(); e.stopPropagation(); setOpen(false); } }}>
      <div className="fv-inline">
        <input value={value} onChange={(e) => onChange(e.target.value)} placeholder={hint} aria-label={f.label} />
        <button type="button" className="fv-btn" aria-expanded={open} onClick={() => { setOpen(!open); setMonth(new Date(today.getFullYear(), today.getMonth(), 1)); }}>달력</button>
      </div>
      {open && (
        <div className="fv-cal" role="dialog" aria-label={`${f.label} 달력`}>
          <div className="fv-cal-head">
            <button type="button" aria-label="이전 달" disabled={!canBack} onClick={() => move(-1)}>‹</button>
            <span>
              <select aria-label="연도" value={month.getFullYear()} onChange={(e) => setMonth(new Date(Number(e.target.value), month.getMonth(), 1))}>
                {Array.from({ length: f.range === 'any' ? 101 : 3 }, (_, i) => (f.range === 'any' ? today.getFullYear() - 99 + i : today.getFullYear() + i)).map((y) => <option key={y} value={y}>{y}년</option>)}
              </select>
              <select aria-label="월" value={month.getMonth()} onChange={(e) => setMonth(new Date(month.getFullYear(), Number(e.target.value), 1))}>
                {Array.from({ length: 12 }, (_, i) => <option key={i} value={i}>{i + 1}월</option>)}
              </select>
            </span>
            <button type="button" aria-label="다음 달" onClick={() => move(1)}>›</button>
          </div>
          <div className="fv-cal-grid" role="grid">
            {WEEK.map((w, i) => <span key={w} className={'wk' + (i === 0 ? ' sun' : i === 6 ? ' sat' : '')}>{w}</span>)}
            {cells.map((d, i) => (d ? (
              <button key={i} type="button" disabled={past(d)} aria-label={`${d.getMonth() + 1}월 ${d.getDate()}일`} aria-pressed={value === isoOf(d)}
                className={(d.getTime() === today.getTime() ? 'today ' : '') + (d.getDay() === 0 ? 'sun ' : d.getDay() === 6 ? 'sat ' : '') + (value === isoOf(d) ? 'on' : '')}
                onClick={() => { onChange(isoOf(d)); setOpen(false); }}>{d.getDate()}</button>
            ) : <span key={i} />))}
          </div>
        </div>
      )}
    </div>
  );
}

const DOW = ['일', '월', '화', '수', '목', '금', '토'];
/** 「2026-12-07」 → 「12/7(월)」 */
const dayLabel = (iso: string) => { const d = new Date(iso + 'T00:00:00'); return `${d.getMonth() + 1}/${d.getDate()}(${DOW[d.getDay()]})`; };

/** API 날짜 — 말로 적는 칸 없이 폼 안 달력만. 받은 날짜만 진하게 누를 수 있고, 달 이동은 받은 날짜가 있는 달까지 */
function ApiDateInput({ f, value, dates, onChange }: { f: FormFieldView; value: string; dates: string[]; onChange: (v: string) => void }): ReactNode {
  const today = isoOf(new Date());
  const bounds = dateBounds(dates, today, value);
  const [month, setMonth] = useState(() => bounds?.start ?? today.slice(0, 7));
  // 받은 목록이 바뀌어(상위 값이 바뀜) 지금 달이 범위 밖이면 처음 달로
  const shown = bounds && (month < bounds.min || month > bounds.max) ? bounds.start : month;
  if (!bounds) return <p className="fv-wait" role="status">{f.emptyText || '고를 수 있는 날짜가 없어요.'}</p>;
  const allowed = new Set(dates);
  const [y, mo] = shown.split('-').map(Number);
  const first = new Date(y, mo - 1, 1).getDay(), days = new Date(y, mo, 0).getDate();
  const cells: (string | null)[] = [...Array(first).fill(null), ...Array.from({ length: days }, (_, i) => `${shown}-${pad(i + 1)}`)];
  const move = (by: number) => { const d = new Date(y, mo - 1 + by, 1); setMonth(`${d.getFullYear()}-${pad(d.getMonth() + 1)}`); };
  return (
    <div className="fv-date api">
      <p className="fv-picked" aria-live="polite">{value && allowed.has(value) ? <>고른 날 <b>{dayLabel(value)}</b></> : '달력에서 날짜를 골라 주세요.'}</p>
      <div className="fv-cal is-inline" role="group" aria-label={`${f.label} 달력`}>
        <div className="fv-cal-head">
          <button type="button" aria-label="이전 달" disabled={shown <= bounds.min} onClick={() => move(-1)}>‹</button>
          <span className="fv-cal-month" aria-live="polite">{y}년 {mo}월</span>
          <button type="button" aria-label="다음 달" disabled={shown >= bounds.max} onClick={() => move(1)}>›</button>
        </div>
        <div className="fv-cal-grid" role="grid">
          {WEEK.map((w, i) => <span key={w} className={'wk' + (i === 0 ? ' sun' : i === 6 ? ' sat' : '')}>{w}</span>)}
          {cells.map((d, i) => {
            if (!d) return <span key={i} />;
            const ok = allowed.has(d), day = new Date(d + 'T00:00:00').getDay();
            return (
              <button key={d} type="button" disabled={!ok} aria-label={`${Number(d.slice(5, 7))}월 ${Number(d.slice(8))}일${ok ? '' : ' 고를 수 없음'}`} aria-pressed={value === d}
                className={(ok ? 'avail ' : '') + (d === today ? 'today ' : '') + (day === 0 ? 'sun ' : day === 6 ? 'sat ' : '') + (value === d ? 'on' : '')}
                onClick={() => onChange(d)}>{Number(d.slice(8))}</button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/** 본인인증 창 — 같은 폼을 다시 그려도(시트 닫기 · 탭 이동) 열어 둔 창을 잃지 않게 폼 · 항목마다 둔다 */
const idvWindows = new Map<string, { win: Window; url: string; signaled: boolean }>();

/**
 * 흉내 휴대폰 본인인증 — 누른 순간 빈 창을 먼저 열고(팝업 막힘 방지) idv_start 의 url 로 옮긴다.
 * 창이 같은 origin 에서 「끝났다」 신호를 보내면 idv_status, 신호 없이 닫히면 idv_status { closed }. 결과(가린 이름 · 번호)는 서버가 준다
 */
function IdvInput({ f, view, id, busy, send, values }: { f: FormFieldView; view?: FormIdvView; id: string; busy: boolean; send?: (input: FormInput) => unknown; values: Record<string, string> }): ReactNode {
  const [local, setLocal] = useState('');
  const state = view?.state ?? 'ready';
  const tx = idvTx(view?.url);
  // 서버가 창 주소를 주면 먼저 연 빈 창을 그리로 옮긴다
  useEffect(() => {
    const w = idvWindows.get(id), url = idvWindowUrl(view?.url);
    if (state !== 'open' || !w || !url || w.url === url || w.win.closed) return;
    w.url = url;
    w.win.location.replace(url);
  }, [id, state, view?.url]);
  // 서버가 거래를 열지 않았거나(거절 · 오류) 끝났으면 먼저 연 창을 치운다
  useEffect(() => {
    const w = idvWindows.get(id);
    if (!w || busy || state === 'open') return;
    if (!w.win.closed) w.win.close();
    idvWindows.delete(id);
  }, [id, busy, state]);
  // 창의 신호 · 닫힘을 본다 — 열려 있는 동안만
  useEffect(() => {
    if (state !== 'open' || !send) return;
    const w = idvWindows.get(id);
    if (!w) return;
    const onMessage = (e: MessageEvent) => {
      if (w.signaled || !isIdvSignal(e, window.location.origin, w.win, tx)) return;
      w.signaled = true;
      void send({ type: 'idv_status', field: f.key });
    };
    window.addEventListener('message', onMessage);
    const t = setInterval(() => {
      if (!w.win.closed || w.signaled) return;
      w.signaled = true;
      clearInterval(t);
      void send({ type: 'idv_status', field: f.key, closed: true });
    }, 600);
    return () => { window.removeEventListener('message', onMessage); clearInterval(t); };
  }, [id, state, tx, send, f.key]);
  const start = () => {
    setLocal('');
    if (!send) { setLocal(IDV_TEXT.preview); return; }
    const win = window.open('', 'botstudio-idv', 'popup,width=440,height=680');
    if (!win) { setLocal(IDV_TEXT.blocked); return; }
    idvWindows.get(id)?.win.close();
    idvWindows.set(id, { win, url: '', signaled: false });
    // 아직 내지 않은 값에 따라 보이는 본인인증도 시작되게 지금까지 적은 값을 함께 보낸다
    void send({ type: 'idv_start', field: f.key, values });
  };
  /** 열린 거래인데 창을 잃었다(새로 고침) — 같은 거래 창을 다시 연다 */
  const reopen = () => {
    const url = idvWindowUrl(view?.url);
    const win = url ? window.open(url, 'botstudio-idv', 'popup,width=440,height=680') : null;
    if (!win || !url) { setLocal(IDV_TEXT.blocked); return; }
    idvWindows.set(id, { win, url, signaled: false });
    setLocal('');
  };
  const lost = state === 'open' && !idvWindows.get(id);
  const text = local || (lost ? IDV_TEXT.lost : idvText(view));
  const retryable = state === 'cancel' || state === 'fail' || state === 'expired';
  return (
    <div className="fv-idv">
      <p className="fv-idv-band" role="note"><b>{IDV_TEXT.band}</b> 실제 본인인증이 아니에요. 가상 사람을 골라 확인해요.</p>
      {state === 'done' ? (
        <p className="fv-ok" role="status"><Check />본인인증을 마쳤어요{view?.shown && <span className="fv-idv-who">{view.shown.name} · {view.shown.phone}</span>}</p>
      ) : f.idv?.unavailable ? (
        <>
          <button type="button" className="fv-btn" disabled>{f.idv.button || '본인인증하기'}</button>
          <p className="fv-wait" role="status">{IDV_TEXT.unavailable}</p>
        </>
      ) : (
        <>
          <div className="fv-inline">
            {lost ? <button type="button" className="fv-btn" onClick={reopen}>창 다시 열기</button>
              : <button type="button" className={'fv-btn' + (state === 'ready' ? ' pri' : '')} disabled={busy || state === 'open'} onClick={start}>{retryable ? '다시 시도' : f.idv?.button || '본인인증하기'}</button>}
          </div>
          {text && <p className={retryable || local === IDV_TEXT.blocked ? 'fv-err' : 'fv-wait'} role={retryable ? 'alert' : 'status'}>{retryable ? <Alert /> : null}{text}</p>}
        </>
      )}
    </div>
  );
}
/**
 * 주소 찾기 — 기본주소 줄 + [주소 찾기], 고른 우편번호 칩, 상세주소. [주소 찾기]를 누르면 폼 안에 검색칸이 펼쳐지고,
 * 결과(20개까지)에서 고르면 기본주소 · 우편번호가 채워지고 상세주소 칸으로 포커스. 기본주소는 고객이 고칠 수 있다
 */
function AddressSearch({ f, values, change, view, search }: { f: FormFieldView; values: Record<string, string>; change: (key: string, v: string) => void; view?: AddressView; search?: (field: string, query: string) => Promise<boolean> }): ReactNode {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [state, setState] = useState<{ busy: boolean; text?: string; asked: boolean }>({ busy: false, asked: false });
  const detail = useRef<HTMLInputElement>(null);
  const box = useRef<HTMLInputElement>(null);
  const panelId = useId();
  const zip = values[`${f.key}_zip`] || '';
  useEffect(() => { if (open) box.current?.focus(); }, [open]);
  const find = () => {
    if (!search) { setState({ busy: false, asked: true, text: '주소 찾기는 테스트 탭에서 해 볼 수 있어요.' }); return; }
    const q = addressQuery(query);
    if (!q.ok) { setState({ busy: false, asked: true, text: q.text }); return; }
    setState({ busy: true, asked: true });
    search(f.key, q.query).then(
      () => setState({ busy: false, asked: true }),
      () => setState({ busy: false, asked: true, text: ADDRESS_TEXT.error }),
    );
  };
  const pick = (r: { road: string; zip: string }) => {
    change(f.key, r.road);
    change(`${f.key}_zip`, r.zip);
    setOpen(false);
    setTimeout(() => detail.current?.focus(), 0);
  };
  const rows = view?.state === 'ok' ? (view.rows ?? []).slice(0, 20) : [];
  const shownText = state.text ?? (state.asked && view && view.state !== 'ok' ? view.text || (view.state === 'empty' ? ADDRESS_TEXT.empty : ADDRESS_TEXT.error) : '');
  return (
    <div className="fv-addr">
      <div className="fv-inline">
        <input value={values[f.key] || ''} maxLength={200} onChange={(e) => change(f.key, e.target.value)} placeholder="주소 찾기로 채워 주세요" aria-label={`${f.label} 기본주소`} autoComplete="street-address" />
        <button type="button" className="fv-btn" aria-expanded={open} aria-controls={panelId} onClick={() => setOpen(!open)}>{open ? '닫기' : '주소 찾기'}</button>
      </div>
      {open && (
        <div className="fv-addr-find" id={panelId} role="search" aria-label={`${f.label} 찾기`}
          onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setOpen(false); } }}>
          <div className="fv-inline">
            <input ref={box} value={query} maxLength={ADDRESS_QUERY_MAX} enterKeyHint="search" placeholder="도로명 · 건물 이름 · 지번" aria-label="주소 검색어"
              onChange={(e) => { setQuery(e.target.value); setState((s) => ({ ...s, text: undefined })); }}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); find(); } }} />
            <button type="button" className="fv-btn" disabled={state.busy} onClick={find}>{state.busy ? '찾는 중…' : '찾기'}</button>
          </div>
          {state.busy ? <div className="fv-skel" aria-busy="true" aria-label="주소를 찾는 중"><span /><span /></div>
            : shownText ? (
              <div className="fv-remote-err">
                <p className={view?.state === 'error' || state.text === ADDRESS_TEXT.error ? 'fv-err' : 'fv-wait'} role="status">{view?.state === 'error' || state.text === ADDRESS_TEXT.error ? <Alert /> : null}{shownText}</p>
                {(view?.state === 'error' || state.text === ADDRESS_TEXT.error) && view?.retry !== false && <button type="button" className="fv-btn" onClick={find}>다시 시도</button>}
              </div>
            ) : state.asked && rows.length > 0 && (
              <ul className="fv-addr-rows" aria-label="찾은 주소">
                {rows.map((r, i) => (
                  <li key={i}><button type="button" onClick={() => pick(r)}>
                    <b>{r.road}</b>{r.sub && <span>{r.sub}</span>}{r.zip && <small>우편번호 {r.zip}</small>}
                  </button></li>
                ))}
              </ul>
            )}
        </div>
      )}
      {zip && <span className="fv-zip">우편번호 {zip}</span>}
      <input ref={detail} value={values[`${f.key}_detail`] || ''} maxLength={200} onChange={(e) => change(`${f.key}_detail`, e.target.value)} placeholder="상세주소(동 · 호수)" aria-label={`${f.label} 상세주소`} />
    </div>
  );
}


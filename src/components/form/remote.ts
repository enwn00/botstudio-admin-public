// 입력 폼의 「API 로 불러오는 보기」 판정 — botstudio-chat 과 botstudio-admin 에 같은 사본이 있다(check-shared-code.sh).
// 보기를 부르는 것은 실행 서비스다(form_options 입력). 화면은 언제 부를지 · 받은 결과가 지금 값에 맞는지만 판단한다.
import type { FormChoice, FormFieldView, FormMessage } from './FormView';

/** 실행 서비스가 폼 메시지에 실어 주는 조회 결과(ViewMessage form 의 remote[항목]) */
export interface RemoteView {
  state: 'wait' | 'ok' | 'empty' | 'error';
  choices?: FormChoice[];
  text?: string;
  /** 이 결과를 만든 이 폼 항목 값(remoteInputs 만) */
  for: Record<string, string>;
  /** false 면 [다시 시도]를 보이지 않는다(폼 하나의 조회 한도를 넘음) */
  retry?: boolean;
}

/** 화면에 그릴 모습 */
export type RemoteShow =
  | { kind: 'wait'; text: string }
  | { kind: 'loading' }
  | { kind: 'ok'; choices: FormChoice[] }
  | { kind: 'empty'; text: string }
  | { kind: 'error'; text: string; retry: boolean };

/** 보내지 못한 까닭이 요청 한도(429)일 때 failed 값 앞에 붙는 표시 */
export const BUSY = '429:';

export const REMOTE_TEXT = {
  empty: '고를 수 있는 항목이 없어요.',
  error: '목록을 불러오지 못했어요. 다시 시도해 주세요.',
  busy: '잠시 요청이 많아 목록을 못 불러왔어요. 조금 뒤에 다시 시도해 주세요.',
};

/** 조회에 넘길 이 폼 항목 값 — remoteInputs 만, 빈 값은 '' */
export function remoteValues(f: FormFieldView, values: Record<string, string>): Record<string, string> {
  return Object.fromEntries((f.remoteInputs ?? []).map((k) => [k, values[k] ?? '']));
}

/** 같은 입력값 묶음인지 견줄 열쇠 */
export function remoteSig(f: FormFieldView, values: Record<string, string>): string {
  return f.key + '|' + JSON.stringify(Object.entries(remoteValues(f, values)).sort(([a], [b]) => (a < b ? -1 : 1)));
}

/** 조회에 쓰는 이 폼 항목 중 아직 빈 것 — 상위 항목이 비었으면 그것을 먼저 */
export function missingInput(f: FormFieldView, values: Record<string, string>): string | undefined {
  const empty = (f.remoteInputs ?? []).filter((k) => !(values[k] ?? '').trim());
  if (!empty.length) return undefined;
  return f.parent && empty.includes(f.parent) ? f.parent : empty[0];
}

/** 받은 결과가 지금 값으로 만든 것인가 */
export function isFresh(f: FormFieldView, r: RemoteView | undefined, values: Record<string, string>): r is RemoteView {
  if (!r) return false;
  return (f.remoteInputs ?? []).every((k) => (r.for?.[k] ?? '') === (values[k] ?? ''));
}

/** 「을/를」 — 마지막 글자의 받침으로 고른다(숫자는 읽는 소리: 0·1·3·6·7·8 은 받침 있음). 두 사본이 같은 파일이라 조사 도우미를 가져오지 않고 여기 둔다 */
export function eulReul(word: string): string {
  const ch = word.replace(/[」』)\]\s]+$/, '').slice(-1);
  if (/[0-9]/.test(ch)) return '013678'.includes(ch) ? '을' : '를';
  const code = ch.charCodeAt(0);
  return code >= 0xac00 && code <= 0xd7a3 && (code - 0xac00) % 28 !== 0 ? '을' : '를';
}

/**
 * API 항목을 어떻게 그릴지 — 쓰는 항목이 비었으면 「먼저 …」, 받은 결과가 없거나 낡았으면 불러오는 중(보낸 것이 실패했으면 오류),
 * 받은 결과가 지금 값의 것이면 그 상태대로
 */
export function remoteShow(f: FormFieldView, m: Pick<FormMessage, 'remote' | 'fields'>, values: Record<string, string>, failed?: string): RemoteShow {
  const miss = missingInput(f, values);
  if (miss) {
    const label = m.fields.find((x) => x.key === miss)?.label || miss;
    return { kind: 'wait', text: miss === f.parent ? `먼저 「${label}」${eulReul(label)} 골라 주세요.` : `먼저 「${label}」${eulReul(label)} 입력해 주세요.` };
  }
  const r = m.remote?.[f.key];
  // 입력값이 없는 API 의 「기다림」은 아직 부르지 않은 것 — for {} 가 지금 값과 늘 같아 보여도 불러야 한다
  const unloaded = r?.state === 'wait' && !(f.remoteInputs ?? []).length;
  if (!isFresh(f, r, values) || unloaded) {
    const sig = remoteSig(f, values);
    if (failed === sig) return { kind: 'error', text: REMOTE_TEXT.error, retry: true };
    // 요청 한도(429)로 못 보낸 것은 「잠시 뒤」 문구 — 서버 오류와 가른다
    if (failed === BUSY + sig) return { kind: 'error', text: REMOTE_TEXT.busy, retry: true };
    return { kind: 'loading' };
  }
  if (r.state === 'ok') return { kind: 'ok', choices: r.choices ?? [] };
  if (r.state === 'empty') return { kind: 'empty', text: r.text || f.emptyText || REMOTE_TEXT.empty };
  if (r.state === 'wait') return { kind: 'wait', text: r.text || REMOTE_TEXT.error };
  return { kind: 'error', text: r.text || REMOTE_TEXT.error, retry: r.retry !== false };
}

/** 지금 고른 값이 새로 받은 목록에 없어 지워야 하는 API 항목 */
export function staleRemoteValues(fields: FormFieldView[], m: Pick<FormMessage, 'remote' | 'fields'>, values: Record<string, string>): string[] {
  return fields.filter((f) => {
    if (!f.remote || !values[f.key]) return false;
    const r = m.remote?.[f.key];
    if (!isFresh(f, r, values) || missingInput(f, values)) return false;
    if (r.state === 'empty') return true;
    return r.state === 'ok' && !(r.choices ?? []).some((c) => c.value === values[f.key]);
  }).map((f) => f.key);
}

/** key 를 상위로 둔 항목들(하위의 하위까지) */
export function descendantsOf(fields: FormFieldView[], key: string): string[] {
  const out: string[] = [];
  const walk = (k: string) => fields.filter((f) => f.parent === k && !out.includes(f.key)).forEach((f) => { out.push(f.key); walk(f.key); });
  walk(key);
  return out;
}

/**
 * 같은 대화에 입력을 한 번에 하나씩 보내는 줄 — 같은 대화에 동시에 온 늦은 입력은 실행 서비스가 409 로 거절한다(API-04).
 * 보기 조회 · 낸 값 · 나가기가 모두 이 줄을 지난다. 앞의 일이 실패해도 다음 일은 보낸다
 */
export function createQueue() {
  let chain: Promise<unknown> = Promise.resolve();
  return {
    run<T>(job: () => Promise<T>): Promise<T> {
      const p = chain.then(job, job);
      chain = p.catch(() => undefined);
      return p;
    },
  };
}

/* ── API 날짜(명세 D) — 받은 날짜(YYYY-MM-DD)만 고를 수 있는 달력 ── */

/** 고를 수 있는 날짜 — 받은 보기 값 중 YYYY-MM-DD 모양만, 겹침 없이 차례대로 */
export function apiDates(choices: FormChoice[]): string[] {
  return [...new Set(choices.map((c) => c.value).filter((v) => /^\d{4}-\d{2}-\d{2}$/.test(v)))].sort();
}

/**
 * 달력을 처음 열 달과 오갈 수 있는 달(YYYY-MM).
 * 처음 달: 고른 값이 목록에 있으면 그 달, 아니면 오늘 이후 첫 날짜의 달, 그것도 없으면 첫 날짜의 달
 */
export function dateBounds(dates: string[], today: string, value = ''): { start: string; min: string; max: string } | null {
  if (!dates.length) return null;
  const month = (d: string) => d.slice(0, 7);
  const pick = dates.includes(value) ? value : dates.find((d) => d >= today) ?? dates[0];
  return { start: month(pick), min: month(dates[0]), max: month(dates[dates.length - 1]) };
}

/* ── 주소 찾기(명세 E) — 실행 서비스가 폼 메시지에 실어 주는 결과(address[항목]) ── */

export interface AddressView {
  state: 'wait' | 'ok' | 'empty' | 'error';
  rows?: { road: string; zip: string; sub: string }[];
  text?: string;
  /** false 면 [다시 시도]를 보이지 않는다(폼 하나의 조회 한도를 넘음) */
  retry?: false;
}

export const ADDRESS_TEXT = {
  short: '두 글자 이상 적어 주세요.',
  empty: '찾은 주소가 없어요. 도로명이나 건물 이름으로 다시 찾아 주세요.',
  error: '주소를 찾지 못했어요. 다시 시도해 주세요.',
};
/** 검색어 길이(서버 FORM_LIMITS.addressQuery 와 같다) */
export const ADDRESS_QUERY_MAX = 60;

/** 찾기 전에 화면에서 막을 검색어 — 앞뒤 공백을 덜고 2자 미만이면 문구, 아니면 보낼 검색어 */
export function addressQuery(raw: string): { ok: true; query: string } | { ok: false; text: string } {
  const query = raw.trim().slice(0, ADDRESS_QUERY_MAX);
  return query.length < 2 ? { ok: false, text: ADDRESS_TEXT.short } : { ok: true, query };
}


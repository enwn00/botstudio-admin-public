// 입력 폼의 목록 항목 · 흉내 본인인증 판정 — botstudio-chat 과 botstudio-admin 에 같은 사본이 있다(check-shared-code.sh).
// 줄을 고르고(form_pick) 본인인증을 시작 · 확인(idv_start · idv_status)하는 것은 실행 서비스다. 화면은 보낼 때와 그릴 모습만 정한다(계약 4-6).
import type { Rich } from '../rich/Rich';
import type { ListMessage } from '../rich/ListView';
import type { RemoteView } from './remote';
import type { FormFieldView, FormMessage } from './FormView';

/** 실행 서비스가 폼 메시지에 실어 주는 목록 항목의 그린 줄(ViewMessage form 의 lists[항목]) — 줄의 저장값은 오지 않는다 */
export interface FormListView {
  state: 'wait' | 'ok' | 'empty' | 'error';
  layout: 'vertical' | 'carousel' | 'grid'; cols: number; fold: number; scope: string; css: string;
  cards: Rich[][]; names: string[];
  chosen: number | null;
  text?: string;
  /** api: 이 결과를 만든 입력 값 */
  for?: Record<string, string>;
  /** api: 한도에 걸려 다시 시도할 수 없음 */
  retry?: false;
}
/** 실행 서비스가 폼 메시지에 실어 주는 본인인증 상태(ViewMessage form 의 idv[항목]) */
export interface FormIdvView {
  state: 'ready' | 'open' | 'cancel' | 'fail' | 'done' | 'expired';
  /** open 일 때만 — '/v1/idv/mock/{tx}?t={token}'(앞에 /runtime 을 붙여 연다) */
  url?: string;
  /** done 일 때만 — 가린 이름 · 번호 */
  shown?: { name: string; phone: string };
  text?: string;
}

export const LIST_TEXT = {
  empty: '고를 수 있는 항목이 없어요.',
  error: '목록을 불러오지 못했어요.',
  preview: '목록은 테스트 탭에서 보입니다.',
};
export const IDV_TEXT = {
  ready: '새 창이 열려요.',
  open: '본인인증 창에서 확인을 마쳐 주세요.',
  cancel: '창을 닫아 본인인증을 마치지 못했어요.',
  fail: '본인인증에 실패했어요. 다시 시도해 주세요.',
  expired: '시간이 지났어요. 다시 시도해 주세요.',
  unavailable: '지금은 본인인증을 쓸 수 없어요.',
  blocked: '새 창이 막혔어요. 브라우저에서 팝업을 허용한 뒤 다시 눌러 주세요.',
  lost: '본인인증 창을 찾지 못했어요. 창을 다시 열어 주세요.',
  preview: '본인인증은 테스트 탭에서 해 볼 수 있어요.',
  band: '시험용 본인확인',
};
/** 흉내 창 신호의 종류(실행 서비스 흉내 페이지가 보낸다) */
export const IDV_SIGNAL = 'botstudio-idv';

/** 목록 항목을 API 항목처럼 다룬다 — 「먼저 …을 입력해 주세요」 · 불러오기 · 낡음 판정을 선택지 API(remote.ts)와 같은 길로 */
export function asRemoteField(f: FormFieldView): FormFieldView {
  return f.type === 'list' && f.list?.remote ? { ...f, remote: true, remoteInputs: f.list.remoteInputs ?? [] } : f;
}
/** 목록 항목의 API 결과를 선택지 API 결과 모양으로 — remoteShow 가 그대로 판정한다 */
export function listRemotes(m: Pick<FormMessage, 'fields' | 'lists'>): Record<string, RemoteView> {
  const out: Record<string, RemoteView> = {};
  m.fields.forEach((f) => {
    const l = m.lists?.[f.key];
    if (f.type !== 'list' || !f.list?.remote || !l) return;
    out[f.key] = { state: l.state, text: l.text, for: l.for ?? {}, choices: [], ...(l.retry === false ? { retry: false } : {}) };
  });
  return out;
}

/** 그린 줄을 목록 메시지로 — 폼 안 목록도 목록 메시지 그리기(ListView)를 그대로 쓴다 */
export function listMessage(index: number, f: FormFieldView, l: FormListView): ListMessage {
  return { index, type: 'list', title: '', layout: l.layout, cols: l.cols, fold: l.fold, pick: 'next', scope: l.scope, css: l.css, cards: l.cards, names: l.names, chosen: l.chosen, done: false };
}

/** 고른 줄이 있는가 — 필수 · 「작성 중」 판정 */
export const listChosen = (m: Pick<FormMessage, 'lists'>, key: string): boolean => m.lists?.[key]?.chosen != null;
/** 본인인증을 마쳤는가 */
export const idvDone = (m: Pick<FormMessage, 'idv'>, key: string): boolean => m.idv?.[key]?.state === 'done';

/** 창 주소에서 거래 id — '/v1/idv/mock/{tx}?t=…' */
export function idvTx(url: string | undefined): string {
  const hit = /\/idv\/mock\/([A-Za-z0-9_-]+)/.exec(url ?? '');
  return hit ? hit[1] : '';
}
/** 창 주소 — 실행 서비스 경로를 chat 프록시(/runtime) 뒤로. 같은 origin 의 상대 경로만 받는다 */
export function idvWindowUrl(url: string | undefined): string | null {
  if (!url || !url.startsWith('/v1/idv/mock/') || url.includes('//')) return null;
  return '/runtime' + url;
}
/** 창에서 온 신호가 지금 거래의 것인가 — 같은 origin · 그 창 · 신호 종류 · 거래 id 가 모두 맞아야 한다 */
export function isIdvSignal(e: { origin: string; source: unknown; data: unknown }, origin: string, win: unknown, tx: string): boolean {
  if (!tx || e.origin !== origin || !win || e.source !== win) return false;
  const d = e.data as { type?: unknown; tx?: unknown } | null;
  return !!d && typeof d === 'object' && d.type === IDV_SIGNAL && d.tx === tx;
}
/** 상태마다 보일 문구 — 서버 문구가 있으면 그것 */
export function idvText(v: FormIdvView | undefined): string {
  const s = v?.state ?? 'ready';
  if (s === 'cancel' || s === 'fail' || s === 'expired') return v?.text || IDV_TEXT[s];
  // open 의 「창에서 확인을 마쳐 주세요」는 [확인] 위에 한 번만 보인다(FormView)
  return s === 'ready' ? IDV_TEXT.ready : '';
}

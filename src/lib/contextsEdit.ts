// 변수 화면의 「쓰지 않는 변수 지우기」 — 쓰는 곳 판정은 서버가 한다(GET contexts/usage). 지우기 전에 한 번 묻고, 서버가 막으면(409) 그 문장을 그대로 보인다.
import { api, type ContextUsage } from './api';
import { REV, S, curBot, emit, toast } from './store';

export const CX = {
  /** 봇마다 받은 쓰임(이름 → 쓰임). 아직 받지 않았으면 없음 */
  usage: {} as Record<string, Record<string, ContextUsage> | undefined>,
  loading: '' as string,
  /** 봇마다 쓰임을 받지 못한 까닭 */
  error: {} as Record<string, string>,
  /** 지울지 묻고 있는 변수 이름 */
  confirm: '',
  /** 지우는 중인 변수 이름 */
  busy: '',
  /** 지우지 못한 까닭(서버 문장 그대로) — 이름 → 문장 */
  failed: {} as Record<string, string>,
};

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** 화면이 그릴 때 부른다 — 처음이면 받으러 간다(그리기가 끝난 뒤) */
export function contextUsage(botId = S.botId): Record<string, ContextUsage> | undefined {
  if (!CX.usage[botId] && CX.loading !== botId && !CX.error[botId]) {
    CX.loading = botId;
    queueMicrotask(() => void loadContextUsage(botId));
  }
  return CX.usage[botId];
}

export async function loadContextUsage(botId = S.botId) {
  CX.loading = botId; delete CX.error[botId]; emit();
  try {
    const rows = await api.contextUsage(botId);
    CX.usage[botId] = Object.fromEntries(rows.map((r) => [r.name, { name: r.name, used: r.used === true, where: Array.isArray(r.where) ? r.where : [] }]));
  } catch (e) {
    CX.error[botId] = message(e);
  } finally {
    if (CX.loading === botId) CX.loading = '';
    emit();
  }
}

export function askDeleteContext(name: string) { CX.confirm = name; delete CX.failed[name]; emit(); }
export function cancelDeleteContext() { CX.confirm = ''; emit(); }

/** 지우기 — 서버가 준 목록으로 바꾸고 쓰임을 다시 받는다. 409 · 404 는 서버 문장을 그 줄에 남긴다 */
export async function deleteContext(name: string) {
  const bot = curBot();
  CX.busy = name; CX.confirm = ''; emit();
  try {
    const res = await api.deleteContext(bot.id, name);
    bot.contexts = res.contexts;
    // 지우면 변수 목록의 판이 바뀐다 — 다음 저장이 낡은 판으로 막히지 않게 받아 둔다
    if (res.contextsRev !== undefined) REV.contexts[bot.id] = res.contextsRev;
    toast(`「${name}」 변수를 지웠습니다`);
    await loadContextUsage(bot.id);
  } catch (e) {
    CX.failed[name] = message(e);
    void loadContextUsage(bot.id);
  } finally {
    CX.busy = '';
    emit();
  }
}

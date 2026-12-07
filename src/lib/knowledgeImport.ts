// 지식 문서 넣기 — 웹 주소의 본문을 가져와 초안으로 만들고, 나중에 [다시 가져오기]로 바뀐 내용을 받는다.
// PDF 는 기존 [파일 올리기]로 올린다(설계 서비스가 대화 실행 서비스에 보내 쪽마다 「## N쪽」 아래 글로 바꾼다).
// 페이지를 받는 일은 대화 실행 서비스가 한다 — 내부 · 사설 주소는 막힌다.
import { api } from './api';
import { KNOW, openDoc, type KnowledgeDoc } from './knowledge';
import { S, emit, toast } from './store';

/** 설계 서비스 · 대화 실행 서비스와 같은 상한 */
export const IMPORT_LIMITS = { pdfMB: 10, pdfPages: 200, bodyChars: 100_000, urlChars: 2000, textKB: 200 } as const;

export const KIMP = { url: '', open: false };

/** 주소 칸 검사 — 맞으면 빈 글, 아니면 고칠 말 */
export function urlProblem(raw: string): string {
  const url = raw.trim();
  if (!url) return '가져올 웹 주소를 넣어 주세요.';
  if (url.length > IMPORT_LIMITS.urlChars) return `주소는 ${IMPORT_LIMITS.urlChars}자까지입니다.`;
  if (!/^https?:\/\//i.test(url)) return 'http:// 또는 https:// 로 시작하는 주소를 넣어 주세요.';
  try { new URL(url); } catch { return '주소의 모양이 맞지 않습니다.'; }
  return '';
}

/** 출처 한 줄 — 목록 · 고치기 카드에 보인다 */
export function sourceLabel(doc: Pick<KnowledgeDoc, 'source'>): { chip: string; text: string } | null {
  const s = doc.source;
  if (!s) return null;
  if (s.kind === 'url') return { chip: '웹', text: `${s.url ?? ''}${s.at ? ` · ${s.at} 가져옴` : ''}` };
  return { chip: 'PDF', text: `${s.name ?? ''}${s.at ? ` · ${s.at} 올림` : ''}` };
}

/** 본문이 상한에 닿았으면 잘린 것이다 */
export const truncatedNote = (body: string) => (body.length >= IMPORT_LIMITS.bodyChars ? ` 본문이 길어 앞 ${IMPORT_LIMITS.bodyChars.toLocaleString()}자만 넣었습니다.` : '');

async function busy(work: () => Promise<void>, failText: string) {
  if (KNOW.busy) return;
  KNOW.busy = true; emit();
  try { await work(); } catch (e) {
    // 서버 문장이 이미 「…가져오지 못했습니다: 까닭」이면 앞말을 겹쳐 붙이지 않는다
    const msg = e instanceof Error ? e.message : String(e);
    toast(msg.includes(failText) ? msg : `${failText}: ${msg}`);
  }
  KNOW.busy = false; emit();
}

const put = (botId: string, doc: KnowledgeDoc) => {
  const list = KNOW.docs[botId] ?? [];
  KNOW.docs[botId] = list.some((d) => d.id === doc.id) ? list.map((d) => (d.id === doc.id ? doc : d)) : [...list, doc];
};

/** 웹 주소 → 새 초안 문서 */
export const importUrl = () => busy(async () => {
  const problem = urlProblem(KIMP.url);
  if (problem) { toast(problem); return; }
  const botId = S.botId;
  const doc = await api.importKnowledgeUrl(botId, KIMP.url.trim());
  put(botId, doc);
  KIMP.url = ''; KIMP.open = false;
  openDoc(doc.id);
  toast(`「${doc.title}」 페이지를 초안으로 가져왔습니다(조각 ${doc.chunks}개). 내용을 확인하고 [공개]하세요.${truncatedNote(doc.body)}`);
}, '가져오지 못했습니다');

/** [다시 가져오기] — 초안 본문만 지금 페이지 내용으로 바뀐다(공개본 · 제목은 그대로) */
export const refetchDoc = (id: string) => busy(async () => {
  const botId = S.botId;
  const before = (KNOW.docs[botId] ?? []).find((d) => d.id === id);
  const doc = await api.refetchKnowledge(botId, id);
  put(botId, doc);
  if (KNOW.open === id) openDoc(id);
  toast(before && before.body === doc.body
    ? '페이지 내용이 그대로입니다.'
    : `페이지 내용을 초안에 다시 넣었습니다(조각 ${doc.chunks}개). 고객에게 내보내려면 [공개]하세요.${truncatedNote(doc.body)}`);
}, '다시 가져오지 못했습니다');

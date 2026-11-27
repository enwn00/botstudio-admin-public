// 지식(문서) — 봇이 시나리오 밖의 질문에 근거로 쓰는 마크다운 문서. 설계 서비스에 저장하고, 공개본만 릴리스에 실린다.
// 찾기 · 답 만들기는 대화 실행 서비스가 한다(낱말 · 뜻 하이브리드 검색 → 언어 모델이 근거 조각만으로 답하고 인용을 붙임).
import { api } from './api';
import { S, emit, toast } from './store';

/** 설계 서비스의 KnowledgeDocResource 모양 */
export interface KnowledgeDoc {
  id: string;
  title: string;
  body: string;
  /** 초안을 나눈 조각 수 */
  chunks: number;
  /** 초안이 공개본과 다른가 */
  dirty: boolean;
  live: { ver: number; title: string; at: string; chunks: number } | null;
  updated: string;
}
export interface KnowledgeChunk { id: string; doc: string; heading: string; text: string; hash: string }

/** 검색 시험의 결과 — botstudio-runtime 의 KnowledgeService.probe */
export interface ProbeResult {
  minScore: number;
  hits: { id: string; title: string; heading: string; text: string; cosine: number; bm25: number; rrf: number }[];
  reply: { answer: string; label: string; source: string; sources: string[]; score: number } | null;
  notes: string[];
  service: { embedding: string; answer: string; fake: boolean; minScore: number };
}

export const KNOW = {
  /** 봇마다 받은 문서 목록(아직 받지 않았으면 없음) */
  docs: {} as Record<string, KnowledgeDoc[] | undefined>,
  loading: '' as string,
  error: '',
  /** 고치는 중인 문서(id), 새 문서면 '+' */
  open: '' as string,
  draft: { title: '', body: '' },
  chunks: null as KnowledgeChunk[] | null,
  busy: false,
  probe: null as ProbeResult | null,
  probing: false,
  probeError: '',
};

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** 지금 봇의 문서 목록. 처음 보면 받아 온다(그동안 undefined) */
export function knowledgeDocs(botId = S.botId): KnowledgeDoc[] | undefined {
  if (!KNOW.docs[botId] && KNOW.loading !== botId) void loadKnowledge(botId);
  return KNOW.docs[botId];
}

export async function loadKnowledge(botId = S.botId) {
  KNOW.loading = botId; KNOW.error = '';
  try { KNOW.docs[botId] = await api.knowledge(botId); } catch (e) { KNOW.error = message(e); KNOW.docs[botId] = KNOW.docs[botId] ?? []; }
  KNOW.loading = '';
  emit();
}

const replaceDoc = (botId: string, doc: KnowledgeDoc) => {
  const list = KNOW.docs[botId] ?? [];
  const i = list.findIndex((d) => d.id === doc.id);
  KNOW.docs[botId] = i < 0 ? [...list, doc] : list.map((d) => (d.id === doc.id ? doc : d));
};

export function openDoc(id: string) {
  const doc = (KNOW.docs[S.botId] ?? []).find((d) => d.id === id);
  KNOW.open = id; KNOW.chunks = null;
  KNOW.draft = doc ? { title: doc.title, body: doc.body } : { title: '', body: '## 제목\n내용을 적어 주세요.' };
  emit();
  if (doc) void loadChunks(id);
}
export const closeDoc = () => { KNOW.open = ''; KNOW.chunks = null; emit(); };
export const draftChanged = () => {
  const doc = (KNOW.docs[S.botId] ?? []).find((d) => d.id === KNOW.open);
  return !doc || doc.title !== KNOW.draft.title || doc.body !== KNOW.draft.body;
};

async function loadChunks(id: string) {
  try { KNOW.chunks = await api.knowledgeChunks(S.botId, id); } catch { KNOW.chunks = null; }
  emit();
}

async function run(work: () => Promise<void>, failText: string) {
  if (KNOW.busy) return;
  KNOW.busy = true; emit();
  try { await work(); } catch (e) { toast(`${failText}: ${message(e)}`); }
  KNOW.busy = false; emit();
}

/** [저장] — 초안만 바뀐다(고객에게 나가는 공개본은 그대로) */
export const saveDoc = () => run(async () => {
  const botId = S.botId;
  const doc = KNOW.open === '+'
    ? await api.createKnowledge(botId, KNOW.draft)
    : await api.saveKnowledge(botId, KNOW.open, KNOW.draft);
  replaceDoc(botId, doc);
  KNOW.open = doc.id;
  await loadChunks(doc.id);
  toast('초안을 저장했습니다 — 고객에게 내보내려면 [공개]하세요');
}, '저장하지 못했습니다');

/** [공개] — 저장하지 않은 고침이 있으면 먼저 저장한다. 공개하면 릴리스가 새로 생긴다 */
export const publishDoc = () => run(async () => {
  const botId = S.botId;
  let id = KNOW.open;
  if (id === '+' || draftChanged()) {
    const saved = id === '+' ? await api.createKnowledge(botId, KNOW.draft) : await api.saveKnowledge(botId, id, KNOW.draft);
    replaceDoc(botId, saved); id = saved.id; KNOW.open = id;
  }
  replaceDoc(botId, await api.publishKnowledge(botId, id));
  await loadChunks(id);
  toast('공개했습니다 — 조각이 릴리스에 실려 대화 실행 서비스로 갑니다');
}, '공개하지 못했습니다');

export const deleteDoc = () => run(async () => {
  const botId = S.botId, id = KNOW.open;
  if (id !== '+') await api.deleteKnowledge(botId, id);
  KNOW.docs[botId] = (KNOW.docs[botId] ?? []).filter((d) => d.id !== id);
  KNOW.open = ''; KNOW.chunks = null;
  toast('문서를 지웠습니다');
}, '지우지 못했습니다');

export const uploadDoc = (file: File) => run(async () => {
  const doc = await api.uploadKnowledge(S.botId, file);
  replaceDoc(S.botId, doc);
  openDoc(doc.id);
  toast(`「${doc.title}」을 초안으로 올렸습니다(조각 ${doc.chunks}개)`);
}, '올리지 못했습니다');

/** 검색 시험 — 초안 문서까지 넣어 찾는다 */
export async function probe(query: string) {
  if (!query.trim() || KNOW.probing) return;
  KNOW.probing = true; KNOW.probeError = ''; emit();
  try { KNOW.probe = await api.probeKnowledge(S.botId, { query }); } catch (e) { KNOW.probe = null; KNOW.probeError = message(e); }
  KNOW.probing = false; emit();
}

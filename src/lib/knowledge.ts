// 지식(문서) — 봇이 시나리오 밖의 질문에 근거로 쓰는 마크다운 문서. 설계 서비스에 저장하고, 공개본만 릴리스에 실린다.
// 찾기 · 답 만들기는 대화 실행 서비스가 한다(낱말 · 뜻 하이브리드 검색 → 언어 모델이 근거 조각만으로 답하고 인용을 붙임).
import { api } from './api';
import { S, emit, toast } from './store';

/** 설계 서비스의 KnowledgeDocResource 모양 */
export interface KnowledgeDoc {
  id: string;
  title: string;
  body: string;
  /** 서버가 준 판 — 저장할 때 baseRev 로 돌려보낸다 */
  rev?: string;
  /** 초안을 나눈 조각 수 */
  chunks: number;
  /** 초안이 공개본과 다른가 */
  dirty: boolean;
  live: { ver: number; title: string; at: string; chunks: number } | null;
  /** PDF · 웹 주소에서 가져온 문서의 출처(직접 쓴 문서는 없음) */
  source?: { kind: 'url' | 'pdf'; url: string | null; name: string | null; at: string } | null;
  updated: string;
}
export interface KnowledgeChunk { id: string; doc: string; heading: string; text: string; hash: string }

/** 검색 시험의 결과 — botstudio-runtime 의 KnowledgeService.probe */
export interface ProbeResult {
  /** 유사도 기준(임베딩이 있을 때) */
  minScore: number;
  /** 낱말 근거 기준(임베딩 없이 낱말로만 찾을 때) */
  minCoverage?: number;
  /** coverage 는 질문의 내용 낱말 가운데 조각에 있는 몫(0~1), specific 은 맞은 낱말 중에 드문 낱말이 있는지 */
  hits: { id: string; title: string; heading: string; text: string; cosine: number; bm25: number; rrf: number; coverage?: number; specific?: boolean }[];
  reply: { answer: string; label: string; source: string; sources: string[]; score: number } | null;
  notes: string[];
  /** embedding 이 'keyword' 면 임베딩 없이 낱말로만 찾는다. answer 가 'extractive' 면 모델 없이 조각을 그대로 옮긴다 */
  service: { embedding: string; answer: string; fake: boolean; minScore: number; minCoverage?: number };
}

/** 검색 시험 결과를 화면에 어떻게 보일지 — 임베딩을 쓰는지, 모델이 답하는지에 따라 설명과 기준이 달라진다 */
export function probeMode(p: ProbeResult) {
  const byWords = p.service.embedding === 'keyword';
  const noModel = p.service.answer === 'extractive' || p.service.answer === 'fake-extractive';
  const percent = (n: number | undefined) => `${Math.round((n ?? 0) * 100)}%`;
  return {
    byWords,
    noModel,
    /** 모드 안내(바깥 모델로 다 돌면 없음) */
    notice: byWords
      ? `키 없는 모드입니다 — 임베딩 없이 낱말로 찾고${noModel ? ', 찾은 조각을 그대로 옮깁니다' : ''}. 뜻은 같고 낱말이 다른 질문(「차 가져가도 되나요」 → 주차)은 찾지 못합니다.`
      : noModel ? `언어 모델 없이 돌고 있습니다(임베딩 ${p.service.embedding}) — 찾은 조각을 그대로 옮기고, 낱말 근거가 없으면 유사도가 훨씬 높을 때만 답합니다.` : '',
    /** 답 옆에 붙이는 근거 점수 */
    score: (n: number) => (byWords ? `낱말 겹침 ${percent(n)}` : `유사도 ${n}`),
    /** 표 아래의 기준 설명 */
    criterion: byWords
      ? `근거 기준(낱말 겹침) ${percent(p.minCoverage ?? p.service.minCoverage)} 이상이고 드문 낱말이 하나는 맞아야 함`
      : `근거 기준(뜻) ${p.minScore}`,
    percent,
  };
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

/** 새 문서를 열면 처음 들어 있는 본문 */
const NEW_BODY = '## 제목\n내용을 적어 주세요.';

export function openDoc(id: string) {
  const doc = (KNOW.docs[S.botId] ?? []).find((d) => d.id === id);
  KNOW.open = id; KNOW.chunks = null;
  KNOW.draft = doc ? { title: doc.title, body: doc.body } : { title: '', body: NEW_BODY };
  emit();
  if (doc) void loadChunks(id);
}
export const closeDoc = () => { KNOW.open = ''; KNOW.chunks = null; emit(); };
export const draftChanged = () => {
  const doc = (KNOW.docs[S.botId] ?? []).find((d) => d.id === KNOW.open);
  return !doc || doc.title !== KNOW.draft.title || doc.body !== KNOW.draft.body;
};
/**
 * 닫거나 다른 문서를 열면 사라질, 저장하지 않은 내용이 있는가.
 * 새 문서는 처음 들어 있는 본문에서 아무것도 고치지 않았으면 없는 것으로 본다.
 */
export const hasUnsavedDraft = () => {
  if (!KNOW.open) return false;
  if (KNOW.open === '+') return KNOW.draft.title.trim() !== '' || KNOW.draft.body !== NEW_BODY;
  return draftChanged();
};
/** 지금 열어 둔 문서(저장된 것). 새 문서이거나 열어 둔 것이 없으면 없다 */
export const openedDoc = (): KnowledgeDoc | undefined => (KNOW.docs[S.botId] ?? []).find((d) => d.id === KNOW.open);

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
export const saveDoc = (force = false) => run(async () => {
  const botId = S.botId;
  // 불러온 판을 함께 보내, 그 사이 다른 탭 · 다른 사람이 저장했으면 서버가 409 로 막는다 — 그때는 덮어쓸지 묻는다
  const mine = KNOW.open !== '+' ? (KNOW.docs[botId] ?? []).find((d) => d.id === KNOW.open) : undefined;
  let doc: KnowledgeDoc;
  try {
    doc = KNOW.open === '+'
      ? await api.createKnowledge(botId, KNOW.draft)
      : await api.saveKnowledge(botId, KNOW.open, { ...KNOW.draft, ...(force || !mine?.rev ? {} : { baseRev: mine.rev }) });
  } catch (e) {
    if ((e as { status?: number }).status === 409 && mine) { S.modal = { kind: 'conflict', what: '지식 문서', name: mine.title, then: () => void saveDoc(true) }; emit(); return; }
    throw e;
  }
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

// 목록 설정 창의 상태 — 노드 설정을 복사해 고치고(draft), [편집 완료]면 노드에 넣고 [변경 취소]면 버린다. 최종 저장은 편집기의 [저장].
// 고칠 때마다 대화 실행 서비스의 노드 미리보기(/preview/node)로 고객 화면을 다시 그린다. 시험 값(보기 항목 · 붙여 넣은 JSON · 도구 시험 호출)은 저장하지 않는다.
import { mutate } from './actions';
import { api } from './api';
import { listColumnsOf, partById } from './catalog';
import { LEGACY_CSS, defaultTemplate, listSpec, type ListField, type ListLayout } from './list';
import { draftFlows, type ViewMessage } from './preview';
import { curBot, curFlow, emit } from './store';
import type { Cfg, GNode } from './types';
import { clone } from './util';

export type SampleMode = 'auto' | 'json' | 'tool';

export const LM = {
  open: false,
  nodeId: '',
  title: '',
  draft: {} as Cfg,
  /** 옛 설정을 같은 모양 · 동작의 새 설정으로 옮겨 열었다 */
  migrated: false,
  sample: { mode: 'auto' as SampleMode, json: '', tool: '', inputs: {} as Record<string, string>, rows: null as unknown[] | null, msg: '' },
  preview: { busy: false, error: '', messages: [] as ViewMessage[], port: null as string | null, trace: [] as { kind: string; text: string }[] },
};

const nodeOf = (): GNode | undefined => curFlow()?.graph.nodes.find((n) => n.id === LM.nodeId);

/** 지금 칸 — 직접 입력이면 필드 틀, 목록 변수면 정한 칸(없으면 도구 정의의 칸) */
export const fieldsOf = (c: Cfg): ListField[] => listSpec(c, listColumnsOf).fields;

/** 설정 창을 연다. 옛 설정(틀 없음)은 같은 모양 · 동작의 새 설정으로 옮겨 연다 — 누른 값 변수를 새로 만들지 않고(접두어 없음), 고른 번호(saveTo)도 그대로 */
export function openListEdit(n: GNode) {
  let draft = clone(n.cfg) as Cfg;
  let migrated = false;
  if (typeof draft.html !== 'string') {
    const spec = listSpec(draft, listColumnsOf);
    draft = {
      from: 'var', source: spec.source, title: spec.title, fields: spec.fields, layout: 'vertical', cols: 2, max: 0, html: spec.html, css: LEGACY_CSS,
      emptyText: '', failText: '', failExit: false, pick: 'next', saveTo: spec.saveTo, as: '', map: [], echo: true, echoField: spec.echoField,
      ...(Array.isArray(n.cfg.columns) ? { columns: n.cfg.columns } : {}),
    };
    migrated = true;
  } else if (!String(draft.html).trim() && draft.from !== 'manual' && draft.source) {
    fillFromSource(draft);
  }
  Object.assign(LM, { open: true, nodeId: n.id, title: n.title, draft, migrated });
  LM.sample = { mode: 'auto', json: '', tool: toolOfSource(draft.source), inputs: {}, rows: null, msg: '' };
  LM.preview = { busy: false, error: '', messages: [], port: null, trace: [] };
  emit();
  schedulePreview(0);
}

/** [편집 완료] — 노드 설정을 바꾼다(되돌리기 한 단계). [저장]을 눌러야 서버에 남는다 */
export function commitListEdit() {
  const n = nodeOf();
  if (n) mutate(() => { n.cfg = clone(LM.draft); });
  LM.open = false;
  emit();
}
export function cancelListEdit() { LM.open = false; emit(); }

/** 설정을 고친다 — 고칠 때마다 미리보기를 다시 그린다 */
export function setDraft(fn: (c: Cfg) => void) {
  fn(LM.draft);
  emit();
  schedulePreview();
}

/** 원본(목록 변수)을 바꾸면 칸을 그 도구의 칸으로 다시 채우고, 틀이 기본 틀이거나 비었으면 새 칸의 기본 틀로 */
export function fillFromSource(c: Cfg) {
  const before = fieldsOf(c);
  const wasDefault = !String(c.html ?? '').trim() || isDefault(c, before);
  c.fields = listColumnsOf(c.source).map(([key, label]) => ({ key: fieldKey(key), label, type: guessType(key), from: key }));
  if (wasDefault) applyDefault(c);
}

/** 원본 칸 이름으로 짐작한 유형(고칠 수 있다) */
const guessType = (key: string): ListField['type'] => (/image|img|thumb|photo|picture/i.test(key) ? 'image' : /url|link|href/i.test(key) ? 'link' : /price_value|amount|count|qty/i.test(key) ? 'number' : 'text');
export const fieldKey = (raw: string) => {
  let key = String(raw).toLowerCase().replace(/[^a-z0-9_]+/g, '_').replace(/^_+|_+$/g, '');
  if (!/^[a-z]/.test(key)) key = 'f_' + key;
  return key.slice(0, 30);
};

/** 틀 · CSS 가 지금 표시 방식의 기본 틀 그대로인가 */
export function isDefault(c: Cfg, fields = fieldsOf(c), layout: ListLayout = c.layout || 'vertical'): boolean {
  const d = defaultTemplate(layout, fields);
  return String(c.html ?? '') === d.html && String(c.css ?? '') === d.css;
}
/** 지금 표시 방식의 기본 틀로 두 칸을 바꾼다 */
export function applyDefault(c: Cfg) {
  const d = defaultTemplate(c.layout || 'vertical', fieldsOf(c));
  c.html = d.html;
  c.css = d.css;
}

/** 표시 방식을 바꾼다 — 두 칸이 기본 틀 그대로이거나 비었을 때만 새 기본 틀로 바꾼다(고친 값은 지우지 않는다) */
export function setLayout(layout: ListLayout) {
  setDraft((c) => {
    const keep = !(isDefault(c) || (!String(c.html ?? '').trim() && !String(c.css ?? '').trim()));
    c.layout = layout;
    if (!keep) applyDefault(c);
  });
}

/** 목록 변수를 담는 등록 도구(시험 호출에 쓴다) */
function toolOfSource(source: unknown): string {
  for (const t of curBot()?.tools || []) if (t.outputs.some((o) => o.key === source && o.type === 'list')) return t.id;
  return '';
}

/** 보기 항목 — 칸 이름으로 만든 값 3개(이미지는 비워 둔다: 바깥 주소를 부르지 않게) */
export function autoRows(fields: ListField[]): Record<string, string>[] {
  return [1, 2, 3].map((i) => Object.fromEntries([
    ...fields.map((f) => [f.from ?? f.key, f.type === 'number' ? String(i * 12_500) : f.type === 'image' ? '' : f.type === 'link' ? `https://example.test/item/${i}` : `${f.label} ${i}`]),
    ['no', String(i)],
  ]));
}

/** 미리보기에 넣을 항목 — 직접 입력은 설정의 항목, 목록 변수는 시험 값 */
function sampleRows(): unknown[] | null {
  const c = LM.draft;
  if (c.from === 'manual') return null;
  if (LM.sample.mode === 'json') {
    try {
      const v = JSON.parse(LM.sample.json || '[]');
      return Array.isArray(v) ? v : null;
    } catch { return null; }
  }
  if (LM.sample.mode === 'tool') return LM.sample.rows;
  return autoRows(fieldsOf(c));
}

let timer: ReturnType<typeof setTimeout> | null = null;
let seq = 0;
export function schedulePreview(delay = 350) {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => { void runPreview(); }, delay);
}

async function runPreview() {
  const bot = curBot(), c = LM.draft;
  if (!LM.open || !bot) return;
  const rows = sampleRows();
  const vars: Record<string, unknown> = {};
  if (c.from !== 'manual' && c.source) vars[c.source] = rows ?? (LM.sample.mode === 'json' ? 'JSON 이 배열이 아님' : []);
  const mine = ++seq;
  LM.preview.busy = true; emit();
  try {
    const got = await api.previewNode(bot.id, { flows: draftFlows(bot), node: { id: LM.nodeId, type: 'list', title: LM.title, cfg: c }, vars });
    if (mine !== seq) return;
    LM.preview = { busy: false, error: '', messages: got.messages, port: got.port, trace: got.trace };
  } catch (e) {
    if (mine !== seq) return;
    LM.preview = { ...LM.preview, busy: false, error: e instanceof Error ? e.message : '미리보기를 불러오지 못했습니다.' };
  }
  emit();
}

/** 도구 시험 호출 — 원본 변수를 담는 등록 도구를 시험 값으로 실제로 불러, 받은 목록으로 미리 본다 */
export async function callSampleTool() {
  const bot = curBot(), part = partById(LM.sample.tool);
  if (!bot || !part) return;
  LM.sample.msg = '부르는 중…'; emit();
  try {
    const got = await api.previewTool(bot.id, { tool: part.id, inputs: LM.sample.inputs });
    const rows = got.vars[LM.draft.source];
    LM.sample.rows = Array.isArray(rows) ? rows : [];
    LM.sample.msg = `결과 「${got.result}」 · 항목 ${LM.sample.rows.length}개${got.why ? ` · ${got.why}` : ''}`;
  } catch (e) {
    LM.sample.rows = null;
    LM.sample.msg = e instanceof Error ? e.message : '부르지 못했습니다.';
  }
  emit();
  schedulePreview(0);
}

/** 설정 창 머리의 요약 줄 */
export function summaryOf(c: Cfg): string {
  const spec = listSpec(c, listColumnsOf);
  const layout = { vertical: '세로 목록', carousel: '가로로 넘기기', grid: `바둑판 ${spec.cols}칸` }[spec.layout];
  const pick = { next: '고르면 다음으로', link: '누르면 링크', none: '보여 주기만' }[spec.pick];
  const data = spec.from === 'manual' ? `직접 입력 ${spec.rows.length}개` : `목록 변수 ${spec.source || '(없음)'}`;
  return [data, layout, spec.max ? `최대 ${spec.max}개` : '', pick].filter(Boolean).join(' · ');
}

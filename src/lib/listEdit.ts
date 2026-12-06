// 목록 설정 창의 상태 — 노드 설정을 복사해 고치고(draft), [편집 완료]면 노드에 넣고 [변경 취소]면 버린다. 최종 저장은 편집기의 [저장].
// 고칠 때마다 대화 실행 서비스의 노드 미리보기(/preview/node)로 고객 화면을 다시 그린다. 시험 값(보기 항목 · 붙여 넣은 JSON · 도구 시험 호출)은 저장하지 않는다.
import { mutate } from './actions';
import { api } from './api';
import { listColumnsOf, partById } from './catalog';
import { LEGACY_CSS, defaultTemplate, listSpec, type ListField, type ListLayout } from './list';
import { createNodePreview } from './nodePreview';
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
  /**
   * 입력 폼 설정 창의 목록 항목에서 열었다 — 칸 · 틀 · CSS · 코드 값 · 줄만 고치고 [편집 완료]면 그 항목의 list 에 넣는다(노드는 바꾸지 않음).
   * from 은 그 항목의 출처(api 면 칸마다 줄 안 경로를 적는다)
   */
  form: null as null | { index: number; from: 'manual' | 'var' | 'api'; done: (list: Cfg) => void },
};
/** 폼 목록 항목 미리보기에서 API 줄 대신 쓰는 변수 이름(저장하지 않음) */
const FORM_SAMPLE_VAR = 'form_list_sample';
/** 목록 설정 창이 고치는 목록 항목 칸 — 나머지(출처 · 저장값 · 누르면 …)는 입력 폼 설정 창이 고친다 */
const FORM_LIST_KEYS = ['fields', 'rows', 'maps', 'layout', 'cols', 'max', 'html', 'css'] as const;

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
  Object.assign(LM, { open: true, nodeId: n.id, title: n.title, draft, migrated, form: null });
  LM.sample = { mode: 'auto', json: '', tool: toolOfSource(draft.source), inputs: {}, rows: null, msg: '' };
  listPreview.reset();
  emit();
  schedulePreview(0);
}

/**
 * 입력 폼 목록 항목의 목록 설정을 연다 — 목록 노드 설정 모양으로 바꿔 열고, [편집 완료]면 고친 칸만 항목의 list 로 돌려준다.
 * 목록 변수면 그 변수(source)의 칸을, 직접 입력 · API 면 적은 칸을 쓴다. 비었으면 기본 칸 · 틀로 시작한다
 */
export function openFormListEdit(nodeId: string, title: string, index: number, list: Cfg, done: (list: Cfg) => void) {
  const from = list.from === 'var' || list.from === 'api' ? list.from : 'manual';
  const draft: Cfg = {
    from: from === 'manual' ? 'manual' : 'var', source: from === 'var' ? String(list.var ?? '') : FORM_SAMPLE_VAR,
    ...Object.fromEntries(FORM_LIST_KEYS.filter((k) => list[k] !== undefined).map((k) => [k, clone(list[k])])),
    html: typeof list.html === 'string' ? list.html : '', pick: 'next',
  };
  if (!Array.isArray(draft.fields) || !draft.fields.length) {
    if (from === 'var' && draft.source) fillFromSource(draft);
    else draft.fields = from === 'api' ? [{ key: 'id', label: '번호', type: 'text', from: 'id' }, { key: 'name', label: '이름', type: 'text', from: 'name' }] : [{ key: 'name', label: '이름', type: 'text' }, { key: 'desc', label: '설명', type: 'text' }];
  }
  if (from === 'manual' && !(Array.isArray(draft.rows) && draft.rows.length)) draft.rows = autoRows(draft.fields).map((r) => Object.fromEntries(Object.entries(r).filter(([k]) => k !== 'no')));
  if (!String(draft.html).trim()) applyDefault(draft);
  Object.assign(LM, { open: true, nodeId, title, draft, migrated: false, form: { index, from, done } });
  LM.sample = { mode: 'auto', json: '', tool: '', inputs: {}, rows: null, msg: '' };
  listPreview.reset();
  emit();
  schedulePreview(0);
}

/** [편집 완료] — 노드 설정을 바꾼다(되돌리기 한 단계). [저장]을 눌러야 서버에 남는다 */
export function commitListEdit() {
  if (LM.form) {
    const d = LM.draft, out: Cfg = {};
    FORM_LIST_KEYS.forEach((k) => { if (d[k] !== undefined) out[k] = clone(d[k]); });
    if (LM.form.from !== 'manual') delete out.rows;
    LM.form.done(out);
    LM.open = false; LM.form = null;
    emit();
    return;
  }
  const n = nodeOf();
  if (n) mutate(() => { n.cfg = clone(LM.draft); });
  LM.open = false;
  emit();
}
export function cancelListEdit() { LM.open = false; LM.form = null; emit(); }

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

/** 이 창의 미리보기 — 설정 창 공통 부품(nodePreview)을 쓴다 */
export const listPreview = createNodePreview();
export function schedulePreview(delay = 350) {
  listPreview.schedule(() => {
    const c = LM.draft;
    if (!LM.open) return null;
    const rows = sampleRows();
    const vars: Record<string, unknown> = {};
    if (c.from !== 'manual' && c.source) vars[c.source] = rows ?? (LM.sample.mode === 'json' ? 'JSON 이 배열이 아님' : []);
    return { node: { id: LM.nodeId, type: 'list', title: LM.title, cfg: c }, vars };
  }, delay);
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

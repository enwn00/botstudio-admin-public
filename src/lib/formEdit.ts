// 입력 폼 설정 창의 상태 — 노드 설정을 복사해 고치고(draft), [편집 완료]면 노드에 넣고 [변경 취소]면 버린다. 최종 저장은 편집기의 [저장].
// 고칠 때마다 대화 실행 서비스의 노드 미리보기(/preview/node)로 고객 화면을 다시 그린다(미리보기 안의 [확인]은 보내지 않는다).
import { mutate } from './actions';
import { formSpec, type FormField } from './form';
import { createNodePreview } from './nodePreview';
import { emit, curFlow } from './store';
import type { ApiTool, Cfg, GNode } from './types';
import { clone } from './util';

export type FieldTab = 'basic' | 'choices' | 'link';
export const FM = {
  open: false,
  nodeId: '',
  title: '',
  draft: {} as Cfg,
  /** 펼친 항목(열 때는 모두 접힘) */
  openIdx: -1,
  tab: 'basic' as FieldTab,
  /** 펼친 단계(단계형 시트) — 미리보기가 이 단계를 보인다 */
  openStep: -1,
  /** 선택지 칸에 쓴 글 — 틀린 줄도 지우지 않고 그대로 둔다(저장되는 것은 읽힌 줄만) */
  choiceText: {} as Record<number, string>,
  /** 보기 출처를 바꿀 때 숨겨 둔 쪽 설정(항목 차례마다) — 되돌리면 다시 쓴다. 노드에는 넣지 않는다 */
  stash: {} as Record<number, Stash>,
};
type Raw = Record<string, unknown>;
export interface Stash { choices?: unknown; options?: unknown; source?: unknown }

const nodeOf = (): GNode | undefined => curFlow()?.graph.nodes.find((n) => n.id === FM.nodeId);

export function openFormEdit(n: GNode) {
  Object.assign(FM, { open: true, nodeId: n.id, title: n.title, draft: clone(n.cfg) as Cfg, openIdx: -1, openStep: -1, tab: 'basic', choiceText: {}, stash: {} });
  formPreview.reset();
  emit();
  scheduleFormPreview(0);
}
export function commitFormEdit() {
  const n = nodeOf();
  if (n) mutate(() => { n.cfg = clone(FM.draft); });
  FM.open = false;
  emit();
}
export function cancelFormEdit() { FM.open = false; formPreview.reset(); emit(); }

export function setFormDraft(fn: (c: Cfg) => void) {
  fn(FM.draft);
  emit();
  scheduleFormPreview();
}

export const formPreview = createNodePreview();
export function scheduleFormPreview(delay = 300) {
  formPreview.schedule(() => (FM.open ? { node: { id: FM.nodeId, type: 'form', title: FM.title, cfg: FM.draft }, vars: {} } : null), delay);
}

/** 설정 창 머리 · 속성 창의 요약 한 줄 */
export function formSummaryOf(c: Cfg): string {
  const spec = formSpec(c);
  const masked = spec.fields.filter((f) => f.mask).length;
  return [
    `입력 항목 ${spec.fields.length}개`,
    spec.fields.some((f) => f.type === 'phone_verify') ? '휴대폰 인증' : '',
    masked ? `마스킹 ${masked}개` : '',
    spec.fields.some((f) => f.parent) ? '상위값 연동' : '',
    spec.fields.some((f) => f.source) ? 'API 선택지' : '',
    spec.echo ? '' : '말풍선 끔',
    spec.sayToSubmit ? '말로 보내기' : '',
  ].filter(Boolean).join(' · ');
}

/* ── 선택지 줄 ── */

/**
 * 보기를 한 줄에 하나씩 적은 글로 — 상위 항목이 없으면 「표시명」 또는 「표시명|저장값」, 있으면 「상위값|표시명」 또는 「상위값|표시명|저장값」.
 * 표시명과 저장값이 같으면 저장값은 적지 않는다
 */
export function choicesText(f: FormField): string {
  return f.choices.map((c) => [...(f.parent ? [c.parent ?? ''] : []), c.label, ...(c.label !== c.value ? [c.value] : [])].join('|')).join('\n');
}

export interface ChoiceLines { choices: { value: string; label: string; parent?: string }[]; errors: { line: number; text: string }[]; labeled: boolean }

/**
 * 적은 글을 보기로 읽는다 — 틀린 줄은 줄 번호와 까닭을 돌려주고 보기에는 넣지 않는다.
 * parentValues: 상위 항목이 없으면 null, 상위가 API 로 보기를 불러오면 'any'(상위값을 미리 알 수 없어 보지 않는다)
 */
export function readChoiceLines(text: string, parentValues: string[] | 'any' | null): ChoiceLines {
  const out: ChoiceLines = { choices: [], errors: [], labeled: parentValues !== null };
  text.split('\n').forEach((raw, i) => {
    const line = raw.trim();
    if (!line) return;
    const p = line.split('|').map((x) => x.trim());
    const err = (t: string) => out.errors.push({ line: i + 1, text: t });
    if (parentValues === null) {
      if (p.length > 2) return err('「|」는 한 번까지예요(표시명|저장값)');
      const [label, value = label] = p;
      if (!label || !value) return err('표시명과 저장값을 비울 수 없어요');
      if (p.length === 2 && label !== value) out.labeled = true;
      out.choices.push({ label, value });
    } else {
      if (p.length < 2 || p.length > 3) return err('상위값|표시명(|저장값) 꼴로 적어 주세요');
      const [parent, label, value = label] = p;
      if (!label || !value) return err('표시명과 저장값을 비울 수 없어요');
      if (!parent) return err('상위값을 비울 수 없어요');
      if (parentValues !== 'any' && !parentValues.includes(parent)) return err(`상위값 「${parent}」가 상위 항목의 저장값에 없어요`);
      out.choices.push({ parent, label, value });
    }
    const dup = out.choices.slice(0, -1).some((c) => c.value === out.choices.at(-1)!.value && (c.parent ?? '') === (out.choices.at(-1)!.parent ?? ''));
    if (dup) { out.choices.pop(); err('같은 저장값이 이미 있어요'); }
  });
  return out;
}

/**
 * 읽은 보기를 항목 설정에 넣는다 — 표시명 · 저장값을 따로 적지 않았고 상위 항목도 없으면 옛 모양(options: 글자 배열)으로 둔다
 * (옛 그래프에 {key}_label 변수를 새로 만들지 않으려는 것). 한 줄 전체(wide)는 같은 저장값의 것을 이어 간다
 */
export function applyChoices(field: Record<string, unknown>, read: ChoiceLines) {
  const before = new Map(((field.choices as { value: string; wide?: boolean }[] | undefined) ?? []).map((c) => [c.value, c.wide]));
  // 한 번 표시명 · 저장값을 따로 둔 항목은 그 모양을 지킨다({key}_label 변수를 쓰는 곳이 있을 수 있다)
  if (!read.labeled && !Array.isArray(field.choices)) {
    field.options = read.choices.map((c) => c.value);
    delete field.choices;
  } else {
    field.choices = read.choices.map((c) => ({ ...c, ...(before.get(c.value) ? { wide: true } : {}) }));
    delete field.options;
  }
}

/* ── 보기 출처(직접 입력 / API 도구) ── */

/** API 도구로 바꾼다 — 직접 적은 보기는 지우지 않고 숨겨 두고(저장되는 노드에서는 빠진다), 전에 고른 API 설정이 있으면 그대로 쓴다 */
export function toApiSource(field: Raw, stash: Stash): void {
  if (field.choices !== undefined) stash.choices = field.choices;
  if (field.options !== undefined) stash.options = field.options;
  delete field.choices; delete field.options; delete field.columns;
  field.source = stash.source ?? { tool: '', inputs: {}, list: '', value: '', label: '' };
}
/** 직접 입력으로 되돌린다 — API 설정은 숨겨 두고, 숨겨 둔 보기가 있으면 다시 보인다 */
export function toManualChoices(field: Raw, stash: Stash): void {
  if (field.source !== undefined) stash.source = field.source;
  delete field.source;
  if (stash.choices !== undefined) field.choices = stash.choices;
  else field.options = stash.options ?? ['보기 1', '보기 2'];
}
/** 도구를 고르면 그 도구의 첫 목록 출력으로 경로 셋을 미리 채운다(이미 적은 경로는 두고) — 도구 입력 이음은 새로 고른다 */
export function pickSourceTool(source: Raw, tool: ApiTool | undefined, id: string): void {
  source.tool = id;
  source.inputs = {};
  const out = tool?.outputs.find((o) => o.type === 'list');
  if (!out) return;
  if (!source.list) source.list = out.path;
  if (!source.value) source.value = out.idPath ?? '';
  if (!source.label && out.columns?.[0]) source.label = out.columns[0].key;
}

/**
 * 단계를 한 칸 옮긴다(↑ by=-1, ↓ by=1) — 항목 목록(keys) · 단계 검증이 단계와 함께 옮겨진다. 펼쳐 둔 단계 번호를 옮긴 뒤 번호로 돌려준다.
 * 상위 항목 · 보이는 조건이 뒤 단계를 가리키게 되어도 막지 않는다(저장 검사 formCfgErrors 가 문장으로 알린다)
 */
export function shiftStep(c: Cfg, j: number, by: number, open: number): number {
  const steps = Array.isArray(c.steps) ? c.steps : [];
  const k = j + by;
  if (j < 0 || j >= steps.length || k < 0 || k >= steps.length) return open;
  [steps[j], steps[k]] = [steps[k], steps[j]];
  return open === j ? k : open === k ? j : open;
}

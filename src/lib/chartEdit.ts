// 차트 설정 창의 상태 — 노드 설정을 복사해 고치고(draft), [편집 완료]면 노드에 넣고 [변경 취소]면 버린다. 최종 저장은 편집기의 [저장].
// 미리보기 데이터는 원본 목록 변수를 만드는 도구의 예시 응답(시험 호출)이나 붙여 넣은 JSON — 저장하지 않는다.
// 고칠 때마다 대화 실행 서비스의 노드 미리보기(/preview/node)로 고객 화면을 다시 그린다.
import { mutate } from './actions';
import { api } from './api';
import { allParts, listColumnsOf } from './catalog';
import { CHART_KIND_LABELS, chartNumber, chartSpec } from './chart';
import { createNodePreview } from './nodePreview';
import { curBot, curFlow, emit } from './store';
import type { Cfg, GNode } from './types';
import { clone } from './util';

export const CM = {
  open: false,
  nodeId: '',
  title: '',
  draft: {} as Cfg,
  /** 미리보기 데이터 — tool: 원본을 만드는 도구를 시험 호출한 항목, json: 붙여 넣은 배열 */
  sample: { mode: 'tool' as 'tool' | 'json', json: '', rows: null as unknown[] | null, msg: '' },
};

const nodeOf = (): GNode | undefined => curFlow()?.graph.nodes.find((n) => n.id === CM.nodeId);

/** 원본 목록 변수를 만드는 도구(등록 도구 · 예시 API 도구) — 없으면 undefined */
export const toolOfChartSource = (source: string) => allParts().find((p) => p.outputs.some((o) => o.key === source && o.type === 'list'));

export function openChartEdit(n: GNode) {
  Object.assign(CM, { open: true, nodeId: n.id, title: n.title, draft: clone(n.cfg) as Cfg, sample: { mode: 'tool', json: '', rows: null, msg: '' } });
  chartPreview.reset();
  emit();
  if (chartSpec(CM.draft).source) void callChartSample();
}

export function commitChartEdit() {
  const n = nodeOf();
  if (n) mutate(() => { n.cfg = clone(CM.draft); });
  CM.open = false;
  emit();
}
export function cancelChartEdit() { CM.open = false; chartPreview.reset(); emit(); }

export function setChartDraft(fn: (c: Cfg) => void, delay = 350) {
  fn(CM.draft);
  emit();
  scheduleChartPreview(delay);
}

/** 원본을 바꾼다 — 그 도구의 예시 응답을 다시 부르고, 가로축 · 계열을 비운다(칸이 달라지므로) */
export function setChartSource(source: string) {
  setChartDraft((d) => { d.source = source; d.x = ''; d.series = []; }, 0);
  CM.sample.rows = null; CM.sample.msg = '';
  if (source) void callChartSample();
}

/** 미리보기 항목 — 시험 호출한 것 또는 붙여 넣은 JSON(배열이 아니면 null) */
export function chartRows(): unknown[] | null {
  if (CM.sample.mode === 'json') {
    try { const v: unknown = JSON.parse(CM.sample.json || '[]'); return Array.isArray(v) ? v : null; } catch { return null; }
  }
  return CM.sample.rows;
}

/** 원본의 칸 — 도구 정의의 칸, 없으면 미리보기 첫 항목의 이름들 */
export function chartColumns(): [string, string][] {
  const spec = chartSpec(CM.draft);
  const own = listColumnsOf(spec.source);
  if (own.length) return own;
  const first = (chartRows() ?? [])[0];
  return first && typeof first === 'object' ? Object.keys(first as object).filter((k) => !k.startsWith('_')).map((k) => [k, k]) : [];
}

/** 확인 문장 — 계열 칸이 미리보기 항목에서 숫자로 읽히지 않으면 */
export function chartWarnings(): string[] {
  const rows = chartRows();
  if (!rows?.length) return [];
  const spec = chartSpec(CM.draft);
  return spec.series.filter((s) => s.field && rows.every((r) => chartNumber((r as Record<string, unknown>)?.[s.field]) === null))
    .map((s) => `「${s.label}」(${s.field}) 칸은 예시 응답에서 숫자로 읽히지 않습니다 — 칸을 확인해 주세요(1234 · 1,234 · -3.5 꼴만 숫자로 읽습니다)`);
}

/** 원본 도구를 시험 호출해 예시 응답을 받는다(입력은 비운 채 — 예시 API 도구는 기본 응답) */
export async function callChartSample() {
  const bot = curBot(), spec = chartSpec(CM.draft), part = toolOfChartSource(spec.source);
  if (!bot || !part) { CM.sample.msg = part ? '' : '이 원본을 만드는 도구를 찾지 못했습니다 — JSON 을 붙여 넣어 미리 볼 수 있습니다.'; emit(); return; }
  CM.sample.msg = '부르는 중…'; emit();
  try {
    const got = await api.previewTool(bot.id, { tool: part.id, inputs: {} });
    const rows = got.vars[spec.source];
    CM.sample.rows = Array.isArray(rows) ? rows : [];
    CM.sample.msg = `「${part.name}」 결과 「${got.result}」 · 항목 ${CM.sample.rows.length}개${got.why ? ` · ${got.why}` : ''}`;
  } catch (e) {
    CM.sample.rows = null;
    CM.sample.msg = e instanceof Error ? e.message : '부르지 못했습니다.';
  }
  emit();
  scheduleChartPreview(0);
}

export const chartPreview = createNodePreview();
export function scheduleChartPreview(delay = 350) {
  chartPreview.schedule(() => {
    if (!CM.open) return null;
    const c = CM.draft, spec = chartSpec(c);
    if (!spec.source) return null;
    const rows = chartRows();
    return { node: { id: CM.nodeId, type: 'chart', title: CM.title, cfg: c }, vars: { [spec.source]: rows ?? (CM.sample.mode === 'json' ? 'JSON 이 배열이 아님' : []) } };
  }, delay);
}

/** 설정 창 머리 · 속성 창 · 캔버스의 요약 한 줄 */
export function chartSummaryOf(c: Cfg): string {
  const spec = chartSpec(c);
  return [spec.source || '원본 없음', CHART_KIND_LABELS[spec.kind], spec.x ? `가로축 ${spec.x}` : '', spec.series.length ? `계열 ${spec.series.map((s) => s.label).join(' · ')}` : '계열 없음'].filter(Boolean).join(' · ');
}

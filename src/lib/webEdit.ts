// 웹 콘텐츠 설정 창의 상태 — 노드 설정을 복사해 고치고(draft), [편집 완료]면 노드에 넣고 [변경 취소]면 버린다. 최종 저장은 편집기의 [저장].
// 고칠 때마다 대화 실행 서비스의 노드 미리보기(/preview/node)로 고객 화면을 다시 그린다 — 주소로 가져오기면 실행 서비스가 그 페이지를 실제로 가져온다.
// 주소의 {변수}에 넣을 시험 값은 저장하지 않는다.
import { mutate } from './actions';
import { createNodePreview } from './nodePreview';
import { curFlow, emit } from './store';
import type { Cfg, GNode } from './types';
import { clone } from './util';
import { webSpec, webUrlError } from './web';

export const WM = {
  open: false,
  nodeId: '',
  title: '',
  draft: {} as Cfg,
  /** 주소 · 문구의 {변수}에 넣을 시험 값(저장하지 않음) */
  sample: {} as Record<string, string>,
};

const nodeOf = (): GNode | undefined => curFlow()?.graph.nodes.find((n) => n.id === WM.nodeId);

export function openWebEdit(n: GNode) {
  Object.assign(WM, { open: true, nodeId: n.id, title: n.title, draft: clone(n.cfg) as Cfg, sample: {} });
  webPreview.reset();
  emit();
  scheduleWebPreview(0);
}

export function commitWebEdit() {
  const n = nodeOf();
  if (n) mutate(() => { n.cfg = clone(WM.draft); });
  WM.open = false;
  emit();
}
export function cancelWebEdit() { WM.open = false; webPreview.reset(); emit(); }

/** 설정을 고친다 — 붙여 넣기는 곧바로, 주소로 가져오기는 조금 더 기다렸다가(치는 동안 페이지를 거듭 가져오지 않게) 다시 그린다 */
export function setWebDraft(fn: (c: Cfg) => void) {
  fn(WM.draft);
  emit();
  scheduleWebPreview(WM.draft.from === 'html' ? 350 : 900);
}

/** {변수} 이름들(주소 · 제목 · 설명) */
export const webTokens = (c: Cfg): string[] => {
  const spec = webSpec(c);
  const out = new Set<string>();
  for (const text of [spec.from === 'url' ? spec.url : '', spec.title, spec.desc]) for (const m of text.matchAll(/\{([a-z_][a-z0-9_]*)\}/g)) out.add(m[1]);
  return [...out];
};

/** 주소의 {변수} 가운데 시험 값이 빈 것 — 빈 채로 가져오면 「가져오지 못함 — 404」만 보이므로, 넣기 전에는 가져오지 않고 안내한다 */
export const missingSamples = (c: Cfg): string[] => {
  const spec = webSpec(c);
  if (spec.from !== 'url') return [];
  return [...new Set([...spec.url.matchAll(/\{([a-z_][a-z0-9_]*)\}/g)].map((m) => m[1]))].filter((k) => !String(WM.sample[k] ?? '').trim());
};

export const webPreview = createNodePreview();
export function scheduleWebPreview(delay = 350) {
  if (WM.open && missingSamples(WM.draft).length) { webPreview.reset(); emit(); return; }
  webPreview.schedule(() => {
    if (!WM.open) return null;
    const c = WM.draft;
    // 주소가 아직 규칙에 맞지 않으면 부르지 않는다(실패 카드만 보일 테니)
    if (webSpec(c).from === 'url' && webUrlError(webSpec(c).url)) return null;
    return { node: { id: WM.nodeId, type: 'web', title: WM.title, cfg: c }, vars: { ...WM.sample } };
  }, delay);
}

/** 설정 창 머리 · 속성 창의 요약 한 줄 */
export function webSummaryOf(c: Cfg): string {
  const spec = webSpec(c);
  let from = '붙여 넣은 HTML';
  if (spec.from === 'url') {
    try { from = spec.url ? new URL(spec.url.replace(/\{[a-z_][a-z0-9_]*\}/g, 'x')).hostname : '주소 없음'; } catch { from = '주소 확인 필요'; }
  }
  return [from, spec.selector ? `영역 ${spec.selector}` : '본문 자동', spec.display === 'sheet' ? `시트 · ${spec.open === 'auto' ? '자동으로 열기' : '버튼으로 열기'}` : '대화창 카드'].join(' · ');
}

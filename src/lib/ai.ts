// 말로 만들기 — 실제로는 설계 서비스가 언어 모델로 만든다(actions.ts 의 aiGenerate → /ai/draft).
// 여기의 레시피는 언어 모델 키가 없을 때만 쓰는 정해 둔 예시다. 없는 도구는 지어내지 않고 빈 도구 노드로 남긴다(언어 모델도 같은 원칙).
import { portTone, portsOf } from './catalog';
import { ancestors, buildChangeAI, buildRefund, buildRefundHandoff, edgeFrom, setEdge } from './graph';
import { allVars } from './rules';
import type { Flow, GNode, Graph } from './types';
import { newId } from './util';

export interface Recipe { test: (t: string) => boolean; name: string; build: () => Graph; log: [string, string][] }

/** 기록의 첫 줄 — {tools} · {intents} 자리는 보여 줄 때 이 봇의 실제 개수로 바꾼다 */
export const READ_LINE = 'API 도구 {tools}개와 인텐트 {intents}개를 읽었습니다';

export const AI_RECIPES: Recipe[] = [
  { test: (t) => /환불/.test(t) && /상담사/.test(t), name: '환불 요청', build: buildRefundHandoff, log: [['ok', READ_LINE], ['ok', '「결제 취소」 단계를 「상담사 연결」로 바꿔 만들었습니다'], ['ok', '검증 통과 (노드 6개, 다시 만들기 0회)'], ['warn', '비어 있는 출구를 아래 「정해 주세요」에 남겼습니다']] },
  { test: (t) => /환불/.test(t), name: '환불 요청', build: () => buildRefund(true), log: [['ok', READ_LINE], ['ok', '초안 1차를 만들었습니다 (노드 6개)'], ['stop', '「결제 취소」에 맞는 도구가 없습니다. 지어내지 않고 빈 도구 노드로 남겼습니다']] },
  { test: (t) => /예약/.test(t) && /(변경|바꾸)/.test(t), name: '예약 변경', build: buildChangeAI, log: [['ok', READ_LINE], ['ok', '초안 1차를 만들었습니다 (노드 5개)'], ['err', '검증 1차 실패: 「예약 내역 조회」의 입력 「회원번호」에 연결된 값이 없습니다'], ['ok', '오류 문구를 넣어 다시 만들었습니다: 앞에 「회원 찾기」를 넣었습니다'], ['ok', '검증 2차 통과 (노드 6개, 다시 만들기 1회)'], ['warn', '비어 있는 출구를 아래 「정해 주세요」에 남겼습니다']] },
];

export const AI_EXAMPLES: [string, string][] = [
  ['예약 변경 예시', '예약 변경 시나리오를 만들 거야. 개인 회원이면 이름과 휴대폰 번호(인증번호 필요), 법인 회원이면 사업자등록번호를 받아. 그 정보로 예약 내역을 조회해서 목록으로 보여줘.'],
  ['환불(도구 없음) 예시', '환불 시나리오를 만들어 줘. 회원을 확인하고 이용 내역을 보여 준 다음, 고른 건을 결제 취소해 줘.'],
  ['환불 → 상담사 예시', '환불 시나리오를 만들어 줘. 회원을 확인하고 이용 내역을 보여 준 다음, 고른 건은 상담사에게 넘겨서 결제 취소하게 해 줘.'],
];

/** AI 가 만든 노드의 비어 있는 「정상이 아닌」 출구 — 예외 경로를 사람에게 되묻는다. */
export function aiQuestions(f: Flow): { n: GNode; p: string }[] {
  return f.graph.nodes.filter((n) => n.ai).flatMap((n) => portsOf(n).filter((p) => portTone(p) !== 'ok' && !edgeFrom(f.graph, n.id, p)).map((p) => ({ n, p })));
}

const END_TEXT: Record<string, string> = {
  '대상 없음': '입력하신 정보로 찾지 못했어요. 확인 후 다시 불러 주세요.',
  '0건': '내역이 없어요.',
  '시스템 오류': '지금 조회가 원활하지 않아요. 잠시 후 다시 시도해 주세요.',
  '인증 3회 실패': '인증을 여러 번 틀려 진행을 멈출게요.',
  '나가기': '입력을 취소했어요. 필요하시면 다시 불러 주세요.',
  '상담 시간 아님': '지금은 상담 시간이 아니에요. 평일 9시부터 18시까지 연결해 드려요.',
};

/** 「정해 주세요」 답에 따라 노드를 만들거나 잇는다. 「앞의 입력 다시 받기」인데 앞에 폼이 없으면 false(→ 끝내기로 처리). */
export function applyAiAnswer(f: Flow, nodeId: string, port: string, how: 'handoff' | 'retry' | 'end'): boolean {
  const g = f.graph, n = g.nodes.find((x) => x.id === nodeId);
  if (!n) return true;
  const offsetY = portsOf(n).indexOf(port);
  if (how === 'handoff') {
    let h = g.nodes.find((x) => x.type === 'handoff');
    if (!h) {
      h = { id: newId('n'), type: 'handoff', title: '상담사 연결', cfg: { message: '상담사에게 연결할게요. 입력하신 내용을 함께 넘겨 드려요.', pass: Object.keys(allVars(f)).filter((k) => ['member_no', 'selected_reservation_no'].includes(k)) }, x: n.x + 270, y: n.y + 260, ai: true };
      g.nodes.push(h);
    }
    setEdge(g, n.id, port, h.id);
    return true;
  }
  if (how === 'retry') {
    const anc = ancestors(g, n.id);
    const form = n.type === 'form' ? n : g.nodes.filter((x) => x.type === 'form' && anc.has(x.id)).pop();
    if (!form) { applyAiAnswer(f, nodeId, port, 'end'); return false; }
    const text = ({ '대상 없음': '입력하신 정보로 찾지 못했어요. 다시 확인해 주세요.', '0건': '내역이 없어요. 정보를 다시 확인해 주세요.' } as Record<string, string>)[port] || '다시 입력해 주세요.';
    const m: GNode = { id: newId('n'), type: 'message', title: `${port} 안내`, cfg: { text }, x: n.x + 270, y: n.y + 170 + offsetY * 40, ai: true };
    g.nodes.push(m); setEdge(g, n.id, port, m.id); setEdge(g, m.id, '다음', form.id);
    return true;
  }
  const e: GNode = { id: newId('n'), type: 'end', title: `${port} 안내`, cfg: { text: END_TEXT[port] || '대화를 마칠게요.' }, x: n.x + 270, y: n.y + 170 + offsetY * 50, ai: true };
  g.nodes.push(e); setEdge(g, n.id, port, e.id);
  return true;
}

/** 선택한 노드 고치기 — 지금 동작하는 문장 두 가지. 바꿨으면 결과 문구, 아니면 null. */
export function applyAiFix(f: Flow, n: GNode, text: string): string | null {
  if (n.type === 'form' && /담당자/.test(text)) {
    const corp = n.cfg.fields.find((x: { type: string; options?: string[] }) => x.type === 'radio' && (x.options || []).includes('법인'));
    n.cfg.fields.push({ key: 'manager_phone', label: '담당자 휴대폰', type: 'phone_verify', required: true, visible: corp ? { target: corp.key, op: 'eq', value: '법인' } : null });
    return '「담당자 휴대폰」(휴대폰 인증) 항목을 넣고, 회원 유형이 「법인」일 때만 보이게 했습니다.';
  }
  if (/수수료|규정|안내/.test(text) && portsOf(n).length) {
    const port = portsOf(n).find((p) => portTone(p) === 'ok') || portsOf(n)[0], e = edgeFrom(f.graph, n.id, port);
    const m: GNode = { id: newId('n'), type: 'message', title: '취소 수수료 안내', cfg: { text: '예약 시작 24시간 전까지는 무료로 바꾸거나 취소할 수 있어요. (환불규정.pdf 2조)' }, x: n.x + 135, y: n.y + 190, ai: true };
    f.graph.nodes.push(m); setEdge(f.graph, n.id, port, m.id); if (e) setEdge(f.graph, m.id, '다음', e.to);
    return `「${n.title}」의 「${port}」 뒤에 안내 메시지를 끼워 넣었습니다. 문구는 환불규정.pdf에서 가져왔습니다.`;
  }
  return null;
}

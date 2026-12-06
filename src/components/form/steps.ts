// 입력 폼 단계형(시트 안) 판정 — botstudio-chat 과 botstudio-admin 에 같은 사본이 있다(check-shared-code.sh).
// 단계를 넘길지 · 값을 검사할지는 실행 서비스가 정한다(form_step). 화면은 지금 어느 단계를 보일지만 정한다.
import type { FormMessage } from './FormView';

export interface StepView { title: string; desc: string; keys: string[] }

/** 항목 key → 단계 번호. 어느 단계에도 없는 항목은 마지막 단계(계약 1장) */
export function stepIndex(steps: StepView[], keys: string[]): Record<string, number> {
  const out: Record<string, number> = {};
  steps.forEach((s, i) => s.keys.forEach((k) => { if (out[k] === undefined) out[k] = i; }));
  keys.forEach((k) => { if (out[k] === undefined) out[k] = Math.max(0, steps.length - 1); });
  return out;
}

/** 보이는 항목이 하나라도 있는 단계(차례대로) — 모두 숨은 단계는 건너뛴다 */
export function shownSteps(steps: StepView[], at: Record<string, number>, visibleKeys: string[]): number[] {
  const has = new Set(visibleKeys.map((k) => at[k]));
  return steps.map((_, i) => i).filter((i) => has.has(i));
}

/** 보일 단계 중 i 와 같거나 가장 가까운 것(i 가 숨었으면 다음, 뒤에 없으면 앞) */
export function nearestShown(shown: number[], i: number): number {
  if (!shown.length) return 0;
  return shown.find((s) => s >= i) ?? shown[shown.length - 1];
}

/**
 * 새 폼 메시지를 받았을 때 보일 단계.
 * - 항목 오류가 있으면 오류 항목 가운데 가장 앞 단계
 * - 방금 [다음]을 보낸 답이거나, 서버가 아는 단계(step)가 바뀌었거나, 폼 오류(formError)가 오면 그 단계
 *   ([이전]으로 돌아갔다 [다음]을 누르면 서버 단계가 그대로일 수 있어 「보낸 답」을 따로 본다)
 * - 그 밖에는 지금 보던 단계([이전]으로 돌아가 본 것을 지킨다)
 */
export function stepOnMessage(prev: Pick<FormMessage, 'step'> | null, m: Pick<FormMessage, 'step' | 'errors' | 'formError'>, cur: number, at: Record<string, number>, sentNext = false): number {
  const errorSteps = Object.keys(m.errors).map((k) => at[k]).filter((x) => x !== undefined);
  if (errorSteps.length) return Math.min(...errorSteps);
  if (m.step !== undefined && (sentNext || m.step !== prev?.step || m.formError)) return m.step;
  return cur;
}

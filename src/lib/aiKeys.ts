// AI 봇 만들기 설정 — Claude 키 넣기 · 지우기와 모드 고르기(AIB-A).
// 키는 서버가 암호화해 두고 끝 4자리만 돌려준다. 화면도 넣은 키를 저장한 뒤 곧바로 칸에서 지워 들고 있지 않는다.
import { api } from './api';
import { emit, toast } from './store';

export type AiMode = 'auto' | 'claude' | 'ollama' | 'mock';
export interface AiBuilderStatus {
  mode: AiMode;
  /** 실제로 쓸 모드 — 고른 모드를 쓸 수 없으면 null */
  effective: Exclude<AiMode, 'auto'> | null;
  effectiveLabel: string;
  note: string;
  key: { saved: boolean; last4: string | null; savedAt: string | null; unreadable: boolean };
  ollama: { on: boolean; model: string | null };
}

export const AI_MODES: { value: AiMode; label: string; help: string }[] = [
  { value: 'auto', label: '자동', help: '키가 있으면 Claude, 없으면 켜져 있는 Ollama, 둘 다 없으면 흉내' },
  { value: 'claude', label: 'Claude', help: '넣은 키로 Claude 를 부릅니다(비용이 듭니다)' },
  { value: 'ollama', label: 'Ollama', help: '이 컴퓨터의 Ollama — 바깥으로 나가지 않습니다' },
  { value: 'mock', label: '흉내', help: '모델을 부르지 않고 정해 둔 대본만 돌립니다(시험용)' },
];

/** confirmDel 은 [지우기]를 눌러 확인을 묻는 중인지 — 창을 닫으면 풀린다 */
export const AIK = { open: false, status: null as AiBuilderStatus | null, loading: false, busy: false, error: '', keyInput: '', confirmDel: false };

/** 키 칸 검사 — 서버와 같은 규칙. 맞으면 빈 글 */
export function keyInputProblem(raw: string): string {
  const key = raw.trim();
  if (!key) return '';
  if (!key.startsWith('sk-ant-')) return 'Claude API 키는 sk-ant- 로 시작합니다.';
  if (key.length < 20 || key.length > 300 || !/^[A-Za-z0-9_-]+$/.test(key)) return '키의 모양이 맞지 않습니다. 키 전체를 붙여 넣어 주세요.';
  return '';
}

/** 저장된 키 한 줄 — 「키 저장됨(…abcd) · 12/08 10:00」 */
export function keyLine(s: AiBuilderStatus): string {
  if (s.key.unreadable) return '저장된 키를 풀 수 없습니다 — 다시 넣어 주세요';
  return s.key.saved ? `키 저장됨(…${s.key.last4})${s.key.savedAt ? ` · ${s.key.savedAt}` : ''}` : '키 없음';
}

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

export async function openAiKeys() {
  AIK.open = true; AIK.error = ''; AIK.keyInput = ''; AIK.loading = true; emit();
  try { AIK.status = await api.aiBuilderSettings(); } catch (e) { AIK.error = message(e); }
  AIK.loading = false; emit();
}
export const closeAiKeys = () => { AIK.open = false; AIK.keyInput = ''; AIK.confirmDel = false; emit(); };

async function change(work: () => Promise<AiBuilderStatus>, done: string) {
  if (AIK.busy) return;
  AIK.busy = true; AIK.error = ''; emit();
  try { AIK.status = await work(); toast(done); } catch (e) { AIK.error = message(e); }
  AIK.busy = false; emit();
}

export const saveAiKey = () => {
  const key = AIK.keyInput.trim();
  if (!key || keyInputProblem(key)) return;
  // 보내고 나면 칸을 바로 비운다(화면에 키를 들고 있지 않게)
  AIK.keyInput = '';
  return change(() => api.saveAiBuilderSettings({ key }), '키를 저장했습니다. 처음 쓸 때 키가 맞는지 확인합니다.');
};
export const deleteAiKey = () => change(() => api.deleteAiBuilderKey(), '키를 지웠습니다.');
export const setAiMode = (mode: AiMode) => change(() => api.saveAiBuilderSettings({ mode }), `모드를 「${AI_MODES.find((m) => m.value === mode)?.label}」으로 바꿨습니다.`);

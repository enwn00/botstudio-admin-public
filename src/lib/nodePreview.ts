// 노드 하나의 미리보기 — 설정 창(목록 · 웹 콘텐츠 · 입력 폼)이 고칠 때마다 대화 실행 서비스의 /preview/node 로 고객 화면을 다시 그린다.
// 잇달아 고치면 마지막 것만 부르고(지연), 늦게 온 앞의 답은 버린다(순번). 시험 값은 저장하지 않는다.
import { api } from './api';
import { draftFlows } from './preview';
import { curBot, emit } from './store';
import type { GNode } from './types';
import type { ViewMessage } from './preview';

/** 미리보기 상태 — 설정 창의 오른쪽(PreviewPane)이 그린다 */
export interface PreviewState { busy: boolean; error: string; messages: ViewMessage[]; port: string | null }

export interface NodePreview {
  state: PreviewState & { trace: { kind: string; text: string }[] };
  /** delay(ms) 뒤에 부른다. 그 사이에 다시 부르면 앞의 것은 부르지 않는다. input 은 부를 때 읽는다(그때의 설정 · 시험 값) */
  schedule(input: () => { node: Pick<GNode, 'id' | 'type' | 'title' | 'cfg'>; vars: Record<string, unknown> } | null, delay?: number): void;
  reset(): void;
}

/** 닿지 않았을 때 다시 부르기까지 — 실행 서비스가 다시 뜨는 데 1~2초 */
const RETRY_MS = 1_500;

export function createNodePreview(): NodePreview {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let seq = 0;
  const empty = () => ({ busy: false, error: '', messages: [], port: null, trace: [] });
  const preview: NodePreview = {
    state: empty(),
    schedule(input, delay = 350) {
      if (timer) clearTimeout(timer);
      timer = setTimeout(async () => {
        const bot = curBot(), body = input();
        if (!bot || !body) return;
        const mine = ++seq;
        preview.state = { ...preview.state, busy: true }; emit();
        try {
          const call = () => api.previewNode(bot.id, { flows: draftFlows(bot), node: body.node, vars: body.vars });
          let got: Awaited<ReturnType<typeof call>>;
          try {
            got = await call();
          } catch (error) {
            // 실행 서비스에 닿지 않았을 때(개발 중 파일 저장으로 다시 뜨는 사이 등)는 한 번만 조금 뒤에 다시 부른다 — 거절(4xx)은 다시 부르지 않는다
            const status = (error as { status?: number }).status;
            if (status !== undefined && status !== 502 && status !== 503) throw error;
            await new Promise((r) => setTimeout(r, RETRY_MS));
            if (mine !== seq) return;
            got = await call();
          }
          if (mine !== seq) return;
          preview.state = { busy: false, error: '', messages: got.messages, port: got.port, trace: got.trace };
        } catch (e) {
          if (mine !== seq) return;
          preview.state = { ...preview.state, busy: false, error: e instanceof Error ? e.message : '미리보기를 불러오지 못했습니다.' };
        }
        emit();
      }, delay);
    },
    reset() { if (timer) clearTimeout(timer); seq++; preview.state = empty(); },
  };
  return preview;
}

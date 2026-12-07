// 새 노드를 놓을 빈자리 — 이미 있는 노드와 겹치면 아래로 비켜 놓아, 새 노드가 다른 노드를 가리지 않게 한다.
import { NODE_W, nodeHeight } from './graph';
import type { GNode } from './types';

/** 노드 사이에 둘 여백 */
const GAP = 24;

/** (x, y) 에 놓을 새 노드(높이 h)가 겹치지 않는 자리 — 겹치면 그 노드 아래로 내려 다시 본다 */
export function freeSpot(nodes: Pick<GNode, 'x' | 'y' | 'type' | 'cfg'>[], x: number, y: number, h = 80): { x: number; y: number } {
  let top = y;
  for (let tries = 0; tries < 50; tries++) {
    const hit = nodes.find((n) => x < n.x + NODE_W + GAP && n.x < x + NODE_W + GAP && top < n.y + nodeHeight(n as GNode) + GAP && n.y < top + h + GAP);
    if (!hit) return { x, y: top };
    top = hit.y + nodeHeight(hit as GNode) + GAP;
  }
  return { x, y: top };
}

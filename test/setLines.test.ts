// 값 설정 줄 · 들어갈 때 비우기의 관리자 화면 쪽(lib/setLines.ts, 명세 CTX-04 · 06) — 카드 요약 · 줄 더하기 · 옮기기 · 옛 모양 읽기 · 판 비교.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { diffGraphs } from '@/lib/graphDiff';
import { addClearLine, addSetLine, clearBadge, clearChoices, editClearLine, editSetLine, ensureLines, moveLine, removeLine, setSummary, withScope } from '@/lib/setLines';
import type { GNode, Graph } from '@/lib/types';

test('옛 모양 { key, value } 는 한 줄로 읽고, 손대기 전까지 그대로 둔다', () => {
  const c: Record<string, unknown> = { key: 'role', value: '광고주' };
  assert.equal(setSummary(c), 'role = 광고주');
  assert.deepEqual(c, { key: 'role', value: '광고주' }, '읽기만 해서는 모양이 바뀌지 않는다');
});

test('줄을 고치면 { lines } 로 바꾸고 key · value 를 뺀다', () => {
  const c: Record<string, unknown> = { key: 'role', value: '' };
  editSetLine(c, 0, { value: '광고주' });
  assert.deepEqual(c, { lines: [{ op: 'set', key: 'role', value: '광고주' }] });
});

test('[+ 값 넣기] · [+ 비우기]로 줄을 더하고, 20줄에서 멈춘다', () => {
  const c: Record<string, unknown> = { key: 'a', value: '1' };
  addClearLine(c); addSetLine(c);
  assert.deepEqual(c.lines, [{ op: 'set', key: 'a', value: '1' }, { op: 'clear', keys: [] }, { op: 'set', key: '', value: '' }]);
  for (let i = 0; i < 30; i++) addSetLine(c);
  assert.equal((c.lines as unknown[]).length, 20);
});

test('줄 위 · 아래로 옮기기와 지우기 — 끝을 넘으면 그대로', () => {
  const c: Record<string, unknown> = { lines: [{ op: 'set', key: 'a', value: '1' }, { op: 'set', key: 'b', value: '2' }, { op: 'clear', keys: ['a'] }] };
  moveLine(c, 2, -1);
  assert.deepEqual((c.lines as { key?: string; op: string }[]).map((l) => l.key ?? l.op), ['a', 'clear', 'b']);
  moveLine(c, 0, -1); moveLine(c, 2, 1);
  assert.deepEqual((c.lines as { key?: string; op: string }[]).map((l) => l.key ?? l.op), ['a', 'clear', 'b']);
  removeLine(c, 0);
  assert.equal((c.lines as unknown[]).length, 2);
});

test('카드 요약 — 앞 두 줄, 나머지는 「외 n줄」', () => {
  const c = { lines: [{ op: 'set', key: 'role', value: '광고주' }, { op: 'clear', keys: ['a', 'b', 'c', 'd', 'e', 'f', 'g'] }, { op: 'clear', scope: 'flow', keep: ['role'] }, { op: 'set', key: 'x', value: '' }] };
  assert.equal(setSummary(c), 'role = 광고주 · 비우기 7개 외 2줄');
  assert.equal(setSummary({ lines: [{ op: 'clear', scope: 'all' }] }), '비우기 · 시스템 값 빼고 전부');
  assert.equal(setSummary({ lines: [{ op: 'clear', scope: 'flow', keep: ['a', 'b'] }] }), '비우기 · 이 흐름 값 · 남김 2');
  assert.equal(setSummary({ lines: [] }), '줄 없음');
});

test('들어갈 때 비우기 카드 표시', () => {
  assert.equal(clearBadge(undefined), '');
  assert.equal(clearBadge({ keys: ['a', 'b', 'c', 'd', 'e', 'f', 'g'] }), '들어갈 때 비움 · 7');
  assert.equal(clearBadge({ scope: 'flow' }), '들어갈 때 비움 · 이 흐름 값');
});

test('범위 바꾸기 — 남길 이름은 범위끼리만 옮기고, 남길 이름이 없으면 keep 없이 저장', () => {
  assert.deepEqual(withScope({ keys: ['a'] }, 'flow'), { scope: 'flow', keep: [] });
  assert.deepEqual(withScope({ scope: 'flow', keep: ['a'] }, 'all'), { scope: 'all', keep: ['a'] });
  assert.deepEqual(withScope({ scope: 'all', keep: ['a'] }, 'keys'), { keys: [] });
  const c: Record<string, unknown> = { lines: [{ op: 'clear', keys: [] }] };
  editClearLine(c, 0, { scope: 'flow', keep: [] });
  assert.deepEqual(c.lines, [{ op: 'clear', scope: 'flow' }]);
});

test('비우기에서 고를 이름 — sys_ 는 빼고 겹치지 않게', () => {
  assert.deepEqual(clearChoices(['role', 'sys_channel', 'goal', 'role', '']), ['goal', 'role']);
});

test('판 비교 — 줄 목록과 들어갈 때 비우기를 칸 하나씩으로, 옛 모양 → 같은 줄은 바뀐 것이 아님', () => {
  const node = (cfg: Record<string, unknown>, clear?: GNode['clear']): GNode => ({ id: 'n1', type: 'set', title: '값', x: 0, y: 0, cfg, ...(clear ? { clear } : {}) } as GNode);
  const g = (n: GNode): Graph => ({ nodes: [n], edges: [] } as unknown as Graph);
  const old = { key: 'role', value: '광고주' }, same: Record<string, unknown> = { ...old };
  ensureLines(same);
  assert.equal(diffGraphs(g(node(old)), g(node(same))).same, true);
  const after = { lines: [{ op: 'set', key: 'role', value: '광고주' }, { op: 'clear', keys: ['goal'] }] };
  const d = diffGraphs(g(node(old)), g(node(after, { scope: 'flow' })));
  assert.deepEqual(d.changed[0].fields.map((f) => [f.key, f.before, f.after]), [
    ['값 설정 줄', '1. role = 광고주', '1. role = 광고주 / 2. 비우기 goal'],
    ['들어갈 때 비우기', '(없음)', '비우기 · 이 흐름 값'],
  ]);
});

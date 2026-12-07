// 저장 이름 바꾸기 — 바꾼 이름 짝짓기, 같은 흐름에서 쓰는 곳 찾기 · 바꾸기, 한 글자씩 바꿀 때 처음 이름 기억하기.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { GB } from '@/lib/graph';
import { RN, currentRename, pairRename, renamePlaces, renameUses, resetRenameTrack, trackRename } from '@/lib/renameRefs';
import type { Bot, Flow } from '@/lib/types';

const botOf = (flows: Flow[]): Bot => ({ id: 'b', name: '봇', desc: '', channels: [], intents: [], entities: [], contexts: [], flows, tools: [], nlu: { ok: 0.6, ask: 0.4 } } as unknown as Bot);
function sample() {
  const b = GB();
  const s = b.n('start', '시작', { intent: '' }, 0, 0);
  const ask = b.n('choice', '종류 묻기', { text: '고르세요', saveTo: 'kind', options: [{ label: '개인' }, { label: '법인' }] }, 300, 0);
  const cond = b.n('condition', '종류 분기', { branches: [{ name: '개인', rows: [{ target: 'kind', op: 'eq', value: '개인' }] }] }, 600, 0);
  const msg = b.n('message', '안내', { text: '{kind} 고객님, {kindness}' }, 900, 0);
  const set = b.n('set', '저장', { key: 'note', value: '{kind}' }, 1200, 0);
  b.e(s, '다음', ask); b.e(ask, '개인', cond); b.e(cond, '개인', msg); b.e(msg, '다음', set);
  const f = { id: 'f', name: '흐름', kind: '일반', active: true, graph: b.g, saved: b.g, savedName: '흐름', live: null } as unknown as Flow;
  return { f, bot: botOf([f]), ask, msg };
}

test('바꾼 이름 짝짓기 — 이름 하나와 딸린 변수, 둘 이상 · 지우기는 묻지 않음', () => {
  assert.deepEqual(pairRename(['kind'], ['type']), { kind: 'type' });
  assert.deepEqual(pairRename(['cat', 'cat_label', 'x'], ['grp', 'grp_label', 'x']), { cat: 'grp', cat_label: 'grp_label' });
  assert.equal(pairRename(['a', 'b'], ['c', 'd']), null);
  assert.equal(pairRename(['a'], []), null);
});

test('쓰는 곳 찾기 · 바꾸기 — 조건 · 문구 · 값의 {이름}, 비슷한 이름은 건드리지 않음', () => {
  const { f, bot } = sample();
  const ask = f.graph.nodes.find((n) => n.type === 'choice')!;
  ask.cfg.saveTo = 'cust_type';
  const map = { kind: 'cust_type' };
  assert.deepEqual(renamePlaces(f, map, bot).map((p) => `${p.title}/${p.where}`), ['종류 분기/조건 「개인」', '안내/문구', '저장/값']);
  f.graph.nodes.forEach((n) => renameUses(n, map));
  const by = (t: string) => f.graph.nodes.find((n) => n.title === t)!.cfg;
  assert.equal(by('종류 분기').branches[0].rows[0].target, 'cust_type');
  assert.equal(by('안내').text, '{cust_type} 고객님, {kindness}');
  assert.equal(by('저장').value, '{cust_type}');
});

test('한 글자씩 바꿔도 처음 이름 → 지금 이름으로 묻고, 원래 이름으로 돌아오면 묻지 않음', () => {
  const { f, bot } = sample();
  const ask = f.graph.nodes.find((n) => n.type === 'choice')!;
  resetRenameTrack(f, bot);
  for (const v of ['kin', '', 'ty', 'type']) { ask.cfg.saveTo = v; trackRename(f, bot); }
  const r = currentRename(f, bot);
  assert.deepEqual(r?.map, { kind: 'type' });
  assert.equal(r?.places.length, 3);
  ask.cfg.saveTo = 'kind'; trackRename(f, bot);
  assert.equal(currentRename(f, bot), null);
  RN.pending = null;
});

test('옛 이름을 다른 노드가 아직 만들면 쓰는 곳은 그대로 맞으므로 묻지 않음', () => {
  const { f, bot } = sample();
  const b2 = { id: 'n2', type: 'set', title: '다시 저장', cfg: { key: 'kind', value: '개인' }, x: 0, y: 0 };
  f.graph.nodes.push(b2 as never);
  const ask = f.graph.nodes.find((n) => n.type === 'choice')!;
  resetRenameTrack(f, bot);
  ask.cfg.saveTo = 'type'; trackRename(f, bot);
  assert.equal(currentRename(f, bot), null);
});

test('목록 틀의 {_id} 는 고른 값(항목 값)이라, 같은 이름의 변수를 바꿔도 그대로 둔다', () => {
  const b = GB();
  const list = b.n('list', '고르기', { from: 'manual', fields: [{ key: 'name', label: '이름', type: 'text' }], rows: [{ name: 'A' }], html: '<b data-id="{_id}">{name} {_no} {who}</b>', css: '', pick: 'next' }, 0, 0);
  renameUses(b.g.nodes.find((n) => n.id === list)!, { _id: 'picked_id', who: 'customer' });
  assert.equal(b.g.nodes.find((n) => n.id === list)!.cfg.html, '<b data-id="{_id}">{name} {_no} {customer}</b>');
});

test('쓰는 곳 바꾸기 — {이름|조사} 꼴도 조사를 둔 채 이름만 바꿈', () => {
  const b = GB();
  const id = b.n('message', '안내', { text: '{kind|으로} 진행 · {kind|을} 확인' }, 0, 0);
  const msg = b.g.nodes.find((n) => n.id === id)!;
  renameUses(msg, { kind: 'type' });
  assert.equal(msg.cfg.text, '{type|으로} 진행 · {type|을} 확인');
});

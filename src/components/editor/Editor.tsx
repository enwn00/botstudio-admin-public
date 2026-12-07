'use client';

import { Fragment, useEffect } from 'react';
import { addNodeAtCenter, applyRename, deleteSel, dismissRename, go, markDirty, redo, saveFlow, undo, layout } from '@/lib/actions';
import { currentRename, resetRenameTrack } from '@/lib/renameRefs';
import { PALETTE, TYPES } from '@/lib/catalog';
import { gkey, versionLabel } from '@/lib/graph';
import { kindLabel, kindTone } from '@/lib/labels';
import { errCount, warnCount } from '@/lib/rules';
import { ED, S, curBot, curFlow, emit, type RightTab } from '@/lib/store';
import { openVersions } from '@/lib/versions';
import Canvas from './Canvas';
import Inspector from './Inspector';
import ListModal from './ListModal';
import { LM } from '@/lib/listEdit';
import WebModal from './WebModal';
import { WM } from '@/lib/webEdit';
import ChartModal from './ChartModal';
import { CM } from '@/lib/chartEdit';
import FormModal from './FormModal';
import { FM } from '@/lib/formEdit';
import { AiPanel, ProblemsPanel, TestPanel, VarsPanel } from './Panels';
import { BotTestBar } from '../BotTest';

export default function Editor() {
  const f = curFlow(), bot = curBot();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (S.route !== 'editor' || S.modal || LM.open || WM.open || FM.open || CM.open) return;
      const t = e.target as HTMLElement | null;
      const typing = t && t.closest ? t.closest('input, textarea, select, [contenteditable]') : null;
      const mod = e.metaKey || e.ctrlKey, key = e.key.toLowerCase();
      if (mod && key === 's') { e.preventDefault(); void saveFlow(); return; }
      if (typing) return;
      if (mod && key === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return; }
      if (mod && key === 'y') { e.preventDefault(); redo(); return; }
      if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); deleteSel(); return; }
      if (e.key === 'Escape') { ED.sel = null; emit(); }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  // 흐름을 열 때 지금 저장 이름을 기준으로 잡는다 — 첫 글자를 바꾸기 전 이름을 알아야 「쓰는 곳도 바꿀까요?」를 물을 수 있다
  useEffect(() => { const fl = curFlow(); if (fl) resetRenameTrack(fl, curBot()); }, [f?.id]);

  if (!f) return <div className="loading">이 봇에 그 시나리오가 없습니다. <button className="btn sm" onClick={() => go('flows')}>목록으로</button></div>;
  const v = versionLabel(f), e = errCount(f, bot), w = warnCount(f, bot);
  const rename = currentRename(f, bot);
  const tab = (t: RightTab) => { ED.tab = t; emit(); };
  // 운영 중인 버전과 그래프가 같고 저장 안 한 변경도 없으면 공개할 것이 없다
  const same = !!f.live && !f.dirty && gkey(f.graph) === gkey(f.live.graph);
  const tabs: [RightTab, React.ReactNode][] = [['props', '설정'], ['test', '테스트'], ['problems', <Fragment key="problems">문제{e > 0 && <span className="chip err">{e}</span>}</Fragment>], ['vars', '변수'], ['ai', <span key="ai" className="chip new">AI</span>]];

  return (
    <div className="ed">
      <div className="ed-top">
        <div className="crumb">
          <button className="back" onClick={() => go('flows')} title={`${bot.name} 시나리오 목록으로`}>← {bot.name} · 시나리오</button>
          <input className="ctl" value={f.name} aria-label="시나리오 이름" onFocus={() => { ED.undoArmed = true; }} onChange={(ev) => { f.name = ev.target.value; markDirty(); emit(); }} />
          <span className={'chip' + kindTone(f.kind)}>{kindLabel(f.kind)}</span>
        </div>
        <span><span className={'chip ' + v.tone}>{v.text}</span> {f.dirty ? <span className="chip warn">저장 안 됨</span> : <span className="chip">저장됨</span>} <button className={'btn xs' + (e ? ' danger' : '')} onClick={() => tab('problems')}>오류 {e} · 확인 {w}</button></span>
        <span className="sp" />
        <button className="btn sm" onClick={undo} disabled={!ED.undo.length} title={ED.undo.length ? '되돌리기 (⌘/Ctrl+Z)' : '되돌릴 것이 없습니다'} aria-label="되돌리기">↶</button>
        <button className="btn sm" onClick={redo} disabled={!ED.redo.length} title={ED.redo.length ? '다시 하기 (⇧⌘/Ctrl+Z)' : '다시 할 것이 없습니다'} aria-label="다시 하기">↷</button>
        <button className="btn sm" onClick={() => void layout()} disabled={ED.layoutBusy} aria-busy={ED.layoutBusy}>{ED.layoutBusy ? '정렬 중…' : '자동 정렬'}</button>
        <button className="btn sm mark" onClick={() => tab('ai')} title="문장으로 시나리오를 만들거나 고칩니다">말로 만들기</button>
        <button className="btn sm" onClick={() => { S.modal = { kind: 'export' }; emit(); }} title="이 시나리오를 JSON으로 내보냅니다">내보내기</button>
        <button className="btn sm" onClick={() => tab('test')}>테스트</button>
        <button className="btn sm" onClick={() => void openVersions(f.id)} title="공개한 판과 지금 초안을 견주고, 이전 판으로 되돌립니다">판 비교</button>
        <button className="btn sm" onClick={() => void saveFlow()} disabled={S.saving || !f.dirty} title={f.dirty ? undefined : '저장된 그대로라 저장할 것이 없습니다'}>{S.saving ? '저장 중…' : '저장'}</button>
        <button className="btn sm pri" disabled={same} title={same ? '운영 중인 버전과 같아 공개할 것이 없습니다' : '이 시나리오를 공개합니다'} onClick={() => { S.modal = { kind: 'publish', flow: f.id, memo: '' }; emit(); }}>공개</button>
      </div>
      <BotTestBar />
      {rename && (
        <div className="notice warn ed-rename" role="status">
          <span>
            저장 이름을 바꿨습니다: {Object.entries(rename.map).slice(0, 1).map(([a, b]) => <b key={a}>「{a}」 → 「{b}」</b>)}. 같은 흐름에서 옛 이름을 쓰는 곳 {rename.places.length}곳도 바꿀까요?
            <small> {rename.places.slice(0, 4).map((p) => `${p.title} › ${p.where}`).join(' · ')}{rename.places.length > 4 ? ` 외 ${rename.places.length - 4}곳` : ''}</small>
          </span>
          <span className="sp" />
          <button className="btn xs pri" onClick={applyRename}>쓰는 곳도 바꾸기</button>
          <button className="btn xs" onClick={dismissRename}>그대로 두기</button>
        </div>
      )}
      <div className="ed-body">
        <aside className="palette" aria-label="노드 추가">
          {PALETTE.map(([group, types]) => (
            <div key={group}>
              <h4>{group}</h4>
              {types.map((t) => (
                <button key={t} type="button" className={'pal cat-' + TYPES[t].cat} draggable title={TYPES[t].desc}
                  onDragStart={(ev) => { ev.dataTransfer.setData('text/plain', t); ev.dataTransfer.effectAllowed = 'copy'; }}
                  onClick={() => addNodeAtCenter(t)}>
                  <span className="ic">{TYPES[t].icon}</span>{TYPES[t].label}
                </button>
              ))}
            </div>
          ))}
          <p className="help">누르거나 캔버스로 끌어 놓습니다. 노드를 고른 채 누르면 비어 있는 첫 출구에 이어 붙습니다.</p>
        </aside>
        <Canvas />
        <aside className="rpanel">
          <div className="rtabs" role="tablist">
            {tabs.map(([k, label]) => <button key={k} role="tab" type="button" aria-selected={ED.tab === k} onClick={() => tab(k)}>{label}</button>)}
          </div>
          <div className="rbody">
            {ED.tab === 'props' && <Inspector />}
            {ED.tab === 'test' && <TestPanel />}
            {ED.tab === 'problems' && <ProblemsPanel />}
            {ED.tab === 'vars' && <VarsPanel />}
            {ED.tab === 'ai' && <AiPanel />}
          </div>
        </aside>
            </div>
      {WM.open && <WebModal />}
      {CM.open && <ChartModal />}
      {FM.open && <FormModal />}
      {/* 목록 설정 창은 입력 폼 설정 창의 목록 항목에서도 열리므로 그 위에 둔다 */}
      {LM.open && <ListModal />}
    </div>
  );
}

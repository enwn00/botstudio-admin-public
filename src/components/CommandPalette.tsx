'use client';

// ⌘K(Ctrl+K) 찾기 · 이동 창 — 메뉴 · 시나리오 · 노드로 바로 간다. 기능은 이동뿐이고, 저장 안 한 변경이 있으면 go() 가 먼저 묻는다.
import { useEffect, useMemo, useRef, useState } from 'react';
import { go, gotoNode } from '@/lib/actions';
import { cmdItems, cmdSearch, type CmdItem, type CmdItemMenus } from '@/lib/cmdk';
import { S, curBot } from '@/lib/store';

const KIND = { menu: '메뉴', flow: '시나리오', node: '노드' } as const;

export function CommandPalette({ menus, hasBot }: { menus: CmdItemMenus; hasBot: boolean }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [at, setAt] = useState(0);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setOpen((o) => !o); setQ(''); setAt(0); }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);
  useEffect(() => { if (open) input.current?.focus(); }, [open]);

  const all = useMemo(() => (open ? cmdItems(menus, hasBot ? curBot() : undefined) : []), [open, menus, hasBot]);
  const hits = useMemo(() => cmdSearch(all, q), [all, q]);
  if (!open) return null;

  const pick = (i: CmdItem | undefined) => {
    if (!i) return;
    setOpen(false);
    if (i.kind === 'menu') go(i.route);
    else if (i.kind === 'flow') go('editor', i.flowId);
    else {
      if (S.route !== 'editor' || S.flowId !== i.flowId) go('editor', i.flowId);
      // 편집기가 그려지고 화면 맞춤이 끝난 뒤 그 노드로 옮긴다
      setTimeout(() => { if (S.route === 'editor' && S.flowId === i.flowId) gotoNode(i.nodeId); }, 120);
    }
  };

  return (
    <div className="cmdk-back" onMouseDown={(e) => { if (e.target === e.currentTarget) setOpen(false); }}>
      <div className="cmdk" role="dialog" aria-modal="true" aria-label="찾기 · 이동">
        <input ref={input} className="cmdk-in" placeholder="메뉴 · 시나리오 · 노드 이름으로 찾기" value={q} aria-label="찾을 말"
          aria-controls="cmdk-list" aria-activedescendant={hits[at] ? `cmdk-${at}` : undefined}
          onChange={(e) => { setQ(e.target.value); setAt(0); }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') { e.preventDefault(); setOpen(false); }
            else if (e.key === 'ArrowDown') { e.preventDefault(); setAt((x) => Math.min(x + 1, hits.length - 1)); }
            else if (e.key === 'ArrowUp') { e.preventDefault(); setAt((x) => Math.max(x - 1, 0)); }
            else if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); pick(hits[at]); }
          }} />
        <ul className="cmdk-list" id="cmdk-list" role="listbox">
          {hits.map((i, k) => (
            <li key={i.kind + i.label + k} id={`cmdk-${k}`} role="option" aria-selected={k === at} className={k === at ? 'on' : undefined}
              onMouseEnter={() => setAt(k)} onMouseDown={(e) => { e.preventDefault(); pick(i); }}>
              <span className="k">{KIND[i.kind]}</span><b>{i.label}</b><small>{i.group}</small>
            </li>
          ))}
          {!hits.length && <li className="none">맞는 것이 없습니다</li>}
        </ul>
        <p className="cmdk-foot">↑↓ 고르기 · Enter 이동 · Esc 닫기</p>
      </div>
    </div>
  );
}

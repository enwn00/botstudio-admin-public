'use client';

// 값 설정 노드의 줄 목록 · 「들어갈 때 비우기」 영역(4-CTX, 명세 CTX-06 · CTX-03). 모양은 조건 노드의 분기 카드(.brcard) · 칩 · 스위치를 그대로 쓴다.
import { useState } from 'react';
import { armUndo, markDirty, mutate } from '@/lib/actions';
import { CLEAR_SCOPE_NAMES, SET_LIMITS, clearOf, setLines, type ClearSpec } from '@/lib/rules';
import { addClearLine, addSetLine, canAddLine, clearToSave, editClearLine, editSetLine, moveLine, removeLine, scopeOf, withScope } from '@/lib/setLines';
import { ED, emit } from '@/lib/store';
import type { GNode } from '@/lib/types';

/** 글자 칸 — 칸에 들어갈 때 되돌리기 지점을 한 번 남기고, 칠 때마다 고친다(Inspector 의 text 와 같은 방식) */
const typed = (value: string, set: (v: string) => void) => ({
  value: value ?? '',
  onFocus: () => { ED.undoArmed = true; },
  onChange: (e: React.ChangeEvent<HTMLInputElement>) => { armUndo(); set(e.target.value); markDirty(); emit(); },
});

/** 이름 여러 개 고르기 — 고른 것은 칩, 아래 검색 칸에서 이 봇 변수 목록만 찾아 더한다(없는 이름은 칠 수 없다) */
function NamePicker({ label, picked, choices, onChange, max }: { label: string; picked: string[]; choices: string[]; onChange: (next: string[]) => void; max: number }) {
  const [q, setQ] = useState('');
  const query = q.trim().toLowerCase();
  const found = query ? choices.filter((k) => !picked.includes(k) && k.toLowerCase().includes(query)).slice(0, 8) : [];
  const full = picked.length >= max;
  return (
    <div className="f">
      <span>{label} <small className="help">{picked.length} / {max}</small></span>
      {picked.length > 0 && (
        <div className="checks" aria-label={`${label} 목록`}>
          {picked.map((k) => <span key={k} className="chip">{k}<button type="button" className="linkbtn" aria-label={`${k} 빼기`} onClick={() => onChange(picked.filter((x) => x !== k))}>×</button></span>)}
        </div>
      )}
      <input className="ctl sm mono" value={q} disabled={full} placeholder={full ? `${max}개까지 고를 수 있습니다` : '변수 이름 찾기'} aria-label={`${label} 찾기`} onChange={(e) => setQ(e.target.value)} />
      {query && (found.length
        ? <div className="checks">{found.map((k) => <button key={k} type="button" className="btn xs" onClick={() => { onChange([...picked, k]); setQ(''); }}>+ {k}</button>)}</div>
        : <span className="help">이 봇 변수 목록에 맞는 이름이 없습니다{choices.length ? '' : ' — 변수 화면에 먼저 등록하세요'}.</span>)}
    </div>
  );
}

/** 비우기 범위 고르기 + 고른 이름 또는 남길 이름 */
function ClearFields({ spec, choices, onChange, idPrefix }: { spec: ClearSpec; choices: string[]; onChange: (next: ClearSpec) => void; idPrefix: string }) {
  const scope = scopeOf(spec);
  return (
    <>
      <label className="f">범위
        <select className="ctl sm" aria-label={`${idPrefix} 비우기 범위`} value={scope} onChange={(e) => onChange(withScope(spec, e.target.value as typeof scope))}>
          {(Object.keys(CLEAR_SCOPE_NAMES) as (keyof typeof CLEAR_SCOPE_NAMES)[]).map((k) => <option key={k} value={k}>{CLEAR_SCOPE_NAMES[k]}</option>)}
        </select>
        <span className="help">{scope === 'keys' ? '고른 이름과 거기 딸린 표시명 · 개수 같은 값을 비웁니다.' : scope === 'flow' ? '이 흐름(모듈 안이면 그 모듈)이 만드는 값을 모두 비웁니다. 바깥에서 넘어온 값은 남습니다.' : '지금 대화의 값을 모두 비웁니다. 「sys_」 시스템 값은 남습니다.'}</span>
      </label>
      {'keys' in spec
        ? <NamePicker label="비울 이름" picked={spec.keys} choices={choices} max={SET_LIMITS.keys} onChange={(keys) => onChange({ keys })} />
        : <NamePicker label="남길 이름(선택)" picked={spec.keep} choices={choices} max={SET_LIMITS.keys} onChange={(keep) => onChange({ scope: spec.scope, keep })} />}
    </>
  );
}

/** 값 설정 노드 설정 — 줄 목록과 [+ 값 넣기] · [+ 비우기] */
export function SetLinesEditor({ c, choices }: { c: Record<string, unknown>; choices: string[] }) {
  const lines = setLines(c), more = canAddLine(c);
  return (
    <>
      <p className="help">위 줄부터 차례대로 실행합니다. 아래 줄 값에서 위 줄이 넣은 값을 {'{'}이름{'}'}으로 읽을 수 있습니다. {SET_LIMITS.lines}줄까지.</p>
      {lines.map((l, i) => (
        <div key={i} className="brcard">
          <header style={{ gridTemplateColumns: 'minmax(0, 1fr) auto' }}>
            <b>{i + 1}. {l.op === 'set' ? '값 넣기' : '비우기'}</b>
            <div className="mini-btns">
              <button type="button" aria-label={`${i + 1}번째 줄 위로`} disabled={i === 0} onClick={() => mutate(() => moveLine(c, i, -1))}>↑</button>
              <button type="button" aria-label={`${i + 1}번째 줄 아래로`} disabled={i === lines.length - 1} onClick={() => mutate(() => moveLine(c, i, 1))}>↓</button>
              <button type="button" aria-label={`${i + 1}번째 줄 지우기`} onClick={() => mutate(() => removeLine(c, i))}>×</button>
            </div>
          </header>
          {l.op === 'set' ? (
            <>
              <label className="f">저장 이름<input className="ctl sm mono" placeholder="예: retry_count" {...typed(l.key, (v) => editSetLine(c, i, { key: v.trim() }))} /></label>
              <label className="f">값 ({'{'}변수{'}'} 사용 가능, 비우면 빈 글자)<input className="ctl sm" {...typed(l.value, (v) => editSetLine(c, i, { value: v }))} /></label>
            </>
          ) : <ClearFields spec={l} choices={choices} idPrefix={`${i + 1}번째 줄`} onChange={(spec) => mutate(() => editClearLine(c, i, spec))} />}
        </div>
      ))}
      <div className="rowline">
        <button type="button" className="btn xs" disabled={!more} onClick={() => mutate(() => addSetLine(c))}>+ 값 넣기</button>
        <button type="button" className="btn xs" disabled={!more} onClick={() => mutate(() => addClearLine(c))}>+ 비우기</button>
        {!more && <span className="help">{SET_LIMITS.lines}줄까지입니다.</span>}
      </div>
    </>
  );
}

/** 「들어갈 때 비우기」 — 「○○ 설정」과 「출구」 사이 영역. 시작 노드에는 그리지 않는다(부르는 쪽이 거른다) */
export function EntryClear({ n, choices }: { n: GNode; choices: string[] }) {
  const spec = clearOf(n.clear);
  return (
    <div className="rsec">
      <h4>들어갈 때 비우기</h4>
      <label className="chopt-switch">
        <span className="switch"><input type="checkbox" aria-label="들어갈 때 비우기" checked={n.clear !== undefined} onChange={(e) => mutate(() => { if (e.target.checked) n.clear = { keys: [] }; else delete n.clear; })} /><span /></span>
        <span>{n.clear !== undefined ? '이 노드에 들어올 때마다 실행 전에 비웁니다' : '비우지 않습니다'}</span>
      </label>
      <p className="help">선이나 다른 흐름으로 들어올 때 비웁니다. 중간 질문 뒤 하던 단계로 돌아올 때와 폼 단계 이동은 들어온 것으로 치지 않습니다.</p>
      {n.clear !== undefined && <ClearFields spec={spec ?? { keys: [] }} choices={choices} idPrefix="들어갈 때" onChange={(next) => mutate(() => { n.clear = clearToSave(next); })} />}
    </div>
  );
}

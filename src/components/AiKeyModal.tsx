'use client';

// AI 봇 만들기 설정 창 — Claude 키(끝 4자리만 보임)와 모드. 위쪽 막대의 [AI 설정]으로 연다.
import { useEffect, useRef } from 'react';
import { AIK, AI_MODES, closeAiKeys, openAiKeys, deleteAiKey, keyInputProblem, keyLine, saveAiKey, setAiMode } from '@/lib/aiKeys';
import { emit, useStudio } from '@/lib/store';
import './ai-keys.css';

export function AiKeyButton() {
  useStudio();
  return <button type="button" className="btn sm ghost" aria-haspopup="dialog" aria-expanded={AIK.open} onClick={() => void openAiKeys()} title="AI 봇 만들기에 쓸 Claude 키와 모드">AI 설정</button>;
}

export default function AiKeyModal() {
  useStudio();
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!AIK.open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopImmediatePropagation(); closeAiKeys(); } };
    document.addEventListener('keydown', onKey, true);
    box.current?.querySelector<HTMLElement>('input, button')?.focus();
    return () => document.removeEventListener('keydown', onKey, true);
  }, [AIK.open]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!AIK.open) return null;
  const s = AIK.status;
  const problem = keyInputProblem(AIK.keyInput);
  return (
    <div className="modal-back" onMouseDown={(e) => { if (e.target === e.currentTarget) closeAiKeys(); }}>
      <div ref={box} className="modal" role="dialog" aria-modal="true" aria-labelledby="aik-title">
        <div className="modal-h">
          <div id="aik-title"><h2>AI 봇 만들기 설정</h2><p>AI 봇 만들기에만 쓰는 키입니다. 고객 대화의 답 만들기에 쓰는 서버 키와는 따로 둡니다.</p></div>
          <button className="x" aria-label="닫기" onClick={closeAiKeys}>×</button>
        </div>
        <div className="modal-b aik-body">
          {AIK.loading && <p className="help">불러오는 중…</p>}
          {AIK.error && <p className="tag-err" role="alert">{AIK.error}</p>}
          {s && (
            <>
              <section className="aik-now" aria-live="polite">
                <span>지금 쓰는 모드</span>
                <b className={s.effective ? '' : 'tag-err'}>{s.effectiveLabel}</b>
                {s.note && <p className="help">{s.note}</p>}
              </section>

              <fieldset className="aik-modes">
                <legend>모드</legend>
                {AI_MODES.map((m) => (
                  <label key={m.value} className={'aik-mode' + (s.mode === m.value ? ' on' : '')}>
                    <input type="radio" name="aik-mode" value={m.value} checked={s.mode === m.value} disabled={AIK.busy} onChange={() => void setAiMode(m.value)} />
                    <span><b>{m.label}</b><small>{m.help}{m.value === 'ollama' ? (s.ollama.on ? ` · 켜짐(${s.ollama.model ?? ''})` : ' · 지금 꺼짐') : ''}</small></span>
                  </label>
                ))}
              </fieldset>

              <form className="aik-key" onSubmit={(e) => { e.preventDefault(); void saveAiKey(); }}>
                <label htmlFor="aik-key-input">Claude API 키 <small className={s.key.saved ? 'chip ok' : 'chip'}>{keyLine(s)}</small></label>
                <div className="rowline">
                  <input id="aik-key-input" className="ctl mono" type="password" autoComplete="off" spellCheck={false} placeholder={s.key.saved ? '바꾸려면 새 키를 넣으세요' : 'sk-ant-…'}
                    value={AIK.keyInput} aria-invalid={!!problem} aria-describedby="aik-key-help" onChange={(e) => { AIK.keyInput = e.target.value; emit(); }} />
                  <button type="submit" className="btn pri" disabled={AIK.busy || !AIK.keyInput.trim() || !!problem} aria-busy={AIK.busy}>{s.key.saved ? '바꾸기' : '저장'}</button>
                  {s.key.saved && !AIK.confirmDel && <button type="button" className="btn danger" disabled={AIK.busy} onClick={() => { AIK.confirmDel = true; emit(); }}>지우기</button>}
                </div>
                {/* 지우기 확인 — 다른 확인처럼 관리자 화면 안에서 묻는다(브라우저 기본 창 대신) */}
                {s.key.saved && AIK.confirmDel && (
                  <div className="notice warn aik-confirm" role="alertdialog" aria-label="키 지우기 확인">
                    <span>저장한 키를 지울까요? 지우면 AI 봇 만들기는 Ollama 나 흉내 모드로 돕니다. 되돌릴 수 없고, 다시 쓰려면 키를 새로 넣어야 합니다.</span>
                    <span className="rowline"><button type="button" className="btn sm ghost" onClick={() => { AIK.confirmDel = false; emit(); }}>취소</button><button type="button" className="btn sm danger" disabled={AIK.busy} onClick={() => { AIK.confirmDel = false; void deleteAiKey(); }}>키 지우기</button></span>
                  </div>
                )}
                {problem && <p className="tag-err" role="alert">{problem}</p>}
                <p id="aik-key-help" className="help">키는 서버에 암호화해 두고, 화면 · 응답 · 기록에는 끝 4자리만 보입니다. 저장할 때 키가 맞는지 따로 확인하지 않습니다(비용이 들어서) — 처음 쓸 때 틀리면 알려 드립니다.</p>
              </form>
              <p className="help">AI 봇 만들기는 아직 실제 키로 품질을 재지 않았습니다.</p>
            </>
          )}
        </div>
        <div className="modal-f"><button className="btn ghost" onClick={closeAiKeys}>닫기</button></div>
      </div>
    </div>
  );
}

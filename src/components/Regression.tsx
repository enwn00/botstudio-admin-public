'use client';

// 대화 단위 회귀 시험 화면 — 봇 테스트 로그 창의 「시험으로 저장」과, 테스트 · 배포의 저장한 시험 목록(모두 돌리기 · 턴별 결과).
import { useEffect } from 'react';
import { REC, REG, REG_LIMITS, acceptResult, deleteRegression, loadRegressions, regSummary, runRegressions, saveRecorded, type RegTurnResult } from '@/lib/regression';
import { go } from '@/lib/actions';
import { curBot, emit, useStudio } from '@/lib/store';
import './regression.css';

/** 봇 테스트 로그 창 위 — 지금 대화를 시험으로 저장 */
export function RegressionSave({ busy }: { busy: boolean }) {
  useStudio();
  const turns = REC.steps.length;
  const can = !!REC.start && turns > 1 && !busy && !REG.saving;
  return (
    <form className="rg-save" onSubmit={(e) => { e.preventDefault(); if (can) void saveRecorded(REG.saveName); }}>
      <input className="ctl sm" aria-label="시험 이름" placeholder="시험 이름(예: 환불 묻기)" maxLength={REG_LIMITS.name} value={REG.saveName} onChange={(e) => { REG.saveName = e.target.value; emit(); }} />
      <button type="submit" className="btn xs" disabled={!can} title={turns > 1 ? `대화를 연 턴과 입력 ${turns - 1}개를 기대 응답 · 지나간 노드와 함께 저장합니다` : '입력을 하나 이상 보낸 뒤 저장할 수 있습니다'}>
        {REG.saving ? '저장 중…' : '시험으로 저장'}
      </button>
    </form>
  );
}

function TurnRow({ i, r }: { i: number; r: RegTurnResult }) {
  return (
    <li className={r.ok ? 'ok' : 'bad'}>
      <b>{i === 0 ? '대화 열기' : `${i}번째 입력`}</b> <span className={r.ok ? 'tag-ok' : 'tag-err'}>{r.ok ? '통과' : '실패'}</span>
      {!r.sayOk && (
        <div className="rg-cmp"><span>응답</span><div><small>기대</small><p>{r.expect.say.join(' / ') || '(없음)'}</p></div><div><small>받음</small><p>{r.got.say.join(' / ') || '(없음)'}</p></div></div>
      )}
      {!r.nodesOk && (
        <div className="rg-cmp"><span>지나간 노드</span><div><small>기대</small><p className="mono">{r.expect.nodes.join(' → ') || '(없음)'}</p></div><div><small>받음</small><p className="mono">{r.got.nodes.join(' → ') || '(없음)'}</p></div></div>
      )}
    </li>
  );
}

/** 테스트 · 배포 — 저장한 시험을 지금 초안으로 한꺼번에 다시 돌린다 */
export function RegressionPanel() {
  useStudio();
  const bot = curBot();
  useEffect(() => { void loadRegressions(); }, [bot?.id]);
  const sum = regSummary();
  const running = REG.running !== null;
  return (
    <div className="card rg-card">
      <h3>대화 시험 <span className="chip">{REG.list.length}개</span>
        {sum.ran > 0 && <span className={'chip ' + (sum.passed === sum.ran ? 'ok' : 'warn')}>통과 {sum.passed}/{sum.ran}</span>}
      </h3>
      <p>봇 테스트에서 저장한 대화를 지금 초안으로 다시 돌려, 턴마다 응답과 지나간 노드가 그때와 같은지 봅니다. 바뀐 것이 의도한 것이면 [지금 결과를 기대값으로]를 누르세요.</p>
      {REG.error && <p className="tag-err" role="alert">{REG.error}</p>}
      {REG.loading ? <p className="help">불러오는 중…</p> : !REG.list.length ? (
        <p className="help">저장한 시험이 없습니다. 흐름 지도나 편집기의 [봇 테스트]에서 대화한 뒤 분석 로그의 [시험으로 저장]을 누르세요. <button type="button" className="btn xs" onClick={() => go('flowmap')}>흐름 지도로</button></p>
      ) : (
        <ul className="rg-list">
          {REG.list.map((t) => {
            const r = REG.results[t.id], open = REG.open === t.id;
            return (
              <li key={t.id}>
                <div className="rg-row">
                  <b>{t.name}</b> <small>{t.steps.length}턴 · {t.updated}</small>
                  <span className="sp" />
                  {REG.running === t.id ? <span className="chip" role="status">돌리는 중…</span>
                    : r ? <button type="button" className={'chip ' + (r.ok ? 'ok' : 'err')} aria-expanded={open} onClick={() => { REG.open = open ? null : t.id; emit(); }}>{r.ok ? '통과' : `실패 ${r.turns.filter((x) => !x.ok).length || ''}`.trim()} <small>{r.ranAt}</small></button>
                      : <span className="chip">돌리기 전</span>}
                  <button type="button" className="btn xs" disabled={running} onClick={() => void runRegressions([t.id])}>돌리기</button>
                  <button type="button" className="btn xs ghost" disabled={running} aria-label={`「${t.name}」 시험 지우기`} onClick={() => { if (window.confirm(`「${t.name}」 시험을 지울까요?`)) void deleteRegression(t.id); }}>지우기</button>
                </div>
                {r && open && (
                  <div className="rg-detail">
                    {r.error && <p className="tag-err">{r.error}</p>}
                    <ol className="rg-turns">{r.turns.map((x, i) => <TurnRow key={i} i={i} r={x} />)}</ol>
                    {!r.ok && !r.error && <button type="button" className="btn xs" onClick={() => void acceptResult(t.id)}>지금 결과를 기대값으로</button>}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <div className="rg-foot">
        <button type="button" className="btn sm pri" disabled={!REG.list.length || running} aria-busy={running} onClick={() => void runRegressions()}>{running ? '돌리는 중…' : '모두 돌리기'}</button>
        <small>인증번호 · 날짜처럼 할 때마다 바뀌는 답이 있으면 실패로 보일 수 있습니다.</small>
      </div>
    </div>
  );
}

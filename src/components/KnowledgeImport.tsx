'use client';

// 지식(문서) — 웹 주소 가져오기 칸, 문서의 출처 줄과 [다시 가져오기]
import { KNOW, draftChanged, type KnowledgeDoc } from '@/lib/knowledge';
import { IMPORT_LIMITS, KIMP, importUrl, refetchDoc, sourceLabel, urlProblem } from '@/lib/knowledgeImport';
import { emit, useStudio } from '@/lib/store';
import './knowledge-import.css';

/** 머리 버튼 — 웹 주소 칸을 연다 */
export function KnowledgeUrlButton() {
  useStudio();
  return <button type="button" className="btn" disabled={KNOW.busy} aria-expanded={KIMP.open} onClick={() => { KIMP.open = !KIMP.open; emit(); }}>웹 주소 가져오기</button>;
}

/** 웹 주소 칸 — 본문만 골라 마크다운 초안으로 */
export function KnowledgeUrlForm() {
  useStudio();
  if (!KIMP.open) return null;
  const problem = KIMP.url.trim() ? urlProblem(KIMP.url) : '';
  return (
    <form className="card ki-url" onSubmit={(e) => { e.preventDefault(); void importUrl(); }}>
      <h3>웹 주소에서 가져오기</h3>
      <p className="help">페이지의 본문(메뉴 · 바닥글 빼고)을 마크다운 초안으로 넣습니다. 나중에 [다시 가져오기]로 바뀐 내용을 받을 수 있습니다. 로그인해야 보이는 페이지, 글을 나중에 불러오는 페이지, 회사 안 주소는 가져올 수 없습니다.</p>
      <div className="rowline">
        <input className="ctl" type="url" inputMode="url" aria-label="가져올 웹 주소" placeholder="https://example.com/guide" maxLength={IMPORT_LIMITS.urlChars} value={KIMP.url} aria-invalid={!!problem} onChange={(e) => { KIMP.url = e.target.value; emit(); }} autoFocus />
        <button type="submit" className="btn pri" disabled={KNOW.busy || !KIMP.url.trim() || !!problem} aria-busy={KNOW.busy}>{KNOW.busy ? '가져오는 중…' : '가져오기'}</button>
        <button type="button" className="btn ghost" onClick={() => { KIMP.open = false; emit(); }}>닫기</button>
      </div>
      {problem && <p className="tag-err" role="alert">{problem}</p>}
    </form>
  );
}

/** 목록의 출처 표시 */
export function SourceChip({ doc }: { doc: KnowledgeDoc }) {
  const s = sourceLabel(doc);
  return s ? <span className="chip ki-chip" title={s.text}>{s.chip}</span> : null;
}

/** 고치기 카드의 출처 줄 — 웹 주소면 [다시 가져오기] */
export function KnowledgeSourceLine({ doc }: { doc: KnowledgeDoc }) {
  useStudio();
  const s = sourceLabel(doc);
  if (!s) return null;
  const url = doc.source?.kind === 'url' ? doc.source.url : null;
  return (
    <p className="ki-src">
      <span className="chip">{s.chip}</span>
      {url ? <a href={url} target="_blank" rel="noreferrer noopener" className="mono">{url}</a> : <span className="mono">{doc.source?.name}</span>}
      {doc.source?.at && <small>{doc.source.at} {url ? '가져옴' : '올림'}</small>}
      {url && (
        <button type="button" className="btn xs" disabled={KNOW.busy} title="초안 본문을 지금 페이지 내용으로 바꿉니다. 제목과 공개본은 그대로입니다"
          onClick={() => { if (!draftChanged() || window.confirm('저장하지 않은 고침이 있습니다. 다시 가져오면 초안 본문이 페이지 내용으로 바뀝니다. 계속할까요?')) void refetchDoc(doc.id); }}>
          {KNOW.busy ? '가져오는 중…' : '다시 가져오기'}
        </button>
      )}
    </p>
  );
}

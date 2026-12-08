'use client';

// 목록 설정 창 — 왼쪽은 ① 데이터 ② 보이는 모양 ③ 안내 문구 ④ 누르면, 오른쪽은 실제로 그린 고객 화면 미리보기와 「저장되는 것」.
// [편집 완료]는 노드에 넣고 닫기만 한다(서버 저장은 편집기의 [저장]). [변경 취소]는 열 때의 값으로 되돌린다.
import { useRef } from 'react';
import { allParts, partById } from '@/lib/catalog';
import { FIELD_TYPE_LABELS, LAYOUT_LABELS, LIST_LIMITS, LIST_LAYOUTS, listCfgErrors, templateTokens, type CodeMap, type FieldType, type ListField } from '@/lib/list';
import { LM, applyDefault, autoRows, callSampleTool, cancelListEdit, commitListEdit, fieldKey, fieldsOf, fillFromSource, listPreview, schedulePreview, setDraft, setLayout, summaryOf } from '@/lib/listEdit';
import { allVars } from '@/lib/rules';
import { curFlow, emit } from '@/lib/store';
import type { Cfg } from '@/lib/types';
import SettingsModal, { PreviewPane } from './SettingsModal';

const TYPES = Object.keys(FIELD_TYPE_LABELS) as FieldType[];

export default function ListModal() {
  const html = useRef<HTMLTextAreaElement>(null);
  const c = LM.draft, f = curFlow();
  if (!f) return null;
  const fields = fieldsOf(c);
  const maps: CodeMap[] = Array.isArray(c.maps) ? c.maps : [];
  const errors = listCfgErrors(c, `「${LM.title}」`);
  const vars = allVars(f);
  const listVars = Object.values(vars).filter((v) => v.type === 'list');
  const tokens = ['_no', ...fields.map((x) => x.key), ...maps.map((m) => `${m.field}_label`)];
  const unknown = templateTokens(String(c.html ?? '')).filter((t) => !tokens.includes(t) && t !== 'no' && !vars[t]);
  const insert = (tok: string) => {
    const ta = html.current, text = `{${tok}}`, cur = String(c.html ?? '');
    const p = ta?.selectionStart ?? cur.length, q = ta?.selectionEnd ?? p;
    setDraft((d) => { d.html = cur.slice(0, p) + text + cur.slice(q); });
    requestAnimationFrame(() => { ta?.focus(); ta?.setSelectionRange(p + text.length, p + text.length); });
  };
  const field = (i: number, patch: Partial<ListField>) => setDraft((d) => { d.fields = fields.map((x, j) => (j === i ? { ...x, ...patch } : x)); });
  const move = <T,>(list: T[], i: number, by: number): T[] => { const out = [...list]; const j = i + by; if (j < 0 || j >= out.length) return out; [out[i], out[j]] = [out[j], out[i]]; return out; };
  const rows: Record<string, string>[] = Array.isArray(c.rows) ? c.rows : [];
  const sourcePart = partById(LM.sample.tool);
  const asName = String(c.as || '');
  /** 입력 폼의 목록 항목에서 열었다 — 출처 · 저장값 · 누르면은 입력 폼 설정 창이 정한다 */
  const form = LM.form;
  const apiRows = form?.from === 'api';

  return (
    <SettingsModal title={`목록 설정 · ${LM.title}`} summary={summaryOf(c)} onCancel={cancelListEdit} onDone={commitListEdit} saved={c} limitBytes={LIST_LIMITS.cfgBytes} errors={errors}
      onImport={(cfg) => (typeof cfg.html !== 'string' ? '목록 설정 창에서 복사한 설정이 아닙니다(항목 HTML 이 없음).' : (setDraft((d) => { Object.keys(d).forEach((k) => delete d[k]); Object.assign(d, cfg); }), null))}
      preview={<PreviewPane state={listPreview.state} empty="원본 변수를 고르거나 항목을 넣으면 여기에 고객 화면이 보입니다." />}>
            {LM.migrated && <p className="lm-note">옛 설정(보여 줄 칸 고르기)을 같은 모양 · 같은 동작의 새 설정으로 옮겨 열었습니다. [편집 완료]를 누르기 전에는 노드가 바뀌지 않습니다.</p>}

            <section className="lm-sec" aria-labelledby="lm-s1">
              <h3 id="lm-s1"><span className="no">1</span>데이터</h3>
              {form && <p className="lm-note">입력 폼 「{LM.title}」 항목의 목록입니다 — {form.from === 'manual' ? '직접 입력' : form.from === 'var' ? `목록 변수 ${String(c.source || '(없음)')}` : 'API 도구'}. 출처 · 저장값 · 표시값 · 누르면 동작은 입력 폼 설정 창에서 정하고, 여기서는 칸 · 줄 · 보이는 모양을 정합니다.</p>}
              {!form && <div className="seg" role="group" aria-label="목록 데이터">
                {([['var', '목록 변수(도구 결과)'], ['manual', '직접 입력']] as const).map(([k, label]) => (
                  <button key={k} type="button" aria-pressed={(c.from || 'var') === k} onClick={() => setDraft((d) => { d.from = k; if (k === 'manual' && !(d.rows || []).length) { if (!(d.fields || []).length) d.fields = [{ key: 'name', label: '이름', type: 'text' }, { key: 'desc', label: '설명', type: 'text' }]; d.rows = autoRows(d.fields).map((r) => Object.fromEntries(Object.entries(r).filter(([k2]) => k2 !== 'no'))); applyDefault(d); } })}>{label}</button>
                ))}
              </div>}
              {apiRows ? (
                <>
                  <FieldTable fields={fields} onChange={field} paths onRemove={(i) => setDraft((d) => { d.fields = fields.filter((_x, j) => j !== i); })}
                    onMove={(i, by) => setDraft((d) => { d.fields = move(fields, i, by); })}
                    onRename={(i, key) => setDraft((d) => { d.fields = fields.map((x, j) => (j === i ? { ...x, key } : x)); })} />
                  {fields.length < LIST_LIMITS.fields && <button type="button" className="btn xs" onClick={() => setDraft((d) => { const n = fields.length + 1; d.fields = [...fields, { key: `field${n}`, label: `값 ${n}`, type: 'text', from: `field${n}` }]; })}>+ 항목 값 추가</button>}
                  <p className="help">API 응답의 줄 하나에서 꺼낼 칸입니다. 「줄 안 경로」는 점으로 잇습니다(예: room.name). 미리보기는 칸 이름으로 만든 보기 항목이나 붙여 넣은 JSON 으로 그립니다.</p>
                  <div className="lm-sub">
                    <div className="seg" role="group" aria-label="미리보기 자료">
                      {([['auto', '칸 이름으로 만든 보기'], ['json', 'JSON 붙여 넣기']] as const).map(([k, label]) => <button key={k} type="button" aria-pressed={LM.sample.mode === k} onClick={() => { LM.sample.mode = k; emit(); schedulePreview(0); }}>{label}</button>)}
                    </div>
                    {LM.sample.mode === 'json' && <textarea className="ctl mono" rows={4} aria-label="미리보기 항목 JSON" placeholder='[{"id":"r1","name":"작은 방"}]' value={LM.sample.json} onChange={(e) => { LM.sample.json = e.target.value; emit(); schedulePreview(); }} />}
                  </div>
                </>
              ) : c.from !== 'manual' ? (
                <>
                  {!form && <label className="f">목록 변수
                    <select className="ctl sm" value={c.source || ''} onChange={(e) => setDraft((d) => { d.source = e.target.value; fillFromSource(d); LM.sample.tool = (curFlow() && LM.sample.tool) || ''; })}>
                      <option value="">(고르세요)</option>
                      {listVars.map((v) => <option key={v.key} value={v.key}>{v.label} · {v.key}</option>)}
                    </select>
                    <span className="help">도구 호출 노드가 담아 둔 목록입니다. 항목의 칸은 API 도구 화면의 「목록 출력 · 칸」에서 정합니다.</span>
                  </label>}
                  <FieldTable fields={fields} onChange={field} fixedKeys />
                  {c.source && <button type="button" className="btn xs" onClick={() => setDraft((d) => fillFromSource(d))}>도구의 칸으로 다시 채우기</button>}
                  <div className="lm-sub">
                    <span className="help" style={{ fontWeight: 600 }}>미리보기 자료(저장하지 않음)</span>
                    <div className="seg" role="group" aria-label="미리보기 자료">
                      {([['auto', '칸 이름으로 만든 보기'], ['json', 'JSON 붙여 넣기'], ['tool', '도구로 불러오기']] as const).map(([k, label]) => (
                        <button key={k} type="button" aria-pressed={LM.sample.mode === k} onClick={() => { LM.sample.mode = k; emit(); schedulePreview(0); }}>{label}</button>
                      ))}
                    </div>
                    {LM.sample.mode === 'json' && <textarea className="ctl mono" rows={4} aria-label="미리보기 항목 JSON" placeholder='[{"name":"상품 1","price":"KRW 10,000"}]' value={LM.sample.json} onChange={(e) => { LM.sample.json = e.target.value; emit(); schedulePreview(); }} />}
                    {LM.sample.mode === 'tool' && (
                      <div className="lm-tool">
                        <select className="ctl sm" aria-label="시험 호출할 도구" value={LM.sample.tool} onChange={(e) => { LM.sample.tool = e.target.value; emit(); }}>
                          <option value="">(도구를 고르세요)</option>
                          {allParts().filter((p) => p.custom && p.outputs.some((o) => o.key === c.source)).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                        </select>
                        {sourcePart?.inputs.map((i) => <input key={i.label} className="ctl sm" aria-label={`시험 값 ${i.label}`} placeholder={`${i.label}${i.req ? '(필수)' : ''}`} value={LM.sample.inputs[i.label] || ''} onChange={(e) => { LM.sample.inputs[i.label] = e.target.value; emit(); }} />)}
                        <button type="button" className="btn xs" disabled={!sourcePart} onClick={() => void callSampleTool()}>시험 호출</button>
                        {LM.sample.msg && <span className="help" role="status">{LM.sample.msg}</span>}
                        {!allParts().some((p) => p.custom && p.outputs.some((o) => o.key === c.source)) && <span className="help">이 목록 변수를 담는 등록 도구가 없습니다(예시 도구는 정해 둔 값이라 테스트 탭에서 확인합니다).</span>}
                      </div>
                    )}
                  </div>
                </>
              ) : (
                <>
                  <FieldTable fields={fields} onChange={field} onRemove={(i) => setDraft((d) => { const key = fields[i].key; d.fields = fields.filter((_x, j) => j !== i); d.rows = rows.map((r) => { const o = { ...r }; delete o[key]; return o; }); })}
                    onMove={(i, by) => setDraft((d) => { d.fields = move(fields, i, by); })}
                    onRename={(i, key) => setDraft((d) => { const old = fields[i].key; d.fields = fields.map((x, j) => (j === i ? { ...x, key } : x)); d.rows = rows.map((r) => { const o: Record<string, string> = {}; for (const [k, v] of Object.entries(r)) o[k === old ? key : k] = v; return o; }); })} />
                  {fields.length < LIST_LIMITS.fields && <button type="button" className="btn xs" onClick={() => setDraft((d) => { const n = fields.length + 1; d.fields = [...fields, { key: `field${n}`, label: `값 ${n}`, type: 'text' }]; })}>+ 항목 값 추가</button>}
                  <div className="lm-rows">
                    <span className="help" style={{ fontWeight: 600 }}>목록 구성 — 항목 {rows.length}개(1~{LIST_LIMITS.rows}개). 이미지 · 링크는 http(s) 주소(파일 올리기는 아직 없음)</span>
                    <div className="table-wrap"><table className="out">
                      <thead><tr><th>#</th>{fields.map((x) => <th key={x.key}>{x.label}</th>)}<th aria-label="순서 · 빼기" /></tr></thead>
                      <tbody>{rows.map((r, i) => (
                        <tr key={i}>
                          <td>{i + 1}</td>
                          {fields.map((x) => <td key={x.key}><input className={'ctl sm' + (x.type === 'image' || x.type === 'link' ? ' mono' : '')} aria-label={`${i + 1}번째 항목 ${x.label}`} inputMode={x.type === 'number' ? 'decimal' : undefined} value={r[x.key] ?? ''} onChange={(e) => setDraft((d) => { d.rows = rows.map((row, j) => (j === i ? { ...row, [x.key]: e.target.value } : row)); })} /></td>)}
                          <td className="lm-ops">
                            <button type="button" className="btn xs" aria-label={`${i + 1}번째 항목 위로`} disabled={i === 0} onClick={() => setDraft((d) => { d.rows = move(rows, i, -1); })}>↑</button>
                            <button type="button" className="btn xs" aria-label={`${i + 1}번째 항목 아래로`} disabled={i === rows.length - 1} onClick={() => setDraft((d) => { d.rows = move(rows, i, 1); })}>↓</button>
                            <button type="button" className="btn xs" aria-label={`${i + 1}번째 항목 빼기`} onClick={() => setDraft((d) => { d.rows = rows.filter((_x, j) => j !== i); })}>빼기</button>
                          </td>
                        </tr>
                      ))}</tbody>
                    </table></div>
                    {rows.length < LIST_LIMITS.rows && <button type="button" className="btn xs" onClick={() => setDraft((d) => { d.rows = [...rows, Object.fromEntries(fields.map((x) => [x.key, '']))]; })}>+ 항목 추가</button>}
                  </div>
                </>
              )}
              <CodeMaps maps={maps} fields={fields} />
            </section>

            <section className="lm-sec" aria-labelledby="lm-s2">
              <h3 id="lm-s2"><span className="no">2</span>보이는 모양</h3>
              <div className="seg" role="group" aria-label="표시 방식">
                {LIST_LAYOUTS.map((k) => <button key={k} type="button" aria-pressed={(c.layout || 'vertical') === k} onClick={() => setLayout(k)}>{LAYOUT_LABELS[k]}</button>)}
              </div>
              <div className="lm-inline">
                {c.layout === 'grid' && <label className="f">한 줄 칸 수<select className="ctl sm" value={c.cols || 2} onChange={(e) => setDraft((d) => { d.cols = Number(e.target.value); })}>{[2, 3, 4].map((x) => <option key={x} value={x}>{x}칸</option>)}</select></label>}
                <label className="f">보여 줄 개수
                  <select className="ctl sm" value={c.max ? 'n' : 'all'} onChange={(e) => setDraft((d) => { d.max = e.target.value === 'all' ? 0 : 5; })}><option value="all">전부(최대 20개)</option><option value="n">개수 정하기</option></select>
                </label>
                {!!c.max && <label className="f">개수<input className="ctl sm" type="number" min={1} max={20} value={c.max} onChange={(e) => setDraft((d) => { d.max = Math.max(1, Math.min(20, Math.trunc(Number(e.target.value) || 1))); })} /></label>}
              </div>
              <p className="help">{(c.layout || 'vertical') === 'carousel' ? '가로로 넘기기 — 휴대전화는 밀어서, PC 는 좌우 버튼으로 넘깁니다. 접지 않습니다.' : (c.layout === 'grid' ? `바둑판 — 처음 3줄(${(c.cols || 2) * 3}개)을 보이고 「더보기」로 3줄씩 펼칩니다.` : '세로 목록 — 처음 5개를 보이고 「더보기」로 5개씩 펼칩니다.')}</p>
              <div className="lm-inline"><button type="button" className="btn xs" onClick={() => setDraft((d) => applyDefault(d))}>기본 틀 넣기</button><span className="help">지금 표시 방식의 기본 HTML · CSS 로 두 칸을 바꿉니다. 표시 방식을 바꿀 때는 두 칸이 기본 틀 그대로이거나 비었을 때만 따라 바뀝니다.</span></div>
              <label className="f">항목 HTML — 이 HTML 이 항목 수만큼 반복됩니다
                <textarea ref={html} className="ctl mono" rows={6} spellCheck={false} value={String(c.html ?? '')} onChange={(e) => setDraft((d) => { d.html = e.target.value; })} />
              </label>
              <div><p className="help">눌러서 넣기 — {'{칸}'}은 항목 값, {'{칸_label}'}은 바꾼 글자, {'{_no}'}는 순번. 항목 값이 아니면 전역 변수에서 찾습니다(img src 는 항목 값만).</p>
                <div className="var-chips">{tokens.map((t) => <button key={t} type="button" onClick={() => insert(t)}>{`{${t}}`}</button>)}</div>
              </div>
              {unknown.length > 0 && <p className="tag-err">틀의 {unknown.map((t) => `{${t}}`).join(' ')} 은 항목 값도 변수도 아니어서 빈 값이 됩니다.</p>}
              <label className="f">CSS — 이 목록에만 적용됩니다(상자는 .lst, 누르는 카드는 .lst-card). 클래스 이름은 it- 로 시작하게 쓰면 화면의 다른 모양과 겹치지 않습니다
                <textarea className="ctl mono" rows={6} spellCheck={false} value={String(c.css ?? '')} onChange={(e) => setDraft((d) => { d.css = e.target.value; })} />
              </label>
              <p className="help">남는 태그: div span p br b strong em i u small img ul ol li table … hr · 속성: class, img 의 src · alt. CSS 의 url() 은 https 만, @media · @supports 밖의 @규칙은 쓸 수 없습니다.</p>
            </section>

            {form ? <p className="help">0건 문구 · 저장값 · 표시값 · 함께 저장할 값 · 누르면 동작은 입력 폼 설정 창의 [목록] 탭에서 정합니다.</p> : <>
            <section className="lm-sec" aria-labelledby="lm-s3">
              <h3 id="lm-s3"><span className="no">3</span>안내 문구</h3>
              <label className="f">목록 위 안내 문구(선택, {'{변수}'} 가능)<input className="ctl sm" value={c.title || ''} onChange={(e) => setDraft((d) => { d.title = e.target.value; })} />
                <span className="help">문구 옆에 항목 수(「3건」)가 저절로 붙습니다. 문구에 건수 변수를 또 넣지 않아도 됩니다.</span></label>
              {c.from !== 'manual' && (
                <>
                  <label className="f">목록이 비었을 때 문구 — 말한 뒤 「0건」 출구로(비우면 말 없이)<input className="ctl sm" value={c.emptyText || ''} onChange={(e) => setDraft((d) => { d.emptyText = e.target.value; })} /></label>
                  <label className="f">불러오지 못했을 때 문구 — 원본 변수가 목록이 아닐 때<input className="ctl sm" value={c.failText || ''} onChange={(e) => setDraft((d) => { d.failText = e.target.value; })} /></label>
                  <label className="chk"><input type="checkbox" checked={c.failExit === true} onChange={(e) => setDraft((d) => { d.failExit = e.target.checked; })} /> 불러오지 못했을 때는 「불러오지 못함」 출구로 따로 보내기(끄면 「0건」 출구)</label>
                </>
              )}
              {(c.pick || 'next') === 'next' && (
                <label className="chk"><input type="checkbox" checked={c.elseExit === true} onChange={(e) => setDraft((d) => { d.elseExit = e.target.checked; })} /> 목록에 없는 값을 말하면 「그 외」 출구로 보내기 — 목록 값과 같은 엔터티의 다른 값(예: 담당 밖 브랜드). 끄면 목록을 계속 기다림</label>
              )}
              {(c.pick || 'next') === 'next' && typeof c.html === 'string' && (
                <label className="chk"><input type="checkbox" checked={c.leaveExit === true} onChange={(e) => setDraft((d) => { d.leaveExit = e.target.checked; })} /> 그만두는 말(「그만할게요」 · 「아니요」 · 「처음으로」)을 하면 「그만둠」 출구로 보내기 — 끄면 하던 단계를 멈추고 [처음으로]를 안내</label>
              )}
            </section>

            <section className="lm-sec" aria-labelledby="lm-s4">
              <h3 id="lm-s4"><span className="no">4</span>누르면</h3>
              <div className="seg" role="group" aria-label="누르면">
                {([['next', '고르고 다음으로'], ['link', '링크 열기'], ['none', '보여 주기만']] as const).map(([k, label]) => <button key={k} type="button" aria-pressed={(c.pick || 'next') === k} onClick={() => setDraft((d) => { d.pick = k; })}>{label}</button>)}
              </div>
              {(c.pick || 'next') === 'next' && (
                <>
                  <p className="help">한 목록에서 한 번만 고릅니다. 「고름」 출구로 이어지고, 누른 항목의 값 전부를 다음 노드(문구 · 도구 입력 · 조건)에서 씁니다.</p>
                  <div className="lm-inline">
                    <label className="f">누른 값 변수의 접두어<input className="ctl sm mono" placeholder="picked" value={asName} onChange={(e) => setDraft((d) => { d.as = e.target.value.trim(); })} /></label>
                    <label className="f">고른 번호를 넣을 변수(선택)<input className="ctl sm mono" value={c.saveTo || ''} onChange={(e) => setDraft((d) => { d.saveTo = e.target.value.trim(); })} /></label>
                  </div>
                  {asName && <p className="help">만들어지는 변수: {[...new Set([`${asName}_no`, ...fields.map((x) => `${asName}_${x.key}`), ...maps.map((m) => `${asName}_${m.field}_label`)])].map((x) => `{${x}}`).join(' ')}</p>}
                  <MapRows c={c} fields={fields} maps={maps} />
                  <div className="lm-inline">
                    <label className="chk"><input type="checkbox" checked={c.echo !== false} onChange={(e) => setDraft((d) => { d.echo = e.target.checked; })} /> 고른 항목을 고객 말풍선으로 남기기</label>
                    {c.echo !== false && <label className="f">말풍선에 쓸 값<select className="ctl sm" value={c.echoField || fields[0]?.key || ''} onChange={(e) => setDraft((d) => { d.echoField = e.target.value; })}>{[...fields.map((x) => [x.key, x.label]), ...maps.map((m) => [`${m.field}_label`, `${m.field}(바꾼 글자)`])].map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>}
                  </div>
                </>
              )}
              {c.pick === 'link' && (
                <label className="f">열 링크(항목 값)
                  <select className="ctl sm" value={c.linkField || ''} onChange={(e) => setDraft((d) => { d.linkField = e.target.value; })}><option value="">(고르세요)</option>{fields.map((x) => <option key={x.key} value={x.key}>{x.label} · {x.key}</option>)}</select>
                  <span className="help">항목을 누르면 그 주소를 새 창으로 엽니다(http(s) 만, 여러 번 눌러도 됨). 대화는 「다음」 출구로 바로 이어집니다.</span>
                </label>
              )}
              {c.pick === 'none' && <p className="help">목록을 보여 주고 「다음」 출구로 바로 이어집니다.</p>}
            </section>
            </>}
    </SettingsModal>
  );
}

function FieldTable({ fields, onChange, onRemove, onMove, onRename, fixedKeys = false, paths = false }: { fields: ListField[]; onChange: (i: number, patch: Partial<ListField>) => void; onRemove?: (i: number) => void; onMove?: (i: number, by: number) => void; onRename?: (i: number, key: string) => void; fixedKeys?: boolean; paths?: boolean }) {
  if (!fields.length) return <p className="help">항목 값이 없습니다.</p>;
  return (
    <div className="table-wrap"><table className="out">
      <thead><tr><th>항목 값 이름</th>{paths && <th>줄 안 경로</th>}<th>보이는 이름</th><th>유형</th>{!fixedKeys && <th aria-label="순서 · 빼기" />}</tr></thead>
      <tbody>{fields.map((x, i) => (
        <tr key={i}>
          <td>{fixedKeys ? <code>{x.key}</code> : <input className="ctl sm mono" aria-label={`항목 값 ${i + 1} 이름`} value={x.key} onChange={(e) => onRename?.(i, fieldKey(e.target.value) || e.target.value)} />}{fixedKeys && x.from && x.from !== x.key && <span className="help"> ← {x.from}</span>}</td>
          {paths && <td><input className="ctl sm mono" aria-label={`항목 값 ${x.key} 줄 안 경로`} placeholder={x.key} value={x.from ?? ''} onChange={(e) => onChange(i, { from: e.target.value.trim() })} /></td>}
          <td><input className="ctl sm" aria-label={`항목 값 ${x.key} 보이는 이름`} value={x.label} onChange={(e) => onChange(i, { label: e.target.value })} /></td>
          <td><select className="ctl sm" aria-label={`항목 값 ${x.key} 유형`} value={x.type} onChange={(e) => onChange(i, { type: e.target.value as FieldType })}>{TYPES.map((t) => <option key={t} value={t}>{FIELD_TYPE_LABELS[t]}</option>)}</select></td>
          {!fixedKeys && (
            <td className="lm-ops">
              <button type="button" className="btn xs" aria-label={`항목 값 ${x.key} 위로`} disabled={i === 0} onClick={() => onMove?.(i, -1)}>↑</button>
              <button type="button" className="btn xs" aria-label={`항목 값 ${x.key} 아래로`} disabled={i === fields.length - 1} onClick={() => onMove?.(i, 1)}>↓</button>
              <button type="button" className="btn xs" aria-label={`항목 값 ${x.key} 빼기`} onClick={() => onRemove?.(i)}>빼기</button>
            </td>
          )}
        </tr>
      ))}</tbody>
    </table></div>
  );
}

function CodeMaps({ maps, fields }: { maps: CodeMap[]; fields: ListField[] }) {
  const set = (fn: (list: CodeMap[]) => CodeMap[]) => setDraft((d) => { d.maps = fn(maps.map((m) => ({ ...m, codes: [...m.codes] }))); });
  return (
    <div className="lm-sub">
      <span className="help" style={{ fontWeight: 600 }}>코드 값 바꾸기(선택) — 항목 값을 고객에게 보일 글자로 바꿔 {'{칸_label}'}에 넣습니다. 원래 값은 그대로 남습니다</span>
      {maps.map((m, i) => (
        <div key={i} className="lm-map">
          <div className="lm-inline">
            <select className="ctl sm" aria-label={`코드 값 바꾸기 ${i + 1} 항목 값`} value={m.field} onChange={(e) => set((l) => { l[i].field = e.target.value; return l; })}>{fields.map((x) => <option key={x.key} value={x.key}>{x.label} · {x.key}</option>)}</select>
            <select className="ctl sm" aria-label={`코드 값 바꾸기 ${i + 1} 방법`} value={m.how} onChange={(e) => set((l) => { l[i].how = e.target.value as CodeMap['how']; return l; })}><option value="table">코드표(코드 → 글자)</option><option value="amount">형식 · 금액(세 자리 쉼표)</option></select>
            <button type="button" className="btn xs" onClick={() => set((l) => l.filter((_x, j) => j !== i))}>빼기</button>
          </div>
          {m.how === 'table' ? (
            <>
              {m.codes.map((x, j) => (
                <div key={j} className="maprow" style={{ gridTemplateColumns: '1fr 1fr auto' }}>
                  <input className="ctl sm mono" aria-label={`코드 ${j + 1}`} placeholder="코드(예: 01)" value={x.code} onChange={(e) => set((l) => { l[i].codes[j] = { ...x, code: e.target.value }; return l; })} />
                  <input className="ctl sm" aria-label={`코드 ${j + 1} 보일 글자`} placeholder="보일 글자" value={x.label} onChange={(e) => set((l) => { l[i].codes[j] = { ...x, label: e.target.value }; return l; })} />
                  <button type="button" className="btn xs" onClick={() => set((l) => { l[i].codes.splice(j, 1); return l; })}>빼기</button>
                </div>
              ))}
              {m.codes.length < LIST_LIMITS.codes && <button type="button" className="btn xs" style={{ justifySelf: 'start' }} onClick={() => set((l) => { l[i].codes.push({ code: '', label: '' }); return l; })}>+ 코드 추가</button>}
            </>
          ) : (
            <label className="f">뒤에 붙일 글자(숫자로 바꿨을 때만, 예: 원)<input className="ctl sm" value={m.suffix} onChange={(e) => set((l) => { l[i].suffix = e.target.value; return l; })} /></label>
          )}
          <div className="lm-inline">
            <label className="f">{m.how === 'table' ? '표에 없는 코드는' : '숫자가 아니면'}<select className="ctl sm" value={m.missing} onChange={(e) => set((l) => { l[i].missing = e.target.value as CodeMap['missing']; return l; })}><option value="keep">{m.how === 'table' ? '코드 그대로' : '값 그대로'}</option><option value="empty">빈칸</option></select></label>
            <label className="f">값이 없을 때 글자(선택)<input className="ctl sm" value={m.emptyLabel} onChange={(e) => set((l) => { l[i].emptyLabel = e.target.value; return l; })} /></label>
          </div>
        </div>
      ))}
      {maps.length < LIST_LIMITS.maps && fields.length > 0 && <button type="button" className="btn xs" style={{ justifySelf: 'start' }} onClick={() => set((l) => [...l, { field: fields.find((x) => !l.some((m) => m.field === x.key))?.key ?? fields[0].key, how: 'table', codes: [{ code: '', label: '' }], missing: 'keep', emptyLabel: '', suffix: '' }])}>+ 바꿀 항목 값 추가</button>}
    </div>
  );
}

function MapRows({ c, fields, maps }: { c: Cfg; fields: ListField[]; maps: CodeMap[] }) {
  const map: { field: string; to: string }[] = Array.isArray(c.map) ? c.map : [];
  const options = [['no', '고른 번호'], ...fields.map((x) => [x.key, x.label]), ...maps.map((m) => [`${m.field}_label`, `${m.field}(바꾼 글자)`])];
  return (
    <div className="lm-sub">
      <span className="help" style={{ fontWeight: 600 }}>값 → 변수 매핑(선택) — 정해진 이름의 변수가 필요할 때(다음 도구의 입력 등)</span>
      {map.map((m, i) => (
        <div key={i} className="maprow" style={{ gridTemplateColumns: '1fr 1fr auto' }}>
          <select className="ctl sm" aria-label={`매핑 ${i + 1} 항목 값`} value={m.field} onChange={(e) => setDraft((d) => { d.map = map.map((x, j) => (j === i ? { ...x, field: e.target.value } : x)); })}>{options.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          <input className="ctl sm mono" aria-label={`매핑 ${i + 1} 변수 이름`} placeholder="변수 이름" value={m.to} onChange={(e) => setDraft((d) => { d.map = map.map((x, j) => (j === i ? { ...x, to: e.target.value.trim() } : x)); })} />
          <button type="button" className="btn xs" onClick={() => setDraft((d) => { d.map = map.filter((_x, j) => j !== i); })}>빼기</button>
        </div>
      ))}
      {map.length < LIST_LIMITS.map && <button type="button" className="btn xs" style={{ justifySelf: 'start' }} onClick={() => setDraft((d) => { d.map = [...map, { field: options[1]?.[0] ?? 'no', to: '' }]; })}>+ 매핑 추가</button>}
    </div>
  );
}

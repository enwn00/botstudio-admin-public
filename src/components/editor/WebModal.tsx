'use client';

// 웹 콘텐츠 설정 창 — 왼쪽은 ① 가져올 곳 ② 보여 줄 부분 ③ 카드 문구 ④ 보이는 방식 ⑤ 모양(이 노드만의 CSS), 오른쪽은 실행 서비스가 실제로 가져와 정리한 고객 화면 미리보기.
// [편집 완료]는 노드에 넣고 닫기만 한다(서버 저장은 편집기의 [저장]). [변경 취소]는 열 때의 값으로 되돌린다.
import { useRef } from 'react';
import { allVars } from '@/lib/rules';
import { curFlow, emit } from '@/lib/store';
import type { Cfg } from '@/lib/types';
import { WEB_LIMITS, webCfgErrors } from '@/lib/web';
import { WM, cancelWebEdit, commitWebEdit, missingSamples, scheduleWebPreview, setWebDraft, webPreview, webSummaryOf, webTokens } from '@/lib/webEdit';
import SettingsModal, { PreviewPane } from './SettingsModal';

export default function WebModal() {
  const urlRef = useRef<HTMLInputElement>(null);
  const c = WM.draft, f = curFlow();
  if (!f) return null;
  const errors = webCfgErrors(c, `「${WM.title}」`);
  const vars = Object.values(allVars(f)).filter((v) => v.type !== 'list');
  const from = c.from === 'html' ? 'html' : 'url';
  const display = c.display === 'sheet' ? 'sheet' : 'card';
  const tokens = webTokens(c);
  const html = String(c.html ?? '');
  const css = String(c.css ?? '');
  const missing = missingSamples(c);
  const why = webPreview.state.trace.filter((t) => t.kind === '웹').map((t) => t.text).join(' · ');
  const insertUrl = (key: string) => {
    const el = urlRef.current, text = `{${key}}`, cur = String(c.url ?? '');
    const p = el?.selectionStart ?? cur.length, q = el?.selectionEnd ?? p;
    setWebDraft((d) => { d.url = cur.slice(0, p) + text + cur.slice(q); });
    requestAnimationFrame(() => { el?.focus(); el?.setSelectionRange(p + text.length, p + text.length); });
  };
  const check = (key: keyof Cfg & string, label: string, help: string, on = c[key] !== false) => (
    <label className="chk"><input type="checkbox" checked={on} onChange={(e) => setWebDraft((d) => { d[key] = e.target.checked; })} /> {label} <span className="help">{help}</span></label>
  );

  return (
    <SettingsModal title={`웹 콘텐츠 설정 · ${WM.title}`} summary={webSummaryOf(c)} onCancel={cancelWebEdit} onDone={commitWebEdit} saved={c} limitBytes={WEB_LIMITS.cfgBytes} errors={errors}
      onImport={(cfg) => (cfg.from !== 'url' && cfg.from !== 'html' ? '웹 콘텐츠 설정 창에서 복사한 설정이 아닙니다(가져올 곳이 없음).' : (setWebDraft((d) => { Object.keys(d).forEach((k) => delete d[k]); Object.assign(d, cfg); }), null))}
      preview={<PreviewPane state={webPreview.state} empty={missing.length ? `주소의 ${missing.map((k) => `{${k}}`).join(' · ')}에 시험 값을 넣으면 미리 볼 수 있습니다(아래 「미리보기에 넣을 시험 값」).` : from === 'url' ? '페이지 주소를 넣으면 실행 서비스가 가져와 정리한 모습이 여기에 보입니다.' : 'HTML 을 붙여 넣으면 정리한 모습이 여기에 보입니다.'}
        note={<>{why && <><br />실행 기록: {why}</>}{from === 'url' && <> <button type="button" className="btn xs" onClick={() => scheduleWebPreview(0)}>다시 가져오기</button></>}</>} />}>

      <section className="lm-sec" aria-labelledby="wm-s1">
        <h3 id="wm-s1"><span className="no">1</span>가져올 곳</h3>
        <div className="seg" role="group" aria-label="가져올 곳">
          {([['url', '주소로 가져오기'], ['html', '직접 입력(HTML 붙여 넣기)']] as const).map(([k, label]) => (
            <button key={k} type="button" aria-pressed={from === k} onClick={() => setWebDraft((d) => { d.from = k; })}>{label}</button>
          ))}
        </div>
        {from === 'url' ? (
          <>
            <label className="f">페이지 주소
              <input ref={urlRef} className="ctl sm mono" inputMode="url" spellCheck={false} placeholder="https://example.com/branch/{branch_id}" value={String(c.url ?? '')} onChange={(e) => setWebDraft((d) => { d.url = e.target.value; })} />
              <span className="help">대화에서 이 노드가 실행될 때 한 번 가져옵니다(캐시 없음). {'{변수}'}는 경로 · 질의에만 넣을 수 있습니다 — 고객이 말한 값이 가져올 사이트를 바꾸지 못하게 호스트에는 넣지 못합니다. 휴대폰 번호처럼 가려 둔 값은 주소에 넣지 않습니다.</span>
            </label>
            <div><p className="help">눌러서 변수 넣기</p><div className="var-chips">{vars.map((v) => <button key={v.key} type="button" title={v.label} onClick={() => insertUrl(v.key)}>{`{${v.key}}`}</button>)}</div></div>
            <p className="help">본문을 화면에서 나중에 불러오는 페이지(스크립트로 그리는 페이지)는 가져와도 비어 있을 수 있습니다 — 그때는 「직접 입력」에 붙여 넣으세요. 링크가 이미지면 이미지 카드, 유튜브 주소면 영상 카드가 됩니다.</p>
          </>
        ) : (
          <label className="f">붙여 넣은 HTML — {html.length.toLocaleString()} / {WEB_LIMITS.html.toLocaleString()}자
            <textarea className="ctl mono" rows={8} spellCheck={false} value={html} onChange={(e) => setWebDraft((d) => { d.html = e.target.value; })} />
            <span className="help">상세 페이지에서 복사한 HTML 을 그대로 붙여 넣어도 됩니다. 스크립트 · 스타일 · 메뉴 · 폼은 지우고 글 · 이미지 · 표 · 링크만 남깁니다(상대 주소의 이미지 · 링크는 버립니다).</span>
          </label>
        )}
        {tokens.length > 0 && (
          <div className="lm-sub">
            <span className="help" style={{ fontWeight: 600 }}>미리보기에 넣을 시험 값(저장하지 않음)</span>
            <div className="lm-inline">
              {tokens.map((k) => <label key={k} className="f">{`{${k}}`}<input className="ctl sm" value={WM.sample[k] ?? ''} onChange={(e) => { WM.sample[k] = e.target.value; emit(); scheduleWebPreview(900); }} /></label>)}
            </div>
          </div>
        )}
      </section>

      <section className="lm-sec" aria-labelledby="wm-s2">
        <h3 id="wm-s2"><span className="no">2</span>보여 줄 부분</h3>
        <label className="f">영역(CSS 선택자, 비우면 자동)
          <input className="ctl sm mono" spellCheck={false} placeholder="main#product, div.contents_area" value={String(c.selector ?? '')} onChange={(e) => setWebDraft((d) => { d.selector = e.target.value; })} />
          <span className="help">태그 · #id · .class · [속성] · [속성=&quot;값&quot;] 을 공백(안쪽) · &gt;(바로 안쪽) · 쉼표(여럿 중 먼저 찾은 것)로 적습니다. 비우거나 찾지 못하면 main → article → 본문 전체에서 가져옵니다(찾지 못한 것은 실행 기록에 남습니다).</span>
        </label>
        {check('images', '영역의 이미지도 보여 주기', '— 이미지는 실행 서비스가 대신 받아 보여 줍니다')}
      </section>

      <section className="lm-sec" aria-labelledby="wm-s3">
        <h3 id="wm-s3"><span className="no">3</span>카드 문구</h3>
        <label className="f">카드 제목(비우면 페이지 제목)
          <input className="ctl sm" maxLength={WEB_LIMITS.title + 20} value={String(c.title ?? '')} onChange={(e) => setWebDraft((d) => { d.title = e.target.value; })} />
          <span className="help">본문 첫 제목이 카드 제목과 같으면 본문에서는 지웁니다. {'{변수}'}를 넣을 수 있습니다.</span>
        </label>
        <label className="f">설명(선택)
          <input className="ctl sm" value={String(c.desc ?? '')} onChange={(e) => setWebDraft((d) => { d.desc = e.target.value; })} />
        </label>
        {check('showSource', '출처와 [원문 보기] 보여 주기', '— 가져온 사이트 이름과 새 창으로 여는 링크')}
        <label className="f">불러오지 못했을 때 문구(비우면 「내용을 불러오지 못했어요.」)
          <input className="ctl sm" value={String(c.failText ?? '')} onChange={(e) => setWebDraft((d) => { d.failText = e.target.value; })} />
          <span className="help">고객 화면에는 이 문구의 카드가 남고, 그래프는 「가져오지 못함」 출구로 갑니다. 까닭(시간 초과 · 크기 · 사설 주소 등)은 실행 기록에만 남습니다.</span>
        </label>
      </section>

      <section className="lm-sec" aria-labelledby="wm-s4">
        <h3 id="wm-s4"><span className="no">4</span>보이는 방식</h3>
        <div className="seg" role="group" aria-label="표시 방식">
          {([['card', '대화창 카드'], ['sheet', '전체 화면 시트']] as const).map(([k, label]) => (
            <button key={k} type="button" aria-pressed={display === k} onClick={() => setWebDraft((d) => { d.display = k; })}>{label}</button>
          ))}
        </div>
        {display === 'card' ? check('fold', '긴 글은 접고 [더보기]', '— 250px 를 넘으면 접습니다')
          : (
            <>
              <div className="seg" role="group" aria-label="시트가 열리는 방식">
                {([['button', '[자세히 보기]를 눌러서'], ['auto', '도착하면 자동으로']] as const).map(([k, label]) => (
                  <button key={k} type="button" aria-pressed={(c.open === 'auto' ? 'auto' : 'button') === k} onClick={() => setWebDraft((d) => { d.open = k; })}>{label}</button>
                ))}
              </div>
              <p className="help">대화창에는 입구 카드(섬네일 · 출처 · 제목 · 앞부분 · [자세히 보기])가 남고, 본문은 화면 전체를 덮는 시트로 엽니다. 자동으로 열기는 방금 도착한 메시지에만 — 대화 기록을 다시 볼 때는 열지 않습니다.</p>
            </>
          )}
      </section>

      <section className="lm-sec" aria-labelledby="wm-s5">
        <h3 id="wm-s5"><span className="no">5</span>모양(CSS)</h3>
        <label className="f">CSS — 이 노드의 카드 · 시트에만 적용됩니다 — {css.length.toLocaleString()} / {WEB_LIMITS.css.toLocaleString()}자
          <textarea className="ctl mono" rows={8} spellCheck={false} placeholder={'.web { font-family: Futura, sans-serif; }\n.web-btn.pri { background: #000; border-radius: 0; }\n.pd-size td { border: 1px solid #e5e5e5; }'} value={css} onChange={(e) => setWebDraft((d) => { d.css = e.target.value; })} />
        </label>
        <p className="help">비우면 기본 모양입니다. 적으면 가져온 영역의 class 와 class 가 달린 틀(div · section · span 등)을 남기므로, 그 class 로 본문을 꾸밀 수 있습니다(style · 스크립트는 여전히 지웁니다).
          .web 은 카드 · 시트 상자 자신이고, 틀 부분도 고칠 수 있습니다 — 제목 .web-title · .web-sheet-title, 본문 .web-body, 버튼 .web-btn(닫기 · 자세히 보기는 .web-btn.pri), 닫기 × .web-x, 시트 아래 .web-sheet-foot.
          목록 CSS 와 같은 규칙: url() 은 https 만, @media · @supports 밖의 @규칙과 상자 밖(.web + · .web ~)을 가리키는 선택자는 쓸 수 없습니다.</p>
      </section>
    </SettingsModal>
  );
}

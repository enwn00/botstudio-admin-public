'use client';

// 스킨 · 인트로 — 챗봇 페이지(botstudio-chat)에 보이는 색 · 모양 · 인사 · 빠른 메뉴를 고친다.
// 값은 서버의 봇 설정(settings)에 저장하고, 챗봇 페이지는 그 값을 읽어 그린다. 오른쪽 미리보기는 저장 전의 값을 바로 보여 준다.
import { changeLogo, editSettings, revertSettings, saveSettings, settingsDirty, settingsView } from '@/lib/actions';
import { chatUrl } from '@/lib/links';
import { classified, type ClassifyResult } from '@/lib/preview';
import { COLOR_FIELDS, FONT_SIZES, GUIDE_DEFAULTS, HANDOFF_DEFAULT, HANDOFF_MAX, GUIDE_LINES, GUIDE_MAX, MAX_MENUS, MENU_ICONS, PRESETS, RESUME_HOURS, contrastWarnings, resumeHoursError, resumeOf, guideLines, isHex, logoFileError, pickTryItems, type BotSettings, type ColorKey, type IntroGuide, type Skin } from '@/lib/settings';
import { S, curBot } from '@/lib/store';
import type { Bot } from '@/lib/types';
import { useState } from 'react';
import { Icon } from './icons';
import { ACCENT_PRESETS, accentNotes, accentTokens, isBubbled, skinVars } from './rich/accent';
import './rich/chatskin.css';
import { PageHead } from './PageHead';
import { ReleaseLine } from './ReleaseLine';

const lines = (text: string) => text.split('\n');
const DOW = ['일', '월', '화', '수', '목', '금', '토'];
/** 미리보기의 날짜 칩 — 챗봇 페이지와 같은 모양(화면을 연 날) */
const TODAY = (() => { const d = new Date(), p = (n: number) => String(n).padStart(2, '0'); return `${d.getFullYear()}.${p(d.getMonth() + 1)}.${p(d.getDate())} (${DOW[d.getDay()]})`; })();
export default function SkinPage() {
  const bot = curBot(), st = settingsView();
  if (!st) return <div className="pg"><PageHead title="스킨 · 인트로" group="챗봇 화면" /><div className="empty">이 봇의 설정을 불러오지 못했습니다. 새로 고쳐 주세요.</div></div>;

  const { skin, intro } = st, dirty = settingsDirty();
  const badColors = COLOR_FIELDS.filter(([k]) => !isHex(skin[k])).map(([, name]) => name);
  const badMenus = intro.menus.some((m) => !m.label.trim() || !m.say.trim());
  const notes = accentNotes(skin.brand), tokens = accentTokens(skin.brand);
  const warns = contrastWarnings(skin);
  const resume = resumeOf(skin), resumeError = resumeHoursError(resume);
  const canSave = dirty && !S.saving && !badColors.length && !badMenus && !resumeError;

  const setColor = (key: ColorKey, value: string) => editSettings((d) => { d.skin[key] = value; d.skin.preset = 'custom'; });
  const setSkin = <K extends keyof Skin>(key: K, value: Skin[K]) => editSettings((d) => { d.skin[key] = value; });
  /** 안내 카드 — 저장된 guide 가 없으면 기본 문구로 보이고, 처음 고칠 때 기본 문구를 채워 넣는다 */
  const guide: IntroGuide = { ...GUIDE_DEFAULTS, ...intro.guide };
  // 서버는 guide 를 늘 채워 보낸다 — 기본 문구와 같은지는 값으로 견준다
  const guideIsDefault = (Object.keys(GUIDE_DEFAULTS) as (keyof IntroGuide)[]).every((k) => guide[k] === GUIDE_DEFAULTS[k]);
  const guideEmpty = !GUIDE_LINES.some(([k]) => guide[k].trim());
  const setGuide = (fn: (g: IntroGuide) => void) => editSettings((d) => { const g = { ...GUIDE_DEFAULTS, ...d.intro.guide }; fn(g); d.intro.guide = g; });
  const moveMenu = (i: number, by: number) => editSettings((d) => { const m = d.intro.menus, j = i + by; if (j < 0 || j >= m.length) return; [m[i], m[j]] = [m[j], m[i]]; });

  return (
    <div className="pg">
      <PageHead title="스킨 · 인트로" group="챗봇 화면" desc="고객이 보는 챗봇 페이지의 색과 첫 화면입니다. 저장하면 새 릴리스로 고객 화면에 나갑니다(시나리오처럼 공개 단계가 따로 없습니다). 반영됐는지는 아래에 보입니다.">
        {dirty && <span className="chip warn">저장 안 됨</span>}
        <button className="btn ghost" onClick={revertSettings} disabled={!dirty || S.saving}>되돌리기</button>
        <a className="btn" href={chatUrl(bot.id)} target="_blank" rel="noreferrer"><Icon name="external" size={16} />챗봇 페이지 열기</a>
        <button className="btn pri" onClick={() => void saveSettings()} disabled={!canSave}>{S.saving ? '저장 중…' : '저장'}</button>
      </PageHead>

      {!dirty && <ReleaseLine />}
      {S.settingsError && <div className="notice warn" role="alert"><Icon name="alert" /><span><b>저장하지 못했습니다.</b> {S.settingsError}</span></div>}

      <div className="sked">
        <div className="sked-main">
          <section className="sgroup" aria-label="스킨">
            <h2>스킨</h2>
            <div className="srow">
              <div className="sk">강조색<small>봇 얼굴 · 주 버튼 · 배경 번짐에 쓰입니다. 글자색과 테두리는 대비에 맞춰 자동으로 정합니다</small></div>
              <div className="sv">
                <div className="presets">
                  {ACCENT_PRESETS.map((p) => (
                    <button key={p.hex} type="button" className="preset" aria-pressed={skin.brand.toUpperCase() === p.hex} onClick={() => setColor('brand', p.hex)}>
                      <i style={{ background: p.hex }} />{p.name}
                    </button>
                  ))}
                </div>
                <div className="colorf"><div>
                  <input type="color" value={isHex(skin.brand) ? skin.brand : '#000000'} onChange={(e) => setColor('brand', e.target.value.toUpperCase())} aria-label="강조색 고르기" />
                  <input className="ctl" value={skin.brand} maxLength={7} spellCheck={false} onChange={(e) => setColor('brand', e.target.value.trim())} aria-label="강조색 값(#RRGGBB)" aria-invalid={!isHex(skin.brand)} />
                </div></div>
                {notes.map((n) => <p key={n.text} className={n.level === 'error' ? 'tag-err' : n.level === 'warn' ? 'tag-warn' : 'help'} style={{ fontWeight: 500 }}>{n.text}</p>)}
                {isHex(skin.brand) && (
                  <div className="autov" aria-label="자동으로 정한 값">
                    <div><i style={{ background: tokens.accInk }} />주 버튼 글자 <code>{tokens.accInk}</code> · 대비 {tokens.inkRatio.toFixed(1)}:1</div>
                    <div><i style={{ background: tokens.accText }} />밝은 바탕 위 강조 글자 <code>{tokens.accText}</code> · 대비 {tokens.textRatio.toFixed(1)}:1</div>
                    {tokens.accEdge !== 'transparent' && <div><i style={{ background: tokens.accEdge }} />주 버튼 테두리 <code>{tokens.accEdge}</code> 자동</div>}
                  </div>
                )}
              </div>
            </div>
            <div className="srow">
              <div className="sk">색<small>#RRGGBB · 기본값에서 바꾼 칸은 강조색 자동 값 대신 고객 화면에 그대로 쓰입니다</small></div>
              <div className="sv">
                <div className="presets">
                  {PRESETS.map((p) => (
                    <button key={p.id} type="button" className="preset" aria-pressed={skin.preset === p.id} onClick={() => editSettings((d) => { Object.assign(d.skin, p.colors); d.skin.preset = p.id; })}>
                      <i style={{ background: `linear-gradient(135deg, ${p.colors.brand} 50%, ${p.colors.headerBg} 50%)` }} />{p.name}
                    </button>
                  ))}
                  {skin.preset === 'custom' && <span className="chip">직접 고른 색</span>}
                </div>
                <div className="colors">
                  {COLOR_FIELDS.filter(([key]) => key !== 'brand').map(([key, name, where]) => (
                    <label key={key} className="colorf">
                      <span>{name}{where && <small className="help"> · {where}</small>}</span>
                      <div>
                        <input type="color" value={isHex(skin[key]) ? skin[key] : '#000000'} onChange={(e) => setColor(key, e.target.value.toUpperCase())} aria-label={`${name} 고르기`} />
                        <input className="ctl" value={skin[key]} maxLength={7} spellCheck={false} onChange={(e) => setColor(key, e.target.value.trim())} aria-label={`${name} 색 값`} aria-invalid={!isHex(skin[key])} />
                        {!isHex(skin[key]) && <span className="tag-err">형식 확인</span>}
                      </div>
                    </label>
                  ))}
                </div>
                {warns.map((w) => <p key={w} className="tag-warn" style={{ fontWeight: 500 }}>{w}</p>)}
              </div>
            </div>
            <div className="srow">
              <div className="sk">말풍선 둥글기</div>
              <div className="sv">
                <div className="rowline">
                  <input type="range" min={0} max={24} step={1} value={skin.radius} onChange={(e) => setSkin('radius', Number(e.target.value))} aria-label="말풍선 둥글기" style={{ width: 220 }} />
                  <span style={{ fontVariantNumeric: 'tabular-nums' }}>{skin.radius}px</span>
                </div>
              </div>
            </div>
            <LogoRow skin={skin} />
            <div className="srow">
              <div className="sk">글자 크기</div>
              <div className="sv">
                <div className="seg">{FONT_SIZES.map(([k, name, px]) => <button key={k} type="button" aria-pressed={skin.fontSize === k} onClick={() => setSkin('fontSize', k)}>{name} · {px}px</button>)}</div>
              </div>
            </div>
            <div className="srow">
              <div className="sk">채팅창 제목<small>비우면 봇 이름</small></div>
              <div className="sv"><input className="ctl w-m" value={skin.title} maxLength={30} placeholder={bot.name} onChange={(e) => setSkin('title', e.target.value)} aria-label="채팅창 제목" /></div>
            </div>
            <div className="srow">
              <div className="sk">입력창 안내 글</div>
              <div className="sv"><input className="ctl w-m" value={skin.placeholder} maxLength={40} onChange={(e) => setSkin('placeholder', e.target.value)} aria-label="입력창 안내 글" /></div>
            </div>
            <div className="srow">
              <div className="sk">보낸 시각 표시</div>
              <div className="sv"><label className="rowline"><span className="switch"><input type="checkbox" checked={skin.showTime} onChange={(e) => setSkin('showTime', e.target.checked)} aria-label="보낸 시각 표시" /><span /></span>{skin.showTime ? '고객 말 아래에 시각을 보여 줍니다' : '시각을 보여 주지 않습니다'}</label></div>
            </div>
          </section>

          <section className="sgroup" aria-label="인트로">
            <h2>인트로 <span className="help">대화방을 열면 처음 보이는 인사와 빠른 메뉴</span></h2>
            <div className="srow">
              <div className="sk">인트로 사용</div>
              <div className="sv">
                <label className="rowline"><span className="switch"><input type="checkbox" checked={intro.use} onChange={(e) => editSettings((d) => { d.intro.use = e.target.checked; })} aria-label="인트로 사용" /><span /></span>{intro.use ? '인사말과 빠른 메뉴로 시작합니다' : '「시작 인사」 시나리오로 시작합니다'}</label>
              </div>
            </div>
            {intro.use && (
              <>
                <div className="srow">
                  <div className="sk">인사말<small>줄을 바꿔 여러 줄로</small></div>
                  <div className="sv"><textarea className="ctl w-m" rows={3} value={intro.greeting} onChange={(e) => editSettings((d) => { d.intro.greeting = e.target.value; if (!lines(e.target.value).includes(d.intro.highlight)) d.intro.highlight = ''; })} aria-label="인사말" /></div>
                </div>
                <div className="srow">
                  <div className="sk">강조할 줄<small>강조색으로 보입니다</small></div>
                  <div className="sv">
                    <select className="ctl w-m" value={intro.highlight} onChange={(e) => editSettings((d) => { d.intro.highlight = e.target.value; })} aria-label="강조할 줄">
                      <option value="">강조 없음</option>
                      {[...new Set(lines(intro.greeting).filter((l) => l.trim()))].map((l) => <option key={l} value={l}>{l}</option>)}
                    </select>
                  </div>
                </div>
                <div className="srow">
                  <div className="sk">보조 문장</div>
                  <div className="sv"><textarea className="ctl w-m" rows={2} value={intro.sub} onChange={(e) => editSettings((d) => { d.intro.sub = e.target.value; })} aria-label="보조 문장" /></div>
                </div>
                <div className="srow wide">
                  <div className="sk">빠른 메뉴 <span className="chip">{intro.menus.length} / {MAX_MENUS}</span><small>버튼을 누르면 「보낼 말」이 고객이 친 것처럼 들어갑니다. 인텐트 예시 문장과 맞추면 그 시나리오가 시작됩니다.</small></div>
                  <div className="sv">
                    <div className="mrows">
                      {intro.menus.length > 0 && <div className="mrow head"><span>아이콘</span><span>버튼 이름</span><span>보낼 말</span><span /></div>}
                      {intro.menus.map((m, i) => (
                        <MenuRow key={i} i={i} last={i === intro.menus.length - 1} menu={m} moveMenu={moveMenu} />
                      ))}
                    </div>
                    <button className="btn sm" disabled={intro.menus.length >= MAX_MENUS} onClick={() => editSettings((d) => { d.intro.menus.push({ icon: 'help', label: '', say: '' }); })}><Icon name="plus" size={16} />메뉴 추가</button>
                    {badMenus && <p className="tag-err" style={{ fontWeight: 500 }}>버튼 이름과 보낼 말을 모두 넣어야 저장할 수 있습니다.</p>}
                  </div>
                </div>
              </>
            )}
            <div className="srow">
              <div className="sk">안내 카드<small>첫 말을 보내기 전까지 인사 아래에 보입니다</small></div>
              <div className="sv">
                <label className="rowline"><span className="switch"><input type="checkbox" checked={guide.use} onChange={(e) => setGuide((g) => { g.use = e.target.checked; })} aria-label="안내 카드 보이기" /><span /></span>{guide.use ? '「처음이라면 이렇게 해 보세요」 같은 안내 카드를 보입니다' : '안내 카드를 보이지 않습니다'}</label>
              </div>
            </div>
            {guide.use && (
              <div className="srow wide">
                <div className="sk">안내 카드 문구<small>이 봇이 하는 일에 맞게 고칩니다. 비운 줄은 보이지 않습니다</small></div>
                <div className="sv">
                  <label className="f">제목<input className="ctl w-m" maxLength={GUIDE_MAX.title} value={guide.title} placeholder={GUIDE_DEFAULTS.title} onChange={(e) => setGuide((g) => { g.title = e.target.value; })} aria-label="안내 카드 제목" /></label>
                  {GUIDE_LINES.map(([k, head, help]) => (
                    <label key={k} className="f">「{head}」 줄{help && <small className="help"> — {help}</small>}
                      <input className="ctl w-m" maxLength={GUIDE_MAX.line} value={guide[k]} placeholder="비우면 이 줄을 숨깁니다" onChange={(e) => setGuide((g) => { g[k] = e.target.value; })} aria-label={`안내 카드 「${head}」 줄`} />
                    </label>
                  ))}
                  {guideEmpty && <p className="help">세 줄을 모두 비우면 안내 카드가 보이지 않습니다.</p>}
                  {guide.resume.trim() === GUIDE_DEFAULTS.resume && <p className="help">셋째 줄이 기본 문구면 앞에 시나리오 메뉴 이름을 붙여 보입니다.</p>}
                  {!guideIsDefault && <button type="button" className="btn sm" style={{ justifySelf: 'start' }} onClick={() => editSettings((d) => { d.intro.guide = { ...GUIDE_DEFAULTS }; })}>기본 문구로 되돌리기</button>}
                </div>
              </div>
            )}
          </section>

          <section className="sgroup" aria-label="대화 이어 보기">
            <h2>대화 이어 보기 <span className="help">새 탭을 열었을 때 앞 대화를 보일지</span></h2>
            <div className="srow">
              <div className="sk">범위<small>저장하면 새 릴리스로 바로 나갑니다</small></div>
              <div className="sv">
                <fieldset className="sresume" aria-label="대화 이어 보기 범위">
                  <label><input type="radio" name="resume-scope" checked={resume.scope === 'tab'} onChange={() => editSettings((d) => { d.skin.resume = { ...resumeOf(d.skin), scope: 'tab' }; })} />
                    <span><b>탭마다 새 대화</b><small>기본값. 새 탭 · 브라우저를 다시 켜면 처음부터 시작합니다(같은 탭 새로 고침은 이어집니다)</small></span></label>
                  <label><input type="radio" name="resume-scope" checked={resume.scope === 'browser'} onChange={() => editSettings((d) => { const r = resumeOf(d.skin); d.skin.resume = { scope: 'browser', hours: Number.isFinite(r.hours) ? r.hours : RESUME_HOURS.def }; })} />
                    <span><b>이 브라우저에서 이어 보기</b><small>마지막 입력에서 정한 시간 안이면 같은 대화를 보여 줍니다</small></span></label>
                </fieldset>
                {resume.scope === 'browser' && (
                  <>
                    <label className="rowline">
                      <input className="ctl sm" type="number" min={RESUME_HOURS.min} max={RESUME_HOURS.max} step={1} style={{ width: 88 }} aria-label="이어 보기 시간" aria-invalid={!!resumeError || undefined} aria-describedby={resumeError ? 'resume-hours-err' : undefined}
                        value={Number.isFinite(resume.hours) ? resume.hours : ''} onChange={(e) => editSettings((d) => { d.skin.resume = { scope: 'browser', hours: e.target.value === '' ? NaN : Number(e.target.value) }; })} />
                      <span>시간 ({RESUME_HOURS.min}~{RESUME_HOURS.max})</span>
                    </label>
                    {resumeError && <p id="resume-hours-err" className="tag-warn" role="alert">{resumeError}</p>}
                    <p className="help">새 탭 · 브라우저를 다시 켠 뒤에도 마지막 입력에서 {Number.isFinite(resume.hours) ? resume.hours : 'N'}시간 안이면 같은 대화를 보여 줍니다. 휴대폰 인증 · 본인인증을 한 대화는 새 탭에서 다시 인증해야 보입니다. 끝난 대화와 시작 코드(?start=)로 연 주소는 늘 새 대화입니다.</p>
                    <p className="help"><Icon name="alert" size={14} /> 같은 컴퓨터를 여러 사람이 쓰는 곳(매장 기기 등)에는 권하지 않습니다. 대화를 남겨 두는 시간은 운영 설정에 따라 이보다 짧을 수 있습니다.</p>
                  </>
                )}
              </div>
            </div>
          </section>

          <section className="sgroup" aria-label="상담사 연결">
            <h2>상담사 연결 <span className="help">고객이 상담사를 찾을 때 봇이 하는 말</span></h2>
            <div className="srow">
              <div className="sk">연결 문구<small>{(st.handoff?.message ?? '').trim().length} / {HANDOFF_MAX}</small></div>
              <div className="sv">
                <textarea className="ctl w-m" rows={2} maxLength={HANDOFF_MAX} value={st.handoff?.message ?? ''} placeholder={HANDOFF_DEFAULT} aria-label="상담사 연결 문구"
                  onChange={(e) => editSettings((d) => { d.handoff = { message: e.target.value }; })} />
                {!(st.handoff?.message ?? '').trim() && <p className="help">비우면 일반 문구 「{HANDOFF_DEFAULT}」를 보냅니다.</p>}
                <p className="help">시나리오의 상담사 연결 노드에 문구를 넣었으면 그 노드 문구가 먼저 나갑니다.</p>
              </div>
            </div>
          </section>
        </div>

        <aside className="pvwrap" aria-label="미리보기">
          <div className="cap"><span>미리보기</span><span className="help">저장 전 모습 · 눌러지지 않습니다</span></div>
          <Preview settings={st} botName={bot.name} />
        </aside>
      </div>
    </div>
  );
}

/** 빠른 메뉴를 눌렀을 때 가는 곳 — 시나리오인지 간편 답변인지, 고객에게 실제로 나가는 상태인지까지 적는다 */
function intentWhere(bot: Bot, r: ClassifyResult): string {
  const flow = r.flowId ? bot.flows.find((f) => f.id === r.flowId) : undefined;
  if (flow) return `→ 「${flow.name}」 시나리오${flow.live ? '' : '(아직 공개 전 — 고객에게는 나가지 않음)'}`;
  if (r.answer) return `→ 간편 답변(「${r.intent}」 인텐트)`;
  return `→ 「${r.intent}」 인텐트 — 연결된 시나리오도 간편 답변도 없어 답하지 못함`;
}

/**
 * 미리보기에 넣을 묻고 답하기 한 쌍 — 이 봇이 실제로 하는 답을 쓴다. 쓸 만한 것이 없으면 예시임을 밝힌 문장을 쓴다.
 * 나누기는 대화 실행 서비스가 한다 — 아직 결과가 오지 않은 문장은 건너뛰고, 결과가 오면 다시 그린다.
 */
function previewTalk(bot: Bot, menus: BotSettings['intro']['menus']): { q: string; a: string } {
  for (const q of [...menus.map((m) => m.say.trim()), ...bot.intents.flatMap((it) => (it.answer && it.examples[0] ? [it.examples[0].text] : []))]) {
    if (!q) continue;
    const r = classified(q, bot).result;
    if (r?.kind === 'intent' && !r.flowId && r.answer) return { q, a: r.answer };
    if (r?.kind === 'doc') return { q, a: r.doc!.answer };
  }
  return { q: '(예시) 고객이 보낸 말', a: '(예시) 챗봇의 답. 말풍선 색과 글자 크기를 여기서 확인하세요.' };
}

function MenuRow({ i, last, menu, moveMenu }: { i: number; last: boolean; menu: BotSettings['intro']['menus'][number]; moveMenu: (i: number, by: number) => void }) {
  const bot = curBot(), say = menu.say.trim();
  const { result: r, error } = say ? classified(say, bot) : { result: null, error: '' };
  const where = !say ? '' : error ? `→ 확인하지 못함(${error})` : !r ? '→ 확인하는 중…' : r.kind === 'intent' ? intentWhere(bot, r) : r.kind === 'doc' ? `→ 문서로 답함(${r.doc!.label})` : r.kind === 'handoff' ? '→ 상담사 연결' : '→ 알아듣지 못함 — 인텐트 예시 문장과 맞춰 주세요';
  return (
    <>
      <div className="mrow">
        <select className="ctl" value={menu.icon} onChange={(e) => editSettings((d) => { d.intro.menus[i].icon = e.target.value; })} aria-label={`메뉴 ${i + 1} 아이콘`}>
          {MENU_ICONS.map(([k, name]) => <option key={k} value={k}>{name}</option>)}
        </select>
        <input className="ctl" value={menu.label} maxLength={14} placeholder="예: 예약 변경" onChange={(e) => editSettings((d) => { d.intro.menus[i].label = e.target.value; })} aria-label={`메뉴 ${i + 1} 버튼 이름`} />
        <input className="ctl" value={menu.say} maxLength={60} placeholder="예: 예약 변경하고 싶어요" onChange={(e) => editSettings((d) => { d.intro.menus[i].say = e.target.value; })} aria-label={`메뉴 ${i + 1} 보낼 말`} />
        <span className="mini">
          <button type="button" className="iconbtn" disabled={i === 0} onClick={() => moveMenu(i, -1)} aria-label={`메뉴 ${i + 1} 위로`} title="위로"><Icon name="up" size={16} /></button>
          <button type="button" className="iconbtn" disabled={last} onClick={() => moveMenu(i, 1)} aria-label={`메뉴 ${i + 1} 아래로`} title="아래로"><Icon name="down" size={16} /></button>
          <button type="button" className="iconbtn" onClick={() => editSettings((d) => { d.intro.menus.splice(i, 1); })} aria-label={`메뉴 ${i + 1} 지우기`} title="지우기"><Icon name="trash" size={16} /></button>
        </span>
      </div>
      {where && <p className={'mwhere ' + (r?.kind === 'none' ? 'tag-warn' : 'help')}>{where}</p>}
    </>
  );
}

/** 로고 올리기 · 지우기 — 고르면 바로 서버에 저장된다(스킨의 [저장]과 따로) */
function LogoRow({ skin }: { skin: Skin }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [confirmDel, setConfirmDel] = useState(false);
  const run = async (file: File | null) => {
    if (file) { const bad = logoFileError(file); if (bad) { setError(bad); return; } }
    setBusy(true); setError('');
    setError(await changeLogo(file));
    setBusy(false);
  };
  const logo = skin.logo;
  return (
    <div className="srow">
      <div className="sk">로고<small>머리글에 높이 26px, 가로 최대 84px 로 보입니다. 없으면 봇 이름만</small></div>
      <div className="sv">
        <div className="rowline">
          {/* eslint-disable-next-line @next/next/no-img-element -- 서버가 내주는 로고 그림(크기 제각각)을 그대로 보인다 */}
          {logo && <span className="logobox"><img src={logo.url} alt="지금 로고" /></span>}
          <label className={'btn sm' + (busy ? ' disabled' : '')}>
            <Icon name="plus" size={16} />{busy ? '올리는 중…' : logo ? '바꾸기' : '올리기'}
            <input type="file" accept="image/png,image/jpeg,image/webp" hidden disabled={busy} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void run(f); }} aria-label="로고 그림 고르기" />
          </label>
          {logo && !confirmDel && <button type="button" className="btn sm ghost" disabled={busy} onClick={() => setConfirmDel(true)}><Icon name="trash" size={16} />지우기</button>}
          {logo && <span className="help">{logo.width}×{logo.height}px · {Math.ceil(logo.bytes / 1024)}KB</span>}
        </div>
        {logo && confirmDel && (
          <div className="notice warn" role="alertdialog" aria-label="로고 지우기 확인">
            <span>로고를 지울까요? 바로 저장되어 챗봇 머리글에는 봇 이름만 보입니다. 되돌릴 수 없고, 다시 쓰려면 그림을 새로 올려야 합니다.</span>
            <span className="rowline"><button type="button" className="btn sm ghost" onClick={() => setConfirmDel(false)}>취소</button><button type="button" className="btn sm danger" disabled={busy} onClick={() => { setConfirmDel(false); void run(null); }}>로고 지우기</button></span>
          </div>
        )}
        {error ? <p className="tag-err" role="alert" style={{ fontWeight: 500 }}>{error}</p> : <p className="help">png · jpg · webp, 256KB 이하, 가로세로 16~1024px. 고르면 바로 저장됩니다.</p>}
      </div>
    </div>
  );
}

/**
 * 고객 화면 미리보기 — 챗봇 페이지와 같은 chatskin.css 로 저장 전 값을 그린다.
 * 보이는 것은 v3 전과 같다: 날짜 · 인사와 빠른 메뉴(인트로를 끄면 봇 인사 한 줄) · 안내 카드 · 묻고 답하기 한 쌍 · 상담사 연결 · 처음으로 · 메뉴 · 입력창
 */
function Preview({ settings, botName }: { settings: BotSettings; botName: string }) {
  const talk = previewTalk(curBot(), settings.intro.menus);
  const { skin, intro } = settings;
  const name = skin.title || botName;
  const fs = FONT_SIZES.find(([k]) => k === skin.fontSize)?.[2] ?? 15;
  const vars = { ...skinVars(skin), '--fs': fs + 'px' } as React.CSSProperties;
  const logo = skin.logo?.url ?? '';
  // 실제 챗봇과 같은 규칙 — 봇 배경이 기본값이면 말풍선 없는 문서형
  const bot = 'row bot' + (isBubbled(skin.botBg) ? ' bubbled' : '');
  const who = <div className="b-id"><span className="orb" aria-hidden="true" /><b>{name}</b></div>;
  // 안내 카드 — 챗봇 페이지처럼 인트로를 꺼도 보인다. 메뉴는 인트로를 켰을 때만 붙는다
  const tries = pickTryItems(intro.use ? intro.menus : []);
  const guide = guideLines(intro.guide, tries.flow?.label);
  return (
    <div className="cs pv3 home" style={vars} inert>
      <div className="head">
        {/* eslint-disable-next-line @next/next/no-img-element -- 관리자가 넣은 로고를 고객 화면과 같게 그린다 */}
        {logo && <img className="logo" src={logo} alt="" />}
        <div className="id"><b>{name}</b></div>
      </div>
      <div className="sheet">
        <div className="scroll">
          <div className="datechip">{TODAY}</div>
          {intro.use ? (
            <section className="intro">
              <div className="hi">
                <p className="big">{lines(intro.greeting).map((l, i) => <span key={i}>{l && l === intro.highlight ? <em>{l}</em> : l}<br /></span>)}</p>
                {intro.sub && <p className="sub">{lines(intro.sub).map((l, i) => <span key={i}>{l}<br /></span>)}</p>}
              </div>
              <div className="stage"><span className="orb big" style={{ '--s': '112px' } as React.CSSProperties} /></div>
              {intro.menus.length > 0 && <div className="menus short">{intro.menus.map((m, i) => <button key={i} type="button"><span className="mi"><Icon name={m.icon || 'help'} /></span><em>{m.label || '버튼 이름'}</em></button>)}</div>}
            </section>
          ) : <div className={bot}>{who}<div className="bubble">안녕하세요, {name}예요. 무엇을 도와드릴까요?</div></div>}
          {guide && (
            <section className="tryguide">
              {guide.title && <p className="tg-title">{guide.title}</p>}
              <ol>
                {GUIDE_LINES.filter(([k]) => guide[k]).map(([k, head]) => {
                  const m = k === 'flow' ? tries.flow : k === 'ask' ? tries.question : undefined;
                  return <li key={k}><b>{head}</b><span>{guide[k]}</span>{m && <span className="trychip">{m.say}</span>}</li>;
                })}
              </ol>
            </section>
          )}
          <div className="row me">{skin.showTime && <span className="time">14:02</span>}<div className="bubble">{talk.q}</div></div>
          <div className={bot}>{who}<div className="bubble">{talk.a}</div></div>
        </div>
        <div className="dock">
          <div className="quick"><span className="qbtn brand"><Icon name="headset" size={16} />상담사 연결</span><span className="qbtn"><Icon name="home" size={16} />처음으로</span></div>
          <div className="inputbar"><span className="menubtn"><Icon name="plus" size={20} /><span>메뉴</span></span><input readOnly tabIndex={-1} placeholder={skin.placeholder} aria-label="입력창 미리보기" /><span className="send"><Icon name="send" size={20} /></span></div>
        </div>
      </div>
    </div>
  );
}

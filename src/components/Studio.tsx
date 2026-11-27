'use client';

import { useEffect } from 'react';
import { go, loadBots, settingsDirty, untrainedCount } from '@/lib/actions';
import { chatUrl } from '@/lib/links';
import { errCount } from '@/lib/rules';
import { S, curBot, emit, useStudio, type Route } from '@/lib/store';
import Editor from './editor/Editor';
import { Icon } from './icons';
import Modals from './Modals';
import { Page } from './pages';
import RefsTab from './RefsTab';
import Toast from './Toast';

/** 왼쪽 메뉴 — [묶음 이름, [화면, 이름, 아이콘][]] */
const NAV: [string, [Route, string, string][]][] = [
  ['', [['home', '대시보드', 'home']]],
  ['봇 설정', [['skin', '스킨 · 인트로', 'palette']]],
  ['대화 설계', [['flows', '시나리오', 'flow'], ['intents', '인텐트', 'intent'], ['entities', '엔터티', 'tag'], ['contexts', '변수', 'variable'], ['parts', 'API 도구', 'plug'], ['knowledge', '지식(문서)', 'doc']]],
  ['운영', [['release', '테스트 · 배포', 'rocket'], ['logs', '대화 기록', 'log']]],
];
const THEME_KEY = 'botstudio-admin-theme';

/** 밝게 ↔ 어둡게. 고른 적이 없으면 기기 설정을 따른다(globals.css 의 prefers-color-scheme). */
function toggleTheme() {
  const root = document.documentElement;
  const now = root.dataset.theme || (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  const next = now === 'dark' ? 'light' : 'dark';
  root.dataset.theme = next;
  try { localStorage.setItem(THEME_KEY, next); } catch { /* 저장을 못 해도 이번 화면에서는 바뀐다 */ }
}

export default function Studio() {
  useStudio();
  // 읽기 전용 데모(설계 서비스의 DEMO_READ_ONLY)면 위에 안내를 띄운다. 막는 것은 서버가 하고, 여기는 알리기만 한다.
  // 「처음 데이터로 되돌리기」는 쓸 수 있는 곳(로컬 개발 환경)에서만 단추를 보인다
  const readOnly = S.readOnly;
  useEffect(() => {
    fetch('/api/v1/health', { cache: 'no-store' })
      .then((res) => res.json())
      .then((json: { data?: { readOnly?: boolean; resettable?: boolean } }) => { S.readOnly = !!json.data?.readOnly; S.resettable = !!json.data?.resettable; emit(); })
      .catch(() => { /* 상태를 못 읽어도 화면은 그대로 쓴다 */ });
  }, []);
  useEffect(() => {
    try { const saved = localStorage.getItem(THEME_KEY); if (saved === 'dark' || saved === 'light') document.documentElement.dataset.theme = saved; } catch { /* 기기 설정을 따른다 */ }
    void loadBots();
  }, []);

  const ready = !S.loading && !S.loadError, bot = ready ? curBot() : undefined;
  // 저장하지 않은 변경(시나리오 · 스킨)이 있으면 새로 고침 · 탭 닫기 전에 브라우저가 한 번 묻게 한다. 화면 안 이동은 확인 창이 따로 막는다
  const unsaved = ready && (S.bots.some((b) => b.flows.some((f) => f.dirty)) || settingsDirty());
  useEffect(() => {
    if (!unsaved) return;
    const ask = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', ask);
    return () => window.removeEventListener('beforeunload', ask);
  }, [unsaved]);
  const refs = S.route === 'refs', noLnb = refs || S.route === 'editor' || !bot;

  return (
    <div className="shell">
      <header className="gnb">
        <button type="button" className="logo" onClick={() => go('bots')} title="봇 목록으로"><span className="mk"><Icon name="bot" /></span><span>봇 스튜디오</span></button>
        <nav className="gtabs" aria-label="큰 메뉴">
          <button type="button" className="gtab" aria-current={!refs ? 'page' : undefined} onClick={() => { if (refs) go(bot ? 'home' : 'bots'); }}>챗봇 관리</button>
          <button type="button" className="gtab" aria-current={refs ? 'page' : undefined} onClick={() => go('refs')}>규칙 · 참고</button>
        </nav>
        <span className="sp" />
        {readOnly && <span className="chip warn ro" role="status" title="둘러보기와 테스트 대화는 됩니다. 저장 · 공개 · 삭제는 서버가 받지 않습니다"><Icon name="info" size={14} />읽기 전용 데모<span className="more"> · 저장 · 공개는 되지 않습니다</span></span>}
        <div className="gnb-tools">
          {bot && <a className="btn sm" href={chatUrl(bot.id)} target="_blank" rel="noreferrer" title="공개된 버전으로 대화하는 고객 화면을 새 창으로 엽니다"><Icon name="external" size={16} /><span className="txt">챗봇 페이지 열기</span></a>}
          <button type="button" className="iconbtn" onClick={toggleTheme} aria-label="밝게 · 어둡게 바꾸기" title="밝게 · 어둡게 바꾸기"><Icon name="sun" /></button>
        </div>
      </header>

      <div className={'frame' + (noLnb ? ' nolnb' : '')}>
        {bot ? <Lnb /> : <aside className="lnb" />}
        <main className="amain">
          {refs ? <RefsTab />
            : S.loading ? <div className="loading">불러오는 중…</div>
              : S.loadError ? <div className="loading err"><p>서버에서 봇을 불러오지 못했습니다: {S.loadError}</p><button className="btn" onClick={() => { S.loading = true; void loadBots(); }}>다시 시도</button></div>
                : S.route === 'editor' ? <Editor /> : <Page />}
        </main>
      </div>
      <Modals />
      <Toast />
    </div>
  );
}

function Lnb() {
  const bot = curBot();
  const problems = bot.flows.reduce((a, f) => a + errCount(f, bot), 0), pending = untrainedCount(bot.intents);
  const badge = (k: Route) => {
    if (k === 'flows' && problems > 0) return <span className="chip err cnt" title="공개하기 전에 고쳐야 하는 오류">{problems}</span>;
    if (k === 'skin' && settingsDirty()) return <span className="chip warn cnt">저장 안 됨</span>;
    if (k === 'intents' && pending > 0) return <span className="chip warn cnt" title="학습 전 예시 — [학습]을 눌러야 반영됩니다">학습 전 {pending}</span>;
    return null;
  };
  return (
    <aside className="lnb" aria-label="관리자 메뉴">
      <button type="button" className="botsw" onClick={() => go('bots')} title="다른 봇으로 바꾸거나 새 봇을 만듭니다">
        <span className="av"><Icon name="bot" /></span>
        <span><small>지금 봇</small><b>{bot.name}</b></span>
        <span className="go"><Icon name="swap" size={16} /></span>
      </button>
      {NAV.map(([group, items]) => (
        <div key={group || 'top'} style={{ display: 'contents' }}>
          {group && <div className="lgrp">{group}</div>}
          {items.map(([k, label, icon]) => (
            <button key={k} type="button" className="litm" aria-current={S.route === k ? 'page' : undefined} onClick={() => go(k)}>
              <Icon name={icon} /><span>{label}</span>{badge(k)}
            </button>
          ))}
        </div>
      ))}
    </aside>
  );
}

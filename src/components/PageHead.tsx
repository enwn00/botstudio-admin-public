'use client';

import { go } from '@/lib/actions';
import { curBot } from '@/lib/store';

/**
 * 목록 화면의 머리 — 제목 → 지금 위치 → 대표색 줄 → 한 줄 설명.
 * 모든 화면이 같은 자리에서 제목과 주요 버튼을 찾을 수 있게 한 곳에서 그린다.
 */
export function PageHead({ title, group, inBot = true, desc, children }: {
  title: React.ReactNode;
  /** 왼쪽 메뉴의 묶음 이름(만들기 · 언어 이해 · 운영 · 챗봇 화면) */
  group?: string;
  /** 봇 안의 화면인지 — 봇 목록처럼 봇 밖의 화면은 false */
  inBot?: boolean;
  desc?: React.ReactNode;
  /** 오른쪽 위 버튼들 */
  children?: React.ReactNode;
}) {
  const bot = inBot ? curBot() : undefined;
  // 이동 경로의 끝은 지금 화면 이름 — 봇 홈은 제목이 봇 이름이라 「홈」으로 쓴다
  const here = typeof title === 'string' ? (bot && title === bot.name ? '홈' : title) : undefined;
  return (
    <header className="ph">
      <div className="ph-top">
        <div>
          <h1>{title}</h1>
          <nav className="crumbs" aria-label="지금 위치">
            <button type="button" onClick={() => go('bots')}>챗봇 관리</button>
            {bot && <><i>›</i><button type="button" onClick={() => go('home')}>{bot.name}</button></>}
            {group && <><i>›</i><span className="grp">{group}</span></>}
            {here && <><i>›</i><span aria-current="page">{here}</span></>}
          </nav>
        </div>
        {children && <div className="ph-act">{children}</div>}
      </div>
      {desc && <p className="ph-desc">{desc}</p>}
    </header>
  );
}

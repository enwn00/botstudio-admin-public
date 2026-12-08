// 규칙 · 참고 — 무엇을 보고 만들었는지, 어떤 규칙으로 동작하는지, 아직 정하지 않은 것(정적 내용).

import { PageHead } from './PageHead';

const ROWS: [string, string, string, string][] = [
  ['봇 만들기', '빈 봇 · 고객센터 기본 · 샘플 복사', '빈 챗봇 / 위자드 / 샘플 챗봇 생성', 'Copilot Studio: 설명으로 에이전트 만들기 · Voiceflow: 템플릿'],
  ['시나리오 목록과 기본 흐름', '일반(인텐트 시작) + 기본 흐름(시작 인사 · 못 알아들었을 때 · 상담사 연결), 사용 켜기/끄기', '일반 흐름 · 이벤트 흐름(활성 토글), 시작 메시지, 기본 설정 답변(폴백)', 'Copilot Studio: 시스템 토픽(대화 시작·폴백·상담사 연결) · Dialogflow CX: 흐름 단위'],
  ['노드 종류', '메시지·버튼 선택·입력 폼·목록·조건 분기·값 설정·다른 흐름으로·종료·도구 호출·상담사 연결·문서 검색·모듈 호출 (12종)', 'Listen·Speak·Carousel·Slot·Split·Jump·Sleep·Knowledge·API·Function·Parameter (11종)', 'Copilot Studio: 메시지·질문·조건·변수·토픽 이동·생성형 답변 · Voiceflow: Talk/Listen/Logic/API/AI'],
  ['캔버스 편집', '끌어 놓기, 출구 점을 끌어 연결, 자동 정렬, 확대·맞춤, 되돌리기', '상단 노드 클릭으로 추가, 연결점 드래그, 노드별 [적용]·전체 [저장]', 'Voiceflow·Botpress: 자유 캔버스 · Copilot Studio: 위→아래 트리'],
  ['노드 안 설정', '오른쪽 패널 한 곳(설정·출구), 출구는 드롭다운으로도 연결', '노드 팝업에서 설정 후 [적용]', 'Botpress: 노드 안 카드 · Dialogflow CX: 페이지 설정 창'],
  ['변수', '노드 출력이 자동으로 변수, 앞 단계 값만 연결 권장, 저장할 때 변수 목록에 함께 등록', '파라미터(흐름·세션), 공통 변수, 시스템 파라미터', 'Copilot Studio: 질문 노드가 변수를 바로 만듦 · Dialogflow CX: 폼 파라미터'],
  ['조건 분기', '대상·비교·값 칸 + 문장으로 보기, 모두/하나라도', 'Split 노드: 조건식 선택박스, 여러 조건은 and', 'Copilot Studio: 조건 노드(드롭다운) · Dialogflow CX: 라우트 조건'],
  ['API 연동', '도구 계약(입력·출력·결과 3갈래), 개발자 설정은 숨김', 'API 관리(개발자 영역) + API 노드(JsonPath 출력) + Function(JavaScript)', 'Copilot Studio: 커넥터·액션 · Dialogflow CX: 웹훅'],
  ['문서(지식)', '「못 알아들었을 때」 흐름의 문서 검색 노드, 근거 기준, 중간 질문 후 복귀', '지식 라이브러리 FAQ+: 의도로 추론 안 된 질문에 답함, Knowledge 노드', 'Copilot Studio: 생성형 답변(폴백) · Dialogflow CX: 데이터 저장소'],
  ['테스트', '이 흐름부터/봇 처음부터, 캔버스에 지금 노드 표시, 디버그(변수·지나온 길), 도구 결과 고르기', '테스트 패널 일반·디버그 모드, 대화 의도 테스트', 'Copilot Studio: 테스트 창 「토픽 따라가기」 · Botpress: 에뮬레이터·디버거'],
  ['버전·공개', '초안 저장 ↔ 공개(운영), 바뀐 노드 요약, 오류 0·평가 90% 기준', '문서상 버전 개념 없음(저장 = 반영)', 'Dialogflow CX: 버전·환경 · Voiceflow: 버전 공개'],
  ['말로 만들기', 'API 도구 목록만 재료, 검증 실패 시 다시 만들기, 없는 도구는 비워 둠, 예외 출구를 질문으로', '문서상 없음', 'Copilot Studio: 설명으로 토픽 만들기 · Kore.ai: 대화 작업 자동 생성 · Cognigy: 흐름 생성'],
];

const PAIN: [string, string][] = [
  ['노드 > 응답 그룹 > 아웃풋 > 탭으로 깊게 들어가야 함', '노드 하나 = 할 일 하나. 설정은 오른쪽 패널 한 곳'],
  ['조건을 기호로 직접 쳐야 하고 틀려도 조용함', '대상·비교·값을 골라 만들고 문장으로 보여 줌. 값이 비면 오류로 막음'],
  ['도구 출력 이름을 변수로 따로 또 등록', '출력이 자동으로 변수. 저장할 때 함께 등록(편집기 변수 탭 · 변수 화면에서 확인)'],
  ['기획자가 응답 경로·파라미터 위치 같은 개발 용어를 다룸', '도구 계약으로 감싸 업무 이름·한글 입력만 보임. 개발자 보기에서만 주소·경로'],
  ['저장 전에 다른 화면으로 가면 작업이 사라짐(단비 문서)', '나갈 때 [저장하고 나가기]·[버리고 나가기]를 물음'],
  ['테스트할 때 어느 노드를 지나는지 안 보임', '캔버스에 지금 노드 표시 + 디버그에 변수와 지나온 길'],
  ['운영 중인 시나리오를 바로 고쳐야 함', '초안을 고치고 [공개]할 때만 운영에 반영'],
];

const STACK: [string, string][] = [
  ['관리자 페이지', 'botstudio-admin — Next.js 16 (App Router) · React 19 · TypeScript. 서버의 관리자용 API(/api/v1)만 부름'],
  ['챗봇 페이지', 'botstudio-chat — Next.js 16 · React 19. 대화 실행 서비스의 대화 API 만 부름. 브라우저로 그래프가 내려가지 않음'],
  ['대화 실행 서비스', 'botstudio-runtime — Node.js 26 · TypeScript · Fastify. 공개 스냅샷(릴리스)을 받아 고객과 대화, 전용 MySQL'],
  ['설계 서비스', 'botstudio-api — Laravel 13 (PHP 8.5). 봇 · 시나리오 · 인텐트 · 엔터티 저장, 검사와 공개, 릴리스를 만들어 대화 실행 서비스로 보냄'],
  ['DB', 'MySQL — bots(settings 포함) · flows(초안 graph · 운영 live_graph) · flow_publishes'],
  ['실행 구성', 'botstudio-docker — Docker Compose 로 모두 함께 띄움'],
  ['아직 흉내', '도구 호출 결과 · 문서 검색 · AI 초안 생성은 정해진 값으로 동작. 편집기의 테스트 탭은 아직 브라우저 쪽 엔진으로 실행'],
];

const A = ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href} target="_blank" rel="noreferrer">{children}</a>;

export default function RefsTab() {
  return (
    <div className="pg">
    <PageHead title="만든 기준 · 동작 규칙" inBot={false} desc="봇 스튜디오를 만든 사람이 남긴 설명 자료입니다 — 무엇을 보고 만들었는지, 어떤 규칙으로 동작하는지, 아직 정하지 않은 것. 봇 설정과는 상관없습니다." />
    <section id="refs">
      <div className="sec">
        <div className="sec-h"><h3>화면별로 참고한 것</h3><p>단비AI는 공개 문서(doc.danbee.ai) 기준, 다른 빌더는 공개 문서·제품 소개 기준입니다</p></div>
        <div className="sec-b table-wrap">
          <table className="out">
            <thead><tr><th>화면 · 기능</th><th>봇 스튜디오</th><th>단비AI</th><th>다른 빌더</th></tr></thead>
            <tbody>{ROWS.map((r) => <tr key={r[0]}><td><b>{r[0]}</b></td><td>{r[1]}</td><td><small>{r[2]}</small></td><td><small>{r[3]}</small></td></tr>)}</tbody>
          </table>
        </div>
      </div>
      <div className="sec">
        <div className="sec-h"><h3>기존 시나리오 빌더에서 기획자가 어려웠던 점 → 여기서 푼 방식</h3></div>
        <div className="sec-b table-wrap">
          <table className="out">
            <thead><tr><th>어려웠던 점</th><th>봇 스튜디오</th></tr></thead>
            <tbody>{PAIN.map((p) => <tr key={p[0]}><td>{p[0]}</td><td>{p[1]}</td></tr>)}</tbody>
          </table>
        </div>
      </div>
      <div className="sec">
        <div className="sec-h"><h3>프로젝트 구성</h3><p>저장소 넷으로 나눠 관리합니다. 자세한 것은 botstudio-docker 의 설계 문서에 있습니다</p></div>
        <div className="sec-b table-wrap">
          <table className="out"><tbody>{STACK.map((r) => <tr key={r[0]}><td><b>{r[0]}</b></td><td>{r[1]}</td></tr>)}</tbody></table>
        </div>
      </div>
      <div className="rules-grid">
        <div className="card"><h2>만드는 것 <span className="chip brand">제안</span></h2><ul><li>봇 → 시나리오 목록 → 캔버스 편집기 → 오른쪽 설정 패널의 한 줄 흐름</li><li>도구 계약과 칸 나눈 조건, 출력 자동 변수</li><li>초안·공개 두 단계와 평가 세트</li><li>말로 만들기(API 도구 목록만 재료, 검증 후 질문)</li></ul></div>
        <div className="card"><h2>안전하게 만들 것 <span className="chip">서버가 판단</span></h2><ul><li>검사·공개 조건은 서버가 다시 확인합니다. 화면 검사는 안내용입니다</li><li>AI에는 도구 계약·인텐트 이름만 보내고, 고객 대화·개인정보는 보내지 않습니다</li><li>공개는 운영 버전을 새로 만들 뿐 덮어쓰지 않습니다(이전 버전으로 되돌리기 가능)</li><li>휴대폰 번호·사업자번호·이메일은 가려서 변수에 저장합니다</li></ul></div>
        <div className="card"><h2>참고한 화면</h2><ul>
          <li><A href="https://doc.danbee.ai/chatflow.html">단비AI — 대화 흐름·노드</A> · <A href="https://doc.danbee.ai/chatbot_create.html">챗봇 생성</A> · <A href="https://doc.danbee.ai/demo_n_test_panel.html">테스트 패널</A> · <A href="https://doc.danbee.ai/knowledge_faq2.html">지식 FAQ+</A></li>
          <li><A href="https://learn.microsoft.com/microsoft-copilot-studio/nlu-authoring">Copilot Studio — 설명으로 토픽 만들기</A> · <A href="https://learn.microsoft.com/microsoft-copilot-studio/guidance/generative-orchestration">생성형 오케스트레이션</A></li>
          <li><A href="https://cloud.google.com/dialogflow/cx/docs">Dialogflow CX 문서</A> · <A href="https://docs.voiceflow.com/">Voiceflow 문서</A> · <A href="https://botpress.com/docs">Botpress 문서</A></li>
          <li><A href="https://developer.kore.ai/v10/docs/bots/nlp/llm-and-generative-ai/">Kore.ai — 자동 대화 작업 생성</A> · <A href="https://docs.cognigy.com/ai/generative-ai">Cognigy — 흐름 생성</A> · <A href="https://rasa.com/docs/learn/guides/integrating-rag/">Rasa — 흐름 + 문서 검색</A></li>
        </ul></div>
        <div className="card"><h2>확인 필요 <span className="chip warn">결정</span></h2><ol>
          <li><b>캔버스 모양</b><div className="ab"><span>A. 자유 캔버스(지금 방식, Voiceflow · Botpress)</span><span>B. 위→아래 트리(Copilot Studio) — 단순하지만 되돌아가는 연결이 보기 어려움</span></div></li>
          <li><b>노드 설정 위치</b><div className="ab"><span>A. 오른쪽 패널 (제안)</span><span>B. 팝업 + [적용](단비AI) — 캔버스를 가림</span></div></li>
          <li><b>비어 있는 출구</b><div className="ab"><span>A. 공개는 허용, 「확인」으로 표시 (제안)</span><span>B. 모든 출구를 이어야 공개</span></div></li>
          <li><b>시나리오 중간 질문</b><div className="ab"><span>A. 문서로 답하고 하던 단계로 복귀 (제안)</span><span>B. 시나리오 중에는 문서를 쓰지 않음</span></div></li>
          <li><b>공개 기준</b><div className="ab"><span>A. 오류 0 + 평가 90% (제안)</span><span>B. 오류 0만</span></div></li>
        </ol></div>
      </div>
    </section>
    </div>
  );
}

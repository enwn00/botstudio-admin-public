// @fontsource-variable/pretendard 는 CSS 만 내보내고 타입 선언이 없다(noto-sans-kr 는 꾸러미에 index.d.css.ts 가 들어 있다).
// layout.tsx 의 import 를 타입 검사가 알아보게 하는 선언 한 줄이다.
declare module '@fontsource-variable/pretendard';

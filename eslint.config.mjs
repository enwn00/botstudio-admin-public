import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    // 화면 상태는 src/lib/store.ts 한 곳의 객체를 이벤트에서 직접 고치고 emit() 으로 다시 그린다(시안 구조 그대로).
    // React Compiler 는 켜지 않았으므로 동작에는 문제가 없지만, 이 규칙은 그 방식을 모두 오류로 본다.
    // 불변 갱신(예: zustand + immer)으로 바꾸면 이 줄을 지우고 규칙을 다시 켠다.
    rules: { "react-hooks/immutability": "off" },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
]);

export default eslintConfig;

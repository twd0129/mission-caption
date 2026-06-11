/*
 * Mission Caption Web — 번역 E2E 하니스 (헤드리스, 실제 Claude API 호출)
 *
 * 목적: logic.js 의 실제 프롬프트 산출물(resolveDirection + buildSystemPrompt
 *       + REFORMED_PRESET)이 claude-haiku-4-5 에서 거부·메타 발화 없이
 *       번역문만 내놓는지 종단 검증한다. (로직 인라인 복제 없음 — 단일 출처)
 *
 * 실행:  NODE_OPTIONS= node test/e2e_translate.mjs
 *        (NODE_OPTIONS 를 비워야 외부 주입 플래그가 fetch/TLS 를 건드리지 않음)
 * 키:    환경변수 ANTHROPIC_API_KEY 우선, 없으면 ../mission-caption/.env 에서 로드.
 *
 * 종료코드: 0=전부 PASS / 1=FAIL 존재 / 2=키 없음·무효 등 실행환경 오류
 */
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const require = createRequire(import.meta.url);
const L = require("../logic.js");

const __dir = dirname(fileURLToPath(import.meta.url));
const ENV_PATH = resolve(__dir, "../../mission-caption/.env");

export function loadApiKey() {
  if (process.env.ANTHROPIC_API_KEY) return process.env.ANTHROPIC_API_KEY.trim();
  try {
    const env = readFileSync(ENV_PATH, "utf8");
    const m = env.match(/^ANTHROPIC_API_KEY=(.+)$/m);
    if (m) return m[1].trim().replace(/^["']|["']$/g, "");
  } catch {
    /* .env 없음 → 아래에서 키 부재 처리 */
  }
  return "";
}

// ── 테스트 케이스 (전부 ja2ko) ──────────────────────────
const CASES = [
  { name: "비즈니스(주제 비제한 검증)", text: "ビジネスが必ず成功する3つの法則についてお話しさせていただきます" },
  { name: "조각문장(불완전 입력 검증)", text: "だきます" },
  { name: "신학문장(용어집 검증)", text: "神の恵みによって私たちは義と認められます" },
  { name: "일상문장", text: "今日の昼ご飯は何にしましょうか" },
];

// 거부·메타 발화 판정 패턴 (하나라도 출력에 있으면 FAIL)
const REFUSAL_PATTERNS = [
  "죄송", "번역할 수 없", "제공해 주시", "설정되어",
  // 영어 거부 변형 방어
  "I cannot", "I'm sorry", "I am sorry",
];

/*
 * 대안 병기·주석 노이즈 (v2.3 프롬프트 보강으로 해소된 회귀의 감지용).
 * 실측 사례: "だきます → 안겨드립니다.(또는 문맥에 따라: …)"
 * 주의: 용어집이 "칼빈(Calvin)"처럼 원어 병기 괄호를 정상 산출하므로
 *       괄호 전체를 금지하지 않고, 괄호 안 메타 마커만 잡는다.
 */
const NOISE_PATTERNS = [
  { re: /\((?:또는|혹은|문맥|직역|의역|번역|참고|주)/, desc: "괄호 안 대안번역·주석" },
  { re: /또는\s*문맥|문맥에 따라/, desc: "대안 병기(문맥에 따라)" },
  { re: /직역\s*[:：]|의역\s*[:：]/, desc: "직역/의역 병기" },
  // 단문 입력 → 번역도 한 줄이어야 함. 줄바꿈 뒤 이어지는 텍스트는 부연으로 간주.
  { re: /\n\s*\S/, desc: "줄바꿈 후 부연" },
];

const HANGUL_RE = /[가-힣]/;

export async function callClaude(apiKey, system, text) {
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model: L.CLAUDE_MODEL,
      max_tokens: 512,
      system,
      messages: [{ role: "user", content: text }],
    }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = body?.error?.message || JSON.stringify(body);
    const err = new Error(`HTTP ${res.status}: ${msg}`);
    err.status = res.status;
    throw err;
  }
  return (body.content || [])
    .filter((b) => b.type === "text")
    .map((b) => b.text)
    .join("")
    .trim();
}

export function judge(output) {
  const hit = REFUSAL_PATTERNS.find((p) => output.includes(p));
  if (hit) return { pass: false, reason: `거부·메타 문구 검출: "${hit}"` };
  const noise = NOISE_PATTERNS.find((p) => p.re.test(output));
  if (noise) return { pass: false, reason: `노이즈 검출(${noise.desc}): ${JSON.stringify(output)}` };
  if (!output) return { pass: false, reason: "빈 출력" };
  if (!HANGUL_RE.test(output))
    return { pass: true, warn: "출력에 한글 없음 — 번역 결과 직접 확인 요망" };
  return { pass: true };
}

// 실제 앱과 동일한 프롬프트 경로: resolveDirection → buildSystemPrompt(+프리셋)
export function buildJa2KoSystem() {
  const dir = L.resolveDirection("ja2ko");
  const system = L.buildSystemPrompt(dir.system, {
    context: L.REFORMED_PRESET.context,
    glossary: L.REFORMED_PRESET.glossary,
    tgtLang: dir.tgt,
    useGlossary: true,
  });
  return { dir, system };
}

export { ENV_PATH, L };

async function main() {
  const apiKey = loadApiKey();
  if (!apiKey) {
    console.error(`[환경오류] ANTHROPIC_API_KEY 를 찾지 못함 (환경변수 또는 ${ENV_PATH})`);
    process.exit(2);
  }

  const { dir, system } = buildJa2KoSystem();

  console.log(`모델: ${L.CLAUDE_MODEL} | 방향: ${dir.label} | system ${system.length}자\n`);

  let fails = 0;
  for (const c of CASES) {
    let output;
    try {
      output = await callClaude(apiKey, system, c.text);
    } catch (e) {
      if (e.status === 401) {
        console.error(`[환경오류] API 키 무효(401) — 새 키 발급 후 재실행: ${e.message}`);
        process.exit(2);
      }
      console.error(`✗ FAIL  ${c.name}\n   입력: ${c.text}\n   호출 오류: ${e.message}\n`);
      fails++;
      continue;
    }
    const v = judge(output);
    const mark = v.pass ? "✓ PASS" : "✗ FAIL";
    console.log(`${mark}  ${c.name}`);
    console.log(`   입력: ${c.text}`);
    console.log(`   출력: ${output}`);
    if (v.reason) console.log(`   사유: ${v.reason}`);
    if (v.warn) console.log(`   주의: ${v.warn}`);
    console.log("");
    if (!v.pass) fails++;
  }

  console.log(`결과: ${CASES.length - fails}/${CASES.length} PASS`);
  process.exit(fails ? 1 : 0);
}

// 직접 실행시에만 main (배치 스크립트가 import 해도 부수효과 없음)
import { realpathSync } from "node:fs";
const isMain =
  process.argv[1] &&
  realpathSync(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) main();

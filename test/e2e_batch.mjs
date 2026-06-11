/*
 * Mission Caption Web — 본평가 배치 (transcript 표 일괄 ja2ko 실번역)
 *
 * 입력: 마크다운 표(| ID | Timestamp | Japanese | Korean | Category |)가 든 파일.
 * 출력: 'ID|입력|앱번역|판정' 마크다운 표 파일.
 * 프롬프트·판정은 e2e_translate.mjs 단일 출처(import) — 인라인 복제 없음.
 *
 * 실행: NODE_OPTIONS= node test/e2e_batch.mjs <transcript.md> <out.md>
 * 종료코드: 0=전부 PASS / 1=FAIL 존재 / 2=환경오류
 */
import { readFileSync, writeFileSync } from "node:fs";
import {
  loadApiKey,
  callClaude,
  judge,
  buildJa2KoSystem,
  ENV_PATH,
  L,
} from "./e2e_translate.mjs";

// 표 행 파싱: | 01 | 00:05 | 日本語… | 한국어… | Category |
function parseTranscript(md) {
  const rows = [];
  for (const line of md.split("\n")) {
    const m = line.match(/^\|\s*(\d{2})\s*\|([^|]*)\|([^|]*)\|([^|]*)\|/);
    if (m) rows.push({ id: m[1], ja: m[3].trim() });
  }
  return rows;
}

// 마크다운 표 셀 이스케이프(파이프·줄바꿈)
function cell(s) {
  return String(s).replace(/\|/g, "\\|").replace(/\n/g, "<br>");
}

async function main() {
  const [inPath, outPath] = process.argv.slice(2);
  if (!inPath || !outPath) {
    console.error("사용법: NODE_OPTIONS= node test/e2e_batch.mjs <transcript.md> <out.md>");
    process.exit(2);
  }
  const apiKey = loadApiKey();
  if (!apiKey) {
    console.error(`[환경오류] ANTHROPIC_API_KEY 를 찾지 못함 (환경변수 또는 ${ENV_PATH})`);
    process.exit(2);
  }
  const rows = parseTranscript(readFileSync(inPath, "utf8"));
  if (!rows.length) {
    console.error(`[환경오류] ${inPath} 에서 표 행을 찾지 못함`);
    process.exit(2);
  }

  const { dir, system } = buildJa2KoSystem();
  console.log(
    `모델: ${L.CLAUDE_MODEL} | 방향: ${dir.label} | system ${system.length}자 | ${rows.length}문장\n`
  );

  let fails = 0;
  const out = [];
  out.push("# 통역앱 본평가 출력 (v2.3 프롬프트 + 용어집 ON)");
  out.push("");
  out.push(`- 모델: ${L.CLAUDE_MODEL} / 방향: ja2ko / system ${system.length}자`);
  out.push(`- 입력: ${inPath}`);
  out.push("");
  out.push("| ID | 입력 | 앱번역 | 판정 |");
  out.push("|:---|:---|:---|:---|");

  for (const r of rows) {
    let translated = "";
    let verdict;
    try {
      translated = await callClaude(apiKey, system, r.ja);
      verdict = judge(translated);
    } catch (e) {
      if (e.status === 401) {
        console.error(`[환경오류] API 키 무효(401): ${e.message}`);
        process.exit(2);
      }
      verdict = { pass: false, reason: `호출 오류: ${e.message}` };
    }
    const label = verdict.pass
      ? verdict.warn
        ? `PASS(주의: ${verdict.warn})`
        : "PASS"
      : `FAIL(${verdict.reason})`;
    if (!verdict.pass) fails++;
    console.log(`${verdict.pass ? "✓" : "✗"} ${r.id}  ${translated || "(출력없음)"}`);
    out.push(`| ${r.id} | ${cell(r.ja)} | ${cell(translated)} | ${cell(label)} |`);
  }

  out.push("");
  out.push(`**결과: ${rows.length - fails}/${rows.length} PASS**`);
  out.push("");
  writeFileSync(outPath, out.join("\n"));
  console.log(`\n결과: ${rows.length - fails}/${rows.length} PASS → ${outPath}`);
  process.exit(fails ? 1 : 0);
}

main();

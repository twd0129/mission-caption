"use strict";
/*
 * Mission Caption Web — 순수 로직 단위테스트 (node:test, 외부 의존성 0)
 * 실행: node --test   (또는 node test/logic.test.js)
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const L = require("../logic.js");

// ── 1. 방향 해석 / 언어감지 ─────────────────────────────
test("detectLangHeuristic: 한/일/영 구분", () => {
  assert.equal(L.detectLangHeuristic("Hello world"), "en");
  assert.equal(L.detectLangHeuristic("안녕하세요 여러분"), "ko");
  assert.equal(L.detectLangHeuristic("こんにちは皆さん"), "ja");
  assert.equal(L.detectLangHeuristic("カタカナ"), "ja");
  // 혼합: 한글이 먼저 잡히면 ko
  assert.equal(L.detectLangHeuristic("API는 무엇인가"), "ko");
});

test("resolveDirection: 6개 명시 모드 → 올바른 src/tgt/sttLang/system", () => {
  const cases = {
    en2ko: ["en", "ko", "en-US"],
    ko2en: ["ko", "en", "ko-KR"],
    en2ja: ["en", "ja", "en-US"],
    ja2en: ["ja", "en", "ja-JP"],
    ko2ja: ["ko", "ja", "ko-KR"],
    ja2ko: ["ja", "ko", "ja-JP"],
  };
  for (const [mode, [src, tgt, stt]] of Object.entries(cases)) {
    const r = L.resolveDirection(mode);
    assert.equal(r.src, src, mode + " src");
    assert.equal(r.tgt, tgt, mode + " tgt");
    assert.equal(r.sttLang, stt, mode + " sttLang");
    assert.equal(r.system, L.SYSTEM_PROMPTS[mode], mode + " system");
  }
});

test("resolveDirection: auto → 감지언어로 방향 결정 (en→ko, ko→en, ja→ko)", () => {
  assert.equal(L.resolveDirection("auto", "Grace and peace").direction, "en2ko");
  assert.equal(L.resolveDirection("auto", "은혜와 평강").direction, "ko2en");
  assert.equal(L.resolveDirection("auto", "恵みと平安").direction, "ja2ko");
});

test("resolveDirection: 미지 모드 → en2ko 폴백", () => {
  assert.equal(L.resolveDirection("zz2yy").direction, "en2ko");
});

// ── 2. 문장 트리거 ──────────────────────────────────────
test("segmentTranscript: 영어 종결부호로 분리", () => {
  const r = L.segmentTranscript("Hello there. How are you? I am fine!", 100);
  assert.deepEqual(r.sentences, ["Hello there.", "How are you?", "I am fine!"]);
  assert.equal(r.remainder, "");
});

test("segmentTranscript: 미완성 꼬리는 remainder 로 보존", () => {
  const r = L.segmentTranscript("First sentence. Second one is incomplete", 100);
  assert.deepEqual(r.sentences, ["First sentence."]);
  assert.equal(r.remainder, " Second one is incomplete");
});

test("segmentTranscript: 일본어 종결부호(。！？)", () => {
  const r = L.segmentTranscript("これはペンです。あなたは誰ですか？", 100);
  assert.deepEqual(r.sentences, ["これはペンです。", "あなたは誰ですか？"]);
});

test("segmentTranscript: 공백 없는 일본어 글자수 트리거(maxChars 강제 플러시)", () => {
  // 종결부호 없는 긴 가나 — maxChars 초과 시 잘려나와야 함
  const long = "あ".repeat(20);
  const r = L.segmentTranscript(long, 8);
  assert.ok(r.sentences.length >= 2, "긴 무종결 일본어가 글자수로 분할되어야 함");
  // 모든 조각 + remainder 를 합치면 원문 글자수 보존
  const total =
    r.sentences.join("").length + r.remainder.length;
  assert.equal(total, 20);
});

test("segmentTranscript: 영어 글자수 초과 시 마지막 공백에서 단어 보존 분할", () => {
  const r = L.segmentTranscript("the quick brown fox jumps over", 12);
  // 어느 조각도 단어 중간을 자르지 않아야 함
  for (const s of r.sentences) {
    assert.ok(!/\w$/.test(s) === false || s.split(" ").every(Boolean));
  }
  // 재조합 시 단어가 깨지지 않음(공백 정규화 후 동일 단어열)
  const words = (r.sentences.join(" ") + " " + r.remainder)
    .split(/\s+/)
    .filter(Boolean);
  assert.deepEqual(words, ["the", "quick", "brown", "fox", "jumps", "over"]);
});

// ── 3. 번역 큐 ──────────────────────────────────────────
test("createQueue: 순차 처리 + 순서 보존 + 중첩 방지", async () => {
  const order = [];
  let maxConcurrent = 0;
  let active = 0;
  const q = L.createQueue(async (item) => {
    active++;
    maxConcurrent = Math.max(maxConcurrent, active);
    await new Promise((res) => setTimeout(res, 5));
    order.push(item);
    active--;
  });
  q.enqueue("a");
  q.enqueue("b");
  q.enqueue("c");
  // 처리 완료까지 대기
  await new Promise((res) => setTimeout(res, 60));
  assert.deepEqual(order, ["a", "b", "c"]);
  assert.equal(maxConcurrent, 1, "동시 처리는 항상 1 (중첩 없음)");
  assert.equal(q.size, 0);
  assert.equal(q.busy, false);
});

test("createQueue: 한 항목 실패가 큐를 막지 않음", async () => {
  const done = [];
  const q = L.createQueue(async (item) => {
    if (item === "boom") throw new Error("fail");
    done.push(item);
  });
  q.enqueue("x");
  q.enqueue("boom");
  q.enqueue("y");
  await new Promise((res) => setTimeout(res, 30));
  assert.deepEqual(done, ["x", "y"]);
});

// ── 4. 맥락창 ───────────────────────────────────────────
test("buildContextMessages: 직전 3쌍(6메시지) + 현재 user", () => {
  let h = [];
  for (let i = 0; i < 5; i++) {
    h = L.pushContext(h, "src" + i, "tgt" + i, 3);
  }
  // 최대 3쌍만 유지
  assert.equal(h.length, 6);
  assert.equal(h[0].content, "src2"); // 가장 오래된 2쌍은 잘려나감
  const msgs = L.buildContextMessages(h, "현재 문장", 3);
  assert.equal(msgs.length, 7);
  assert.equal(msgs[msgs.length - 1].role, "user");
  assert.equal(msgs[msgs.length - 1].content, "현재 문장");
});

test("buildContextMessages: 빈 히스토리 → 현재 문장만", () => {
  const msgs = L.buildContextMessages([], "first", 3);
  assert.deepEqual(msgs, [{ role: "user", content: "first" }]);
});

// ── 5. 용어집 ───────────────────────────────────────────
test("resolveGlossary: 중첩 스키마에서 타깃언어 섹션 선택", () => {
  const g = L.REFORMED_PRESET.glossary;
  assert.equal(L.resolveGlossary(g, "ko").covenant, "언약");
  assert.equal(L.resolveGlossary(g, "ja").covenant, "契約");
  // 영어 타깃은 용어집 없음
  assert.deepEqual(L.resolveGlossary(g, "en"), {});
});

test("resolveGlossary: 평면형(하위호환) → ko 로 간주", () => {
  const flat = { covenant: "언약", grace: "은혜" };
  assert.equal(L.resolveGlossary(flat, "ko").covenant, "언약");
  assert.deepEqual(L.resolveGlossary(flat, "ja"), {});
});

test("buildSystemPrompt: 용어집 ON 시 타깃 용어 주입, OFF 시 미주입", () => {
  const base = L.SYSTEM_PROMPTS.en2ko;
  const on = L.buildSystemPrompt(base, {
    glossary: L.REFORMED_PRESET.glossary,
    tgtLang: "ko",
    context: L.REFORMED_PRESET.context,
    useGlossary: true,
  });
  assert.ok(on.includes("covenant → 언약"), "용어집 매핑이 들어가야 함");
  assert.ok(on.includes("[강의 컨텍스트]"), "컨텍스트가 들어가야 함");
  assert.ok(on.startsWith(base), "기본 방향 프롬프트가 앞에 보존");

  const off = L.buildSystemPrompt(base, {
    glossary: L.REFORMED_PRESET.glossary,
    tgtLang: "ko",
    useGlossary: false,
  });
  assert.ok(!off.includes("covenant → 언약"), "OFF면 용어집 미주입");
});

test("프롬프트 범용화 회귀: 주제 게이트 금지 (2026-06-11 거부 버그)", () => {
  // 모든 방향이 범용 통역사여야 하고, 주제 제한·맥락 되묻기를 금지해야 한다
  for (const dir of Object.keys(L.SYSTEM_PROMPTS)) {
    const p = L.SYSTEM_PROMPTS[dir];
    assert.ok(
      !/만 번역|only translates? (topics|subjects)/i.test(p),
      `${dir}: 주제 한정 문구가 있으면 안 됨`
    );
    assert.ok(
      /주제를 판단·제한하지|Never judge or restrict the topic|話題を判断・制限しない/.test(p),
      `${dir}: 주제 무제한 규칙 필수`
    );
  }
  // 프리셋 컨텍스트 주입 시에도 "참고용일 뿐 주제 제한 아님" 가드가 붙어야 한다
  const s = L.buildSystemPrompt(L.SYSTEM_PROMPTS.ja2ko, {
    context: L.REFORMED_PRESET.context,
    useGlossary: false,
  });
  assert.ok(s.includes("주제를 제한하지 않는다"), "컨텍스트 가드 문구 필수");
});

test("buildSystemPrompt: 일본어 타깃은 ja 용어 주입", () => {
  const s = L.buildSystemPrompt(L.SYSTEM_PROMPTS.en2ja, {
    glossary: L.REFORMED_PRESET.glossary,
    tgtLang: "ja",
    useGlossary: true,
  });
  assert.ok(s.includes("covenant → 契約"));
  assert.ok(s.includes("sanctification → 聖化"));
});

// ── 6. SSE 파싱 ─────────────────────────────────────────
test("parseSSE: content_block_delta 텍스트 추출", () => {
  const buf =
    'event: content_block_delta\n' +
    'data: {"type":"content_block_delta","delta":{"type":"text_delta","text":"안녕"}}\n' +
    'data: {"type":"content_block_delta","delta":{"type":"text_delta","text":"하세요"}}\n';
  const r = L.parseSSE(buf);
  assert.deepEqual(r.deltas, ["안녕", "하세요"]);
});

test("parseSSE: 미완성 줄은 remainder 로 이월 → 다음 청크와 결합", () => {
  const part1 = 'data: {"type":"content_block_delta","delta":{"text":"恵';
  const r1 = L.parseSSE(part1);
  assert.deepEqual(r1.deltas, []);
  const r2 = L.parseSSE(r1.remainder + 'み"}}\n');
  assert.deepEqual(r2.deltas, ["恵み"]);
});

test("parseSSE: message_stop / [DONE] → done=true", () => {
  assert.equal(L.parseSSE('data: {"type":"message_stop"}\n').done, true);
  assert.equal(L.parseSSE("data: [DONE]\n").done, true);
  assert.equal(L.parseSSE('data: {"type":"content_block_delta","delta":{"text":"x"}}\n').done, false);
});

// ── 7. 세션 로그 / 직렬화 ───────────────────────────────
test("formatSessionLog: 02 통역결과 포맷(번호·플래그·src→tgt)", () => {
  const log = L.formatSessionLog(
    [
      { time: "08:24:32", srcLang: "en", tgtLang: "ko", srcText: "Hello?", translated: "안녕하세요?" },
      { time: "08:24:44", srcLang: "ja", tgtLang: "ko", srcText: "こんにちは", translated: "안녕하세요" },
    ],
    "2026-06-11 16:30"
  );
  assert.ok(log.includes("Mission Caption 통역 기록"));
  assert.ok(log.includes("[1]  08:24:32  (en→ko)"));
  assert.ok(log.includes("🇺🇸  Hello?"));
  assert.ok(log.includes("🇰🇷  안녕하세요?"));
  assert.ok(log.includes("[2]  08:24:44  (ja→ko)"));
  assert.ok(log.includes("🇯🇵  こんにちは"));
  assert.ok(log.includes("총 2건"));
});

test("serializeSession/deserializeSession: 왕복 보존", () => {
  const state = {
    mode: "en2ja",
    uiMode: "lecture",
    useGlossary: true,
    entries: [{ time: "1", srcLang: "en", tgtLang: "ja", srcText: "a", translated: "b" }],
    history: [{ role: "user", content: "a" }, { role: "assistant", content: "b" }],
    startedAt: "2026-06-11 16:30",
  };
  const round = L.deserializeSession(L.serializeSession(state));
  assert.equal(round.mode, "en2ja");
  assert.equal(round.entries.length, 1);
  assert.equal(round.history.length, 2);
  assert.equal(round.startedAt, "2026-06-11 16:30");
});

test("deserializeSession: 손상/구버전 입력 → null 안전반환", () => {
  assert.equal(L.deserializeSession("{not json"), null);
  assert.equal(L.deserializeSession(JSON.stringify({ v: 99 })), null);
  assert.equal(L.deserializeSession(null), null);
});

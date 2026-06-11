"use strict";
/*
 * Mission Caption Web v2 — Gemini Live 순수 로직 단위테스트 (node:test, 의존성 0)
 * 실행: node --test
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const L = require("../logic.js");

// ── PCM / base64 변환 ───────────────────────────────────
test("floatTo16BitPCM: 클램핑 + 스케일", () => {
  const f = new Float32Array([0, 1, -1, 0.5, 2, -2]);
  const p = L.floatTo16BitPCM(f);
  assert.equal(p[0], 0);
  assert.equal(p[1], 32767); // +1 → 0x7fff
  assert.equal(p[2], -32768); // -1 → -0x8000
  assert.equal(p[4], 32767); // 2 클램프
  assert.equal(p[5], -32768); // -2 클램프
});

test("int16 ↔ LE bytes 왕복", () => {
  const i16 = new Int16Array([0, 1, -1, 32767, -32768, 1234]);
  const bytes = L.int16ToLEBytes(i16);
  assert.equal(bytes.length, i16.length * 2);
  const back = L.leBytesToInt16(bytes);
  assert.deepEqual(Array.from(back), Array.from(i16));
});

test("bytesToBase64 ↔ base64ToBytes 왕복(패딩 0/1/2 케이스)", () => {
  for (const arr of [[], [1], [1, 2], [1, 2, 3], [255, 0, 128, 64, 32, 16, 8]]) {
    const bytes = Uint8Array.from(arr);
    const b64 = L.bytesToBase64(bytes);
    const back = L.base64ToBytes(b64);
    assert.deepEqual(Array.from(back), arr, "roundtrip " + JSON.stringify(arr));
  }
});

test("bytesToBase64: 알려진 벡터('Man'→TWFu, 'M'→TQ==)", () => {
  assert.equal(L.bytesToBase64(Uint8Array.from([77, 97, 110])), "TWFu");
  assert.equal(L.bytesToBase64(Uint8Array.from([77])), "TQ==");
  assert.equal(L.bytesToBase64(Uint8Array.from([77, 97])), "TWE=");
});

test("captureToBase64 → base64ToFloat32 파이프라인 왕복(근사)", () => {
  // 16kHz 동률이면 다운샘플 없음 → PCM16 양자화 오차만
  const n = 160;
  const src = new Float32Array(n);
  for (let i = 0; i < n; i++) src[i] = Math.sin((i / n) * Math.PI * 2) * 0.8;
  const b64 = L.captureToBase64(src, 16000);
  assert.equal(typeof b64, "string");
  const back = L.base64ToFloat32(b64);
  assert.equal(back.length, n);
  for (let i = 0; i < n; i++) {
    assert.ok(Math.abs(back[i] - src[i]) < 0.001, "샘플 " + i + " 오차 과다");
  }
});

test("downsampleFloat32: 48k→16k 길이 1/3, 동률은 그대로, 업샘플은 사본", () => {
  const a = new Float32Array(48000);
  const ds = L.downsampleFloat32(a, 48000, 16000);
  assert.ok(Math.abs(ds.length - 16000) <= 1);
  const same = L.downsampleFloat32(new Float32Array(100), 16000, 16000);
  assert.equal(same.length, 100);
  const up = L.downsampleFloat32(new Float32Array(100), 8000, 16000);
  assert.equal(up.length, 100); // 업샘플 미지원 → 사본
});

// ── 프로토콜 빌더 ───────────────────────────────────────
test("buildGeminiSetup: 계약대로 (transcription은 setup 레벨/translationConfig) + 기본 TEXT", () => {
  const s = L.buildGeminiSetup({ targetLang: "ko", echo: true });
  assert.equal(s.setup.model, L.GEMINI_MODEL);
  // 비용절감: 기본 모달리티는 TEXT(자막만)
  assert.deepEqual(s.setup.generationConfig.responseModalities, ["TEXT"]);
  // 실측(live_contract.mjs): transcription 두 필드는 setup 레벨 — generationConfig 안이면 close 1007
  assert.deepEqual(s.setup.inputAudioTranscription, {});
  assert.deepEqual(s.setup.outputAudioTranscription, {});
  assert.equal(s.setup.generationConfig.inputAudioTranscription, undefined);
  assert.equal(s.setup.generationConfig.outputAudioTranscription, undefined);
  assert.equal(s.setup.generationConfig.translationConfig.targetLanguageCode, "ko");
  assert.equal(s.setup.generationConfig.translationConfig.echoTargetLanguage, true);
});

test("buildGeminiSetup: modality 폴백 — AUDIO 명시 시 ['AUDIO']", () => {
  assert.deepEqual(L.buildGeminiSetup({ modality: "AUDIO" }).setup.generationConfig.responseModalities, ["AUDIO"]);
  assert.deepEqual(L.buildGeminiSetup({ modality: "TEXT" }).setup.generationConfig.responseModalities, ["TEXT"]);
  assert.deepEqual(L.buildGeminiSetup({}).setup.generationConfig.responseModalities, ["TEXT"]);
});

test("estimateLiveCost: 자막만(입력만) vs 음성(입력+음성출력)", () => {
  // 60초 자막만 → 0.0053
  assert.ok(Math.abs(L.estimateLiveCost(60, false) - 0.0053) < 1e-9);
  // 60초 음성 → 0.0053 + 0.0315 = 0.0368
  assert.ok(Math.abs(L.estimateLiveCost(60, true) - 0.0368) < 1e-9);
  // 시간당: 자막 ~0.318, 음성 ~2.208
  assert.ok(Math.abs(L.estimateLiveCost(3600, false) - 0.318) < 1e-6);
  assert.ok(Math.abs(L.estimateLiveCost(3600, true) - 2.208) < 1e-6);
  assert.equal(L.estimateLiveCost(0, true), 0);
});

test("buildGeminiSetup: echo 기본 true, 명시 false 반영, 타깃 기본 ko", () => {
  assert.equal(L.buildGeminiSetup({}).setup.generationConfig.translationConfig.echoTargetLanguage, true);
  assert.equal(L.buildGeminiSetup({}).setup.generationConfig.translationConfig.targetLanguageCode, "ko");
  assert.equal(L.buildGeminiSetup({ echo: false }).setup.generationConfig.translationConfig.echoTargetLanguage, false);
  assert.equal(L.buildGeminiSetup({ targetLang: "ja" }).setup.generationConfig.translationConfig.targetLanguageCode, "ja");
});

test("buildAudioInput: realtimeInput.audio + mimeType rate=16000", () => {
  const m = L.buildAudioInput("QUJD");
  assert.equal(m.realtimeInput.audio.data, "QUJD");
  assert.equal(m.realtimeInput.audio.mimeType, "audio/pcm;rate=16000");
});

test("geminiWsUrl: 키 인코딩 + 엔드포인트", () => {
  const u = L.geminiWsUrl("abc/+123");
  assert.ok(u.startsWith("wss://generativelanguage.googleapis.com/ws/"));
  assert.ok(u.includes("BidiGenerateContent?key=abc%2F%2B123"));
});

// ── 서버 메시지 방어적 파싱 ─────────────────────────────
test("parseGeminiMessage: 오디오 청크 + in/out transcription + turnComplete", () => {
  const msg = {
    serverContent: {
      inputTranscription: { text: "Hello" },
      outputTranscription: { text: "안녕하세요" },
      modelTurn: {
        // AUDIO 모달리티: 번역문은 outputTranscription, parts 는 오디오만(텍스트 미동반)
        parts: [
          { inlineData: { mimeType: "audio/pcm;rate=24000", data: "AAAB" } },
          { foo: 1 },
          { inlineData: { mimeType: "audio/pcm;rate=24000", data: "AAAC" } },
        ],
      },
      turnComplete: true,
    },
  };
  const r = L.parseGeminiMessage(msg);
  assert.deepEqual(r.audio, ["AAAB", "AAAC"]);
  assert.equal(r.inputText, "Hello");
  assert.equal(r.outputText, "안녕하세요");
  assert.equal(r.turnComplete, true);
});

test("parseGeminiMessage: setupComplete / error / 빈·깨진 입력 방어", () => {
  assert.equal(L.parseGeminiMessage({ setupComplete: {} }).setupComplete, true);
  assert.equal(L.parseGeminiMessage({ error: { code: 429, message: "quota" } }).error, "quota");
  // 깨진 입력 → 예외 없이 기본값
  for (const bad of [null, undefined, 42, "str", {}, { serverContent: null }, { serverContent: { modelTurn: { parts: "x" } } }]) {
    const r = L.parseGeminiMessage(bad);
    assert.deepEqual(r.audio, []);
    assert.equal(r.turnComplete, false);
  }
});

test("parseGeminiMessage: inlineData 없는 part / 비오디오 mime 무시", () => {
  const r = L.parseGeminiMessage({
    serverContent: { modelTurn: { parts: [
      { inlineData: { mimeType: "image/png", data: "ZZZ" } },
      { inlineData: { data: "OK_NO_MIME" } },
      { foo: 1 },
    ] } },
  });
  assert.deepEqual(r.audio, ["OK_NO_MIME"]); // mime 없으면 허용, image는 제외
});

test("parseGeminiMessage: TEXT 모달리티 — parts[].text 를 outputText 로 누적", () => {
  const r = L.parseGeminiMessage({
    serverContent: { modelTurn: { parts: [
      { text: "안녕" }, { text: "하세요" },
    ] }, turnComplete: true },
  });
  assert.equal(r.outputText, "안녕하세요");
  assert.deepEqual(r.audio, []);
  assert.equal(r.turnComplete, true);
});

// ── 백오프 / 에러 메시지 ────────────────────────────────
test("nextBackoffDelay: 지수 증가 + 상한", () => {
  assert.equal(L.nextBackoffDelay(1, 500, 8000), 500);
  assert.equal(L.nextBackoffDelay(2, 500, 8000), 1000);
  assert.equal(L.nextBackoffDelay(3, 500, 8000), 2000);
  assert.equal(L.nextBackoffDelay(10, 500, 8000), 8000); // 상한
});

test("geminiErrorMessage: 429/할당량·키오류·일반 구분(한국어)", () => {
  assert.match(L.geminiErrorMessage({ code: 429 }), /할당량 초과/);
  assert.match(L.geminiErrorMessage("RESOURCE_EXHAUSTED"), /할당량 초과/);
  assert.match(L.geminiErrorMessage({ code: 403, message: "PERMISSION_DENIED" }), /키 오류/);
  assert.match(L.geminiErrorMessage("invalid api key"), /키 오류/);
  assert.match(L.geminiErrorMessage("socket hang up"), /socket hang up/);
  assert.match(L.geminiErrorMessage(null), /연결 오류/);
});

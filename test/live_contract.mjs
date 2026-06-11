/*
 * Mission Caption Web — Gemini Live 계약 검증 (setup 핸드셰이크만)
 *
 * 질문: BidiGenerateContent(live-translate preview)가 responseModalities
 *       ["TEXT"] 를 수용하는가? (SPEC.md: TEXT 우선 → 거부 시 AUDIO 폴백)
 * 방법: logic.js 의 geminiWsUrl + buildGeminiSetup + parseGeminiMessage
 *       실사용(단일 출처) — wss 접속 → setup 전송 → setupComplete/error 판정.
 *       오디오 송신 없음. TEXT 가 거부되면 AUDIO 로 동일 검증.
 *
 * 실행: NODE_OPTIONS= node test/live_contract.mjs
 * 키:   환경변수 GOOGLE_API_KEY 우선, 없으면 ../../mission-caption/.env
 * 종료코드: 0=판정 완료(수용여부 무관) / 2=키 없음·접속불능 등 환경오류
 */
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const require = createRequire(import.meta.url);
const L = require("../logic.js");

const __dir = dirname(fileURLToPath(import.meta.url));
const ENV_PATH = resolve(__dir, "../../mission-caption/.env");

function loadGoogleKey() {
  if (process.env.GOOGLE_API_KEY) return process.env.GOOGLE_API_KEY.trim();
  try {
    const env = readFileSync(ENV_PATH, "utf8");
    const m = env.match(/^GOOGLE_API_KEY=(.+)$/m);
    if (m) return m[1].trim().replace(/^["']|["']$/g, "");
  } catch {}
  return "";
}

const TIMEOUT_MS = 15000;

/*
 * 한 모달리티의 setup 핸드셰이크 시도.
 * 반환: { modality, outcome: 'accepted'|'rejected'|'timeout',
 *         detail, closeCode, closeReason }
 *  - accepted: setupComplete 수신
 *  - rejected: error 메시지 수신 또는 비정상 close(1007/1008 등)
 */
// logic.js 산출 setup 에서 transcription 두 필드를 setup 레벨로 이동(실서버 계약).
// 실측(2026-06-11): generationConfig 안에 두면 close 1007 'Unknown name
// "inputAudioTranscription" at setup.generation_config' 로 즉시 거부된다.
function correctedSetup(modality) {
  const s = L.buildGeminiSetup({ modality, targetLang: "ko" });
  const gc = s.setup.generationConfig;
  s.setup.inputAudioTranscription = gc.inputAudioTranscription;
  s.setup.outputAudioTranscription = gc.outputAudioTranscription;
  delete gc.inputAudioTranscription;
  delete gc.outputAudioTranscription;
  return s;
}

function trySetup(key, modality, setupObj) {
  return new Promise((resolveP) => {
    const result = { modality, outcome: "timeout", detail: "", closeCode: null, closeReason: "" };
    const ws = new WebSocket(L.geminiWsUrl(key));
    ws.binaryType = "arraybuffer";
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try { ws.close(); } catch {}
      resolveP(result);
    };
    const timer = setTimeout(finish, TIMEOUT_MS);

    ws.addEventListener("open", () => {
      ws.send(JSON.stringify(setupObj || L.buildGeminiSetup({ modality, targetLang: "ko" })));
    });
    ws.addEventListener("message", async (ev) => {
      let text;
      if (typeof ev.data === "string") text = ev.data;
      else if (ev.data instanceof ArrayBuffer) text = new TextDecoder().decode(ev.data);
      else text = await ev.data.text(); // Blob 폴백
      let msg;
      try { msg = JSON.parse(text); } catch { return; }
      const p = L.parseGeminiMessage(msg);
      if (p.setupComplete) {
        result.outcome = "accepted";
        result.detail = "setupComplete 수신";
        finish();
      } else if (p.error) {
        result.outcome = "rejected";
        result.detail = `error: ${p.error}`;
        finish();
      }
    });
    ws.addEventListener("close", (ev) => {
      result.closeCode = ev.code;
      result.closeReason = ev.reason || "";
      if (!settled && result.outcome === "timeout") {
        // setupComplete 전에 닫힘 = 서버가 setup 을 거부한 것
        result.outcome = "rejected";
        result.detail = `close ${ev.code}: ${ev.reason || "(사유 없음)"}`;
      }
      finish();
    });
    ws.addEventListener("error", () => {
      // error 이벤트 뒤 close 가 따라옴 — close 에서 판정
    });
  });
}

async function main() {
  const key = loadGoogleKey();
  if (!key) {
    console.error(`[환경오류] GOOGLE_API_KEY 를 찾지 못함 (환경변수 또는 ${ENV_PATH})`);
    process.exit(2);
  }
  console.log(`모델: ${L.GEMINI_MODEL}\nWS: BidiGenerateContent (setup 핸드셰이크만, 오디오 송신 없음)\n`);

  const fmt = (tag, r) =>
    `[${tag}] ${r.outcome}  ${r.detail}` +
    (r.closeCode != null && r.outcome !== "accepted" ? `  (close ${r.closeCode})` : "");

  // 1단계: logic.js buildGeminiSetup 그대로 (현행 코드·SPEC.md 계약 검증)
  const asisText = await trySetup(key, "TEXT");
  console.log(fmt("현행 TEXT ", asisText));
  let asisAudio = null;
  if (asisText.outcome !== "accepted") {
    asisAudio = await trySetup(key, "AUDIO");
    console.log(fmt("현행 AUDIO", asisAudio));
  }

  // 2단계: 현행이 스키마 거부면 보정 스키마(transcription→setup 레벨)로 모달리티 판정
  let corrText = null, corrAudio = null;
  if (asisText.outcome !== "accepted") {
    corrText = await trySetup(key, "TEXT", correctedSetup("TEXT"));
    console.log(fmt("보정 TEXT ", corrText));
    corrAudio = await trySetup(key, "AUDIO", correctedSetup("AUDIO"));
    console.log(fmt("보정 AUDIO", corrAudio));
  }

  console.log("");
  if (asisText.outcome === "accepted") {
    console.log("판정: 현행 setup 그대로 TEXT 수용 — SPEC.md 계약 유효, 폴백 불필요.");
    process.exit(0);
  }
  if (corrText) {
    const t = corrText.outcome === "accepted";
    const a = corrAudio.outcome === "accepted";
    console.log(`판정: 현행 logic.js setup 은 스키마 거부(${asisText.detail.slice(0, 80)}…).`);
    console.log(`      보정 스키마에서 TEXT ${t ? "수용" : "거부"} / AUDIO ${a ? "수용" : "거부"}.`);
    if (t) console.log("      → buildGeminiSetup 수정(transcription 두 필드 setup 레벨 이동)만 하면 TEXT 우선 경로 유효.");
    process.exit(t || a ? 0 : 2);
  }
  console.log("판정 불가: 응답 없음(timeout) — 네트워크/엔드포인트 확인 필요.");
  process.exit(2);
}

main();

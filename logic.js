/*
 * Mission Caption Web — 순수 로직 모듈 (UI/브라우저 API 무의존)
 *
 * 이 파일의 모든 함수는 부수효과 없는 순수 함수 또는 결정적 팩토리다.
 * → index.html 이 <script src="logic.js"> 로 로드하고(window.MCLogic),
 *   node 단위테스트가 require('./logic.js') 로 동일 코드를 검증한다.
 *   (로직을 인라인 복제하지 않음 — 환각0·단일 출처 원칙)
 *
 * 출처:
 *  - 6방향 시스템프롬프트 / auto 감지 / 맥락창: 02 realtime_interpreter.py v3
 *  - 문장 트리거(종결부호+글자수) / 번역큐: 04 interpreter_iphone_ja.html
 *  - SSE 스트리밍 파싱: 04 웹앱 3종 공통 패턴
 *  - 용어집(ko/ja 중첩) / 컨텍스트: presets/reformed_ja.yaml
 *  - 세션 로그 포맷: 02 통역결과_*.txt
 */
(function (root, factory) {
  var api = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.MCLogic = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  // ──────────────────────────────────────────────────────────────
  // 1. 방향 · 시스템 프롬프트 (02 v3 6방향 이식)
  // ──────────────────────────────────────────────────────────────
  var SYSTEM_PROMPTS = {
    en2ko:
      "당신은 범용 실시간 통역사입니다. 주제를 가리지 않고 모든 발화를 번역합니다.\n" +
      "다음 규칙을 반드시 따르세요:\n" +
      "1. 영어 발화 내용을 자연스러운 한국어로 번역하세요.\n" +
      "2. 주제를 판단·제한하지 마세요 — 비즈니스·일상·시사·신학 등 어떤 내용이든 번역 대상입니다.\n" +
      "3. 전문용어는 해당 분야에서 통용되는 한국어 표현을 쓰세요 (신학/선교 용어는 한국 교회 통용 표현).\n" +
      "4. 고유명사(인명·지명·단체명)와 영어 전문용어는 원문 그대로 유지하세요.\n" +
      "5. 문장이 잘렸거나 불완전해도, 단어 하나여도 들어온 그대로 최선을 다해 번역하세요. 맥락을 되묻지 마세요.\n" +
      "6. 설명, 사과, 거절, 대안 병기, 괄호 주석을 절대 쓰지 마세요. 가장 적절한 번역 하나만 출력하세요.",
    ko2en:
      "You are a general-purpose real-time interpreter. You translate every utterance regardless of topic.\n" +
      "Follow these rules strictly:\n" +
      "1. Translate the Korean speech into natural English.\n" +
      "2. Never judge or restrict the topic — business, daily life, news, theology: everything gets translated.\n" +
      "3. Use the standard terminology of whatever field is being discussed (theological terms per English Christian usage).\n" +
      "4. Keep proper nouns and Korean-origin technical terms in their common English equivalents.\n" +
      "5. If the input is cut off, incomplete, or a single word, still translate it as-is. Never ask for more context.\n" +
      "6. Never write explanations, apologies, refusals, alternative renderings, or parenthetical notes. Output exactly one best translation.",
    en2ja:
      "あなたは汎用のリアルタイム通訳者です。話題を問わず、すべての発話を翻訳します。\n" +
      "以下のルールに厳密に従ってください：\n" +
      "1. 英語の発話を自然な日本語に翻訳してください。\n" +
      "2. 話題を判断・制限しないでください — ビジネス・日常・時事・神学など、あらゆる内容が翻訳対象です。\n" +
      "3. 専門用語はその分野で通用する日本語表現を使ってください（神学・宣教用語は日本のキリスト教会の通用表現）。\n" +
      "4. 固有名詞・英語の専門用語は原文のまま保持してください。\n" +
      "5. 文が途中で切れていても、単語一つでも、そのまま最善を尽くして翻訳してください。文脈を聞き返さないでください。\n" +
      "6. 説明・謝罪・拒否・別訳の併記・括弧注釈は絶対に書かないでください。最適な訳文を一つだけ出力してください。",
    ja2en:
      "You are a general-purpose real-time interpreter. You translate every utterance regardless of topic.\n" +
      "Follow these rules strictly:\n" +
      "1. Translate the Japanese speech into natural English.\n" +
      "2. Never judge or restrict the topic — business, daily life, news, theology: everything gets translated.\n" +
      "3. Use the standard terminology of whatever field is being discussed.\n" +
      "4. Preserve proper nouns and technical terms in their common English form.\n" +
      "5. If the input is cut off, incomplete, or a single word, still translate it as-is. Never ask for more context.\n" +
      "6. Never write explanations, apologies, refusals, alternative renderings, or parenthetical notes. Output exactly one best translation.",
    ko2ja:
      "あなたは汎用のリアルタイム通訳者です。話題を問わず、すべての発話を翻訳します。\n" +
      "以下のルールに厳密に従ってください：\n" +
      "1. 韓国語の発話を自然な日本語に翻訳してください。\n" +
      "2. 話題を判断・制限しないでください — あらゆる内容が翻訳対象です。\n" +
      "3. 専門用語はその分野で通用する日本語表現を使ってください（神学・宣教用語は日本のキリスト教会の通用表現）。\n" +
      "4. 固有名詞は原文のまま保持してください。\n" +
      "5. 文が途中で切れていても、単語一つでも、そのまま最善を尽くして翻訳してください。文脈を聞き返さないでください。\n" +
      "6. 説明・謝罪・拒否・別訳の併記・括弧注釈は絶対に書かないでください。最適な訳文を一つだけ出力してください。",
    ja2ko:
      "당신은 범용 실시간 통역사입니다. 주제를 가리지 않고 모든 발화를 번역합니다.\n" +
      "다음 규칙을 반드시 따르세요:\n" +
      "1. 일본어 발화를 자연스러운 한국어로 번역하세요.\n" +
      "2. 주제를 판단·제한하지 마세요 — 비즈니스·일상·시사·신학 등 어떤 내용이든 번역 대상입니다.\n" +
      "3. 전문용어는 해당 분야에서 통용되는 한국어 표현을 쓰세요 (신학/선교 용어는 한국 교회 통용 표현).\n" +
      "4. 고유명사는 원문 그대로 유지하세요.\n" +
      "5. 문장이 잘렸거나 불완전해도, 단어 하나여도 들어온 그대로 최선을 다해 번역하세요. 맥락을 되묻지 마세요.\n" +
      "6. 설명·사과·거절·대안 병기·괄호 주석을 절대 쓰지 마세요. 가장 적절한 번역 하나만 출력하세요.",
  };

  // 각 방향의 메타데이터: 원어/목표어/STT 언어코드/표시라벨
  var DIRECTIONS = {
    en2ko: { src: "en", tgt: "ko", sttLang: "en-US", label: "영어 → 한국어" },
    ko2en: { src: "ko", tgt: "en", sttLang: "ko-KR", label: "한국어 → 영어" },
    en2ja: { src: "en", tgt: "ja", sttLang: "en-US", label: "영어 → 일본어" },
    ja2en: { src: "ja", tgt: "en", sttLang: "ja-JP", label: "일본어 → 영어" },
    ko2ja: { src: "ko", tgt: "ja", sttLang: "ko-KR", label: "한국어 → 일본어" },
    ja2ko: { src: "ja", tgt: "ko", sttLang: "ja-JP", label: "일본어 → 한국어" },
  };

  var VALID_MODES = ["auto", "en2ko", "ko2en", "en2ja", "ja2en", "ko2ja", "ja2ko"];
  var FLAGS = { en: "🇺🇸", ko: "🇰🇷", ja: "🇯🇵" };

  // 휴리스틱 언어감지 (02 v3 detect_lang_heuristic 이식)
  function detectLangHeuristic(text) {
    text = text || "";
    for (var i = 0; i < text.length; i++) {
      var c = text[i];
      if (c >= "가" && c <= "힯") return "ko";
      if ((c >= "぀" && c <= "ゟ") || (c >= "゠" && c <= "ヿ")) return "ja";
    }
    return "en";
  }

  // auto 모드일 때 감지언어 → 기본 방향 (02 v3 auto_map: en→ko, ko→en, ja→ko)
  var AUTO_MAP = { en: "en2ko", ko: "ko2en", ja: "ja2ko" };

  /*
   * mode + (auto일 때) text 로 최종 번역방향 해석.
   * 반환: { direction, src, tgt, sttLang, label, system }
   * 주의(웹): Web Speech API 는 세션당 STT 언어 고정 필요 → UI는 6개 명시모드로
   *   STT 언어를 설정하고, auto 는 "이미 인식된 텍스트"의 방향 재해석에만 쓴다.
   */
  function resolveDirection(mode, text) {
    var dir = mode;
    if (mode === "auto") {
      dir = AUTO_MAP[detectLangHeuristic(text || "")] || "en2ko";
    }
    if (!DIRECTIONS[dir]) dir = "en2ko";
    var meta = DIRECTIONS[dir];
    return {
      direction: dir,
      src: meta.src,
      tgt: meta.tgt,
      sttLang: meta.sttLang,
      label: meta.label,
      system: SYSTEM_PROMPTS[dir],
    };
  }

  // ──────────────────────────────────────────────────────────────
  // 2. 문장 트리거 (04 ja판: 종결부호 + 글자수 + 마지막공백 경계)
  // ──────────────────────────────────────────────────────────────
  var TERMINATORS = [".", "!", "?", "。", "！", "？", "…"];

  /*
   * 누적 버퍼에서 완성 문장을 잘라낸다.
   *  - 종결부호(.!?。！？…)를 만나면 그 지점까지 한 문장으로 확정
   *  - 종결부호 없이 maxChars 초과 시(공백 없는 일본어 대응) 강제 플러시.
   *    공백이 있으면 마지막 공백에서 끊어 단어 보존(영/한).
   * 반환: { sentences: string[], remainder: string }
   */
  function segmentTranscript(buffer, maxChars) {
    maxChars = maxChars || 60;
    var sentences = [];
    var cur = "";
    var chars = Array.from(buffer || ""); // 코드포인트 단위(일본어/이모지 안전)
    for (var i = 0; i < chars.length; i++) {
      var ch = chars[i];
      cur += ch;
      if (TERMINATORS.indexOf(ch) !== -1) {
        var s = cur.trim();
        if (s) sentences.push(s);
        cur = "";
      } else if (Array.from(cur).length >= maxChars) {
        var lastSpace = cur.lastIndexOf(" ");
        if (lastSpace > 0) {
          var head = cur.slice(0, lastSpace).trim();
          if (head) sentences.push(head);
          cur = cur.slice(lastSpace + 1);
        } else {
          var w = cur.trim();
          if (w) sentences.push(w);
          cur = "";
        }
      }
    }
    return { sentences: sentences, remainder: cur };
  }

  // ──────────────────────────────────────────────────────────────
  // 3. 번역 큐 (04 ja판 enqueue/processQ — 순차 처리, 중첩 방지)
  // ──────────────────────────────────────────────────────────────
  function createQueue(processFn) {
    var items = [];
    var busy = false;
    async function pump() {
      if (busy) return;
      busy = true;
      while (items.length) {
        var it = items.shift();
        try {
          await processFn(it);
        } catch (e) {
          /* 한 항목 실패가 큐 전체를 막지 않게 흡수 */
        }
      }
      busy = false;
    }
    return {
      enqueue: function (it) {
        items.push(it);
        pump();
      },
      get size() {
        return items.length;
      },
      get busy() {
        return busy;
      },
    };
  }

  // ──────────────────────────────────────────────────────────────
  // 4. 맥락창 (직전 3쌍 — 02 v3 build_user_message 의 메시지배열판)
  // ──────────────────────────────────────────────────────────────
  // history: [{role:'user',content}, {role:'assistant',content}, ...]
  function buildContextMessages(history, srcText, maxPairs) {
    maxPairs = maxPairs || 3;
    var recent = (history || []).slice(-maxPairs * 2);
    return recent.concat([{ role: "user", content: srcText }]);
  }

  function pushContext(history, srcText, translated, maxPairs) {
    maxPairs = maxPairs || 3;
    var next = (history || []).concat([
      { role: "user", content: srcText },
      { role: "assistant", content: translated },
    ]);
    return next.slice(-maxPairs * 2);
  }

  // ──────────────────────────────────────────────────────────────
  // 5. 용어집 (reformed_ja.yaml: ko/ja 중첩 + 평면형 하위호환=ko)
  // ──────────────────────────────────────────────────────────────
  function resolveGlossary(glossary, tgtLang) {
    if (!glossary) return {};
    var hasNested = glossary.ko || glossary.ja;
    if (hasNested) return glossary[tgtLang] || {};
    // 평면형 → ko 로 간주 (reformed_default.yaml 하위호환)
    return tgtLang === "ko" ? glossary : {};
  }

  /*
   * 방향 기본 시스템프롬프트에 컨텍스트·용어집을 주입.
   * opts: { context, glossary, tgtLang, useGlossary }
   * 영어 타깃(tgt='en')은 용어집 ko/ja 어느 쪽도 해당 없어 자동 빈 처리.
   */
  function buildSystemPrompt(baseSystem, opts) {
    opts = opts || {};
    var s = baseSystem;
    if (opts.context && opts.context.trim()) {
      s +=
        "\n\n[강의 컨텍스트]\n" +
        "(주의: 아래 컨텍스트는 용어·문체 선택의 참고일 뿐, 번역 대상 주제를 제한하지 않는다. 컨텍스트 밖 주제의 발화도 빠짐없이 번역한다.)\n" +
        opts.context.trim();
    }
    if (opts.useGlossary) {
      var g = resolveGlossary(opts.glossary, opts.tgtLang);
      var keys = Object.keys(g);
      if (keys.length) {
        var lines = keys
          .map(function (k) {
            return "- " + k + " → " + g[k];
          })
          .join("\n");
        s +=
          "\n\n[용어집 — 아래 용어는 지정된 표준 번역을 일관되게 사용하세요]\n" +
          lines;
      }
    }
    return s;
  }

  // ──────────────────────────────────────────────────────────────
  // 6. SSE 스트리밍 파싱 (Anthropic Messages stream)
  // ──────────────────────────────────────────────────────────────
  /*
   * 누적 SSE 버퍼에서 줄 단위로 content_block_delta 텍스트를 추출.
   * 마지막 미완성 줄은 remainder 로 돌려 다음 청크와 이어붙인다.
   * 반환: { deltas: string[], remainder: string, done: boolean }
   */
  function parseSSE(buffer) {
    var lines = (buffer || "").split("\n");
    var remainder = lines.pop();
    var deltas = [];
    var done = false;
    for (var i = 0; i < lines.length; i++) {
      var ln = lines[i];
      if (ln.indexOf("data:") !== 0) continue;
      var data = ln.slice(5).trim();
      if (!data) continue;
      if (data === "[DONE]") {
        done = true;
        continue;
      }
      try {
        var j = JSON.parse(data);
        if (
          j.type === "content_block_delta" &&
          j.delta &&
          typeof j.delta.text === "string"
        ) {
          deltas.push(j.delta.text);
        }
        if (j.type === "message_stop") done = true;
      } catch (e) {
        /* 미완성/비JSON 줄 무시 */
      }
    }
    return { deltas: deltas, remainder: remainder, done: done };
  }

  // ──────────────────────────────────────────────────────────────
  // 7. 세션 로그 (02 통역결과_*.txt 포맷 계승)
  // ──────────────────────────────────────────────────────────────
  // entries: [{ time, srcLang, tgtLang, srcText, translated }]
  function formatSessionLog(entries, startedAtStr) {
    entries = entries || [];
    var out = [];
    out.push("Mission Caption 통역 기록  |  " + (startedAtStr || ""));
    out.push(repeat("=", 60));
    out.push("");
    for (var i = 0; i < entries.length; i++) {
      var e = entries[i];
      out.push(
        "[" +
          (i + 1) +
          "]  " +
          (e.time || "") +
          "  (" +
          e.srcLang +
          "→" +
          e.tgtLang +
          ")"
      );
      out.push((FLAGS[e.srcLang] || "🎙️") + "  " + e.srcText);
      out.push((FLAGS[e.tgtLang] || "🔤") + "  " + e.translated);
      out.push("");
    }
    out.push("[세션 종료]  총 " + entries.length + "건 번역됨");
    return out.join("\n");
  }

  function repeat(s, n) {
    var r = "";
    for (var i = 0; i < n; i++) r += s;
    return r;
  }

  // 세션 직렬화/복원 (localStorage 페이로드 — 순수 변환만, IO는 UI가 담당)
  function serializeSession(state) {
    return JSON.stringify({
      v: 1,
      mode: state.mode,
      uiMode: state.uiMode,
      useGlossary: state.useGlossary,
      entries: state.entries || [],
      history: state.history || [],
      startedAt: state.startedAt || "",
    });
  }

  function deserializeSession(json) {
    if (!json) return null;
    try {
      var o = typeof json === "string" ? JSON.parse(json) : json;
      if (!o || o.v !== 1) return null;
      return {
        mode: o.mode || "en2ko",
        uiMode: o.uiMode || "lecture",
        useGlossary: o.useGlossary !== false,
        entries: o.entries || [],
        history: o.history || [],
        startedAt: o.startedAt || "",
      };
    } catch (e) {
      return null;
    }
  }

  // ──────────────────────────────────────────────────────────────
  // 8. 프리셋 (reformed_ja.yaml 내용 인라인 — 외부 의존성 0)
  // ──────────────────────────────────────────────────────────────
  var REFORMED_PRESET = {
    context:
      "한국 개혁주의(Reformed) 신학 배경의 선교 훈련 강의 및 일본 선교 사역 현장.\n" +
      "화자: 영어 강사(신학·선교학) 또는 한국인/일본인 목회자.\n" +
      "청중: 한국인 선교사 후보생, 일본 교회 성도.\n" +
      "주로 다루는 주제(참고용): 조직신학, 강해설교, 선교학, 변증학, 교회사, 목회 실천 — 단, 이 외 주제의 발화도 모두 번역한다.\n" +
      "일본어 번역 시 일본 개신교 교회 통용 어휘를 쓰고 경어(です・ます체)를 기본으로 한다.",
    glossary: {
      ko: {
        soteriology: "구원론",
        ecclesiology: "교회론",
        eschatology: "종말론",
        pneumatology: "성령론",
        Christology: "기독론",
        hermeneutics: "해석학",
        exegesis: "주해",
        "systematic theology": "조직신학",
        "biblical theology": "성경신학",
        "expository preaching": "강해 설교",
        "redemptive-historical": "구속사적",
        Reformed: "개혁주의",
        covenant: "언약",
        "covenant of grace": "은혜 언약",
        "covenant of works": "행위 언약",
        regeneration: "중생",
        sanctification: "성화",
        justification: "칭의",
        glorification: "영화",
        imputation: "전가",
        "effectual calling": "유효한 부르심",
        "perseverance of the saints": "성도의 견인",
        "total depravity": "전적 부패",
        "unconditional election": "무조건적 선택",
        "limited atonement": "제한 속죄",
        "irresistible grace": "불가항력적 은혜",
        "the means of grace": "은혜의 방편",
        missiology: "선교학",
        contextualization: "상황화",
        "unreached people group": "미전도 종족",
        "church planting": "교회 개척",
        "cross-cultural ministry": "타문화 사역",
        Calvin: "칼빈(Calvin)",
        Augustine: "아우구스티누스(Augustine)",
        "Westminster Confession": "웨스트민스터 신앙고백",
        "Heidelberg Catechism": "하이델베르크 요리문답",
        // ── v2.4 ja2ko 보강 (영상 본평가 FAIL 3건 해소) ──
        "山上の説教": "산상수훈",
        "山上の垂訓": "산상보훈", // 山上の説教(산상수훈)과 구별 유지
        "幸い": "복이 있다 (팔복·성구 인용 문맥에서; 일반 문맥은 자연스럽게)",
        "気づく": "깨닫다",
        "豚に真珠": "돼지 목에 진주",
      },
      ja: {
        soteriology: "救済論",
        ecclesiology: "教会論",
        eschatology: "終末論",
        pneumatology: "聖霊論",
        Christology: "キリスト論",
        hermeneutics: "解釈学",
        exegesis: "釈義",
        "systematic theology": "組織神学",
        "biblical theology": "聖書神学",
        "expository preaching": "講解説教",
        "redemptive-historical": "救済史的",
        Reformed: "改革派",
        covenant: "契約",
        "covenant of grace": "恵みの契約",
        "covenant of works": "行いの契約",
        regeneration: "再生",
        sanctification: "聖化",
        justification: "義認",
        glorification: "栄化",
        imputation: "転嫁",
        "effectual calling": "有効召命",
        "perseverance of the saints": "聖徒の堅忍",
        "total depravity": "全的堕落",
        "unconditional election": "無条件的選び",
        "limited atonement": "限定的贖罪",
        "irresistible grace": "不可抗的恵み",
        "the means of grace": "恵みの手段",
        gospel: "福音",
        grace: "恵み",
        atonement: "贖罪",
        repentance: "悔い改め",
        faith: "信仰",
        salvation: "救い",
        "the Lord's Supper": "聖餐",
        baptism: "洗礼",
        congregation: "会衆",
        sermon: "説教",
        missiology: "宣教学",
        contextualization: "文脈化",
        "unreached people group": "未伝道民族グループ",
        "church planting": "教会開拓",
        "cross-cultural ministry": "異文化宣教",
        Calvin: "カルヴァン(Calvin)",
        Augustine: "アウグスティヌス(Augustine)",
        "Westminster Confession": "ウェストミンスター信仰告白",
        "Heidelberg Catechism": "ハイデルベルク信仰問答",
      },
    },
  };

  var CLAUDE_MODEL = "claude-haiku-4-5-20251001";

  // ──────────────────────────────────────────────────────────────
  // 9. Gemini Live 동시통역 (v2) — 순수 변환·프로토콜·파싱
  //    오디오 IO/WS 는 UI 담당. 여기 함수는 전부 결정적·테스트가능.
  // ──────────────────────────────────────────────────────────────
  var GEMINI_MODEL = "models/gemini-3.5-live-translate-preview";
  var GEMINI_LANGS = ["ko", "ja", "en"];
  var GEMINI_IN_RATE = 16000; // 입력 PCM
  var GEMINI_OUT_RATE = 24000; // 수신 PCM

  // 입력 샘플레이트 → 16kHz 다운샘플(구간 평균). 동률이면 사본, 업샘플은 미지원.
  function downsampleFloat32(input, inputRate, targetRate) {
    targetRate = targetRate || GEMINI_IN_RATE;
    if (inputRate === targetRate) return Float32Array.from(input);
    if (inputRate < targetRate) {
      // 업샘플 불필요(마이크는 보통 44.1/48k). 안전하게 사본 반환.
      return Float32Array.from(input);
    }
    var ratio = inputRate / targetRate;
    var newLen = Math.round(input.length / ratio);
    var out = new Float32Array(newLen);
    for (var i = 0; i < newLen; i++) {
      var start = Math.floor(i * ratio);
      var end = Math.floor((i + 1) * ratio);
      var sum = 0, count = 0;
      for (var j = start; j < end && j < input.length; j++) {
        sum += input[j];
        count++;
      }
      out[i] = count ? sum / count : input[start] || 0;
    }
    return out;
  }

  function floatTo16BitPCM(float32) {
    var out = new Int16Array(float32.length);
    for (var i = 0; i < float32.length; i++) {
      var s = Math.max(-1, Math.min(1, float32[i]));
      out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
    }
    return out;
  }

  function int16ToLEBytes(int16) {
    var out = new Uint8Array(int16.length * 2);
    for (var i = 0; i < int16.length; i++) {
      out[i * 2] = int16[i] & 0xff;
      out[i * 2 + 1] = (int16[i] >> 8) & 0xff;
    }
    return out;
  }

  function leBytesToInt16(bytes) {
    var n = Math.floor(bytes.length / 2);
    var out = new Int16Array(n);
    for (var i = 0; i < n; i++) {
      var v = bytes[i * 2] | (bytes[i * 2 + 1] << 8);
      if (v >= 0x8000) v -= 0x10000;
      out[i] = v;
    }
    return out;
  }

  function pcm16ToFloat32(int16) {
    var out = new Float32Array(int16.length);
    for (var i = 0; i < int16.length; i++) out[i] = int16[i] / 0x8000;
    return out;
  }

  // base64 — btoa/Buffer 무의존(node·브라우저 동일 동작, 테스트 가능)
  var B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  function bytesToBase64(bytes) {
    var out = "";
    for (var i = 0; i < bytes.length; i += 3) {
      var b0 = bytes[i];
      var b1 = i + 1 < bytes.length ? bytes[i + 1] : 0;
      var b2 = i + 2 < bytes.length ? bytes[i + 2] : 0;
      out += B64[b0 >> 2];
      out += B64[((b0 & 3) << 4) | (b1 >> 4)];
      out += i + 1 < bytes.length ? B64[((b1 & 15) << 2) | (b2 >> 6)] : "=";
      out += i + 2 < bytes.length ? B64[b2 & 63] : "=";
    }
    return out;
  }
  var _B64REV = null;
  function base64ToBytes(b64) {
    if (!_B64REV) {
      _B64REV = {};
      for (var k = 0; k < B64.length; k++) _B64REV[B64[k]] = k;
    }
    var clean = (b64 || "").replace(/=+$/, "").replace(/[^A-Za-z0-9+/]/g, "");
    var out = new Uint8Array(Math.floor((clean.length * 3) / 4));
    var p = 0, bits = 0, acc = 0;
    for (var i = 0; i < clean.length; i++) {
      acc = (acc << 6) | _B64REV[clean[i]];
      bits += 6;
      if (bits >= 8) {
        bits -= 8;
        out[p++] = (acc >> bits) & 0xff;
      }
    }
    return out.subarray(0, p);
  }

  // 합성 변환: 마이크 Float32(inputRate) → 16kHz PCM16 base64 (WS 전송용)
  function captureToBase64(float32, inputRate) {
    var ds = downsampleFloat32(float32, inputRate, GEMINI_IN_RATE);
    var pcm = floatTo16BitPCM(ds);
    return bytesToBase64(int16ToLEBytes(pcm));
  }
  // 수신 base64 PCM16 → Float32 (재생용). 기본 24kHz.
  function base64ToFloat32(b64) {
    return pcm16ToFloat32(leBytesToInt16(base64ToBytes(b64)));
  }

  // ── Gemini WS 프로토콜 ──
  function geminiWsUrl(key) {
    return (
      "wss://generativelanguage.googleapis.com/ws/" +
      "google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent?key=" +
      encodeURIComponent(key || "")
    );
  }

  /*
   * setup 메시지. 비용절감(v2.1): responseModalities 는 opts.modality 로 결정 —
   * 기본 "TEXT"(자막만, 입력비용만 ~$0.3/h). 서버가 TEXT 미지원이면 호출측이
   * "AUDIO"로 폴백(음성생성 과금 ~$2/h). 두 경우 모두 outputAudioTranscription 유지해
   * 자막은 항상 확보한다(AUDIO 모드의 outputTranscription / TEXT 모드의 parts[].text).
   */
  function buildGeminiSetup(opts) {
    opts = opts || {};
    return {
      setup: {
        model: opts.model || GEMINI_MODEL,
        // 실측(2026-06-11, test/live_contract.mjs): transcription 두 필드는 setup 레벨이어야 한다.
        // generationConfig 안에 두면 close 1007 'Unknown name inputAudioTranscription' 즉시 거부.
        inputAudioTranscription: {},
        outputAudioTranscription: {},
        generationConfig: {
          responseModalities: [opts.modality || "TEXT"],
          translationConfig: {
            targetLanguageCode: opts.targetLang || "ko",
            echoTargetLanguage: opts.echo !== false,
          },
        },
      },
    };
  }

  // Gemini Live 추정 단가(분당, USD). 입력은 항상, 음성출력은 서버가 AUDIO 생성 시에만.
  var GEMINI_COST = { inputPerMin: 0.0053, audioOutPerMin: 0.0315 };
  // elapsedSec 경과 + audioBilled(서버가 AUDIO 생성 중인가) → 추정 누적비용 USD
  function estimateLiveCost(elapsedSec, audioBilled) {
    var min = (elapsedSec || 0) / 60;
    var perMin = GEMINI_COST.inputPerMin + (audioBilled ? GEMINI_COST.audioOutPerMin : 0);
    return min * perMin;
  }

  function buildAudioInput(base64) {
    return {
      realtimeInput: {
        audio: { data: base64, mimeType: "audio/pcm;rate=16000" },
      },
    };
  }

  /*
   * 서버 메시지 방어적 파싱(preview 모델 — 스키마 변동 대비).
   * 반환: { audio:[base64...], inputText, outputText, turnComplete, setupComplete, error }
   */
  function parseGeminiMessage(msg) {
    var out = {
      audio: [],
      inputText: "",
      outputText: "",
      turnComplete: false,
      setupComplete: false,
      error: null,
    };
    if (!msg || typeof msg !== "object") return out;
    if (msg.setupComplete) out.setupComplete = true;
    if (msg.error) {
      out.error = msg.error.message || String(msg.error.code || "error");
    }
    var sc = msg.serverContent;
    if (sc && typeof sc === "object") {
      if (sc.turnComplete) out.turnComplete = true;
      if (sc.inputTranscription && typeof sc.inputTranscription.text === "string") {
        out.inputText = sc.inputTranscription.text;
      }
      if (sc.outputTranscription && typeof sc.outputTranscription.text === "string") {
        out.outputText = sc.outputTranscription.text;
      }
      var mt = sc.modelTurn;
      if (mt && Array.isArray(mt.parts)) {
        for (var i = 0; i < mt.parts.length; i++) {
          var part = mt.parts[i];
          if (!part) continue;
          // TEXT 모달리티: 번역문이 parts[].text 로 온다 → outputText 에 누적
          if (typeof part.text === "string") out.outputText += part.text;
          var inl = part.inlineData;
          if (
            inl &&
            typeof inl.data === "string" &&
            (!inl.mimeType || inl.mimeType.indexOf("audio") !== -1)
          ) {
            out.audio.push(inl.data);
          }
        }
      }
    }
    return out;
  }

  // 지수 백오프(시도 1→base, 2→2x, 3→4x … max 상한)
  function nextBackoffDelay(attempt, baseMs, maxMs) {
    baseMs = baseMs || 500;
    maxMs = maxMs || 8000;
    var d = baseMs * Math.pow(2, Math.max(0, attempt - 1));
    return Math.min(d, maxMs);
  }

  // 에러 → 한국어 안내(429/할당량·키오류 구분)
  function geminiErrorMessage(err) {
    var code = err && err.code;
    var s = "";
    if (err) s = typeof err === "string" ? err : err.message || "";
    if (code === 429 || /quota|RESOURCE_EXHAUSTED|\b429\b/i.test(s)) {
      return "Gemini 할당량 초과 — 무료 티어 한도이거나 과금 한도입니다. 잠시 후 다시 시도하세요.";
    }
    if (
      code === 401 ||
      code === 403 ||
      /API key|PERMISSION_DENIED|UNAUTHENTICATED|invalid.*key|api[_ ]?key/i.test(s)
    ) {
      return "Google API 키 오류 — AI Studio 키를 확인하세요.";
    }
    return s || "Gemini 연결 오류가 발생했습니다.";
  }

  return {
    SYSTEM_PROMPTS: SYSTEM_PROMPTS,
    DIRECTIONS: DIRECTIONS,
    VALID_MODES: VALID_MODES,
    FLAGS: FLAGS,
    CLAUDE_MODEL: CLAUDE_MODEL,
    TERMINATORS: TERMINATORS,
    REFORMED_PRESET: REFORMED_PRESET,
    detectLangHeuristic: detectLangHeuristic,
    resolveDirection: resolveDirection,
    segmentTranscript: segmentTranscript,
    createQueue: createQueue,
    buildContextMessages: buildContextMessages,
    pushContext: pushContext,
    resolveGlossary: resolveGlossary,
    buildSystemPrompt: buildSystemPrompt,
    parseSSE: parseSSE,
    formatSessionLog: formatSessionLog,
    serializeSession: serializeSession,
    deserializeSession: deserializeSession,
    // ── Gemini Live (v2) ──
    GEMINI_MODEL: GEMINI_MODEL,
    GEMINI_LANGS: GEMINI_LANGS,
    GEMINI_IN_RATE: GEMINI_IN_RATE,
    GEMINI_OUT_RATE: GEMINI_OUT_RATE,
    downsampleFloat32: downsampleFloat32,
    floatTo16BitPCM: floatTo16BitPCM,
    int16ToLEBytes: int16ToLEBytes,
    leBytesToInt16: leBytesToInt16,
    pcm16ToFloat32: pcm16ToFloat32,
    bytesToBase64: bytesToBase64,
    base64ToBytes: base64ToBytes,
    captureToBase64: captureToBase64,
    base64ToFloat32: base64ToFloat32,
    geminiWsUrl: geminiWsUrl,
    buildGeminiSetup: buildGeminiSetup,
    buildAudioInput: buildAudioInput,
    parseGeminiMessage: parseGeminiMessage,
    nextBackoffDelay: nextBackoffDelay,
    geminiErrorMessage: geminiErrorMessage,
    GEMINI_COST: GEMINI_COST,
    estimateLiveCost: estimateLiveCost,
  };
});

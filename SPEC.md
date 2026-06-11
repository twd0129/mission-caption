# Mission Caption Web — 설계서 v1

> 아이폰+맥 겸용 실시간 통역 PWA. 작성: 자비스 마스터 2026-06-11.
> 기반: `~/Downloads/번역앱_모음/04_웹앱_HTML/` 3종의 검증된 패턴 통합 + 02 v3의 6방향 프롬프트.

## 형태
- **단일 index.html** (인라인 CSS/JS, 외부 의존성 0) + manifest.json + sw.js(최소 캐시) — PWA 홈화면 설치 가능.
- 반응형: iPhone 세로(기본) / Mac 데스크톱(와이드, 자막 크게).
- 위치: `~/Projects/mission-caption-web/`

## 코어 파이프라인 (04 검증 패턴 계승)
1. **STT**: Web Speech API (`webkitSpeechRecognition`) — 연속청취 모드, interim 결과 표시.
   - 언어는 모드에 따라 `en-US` / `ko-KR` / `ja-JP` 설정 (auto 불가 — Web Speech 한계, 모드 명시 필수).
   - iOS Safari 재시작 핸들링: onend 시 자동 재시작 (04 interpreter_iphone 패턴).
2. **문장 트리거** (ja판 최진화 패턴 계승): 종결부호(.!?。！？) 또는 글자수 임계(공백 없는 일본어 대응) 또는 침묵 타임아웃.
3. **번역 큐** (ja판 enqueue/processQ 계승): 문장 순차 처리 — 요청 중첩 방지.
4. **번역**: Anthropic Messages API 직접 호출, **SSE 스트리밍** (`anthropic-dangerous-direct-browser-access: true` 헤더 필요), model `claude-haiku-4-5-20251001`.
5. **방향**: 02 v3의 6방향 시스템프롬프트 이식 (en2ko/ko2en/en2ja/ja2en/ko2ja/ja2ko) + 모드 선택 UI.
6. **맥락창**: 직전 3쌍을 user 메시지 앞에 참고용으로 포함 (v3 build_user_message 패턴).
7. **용어집**: 개혁주의 신학 용어 (ko/ja 타깃별) 시스템프롬프트 주입 — `~/Projects/mission-caption/presets/reformed_ja.yaml` 내용을 JS 객체로 인라인. 설정에서 on/off.

## UI (두 모드)
- **강의 모드** (interpreter_iphone 계승): 연속청취, 타임스탬프 블록 누적(원문+번역), 자동 스크롤, 일시정지.
- **대화 모드** (translator 계승): 누르고-말하기, 방향 토글, 채팅 말풍선.
- 공통: 모드 전환 탭, 방향 선택, 글자크기 조절(맥 자막용 특대 포함), 다크 기본.
- **세션 저장**: 종료 시 통역 기록을 텍스트 파일 다운로드 (02 통역결과_*.txt 형식 계승) + localStorage 자동 보존(새로고침 복원).

## 키·보안
- API 키는 설정 화면에서 입력 → localStorage 보관 (04 패턴 — 개인기기 한정 명시).
- 키는 코드에 절대 하드코딩하지 않는다. 첫 실행 시 키 입력 안내 화면.

## 검증 (마이크 없이 가능한 것)
- 문장 트리거·큐·프롬프트 빌드 로직을 순수 함수로 분리 → node로 단위 테스트.
- Mac에서 `python3 -m http.server`로 localhost 서빙 → Safari/Chrome 수동 확인은 주인 몫.

## 배포 (주인 결정 대기 — 외부 공개라 확인 필요)
- iPhone에서 마이크+Web Speech는 **https 필수** → GitHub Pages(코드에 비밀 없음) 또는 다른 호스팅.
- 맥에서는 localhost로 즉시 사용 가능.

## 명시적 비범위 (v1)
- Whisper/서버 STT, 프록시 서버, 네이티브 앱(Xcode 설치 후 별도 트랙), 세션 Sonnet 요약(v2).

---

# v2 추가 — Gemini Live 동시통역 모드 (2026-06-11 주인 승인)

## 목표
Gemini 3.5 Live Translate를 제3의 모드("동시통역")로 통합 — 음성→음성 실시간, 목소리 보존, 자동 언어감지.

## API 계약 (2026-06-11 핸드셰이크 실측으로 보정 — test/live_contract.mjs)
- WS: `wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent?key={GOOGLE_API_KEY}`
- setup 메시지 (⚠️ transcription 두 필드는 **setup 레벨** — generationConfig 안에 넣으면 close 1007 즉시 거부, 실측):
```json
{"setup":{"model":"models/gemini-3.5-live-translate-preview",
  "inputAudioTranscription":{},"outputAudioTranscription":{},
  "generationConfig":{"responseModalities":["TEXT"],
    "translationConfig":{"targetLanguageCode":"ko","echoTargetLanguage":true}}}}
```
- 모달리티 실측: **TEXT 수용됨**(자막 전용, 저비용 경로 유효) · AUDIO도 수용 — TEXT 우선, AUDIO는 음성출력 토글 시.
- 오디오 입력: `{"realtimeInput":{"audio":{"data":"<base64 PCM16>","mimeType":"audio/pcm;rate=16000"}}}` (16kHz mono 16-bit LE)
- 수신: `serverContent.modelTurn.parts[]`(24kHz PCM 오디오) + `inputTranscription`/`outputTranscription`(텍스트)
- 언어: en/ja/ko 지원 (자동 감지 — 타깃만 지정)

## 구현 요구
1. **오디오 캡처**: getUserMedia → AudioContext + AudioWorklet에서 16kHz PCM16 다운샘플 → base64 → WS 전송 (iOS Safari AudioWorklet 지원 확인됨).
2. **오디오 재생**: 24kHz PCM 청크를 AudioContext 큐 스케줄링으로 끊김 없이 재생. 시작은 사용자 제스처(시작 버튼) 이후.
3. **UI**: 모드 탭에 "🎧 동시통역" 추가 — 타깃 언어 선택(한/일/영), echoTargetLanguage 토글, 원문/번역 자막 동시 표시(transcription), 음성 출력 음소거 토글(자막만 모드).
4. **키**: 설정에 Google AI Studio 키 입력칸 추가 (Anthropic 키와 별도, localStorage).
5. **세션 기록**: transcription을 기존 세션 로그 형식에 통합.
6. **테스트**: PCM 변환·base64 프레이밍·서버 메시지 파싱을 순수 함수로 분리해 node 단위테스트.
7. **에러 처리**: WS 끊김 자동 재연결(지수 백오프 3회), 429/할당량 메시지 한국어 안내.

## 주의
- preview 모델 — 응답 스키마 방어적 파싱.
- 과금: 무료 티어 한도 있음, 장시간 사용 시 과금 — 설정 화면에 안내 문구.

## v2 비용 절감 조정 (주인 지시 2026-06-11)
- 동시통역 = **자막 우선**: responseModalities ["TEXT"] 우선 시도 → 거부 시 ["AUDIO"] 폴백 + 재생 기본 OFF(자막만).
- 음성 출력 토글 라벨에 비용 경고(~6배). 세션 비용 미터(입력 $0.0053/분, 음성출력 +$0.0315/분) 실시간 표시.
- 3단 운용: 일상=Claude 자막 모드(무료 STT+저비용) / 중요 자리=Live 자막 / 특별한 경우만 Live 음성.
- 기본 시나리오: 일↔한 (일본 사역 — 마닐라 훈련 종료).

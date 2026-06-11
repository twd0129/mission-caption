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

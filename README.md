# Mission Caption Web

아이폰·맥 겸용 실시간 통역 **PWA**. 외부 의존성 0 (CDN 폰트 제외), 서버 없음.
영·한·일 **6방향**(en2ko / ko2en / en2ja / ja2en / ko2ja / ja2ko) 통역.

> 설계서: [`../mission-caption/`](../mission-caption) 트랙과 별개. 사양은 `SPEC.md` 참조.
> 기반: `Downloads/번역앱_모음/04_웹앱_HTML` 3종 + `02_…/realtime_interpreter.py` v3.

## 구성 (5파일)

| 파일 | 역할 |
|------|------|
| `index.html` | 단일 페이지 앱 (인라인 CSS + UI JS). 강의/대화 2모드. |
| `logic.js` | **순수 로직 모듈** — 방향해석·문장트리거·번역큐·맥락창·용어집·SSE파싱·세션로그. UI 무의존. `index.html`과 node 테스트가 **동일 코드**를 공유(인라인 복제 없음). |
| `manifest.json` | PWA 설치 매니페스트. |
| `sw.js` | 최소 서비스워커 — 앱 셸만 캐시(API·폰트는 항상 네트워크). |
| `icon.svg` | 앱 아이콘 (벡터, 바이너리 의존 0). |
| `test/logic.test.js` | node 단위테스트 (외부 의존성 0, `node:test`). |

## 핵심 동작

- **STT**: Web Speech API(`webkitSpeechRecognition`). 모드가 STT 언어를 결정(en-US/ko-KR/ja-JP). iOS Safari `onend` 자동 재시작.
- **문장 트리거**: 종결부호(`.!?。！？…`) 또는 글자수 임계(공백 없는 일본어 대응) 또는 침묵 타임아웃(1.4s).
- **번역 큐**: 문장 순차 처리(요청 중첩 방지).
- **번역**: Anthropic Messages API 직접 호출, **SSE 스트리밍**(`anthropic-dangerous-direct-browser-access: true`), `claude-haiku-4-5`.
- **맥락창**: 직전 3쌍을 메시지로 포함.
- **용어집**: 개혁주의 신학(ko/ja) 시스템프롬프트 주입. 설정에서 on/off.
- **세션**: `.txt` 다운로드 + `localStorage` 자동 보존(새로고침 복원).
- **키**: 설정 화면 입력 → `localStorage`(개인기기 한정). 코드 하드코딩 없음.

## 실행

```bash
# 단위 테스트
node --test

# 맥에서 로컬 서빙 (Safari/Chrome로 열기)
python3 -m http.server 8911
# → http://127.0.0.1:8911
```

> iPhone에서 마이크+Web Speech는 **https 필수**. 배포(GitHub Pages 등)는 주인 결정 대기.
> 코드에 비밀이 없으므로 정적 호스팅 가능.

## 비범위 (v1)

서버 STT(Whisper)·프록시 서버·네이티브 앱(Xcode)·세션 Sonnet 요약(v2 예정).

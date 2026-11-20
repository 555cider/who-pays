# 누가 쏠까

미니 게임 한 판으로 오늘 쏠 사람을 정하는 브라우저 앱. 서버 없이 돌고, 빌드하면 HTML 한 파일.

게임: 간식 달리기·구슬 낙하·폭탄 돌리기·사다리 타기·밀어내기 씨름판·운명의 돌림판·윷놀이 레이스·단체 가위바위보·복불복 컵·초성 퀴즈·인물 퀴즈

## 사용법

1. 로비에서 멤버·게임·쏠 것·쏘는 등수 선택
2. 게임 시작, 결과 화면에서 당첨자 공개와 순위 공유

- 「팀원 공유」 링크로 멤버 목록 전달
- 퀴즈는 「진행자 창」을 노트북에, 원래 창을 TV(확장 화면)에
- 인물 퀴즈 사진은 그 브라우저에만 저장됨. 다른 PC로는 「내보내기」 팩(.zip)을 「사진 추가」로 옮김

## 실행

| OS      | 방법                         |
| ------- | ---------------------------- |
| Windows | `start.cmd` 더블클릭         |
| macOS   | `start.command` 더블클릭     |
| Linux   | `./start.sh`                 |
| 공통    | `npm install` 후 `npm start` |

Node.js(LTS) 필요. `http://localhost:3000` 이 열리고, 같은 와이파이의 폰은 실행 창의 `Network:` 주소로 접속.

## 배포

`npm run build` 결과 `dist/index.html` 하나가 앱 전체. 정적 호스팅에 올리거나 파일 그대로 열어도 동작.

GitHub Pages: Settings → Pages → Source 를 **GitHub Actions** 로 한 번 바꾼 뒤 `main` 에 push.

## 문제 해결

| 증상                                  | 해결                                                         |
| ------------------------------------- | ------------------------------------------------------------ |
| `Port 3000 is already in use`         | 3000 을 쓰는 프로그램 종료 후 재실행                         |
| 저장한 멤버가 안 보임                 | 멤버는 주소별로 저장됨. 늘 `http://localhost:3000` 으로 접속 |
| macOS 에서 `start.command` 가 안 열림 | 우클릭 → 열기, 또는 `chmod +x start.command start.sh`        |

## 개발

| 명령             | 하는 일               |
| ---------------- | --------------------- |
| `npm run dev`    | 개발 서버             |
| `npm run build`  | 한 파일 빌드          |
| `npm run lint`   | 타입 검사 + 포맷 검사 |
| `npm run format` | 포맷(oxfmt)           |
| `npm test`       | 엔진·팩 시험          |

`/?cast` 로 전 캐릭터 확인.

### 새 게임 추가

`src/games/<id>/` 에 `meta.ts`·`engine.ts`·`<Name>View.tsx` 를 만들고 `registry.ts`·`index.ts` 에 등록(빠지면 타입 검사가 알려 줌), `engines.test.ts` 의 `ENGINES` 에 한 줄 추가. 이미지를 쓰는 게임은 `src/data/pack.ts` 팩 형식으로 주고받고, 이미지는 레포에 넣지 않음.

엔진은 단체 게임(`docs/architecture.html`)에서 재사용하므로 화면과 분리함: DOM·타이머 금지, 무작위는 `rng` 인자로만, 시간은 `update(dt)` 로만, 끝나면 `results()` 로 전체 순위. `npm test` 가 확인.

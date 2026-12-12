# 누가 쏠까

미니 게임 한 판으로 오늘 쏠 사람을 정하고, 기기 한 대로 팀 보드게임도 하는 브라우저 앱. 서버 없이 돌고, 빌드하면 HTML 한 파일.

내기 게임: 간식 달리기·구슬 낙하·폭탄 돌리기·사다리 타기·밀어내기 씨름판·운명의 돌림판·윷놀이 레이스·단체 가위바위보·복불복 컵·초성 퀴즈·인물 퀴즈

보드게임: 윷놀이·다이아몬드 게임·4목·오목

## 사용법

1. 로비에서 멤버·게임·쏠 것·쏘는 등수 선택
2. 게임 시작, 결과 화면에서 당첨자 공개와 순위 공유

- 보드게임은 로비 맨 위 「보드게임」: 멤버·게임·팀 수 선택, 이름을 끌거나 눌러 팀·순서 조정, 기기 한 대를 돌려 가며 둠. 4목·오목은 혼자면 컴퓨터와 둠(난이도 쉬움·보통·어려움)
- 윷놀이 옵션: 말 개수 2~4개, 손으로 던진 결과를 누르는 「실물 윷」, 낙
- TV 에 물렸으면 머리 줄 「전체 화면」. 경기 중에는 화면이 꺼지지 않음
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

`/?cast` 로 전 캐릭터 확인. `/?board=<id>&teams=<n>` 은 저장된 멤버 전원을 n팀으로 나눠 보드게임으로 바로 들어감.

### 새 게임 추가

`src/games/<id>/` 에 `meta.ts`·`engine.ts`·`<Name>View.tsx` 를 만들고 `registry.ts`·`index.ts` 에 등록(빠지면 타입 검사가 알려 줌), `engines.test.ts` 의 `ENGINES` 에 한 줄 추가. 이미지를 쓰는 게임은 `src/data/pack.ts` 팩 형식으로 주고받고, 이미지는 레포에 넣지 않음.

엔진은 단체 게임(`docs/architecture.html`)에서 재사용하므로 화면과 분리함: DOM·타이머 금지, 무작위는 `rng` 인자로만, 시간은 `update(dt)` 로만, 끝나면 `results()` 로 전체 순위. `npm test` 가 확인.

### 새 보드게임 추가

`src/board/<id>/` 에 `engine.ts`(+ `engine.test.ts`)·`<Name>View.tsx` 를 만들고 `src/board/registry.ts`·`index.ts` 에 등록. 화면은 `shared/BoardFrame.tsx` 의 틀·차례 카드·팀 목록과 `shared/` 의 한 수 시간(`turnClock`)·작전 타임(`huddle`)·위기·승리 연출(`banners`)·두 번 눌러 놓기(`useTwoTap`)를 쓰고, `first` 팀이 선. 끝나면 판을 남긴 채 「결과 보기」(`ResultButton`)로 `onFinish` 에 팀 순위. 엔진 규칙은 내기 게임과 같고(시간 대신 수 단위), 멤버 없는 팀은 컴퓨터. 첫 팀이 끝나면 경기를 끝내고 나머지는 진행도로 순위.

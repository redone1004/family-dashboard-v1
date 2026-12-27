# 현장 지적 대응 (HTML / CSS / JS + Firestore)

설계 작업자용 모바일 UI. 빌드 도구와 서버 없이 `index.html`을 브라우저로 열면 실행됩니다. (인터넷 연결 필요)
다크 모드 미리보기: 주소 뒤에 `?theme=dark`.

## 앱 설치 (PWA)
- 구성: `manifest.webmanifest`, `sw.js`, `js/pwa.js`, `icons/`, `vercel.json`
- 안드로이드: Chrome에서 열고 `우리 가족 앱 설치하기`. 아이폰: Safari에서 공유 → 홈 화면에 추가.
- 파일을 새로 추가하면 `sw.js`의 `SHELL`에 넣고 `VERSION`을 올리세요.
- 인터넷이 없으면 화면만 열리고 가족 데이터는 불러오지 않습니다.

## 폴더 구조
```
index.html
firestore.rules     Firestore 보안 규칙 (콘솔에 붙여넣기)
css/                tokens, base, components, screens
js/
  config.js         Firebase 연결값, 작업자 이름, 공종 목록
  db.js             Firestore 읽기·쓰기
  store.js          화면 상태, D-day, 필터·정렬, 상태 변경
  icons.js          24px 라인 아이콘
  components.js     공통 컴포넌트
  screens/          list, new, detail, report, done
  app.js            해시 라우터, 이벤트 처리
```

## 흐름
`#/list` → `#/new`(지적 등록) → `#/issue/:id` → `#/report/:id` → `#/done/:id`

## Firestore 저장 구조
| 경로 | 내용 |
|---|---|
| `issues/{FC-연도-번호}` | 지적 정보, `history`(처리 이력·코멘트), `draft`(임시저장), `report`(완료보고) |
| `issues/{id}/photos/{site-0, before, after}` | 사진 (긴 변 1000px JPEG로 압축) |
| `counters/issues-{연도}` | 지적 번호 발급 |

## 한계
- 로그인이 없습니다. 작업자 이름은 `js/config.js`의 `userName`을 씁니다.
- 도면 파일은 업로드하지 않고 이름·크기만 저장합니다.
- 받는 사람은 `완료`·`연기`·`거절`로 답합니다. 연기는 요청자가 승인하면 기한이 바뀝니다.
- 받는 사람이 `거절`하면(`status`: `거절`, `declineReason`) 요청자에게 알림이 가고, 요청자는 `#/edit/:id`에서 고쳐 다시 부탁합니다. `status`의 `반려`는 화면의 '다시 부탁'입니다.
- 알림은 앱 안의 알림 탭에만 표시됩니다(푸시 알림 없음). 요청자 칸이 역할 이름(왕·여왕·공주)이어야 알림이 갑니다.
- 거절되지 않은 부탁은 수정할 수 없습니다.
- 더보기, 도면 열기는 안내 메시지만 표시합니다.

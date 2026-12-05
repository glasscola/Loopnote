# Loopnote

유튜브에서 공유한 영상을 작은 창으로 설정하고, 원하는 구간을 반복하는 Android 앱입니다.

## 다운로드

- [Loopnote v6 APK](https://github.com/glasscola/Loopnote/releases/download/v6/Loopnote-v6.apk)
- [v6 릴리스와 화면 캡처](https://github.com/glasscola/Loopnote/releases/tag/v6)
- [모든 릴리스](https://github.com/glasscola/Loopnote/releases)

Android 8.0(API 26) 이상이 필요합니다. 설치 후 앱을 한 번 실행하여 ‘다른 앱 위에 표시’와 ‘알림 접근’을 허용하고 저장 점검을 완료하세요.

웹에서 받은 APK는 Android 13 이상에서 알림 접근 스위치가 회색으로 막힐 수 있습니다(‘제한된 설정’). 이때는 **설정 → 앱 → Loopnote → 오른쪽 위 ⋮ → 제한된 설정 허용**을 누른 뒤 다시 켜세요. 시작 설정 화면의 **앱 정보 열기** 버튼으로 바로 갈 수 있습니다.

![알림 접근 설정](docs/images/notification-access.png) 기기·YouTube 버전에 따라 연결 지원 여부가 다릅니다.

## 사용 방법

1. 유튜브에서 반복할 영상을 재생하고 **공유 → 더보기 → Loopnote**를 선택합니다.
2. 작은 창은 이 영상에 저장한 구간이 있는지에 따라 달라집니다.
   - **저장한 구간이 있으면**: **북마크 N개 보기**를 누르면 구간 목록이 바로 펼쳐집니다.
   - **저장한 구간이 없으면**: 듣다가 **여기서 구간 시작**을 누르고, 끝내고 싶은 곳에서 **여기까지 반복**을 누르면 바로 반복합니다. 시간을 알고 있다면 **시간 직접 입력**으로 넣을 수 있습니다.
3. 반복을 들어 보고 괜찮으면 **북마크에 저장**을 누릅니다. 저장하지 않고 창을 닫으려 하면 한 번 물어봅니다.
4. 북마크 목록에서 듣고 싶은 구간을 **듣고 싶은 순서대로** 체크하면 ①②③ 번호가 붙습니다. 체크하는 동안 영상은 그대로 재생됩니다. 아래 횟수(기본 무한)를 고르고 **선택한 구간 반복**을 누르면 그 순서대로 재생합니다(C, A 순으로 체크하면 C → A → C → A). 체크한 구간을 모두 한 번씩 들으면 1회입니다.
5. 반복이 시작되면 창이 다시 작아지고 **반복 끄기**가 보입니다. 조합을 바꾸려면 위쪽 **북마크**를 누르세요.
6. 목록의 **수정**으로 이름과 시간을 바꾸거나 삭제할 수 있고(삭제 직후 **실행 취소**), 목록 위 **+ 새 구간**으로 시간을 직접 설정해 새 구간을 만들 수 있습니다. 앱 보관함에서도 영상별로 같은 방법을 사용합니다.

실제 Android 에뮬레이터 화면과 예시 북마크입니다. 배포 APK에는 예시 데이터를 넣지 않았습니다.

| 체크한 순서대로 반복 | 영상 제목별 보관함 | 설정·백업 |
| --- | --- | --- |
| ![체크한 순서에 ①② 번호가 붙은 북마크 목록](docs/images/play-order.png) | ![영상 제목과 검색창이 있는 보관함](docs/images/library.png) | ![북마크 내보내기·가져오기와 오류 기록 복사가 있는 설정](docs/images/backup-settings.png) |

유튜브 위에 뜨는 작은 창과 북마크 수정 화면:

| 영상별 북마크 | 북마크 수정 |
| --- | --- |
| ![북마크 목록](docs/images/bookmarks.png) | ![북마크 수정](docs/images/bookmark-edit.png) |

## 동작 방식과 한계

유튜브가 재생 중에 알리는 Android MediaSession을 찾아 원본 재생을 제어합니다. 별도 플레이어를 실행하지 않습니다. 다른 앱의 재생 세션 목록은 ‘알림 접근’을 허용한 앱만 볼 수 있어 이 권한이 필요합니다. v5까지는 YouTube의 MediaBrowserService에 직접 연결했는데, 최신 YouTube가 연결을 거부해 감지가 안 되고 재연결 시도 때문에 백그라운드 재생이 끊길 수 있었습니다. v6부터는 YouTube 서비스에 연결하지 않으며, Loopnote 창이 화면에 있을 때만 재생 위치를 확인합니다.

0.1초는 **설정 단위**입니다. 원본 유튜브의 비동기 탐색·위치 보고 때문에 실제 끝 위치에 차이나 구간 사이의 짧은 간격이 생길 수 있습니다. 영상 ID를 공개하지 않는 세션의 원본 일치 판별에도 한계가 있습니다. 영상을 바꿀 때는 해당 영상에서 다시 공유하세요.

북마크는 앱 내부에 저장됩니다. 앱 삭제 또는 데이터 삭제 시 지워지므로, 폰을 바꾸거나 앱을 지우기 전에 설정에서 백업 파일을 내보내 두세요.

일부 실제 기기에서 이전 APK의 Play 프로텍트 설치 차단이 보고되었습니다. 이 릴리스가 모든 기기에서 설치 허용된다고 보장하지 않습니다. 보안 검토 서비스에 APK를 제출하지 않았습니다.

## 권한

| 권한 | 목적 |
| --- | --- |
| SYSTEM_ALERT_WINDOW | 유튜브 위 설정 창·아이콘 표시 |
| FOREGROUND_SERVICE | 사용자가 시작한 반복·아이콘 유지 |
| FOREGROUND_SERVICE_SPECIAL_USE | Android 14의 서비스 유형 |
| 알림 접근 (NotificationListenerService) | 재생 중인 유튜브 세션 찾기. 알림 내용은 읽거나 저장하지 않음 |

접근성·SMS·갤러리·앱 자체 인터넷 권한을 요청하지 않습니다. 영상 재생에 필요한 인터넷 연결은 원본 유튜브 앱이 담당합니다.

## 빌드

JDK 17과 Android SDK Platform 34, Build Tools 34.0.0이 필요합니다. Windows PowerShell에서 다음과 같이 빌드할 수 있습니다.

```powershell
New-Item -ItemType Directory -Force dist | Out-Null
.\build-apk.ps1 `
  -AndroidJar "$env:ANDROID_HOME\platforms\android-34\android.jar" `
  -BuildTools "$env:ANDROID_HOME\build-tools\34.0.0" `
  -BuildRoot ".\build-local" `
  -OutputApk ".\dist\Loopnote-local.apk"
```

빌드 스크립트는 처음 실행하면 로컬 개발용 서명 키를 생성합니다. 공식 배포 서명 키는 저장소에 포함하지 않습니다. 직접 빌드한 APK는 공식 APK와 서명이 달라 업데이트 설치가 호환되지 않을 수 있습니다.

## 검증

```sh
node --test tests/core.test.cjs tests/current-position.test.cjs tests/digit-input.test.cjs tests/video-bookmarks.test.cjs tests/v5-features.test.cjs
```

v6에서 단위 검사 22개가 통과했습니다. v6 에뮬레이터 확인: 알림 접근이 없으면 안내 메시지와 설정 바로가기 표시, 허용 후 재생 세션 감지, 작은 창을 숨기면 위치 확인 0회, 반복 중 재생 앱이 종료되면 반복 중지, 체크 순서 반복(C → A 2회·무한) 재검사 통과.

v5에서 단위 검사 22개가 통과했습니다. Android 14 에뮬레이터에서 다음을 확인했습니다.

- v4 위에 v5 업데이트 설치 후 기존 북마크 8개 유지
- 체크 순서 번호: C → A → B 체크 시 1·2·3, 중간 해제 시 번호 재정렬
- 체크한 순서 반복: C, A 2회 → C → A → C → A 재생 후 정지 / 무한 반복은 끌 때까지 계속
- 공유한 영상의 제목 자동 저장, 백업 내보내기 → 앱 데이터 삭제 → 가져오기로 동일하게 복원, 같은 백업 재가져오기 시 중복 없음
- 삭제한 영상을 앱 재시작 후 다시 추가해도 저장 성공(v4에서는 저장 실패)
- 반복 중 영상이 바뀌면 2.5초 유예 후 중지하고 오류 기록에 남김

반복 재생 검사는 v4와 같이 별도 Android 테스트 플레이어(MediaSession)에서 진행했습니다. 에뮬레이터의 공식 YouTube 앱이 업데이트를 요구해 v5에서는 공식 YouTube 위 재생을 다시 확인하지 못했습니다.

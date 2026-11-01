# Loopnote

유튜브에서 공유한 영상을 작은 창으로 설정하고, 원하는 구간을 반복하는 Android 앱입니다.

## 다운로드

- [Loopnote v0.11.0 APK](https://github.com/glasscola/Loopnote/releases/download/v0.11.0/Loopnote-v0.11.0.apk)
- [처음 사용자용 한국어 설명서 PDF](https://github.com/glasscola/Loopnote/releases/download/v0.11.0/Loopnote-User-Guide-ko.pdf)
- [화면 캡처 모음](https://github.com/glasscola/Loopnote/releases/download/v0.11.0/Loopnote-Screenshots.zip)
- [모든 릴리스](https://github.com/glasscola/Loopnote/releases)

Android 8.0(API 26) 이상이 필요합니다. 설치 후 앱을 한 번 실행하여 ‘다른 앱 위에 표시’를 허용하고 저장 점검을 완료하세요. 기기·YouTube 버전에 따라 연결 지원 여부가 다릅니다.

## 사용 방법

1. 유튜브에서 반복할 영상을 재생합니다.
2. **공유 → 더보기 → Loopnote**를 선택합니다. 공유 목록에서 Loopnote가 바로 보이면 직접 선택합니다.
3. 작은 창의 시작·끝 시간을 입력하고 **반복 체크**를 켭니다. 숫자 칸의 구분자는 고정이며 빈칸은 0입니다.
4. 확대하면 시·분·초·0.1초, 반복 횟수 또는 무한, 북마크 이름을 설정할 수 있습니다.
5. 저장한 구간은 확대 화면 맨 아래에 있습니다. **⋮ → 수정/삭제**, 삭제 직후 실행 취소를 지원합니다. 앱 내부에서도 영상 그룹별로 관리합니다.

시작·끝 각각의 ‘지금 위치’는 해당 칸만 바꿉니다. ‘양쪽에 적용’은 두 칸을 같은 현재 위치로 맞추므로 끝 시간을 늘려야 반복할 수 있습니다. ‘—’는 아이콘 최소화, ‘×’는 반복·창 종료입니다.

배속 설정 기능은 없습니다. 유튜브에서 설정한 현재 속도를 그대로 따릅니다.

## 주요 기능

- 원본 유튜브의 구간 반복: 무한 또는 1~999회.
- 작은 시간 창에서 반복 켜기·끄기, 확대·축소, 아이콘 최소화.
- 영상 ID별 북마크 분리, 이름·시간·횟수 수정, 삭제와 실행 취소.
- 같은 영상을 다시 공유하면 마지막 설정 복원. 재생은 직접 시작합니다.
- 앱과 공유 창이 서로 다른 영상의 저장 내용을 덮어쓰지 않도록 영상별 갱신 및 저장 버전 충돌 검사.
- 앱 내부 저장. 자체 서버, 분석 SDK, 동영상 다운로드 기능 없음.

## 화면

실제 Android 에뮬레이터 화면과 예시 북마크입니다. 배포 APK에는 예시 데이터를 넣지 않았습니다.

| 작은 창 | 확대 설정 | 영상별 북마크 |
| --- | --- | --- |
| ![작은 시간 창](docs/images/compact.png) | ![확대 설정](docs/images/settings.png) | ![북마크 목록](docs/images/bookmarks.png) |

## 동작 방식과 한계

유튜브가 공개한 Android MediaBrowserService/MediaSession으로 원본 재생을 제어합니다. 별도 플레이어를 실행하지 않습니다. 서비스를 제공하지 않거나 외부 연결을 거부하는 YouTube에서는 동작하지 않을 수 있습니다.

0.1초는 **설정 단위**입니다. 원본 유튜브의 비동기 탐색·위치 보고 때문에 실제 끝 위치에 차이나 구간 사이의 짧은 간격이 생길 수 있습니다. 영상 ID를 공개하지 않는 세션의 원본 일치 판별에도 한계가 있습니다. 영상을 바꿀 때는 해당 영상에서 다시 공유하세요.

북마크는 앱 내부에 저장됩니다. 앱 삭제 또는 데이터 삭제 시 지워지며 현재 클라우드 백업은 없습니다.

일부 실제 기기에서 이전 APK의 Play 프로텍트 설치 차단이 보고되었습니다. 이 릴리스가 모든 기기에서 설치 허용된다고 보장하지 않습니다. 보안 검토 서비스에 APK를 제출하지 않았습니다.

## 권한

| 권한 | 목적 |
| --- | --- |
| SYSTEM_ALERT_WINDOW | 유튜브 위 설정 창·아이콘 표시 |
| FOREGROUND_SERVICE | 사용자가 시작한 반복·아이콘 유지 |
| FOREGROUND_SERVICE_SPECIAL_USE | Android 14의 서비스 유형 |

알림 접근·접근성·SMS·갤러리·앱 자체 인터넷 권한을 요청하지 않습니다. 영상 재생에 필요한 인터넷 연결은 원본 유튜브 앱이 담당합니다.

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
node --test tests/core.test.cjs tests/current-position.test.cjs tests/digit-input.test.cjs tests/video-bookmarks.test.cjs
```

v0.11.0: 단위 검사 14개 통과. Android 14 에뮬레이터와 공식 YouTube 21.44.528에서 현재 위치, 반복·정지·저장, 고정 하단 버튼과 북마크 메뉴를 확인했습니다. 이는 모든 실제 기기의 호환성·설치 허용을 대신하지 않습니다.

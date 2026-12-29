# 활자침공 v0.1.0 — Steam / STOVE 빌드 등록 안내

## 배포 파일

`npm.cmd run dist:stores` 명령으로 다음 폴더와 동일 이름의 ZIP, SHA-256 파일을 생성한다.

- `dist/GlyphInvasion-Steam-0.1.0-win-x64/`
- `dist/GlyphInvasion-STOVE-0.1.0-win-x64/`

각 폴더의 최상위 `GlyphInvasion.exe`가 실행 파일이다. 압축본은 전달·백업용이며, 상점 업로드 시에는 압축을 푼 빌드 폴더를 선택한다. 별도의 Setup.exe를 포함하지 않는다. 기존 일반 설치 EXE는 유지된다. Windows x64 및 시스템 .NET Framework 환경을 대상으로 한다.

### Steamworks

1. Steamworks 파트너 등록 후 게임의 App ID 및 Windows Depot ID를 확인한다.
2. Steamworks SDK에 포함된 SteamPipe 도구의 콘텐츠 루트를 Steam 빌드 폴더로 지정해 업로드한다.
3. 설치 폴더 이름 예: `Glyph Invasion`. 실행 옵션의 실행 파일은 `GlyphInvasion.exe`, 상대 작업 디렉터리는 빌드 루트, 인자는 비워 둔다. Windows 64비트로 지정한다.
4. 개발자 테스트 브랜치와 패키지에 해당 Depot을 포함하고 클라이언트에서 설치 및 실행한다.
5. Steam의 콘텐츠 설문에 AI 사전 생성 이미지·번역 및 입력 감지 방식 등을 사실대로 기재하고 검수를 요청한다.

App ID, Depot ID, 배포 자격 증명은 발급되지 않았으므로 임의로 넣지 않는다. Steam DRM 또는 Steamworks SDK 기능(업적, 클라우드 저장 등)은 이 빌드에 아직 연동하지 않았다.

공식 자료: https://partner.steamgames.com/doc/sdk/uploading / https://partner.steamgames.com/doc/store/Review_Process / https://partner.steamgames.com/doc/gettingstarted/contentsurvey

### STOVE Studio

1. STOVE Studio에서 PC 게임 상품을 생성하고 사업자·정산 정보 및 가격을 등록한다.
2. STOVE Uploader에서 STOVE 빌드 폴더 전체를 업로드한다.
3. 실행 파일을 `GlyphInvasion.exe`로 설정한다. 설치 폴더 이름 예: `Glyph Invasion`. 실행 인자는 비워 둔다.
4. Studio 안내에 따라 DRM Maker와 무결성 검사를 설정한다. 메인 실행 파일과 내부의 `resources/input/GlyphInputSignal.exe` 보조 프로그램에 적용할 정책은 STOVE 검수 담당자에게 확인한다. DRM 적용 후 보조 프로그램의 표준입출력 및 게임 종료가 정상인지 검수한다.
5. PC 클라이언트 테스트 후 이용등급과 정식 출시 심사를 진행한다.

STOVE PC SDK 또는 DRM Maker는 플랫폼에 업로드한 뒤 적용·검증해야 한다. 현재 ZIP은 업로드 준비 빌드이지 DRM 적용 혹은 승인된 빌드가 아니다.

공식 자료: https://developers.onstove.com/docs/stove-studio/get-started/pc-game-quick-start / https://developers.onstove.com/docs/stove-studio/release/build/upload / https://developers.onstove.com/en/docs/stove-studio/release/build/run-options

## 사용자 입력 및 설치 정책

- 두 상점판은 자체 Windows Raw Input 보조 프로그램을 사용하며 `uiohook-napi`, `libuiohook`, `node-gyp-build`를 포함하지 않는다. 외부 키보드 입력의 실제 문자나 키 코드는 읽지 않고 키 해제 신호만 처리한다. 전용 직접 입력 창은 기존 방식 그대로 유지한다.
- Windows 시작 등록은 상점판에서 하지 않는다. 플랫폼 클라이언트의 실행·제거·소유권 확인 흐름을 우선한다. 일반 설치판의 자동 실행 옵션은 유지한다.
- 첫 실행에서 각 상점판에 대해 감지 동의를 받는다. 기존 마을과 언어 설정은 `%APPDATA%\taskbar-village`에 그대로 유지한다. 타 플랫폼을 동시에 실행하지 않도록 단일 인스턴스 정책을 유지한다.
- `store-privacy.txt`와 `store-third-party-notices.txt`, Electron 라이선스를 함께 배포한다. 상업적 에셋 권리, 상점 정책 및 지역별 이용등급은 출시 전에 최종 확인한다.
- 현재 코드 서명되지 않은 상태이다. 실제 플랫폼 업로드/심사 및 DRM 사용 환경에서의 실행은 아직 검증되지 않았다.

## 출시 전 실제 환경 검수

- 클라이언트 설치, 실행, 종료 및 제거, 별도 설치 창이 열리지 않는지 확인.
- 외부 앱 입력 시 키 해제당 몬스터 한 마리, 직접 입력 창에서 문자가 표시되는지 확인.
- 트레이 일시정지·숨기기·직접 입력·종료, Windows 잠금·절전 중 감지 중지 확인.
- 저장 및 불러오기, 언어 변경, 고해상도/다중 화면, 왕도 대규모 침공 확인.
- 상점 클라이언트 종료·업데이트·DRM 적용 시 보조 프로그램이 남지 않는지 확인.

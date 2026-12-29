(function () {
  'use strict';
  const languages = Object.freeze({ko:'한국어',en:'English','zh-Hans':'简体中文','zh-Hant':'繁體中文',ja:'日本語',ru:'Русский',ar:'العربية',fr:'Français'});
  const codes=Object.keys(languages);
  // Each row follows the language order above.
  const rows = [["title","활자침공","Glyph Invasion","活字入侵","活字入侵","活字侵攻","Вторжение литер","غزو الحروف","Invasion des glyphes"],
    ["language","언어 선택","Language","语言选择","語言選擇","言語選択","Язык","اللغة","Langue"],
    ["running","키 신호 감지 중","Key detection active","按键检测中","按鍵偵測中","キー入力検知中","Отслеживание клавиш","رصد ضغطات المفاتيح نشط","Détection des touches active"],
    ["stopped","감지 중지","Detection stopped","检测已停止","偵測已停止","検知停止","Отслеживание остановлено","الرصد متوقف","Détection arrêtée"],
    ["practice","직접 입력 모드","Direct input mode","直接输入模式","直接輸入模式","直接入力モード","Прямой ввод","وضع الإدخال المباشر","Saisie directe"],
    ["practiceShow","직접 입력창 보기","Show input window","显示输入窗口","顯示輸入視窗","入力ウィンドウを表示","Показать окно ввода","إظهار نافذة الإدخال","Afficher la fenêtre de saisie"],
    ["info","마을 정보창","Village information","村庄信息","村莊資訊","村の情報","Сведения о поселении","معلومات القرية","Informations du village"],
    ["resume","다시 시작","Resume","继续","繼續","再開","Продолжить","استئناف","Reprendre"],
    ["pause","잠시 멈추기","Pause","暂停","暫停","一時停止","Пауза","إيقاف مؤقت","Mettre en pause"],
    ["show","마을 표시","Show village","显示村庄","顯示村莊","村を表示","Показать поселение","إظهار القرية","Afficher le village"],
    ["hide","마을 숨기기","Hide village","隐藏村庄","隱藏村莊","村を隠す","Скрыть поселение","إخفاء القرية","Masquer le village"],
    ["resetMenu","마을 처음부터","Start village over","重建新村庄","重建新村莊","村を最初から","Начать поселение заново","بدء قرية جديدة","Recommencer le village"],
    ["resetTitle","마을 초기화","Reset village","重置村庄","重設村莊","村のリセット","Сброс поселения","إعادة ضبط القرية","Réinitialiser le village"],
    ["resetMessage","현재 마을, 재료, 멸망 횟수를 모두 초기화할까요?","Reset the village, materials and collapse count?","确定重置村庄、材料和覆灭次数吗？","確定重設村莊、材料及覆滅次數嗎？","村、資材、滅亡回数をすべてリセットしますか？","Сбросить поселение, материалы и число падений?","هل تريد إعادة ضبط القرية والمواد وعدد مرات السقوط؟","Réinitialiser le village, les matériaux et le nombre de chutes ?"],
    ["reset","초기화","Reset","重置","重設","リセット","Сбросить","إعادة ضبط","Réinitialiser"],
    ["cancel","취소","Cancel","取消","取消","キャンセル","Отмена","إلغاء","Annuler"],
    ["quit","끝내기","Quit","退出","結束","終了","Выход","خروج","Quitter"],
    ["exit","종료","Exit","退出","結束","終了","Выйти","خروج","Quitter"],
    ["saveFailed","저장 실패","Save failed","保存失败","儲存失敗","保存失敗","Ошибка сохранения","فشل الحفظ","Échec de la sauvegarde"],
    ["saveError","마을 상태를 저장하지 못했습니다. 이전 저장 파일은 가능한 한 보존했습니다.","Could not save the village. The previous save was preserved where possible.","无法保存村庄状态。已尽可能保留旧存档。","無法儲存村莊狀態。已盡可能保留舊存檔。","村の状態を保存できませんでした。以前の保存データは可能な限り保持しました。","Не удалось сохранить поселение. Предыдущее сохранение по возможности сохранено.","تعذر حفظ القرية. تم الاحتفاظ بالحفظ السابق قدر الإمكان.","Impossible de sauvegarder le village. La sauvegarde précédente a été conservée dans la mesure du possible."],
    ["hookError","키 신호 감지를 시작하거나 중지하지 못했습니다. 안전을 위해 프로그램을 종료합니다.","Could not start or stop key detection. The game will close for safety.","无法开始或停止按键检测。为安全起见，游戏将退出。","無法開始或停止按鍵偵測。為安全起見，遊戲將結束。","キー検知の開始または停止に失敗しました。安全のためゲームを終了します。","Не удалось запустить или остановить отслеживание клавиш. Игра будет закрыта для безопасности.","تعذر بدء رصد المفاتيح أو إيقافه. ستُغلق اللعبة حفاظًا على الأمان.","Impossible de démarrer ou d’arrêter la détection. Le jeu va se fermer par sécurité."],
    ["startError","시험판을 시작하지 못했습니다. 설치 및 실행 환경을 확인해 주세요.","Could not start the game. Check the installation and runtime environment.","无法启动游戏。请检查安装和运行环境。","無法啟動遊戲。請檢查安裝及執行環境。","ゲームを起動できませんでした。インストールと実行環境を確認してください。","Не удалось запустить игру. Проверьте установку и среду выполнения.","تعذر تشغيل اللعبة. تحقق من التثبيت وبيئة التشغيل.","Impossible de lancer le jeu. Vérifiez l’installation et l’environnement d’exécution."],
    ["consentTitle","마을에서 왕도까지","From village to royal capital","从村庄到王都","從村莊到王都","村から王都へ","От деревни до столицы","من القرية إلى العاصمة الملكية","Du village à la capitale royale"],
    ["consentMessage","다른 앱에서는 무작위 글자를 표시합니다. 트레이의 직접 입력 모드에서는 전용 창에 적은 글자가 괴물에 표시됩니다.","Other apps trigger random glyphs. In direct input mode, monsters display characters entered in the dedicated window.","在其他应用中会显示随机字符。托盘的直接输入模式会在怪物身上显示专用窗口中输入的字符。","在其他應用程式中會顯示隨機字元。系統匣的直接輸入模式會在怪物身上顯示專用視窗中輸入的字元。","他のアプリではランダムな文字を表示します。直接入力モードでは専用ウィンドウに入力した文字が怪物に表示されます。","В других приложениях появляются случайные символы. В режиме прямого ввода чудовища отображают символы, введённые в специальном окне.","تظهر حروف عشوائية عند استخدام التطبيقات الأخرى. في وضع الإدخال المباشر تظهر على الوحوش الحروف المدخلة في النافذة المخصصة.","Les autres applications déclenchent des caractères aléatoires. En saisie directe, les monstres affichent les caractères saisis dans la fenêtre dédiée."],
    ["consentDetail","키를 뗐다는 신호만 사용합니다. 키 코드, 글자, 조합키 정보 및 입력 시각을 읽거나 기록하지 않습니다. 입력 데이터를 외부로 전송하지 않습니다. 트레이 메뉴에서 감지를 중지하거나 게임을 끝낼 수 있습니다. 네이티브 입력 감지 라이브러리는 동의한 뒤에만 시작합니다. 로그인 화면이나 중요한 입력을 할 때는 감지를 멈춰 주세요.","Only key-release signals are used. Key codes, characters, modifier keys and input times are neither read nor recorded. Input data is not sent externally. Stop detection or quit from the tray menu. The native input library starts only after consent. Pause detection at login screens or when entering sensitive information.","仅使用按键释放信号。不读取或记录键码、字符、组合键信息和输入时间。不向外部发送输入数据。可通过托盘菜单停止检测或退出游戏。原生输入检测库仅在同意后启动。登录或输入敏感信息时请暂停检测。","僅使用按鍵釋放訊號。不讀取或記錄鍵碼、字元、組合鍵資訊及輸入時間。不向外部傳送輸入資料。可透過系統匣選單停止偵測或結束遊戲。原生輸入偵測程式庫僅在同意後啟動。登入或輸入敏感資訊時請暫停偵測。","キーを離した信号のみを使用します。キーコード、文字、修飾キー、入力時刻は読み取りも記録もしません。入力データを外部に送信しません。トレイメニューから検知の停止や終了ができます。ネイティブ入力ライブラリは同意後にのみ起動します。ログインや機密情報の入力時は検知を停止してください。","Используется только сигнал отпускания клавиши. Коды клавиш, символы, модификаторы и время ввода не считываются и не записываются. Данные ввода не передаются наружу. Остановить отслеживание или выйти можно через меню в трее. Нативная библиотека запускается только после согласия. При входе в систему или вводе конфиденциальных данных остановите отслеживание.","تُستخدم إشارة تحرير المفتاح فقط. لا تُقرأ ولا تُسجّل رموز المفاتيح أو الحروف أو المفاتيح المعدِّلة أو أوقات الإدخال. لا تُرسل بيانات الإدخال إلى الخارج. يمكنك إيقاف الرصد أو الخروج من قائمة شريط النظام. تبدأ مكتبة الرصد الأصلية بعد الموافقة فقط. أوقف الرصد عند تسجيل الدخول أو إدخال معلومات حساسة.","Seul le signal de relâchement d’une touche est utilisé. Les codes, caractères, touches modificatrices et heures de saisie ne sont ni lus ni enregistrés. Aucune donnée de saisie n’est envoyée à l’extérieur. Arrêtez la détection ou quittez via le menu de notification. La bibliothèque native ne démarre qu’après consentement. Arrêtez la détection lors de la connexion ou de la saisie d’informations sensibles."],
    ["consent","동의하고 시험 시작","Agree and start","同意并开始","同意並開始","同意して開始","Согласиться и начать","الموافقة والبدء","Accepter et lancer"],
    ["close","닫기","Close","关闭","關閉","閉じる","Закрыть","إغلاق","Fermer"],
    ["canvasLabel","작업 표시줄 지면 위의 주민과 글자 괴물 전투","Villagers battling glyph monsters above the taskbar","任务栏上方的村民与字符怪物之战","工作列上方的村民與字元怪物之戰","タスクバー上の住民と文字の怪物の戦い","Битва жителей с чудовищами из символов над панелью задач","قتال سكان القرية ووحوش الحروف فوق شريط المهام","Combat des villageois et des monstres de caractères au-dessus de la barre des tâches"],
    ["inputLabel","여기서 입력한 글자가 괴물에 표시됩니다.","Characters typed here appear on monsters.","在此输入的字符会显示在怪物身上。","在此輸入的字元會顯示在怪物身上。","ここで入力した文字が怪物に表示されます。","Введённые здесь символы появятся на чудовищах.","تظهر الحروف التي تكتبها هنا على الوحوش.","Les caractères saisis ici apparaissent sur les monstres."],
    ["inputPlaceholder","글자를 입력해 보세요","Type some characters","请输入字符","請輸入字元","文字を入力してください","Введите символы","اكتب بعض الحروف","Saisissez des caractères"],
    ["inputHint","다른 앱의 키 감지는 중지됩니다. 이 창을 닫으면 무작위 글자 모드로 돌아갑니다.","Key detection in other apps is paused. Close this window to return to random glyph mode.","其他应用的按键检测已暂停。关闭此窗口即可恢复随机字符模式。","其他應用程式的按鍵偵測已暫停。關閉此視窗即可恢復隨機字元模式。","他のアプリのキー検知は停止します。このウィンドウを閉じるとランダム文字モードに戻ります。","Отслеживание клавиш в других приложениях приостановлено. Закройте окно для возврата к случайным символам.","يتوقف رصد المفاتيح في التطبيقات الأخرى. أغلق هذه النافذة للعودة إلى الحروف العشوائية.","La détection dans les autres applications est suspendue. Fermez cette fenêtre pour revenir aux caractères aléatoires."],
    ["era0","시골 마을","Hamlet","乡村","鄉村","農村","Деревня","قرية ريفية","Hameau"],
    ["era1","장터 마을","Market town","集市村","市集村","市場の村","Торговое село","بلدة السوق","Bourg marchand"],
    ["era2","기와 마을","Tiled village","瓦房村","瓦房村","瓦屋根の村","Село с черепицей","قرية القرميد","Village aux toits de tuiles"],
    ["era3","도시","City","城市","城市","都市","Город","مدينة","Ville"],
    ["era4","왕도","Royal capital","王都","王都","王都","Столица","العاصمة الملكية","Capitale royale"],
    ["houses","집","Homes","房屋","房屋","家屋","Дома","منازل","Maisons"],
    ["residents","주민","People","村民","居民","住民","Жители","سكان","Habitants"],
    ["monsters","괴물","Monsters","怪物","怪物","怪物","Чудовища","وحوش","Monstres"],
    ["materials","재료","Materials","材料","材料","資材","Материалы","مواد","Matériaux"],
    ["ruins","폐허","Ruins","废墟","廢墟","廃墟","Руины","أطلال","Ruines"],
    ["deaths","멸망","Falls","覆灭","覆滅","滅亡","Падения","سقوط","Chutes"],
    ["paused","정지","Paused","已暂停","已暫停","停止中","Пауза","متوقف","En pause"],
    ["ruinCountdown","폐허 · 주민 귀환까지 {n}초","Ruins · people return in {n}s","废墟 · 村民将在 {n} 秒后返回","廢墟 · 居民將於 {n} 秒後返回","廃墟 · 住民の帰還まで{n}秒","Руины · возвращение через {n} с","أطلال · عودة السكان خلال {n} ث","Ruines · retour dans {n} s"],
    ["rebuilding","마을 재건 중","Rebuilding village","村庄重建中","村莊重建中","村を再建中","Восстановление поселения","إعادة بناء القرية","Village en reconstruction"],
    ["clear","철거","Clearing","清理","清理","撤去","Расчистка","إزالة","Déblaiement"],
    ["build","신축","Building","建造","興建","建設","Стройка","بناء","Construction"],
    ["upgrade","기와 개량","Roof upgrade","屋顶升级","屋頂升級","瓦屋根に改修","Замена крыши","ترقية السقف","Toit rénové"],
    ["attacked","공격 중","Under attack","遭受攻击","遭受攻擊","襲撃中","Под атакой","تحت الهجوم","Attaqué"],
    ["preview","마을 미리보기 · 저장과 다른 앱의 키 감지는 꺼져 있습니다","Village preview · saving and global key detection are off","村庄预览 · 存档和全局按键检测已关闭","村莊預覽 · 儲存及全域按鍵偵測已關閉","村のプレビュー · 保存と他アプリのキー検知は無効","Предпросмотр · сохранение и глобальное отслеживание отключены","معاينة القرية · الحفظ والرصد العام للمفاتيح متوقفان","Aperçu · sauvegarde et détection globale désactivées"],
    ["pattern0","회관 주변","Around the hall","会馆周围","會館周圍","会館周辺","Вокруг управы","حول دار القرية","Autour de la mairie"],
    ["pattern1","외곽에서 확장","Outskirts first","从外围扩张","從外圍擴張","外縁から拡張","Рост с окраины","التوسع من الأطراف","Depuis la périphérie"],
    ["pattern2","양끝에서 안쪽으로","From both ends","从两端向内","從兩端向內","両端から内側へ","От обоих краёв","من الطرفين إلى الداخل","Des deux extrémités"],
    ["pattern3","곳곳에 흩어진 집","Scattered homes","分散的房屋","分散的房屋","点在する家々","Разрозненные дома","منازل متفرقة","Maisons dispersées"],
    ["addHouse","집 한 채 더","Add one house","增加一栋房屋","增加一棟房屋","家を一軒追加","Добавить дом","إضافة منزل","Ajouter une maison"],
    ["infoOn","마을 정보창 켜기","Show village info","显示村庄信息","顯示村莊資訊","村の情報を表示","Показать сведения","إظهار معلومات القرية","Afficher les infos"],
    ["infoOff","마을 정보창 끄기","Hide village info","隐藏村庄信息","隱藏村莊資訊","村の情報を隠す","Скрыть сведения","إخفاء معلومات القرية","Masquer les infos"],
    ["spawn","괴물 출현","Spawn monsters","召唤怪物","召喚怪物","怪物出現","Призвать чудовищ","إظهار الوحوش","Faire surgir des monstres"],
    ["reroll","배치 바꾸기","New layout","更换布局","更換配置","配置変更","Новая планировка","تغيير التخطيط","Nouvelle disposition"],
    ["firstHouse","첫 집 짓기","Build first house","建造第一栋房屋","興建第一棟房屋","最初の家を建設","Построить первый дом","بناء أول منزل","Construire la première maison"],
    ["tileHouse","기와집 신축","Build tiled house","建造瓦房","興建瓦房","瓦屋根の家を建設","Построить черепичный дом","بناء منزل بالقرميد","Construire une maison à tuiles"],
    ["duel","건물 공격과 주민 반격","Siege and counterattack","建筑遇袭与村民反击","建築遇襲與居民反擊","建物襲撃と住民の反撃","Осада и контратака","حصار وهجوم مضاد","Siège et contre-attaque"],
    ["royalRaid","장터 습격과 왕의 피신","Market raid and royal retreat","集市遇袭与国王避难","市集遇襲與國王避難","市場襲撃と王の避難","Налёт на рынок и укрытие короля","غارة السوق واحتماء الملك","Attaque du marché et retrait du roi"],
    ["palaceRaid","궁궐 방어와 양반 대피","Palace defense and noble evacuation","宫殿防御与贵族撤离","宮殿防禦與貴族撤離","宮殿防衛と両班の避難","Оборона дворца и эвакуация знати","دفاع القصر وإجلاء النبلاء","Défense du palais et évacuation des nobles"],
    ["rebuildDemo","폐허와 재건","Ruins and rebuilding","废墟与重建","廢墟與重建","廃墟と再建","Руины и восстановление","الأطلال وإعادة البناء","Ruines et reconstruction"]];
  rows.push(
    ['startup','Windows 시작 시 실행','Run at Windows sign-in','Windows 登录时启动','Windows 登入時啟動','Windows ログイン時に起動','Запускать при входе в Windows','التشغيل عند تسجيل الدخول إلى Windows','Lancer à la connexion Windows'],
    ['startupError','자동 실행 설정을 변경하지 못했습니다. Windows 시작 앱 설정을 확인해 주세요.','Could not change automatic startup. Check Windows startup app settings.','无法更改自动启动设置。请检查 Windows 启动应用设置。','無法變更自動啟動設定。請檢查 Windows 啟動應用程式設定。','自動起動設定を変更できませんでした。Windows のスタートアップ設定を確認してください。','Не удалось изменить автозапуск. Проверьте настройки автозагрузки Windows.','تعذر تغيير التشغيل التلقائي. تحقق من إعدادات تطبيقات بدء التشغيل في Windows.','Impossible de modifier le démarrage automatique. Vérifiez les paramètres de démarrage de Windows.'],
    ['rememberConsent','동의하면 이 기기에서 다음 실행부터 입력 감지가 자동으로 시작됩니다. 트레이 메뉴에서 중지하거나 종료할 수 있습니다.','Your consent is remembered on this device, and detection starts automatically on future launches. Pause or quit from the tray.','同意后，此设备下次运行时将自动开始检测。可从托盘菜单暂停或退出。','同意後，此裝置下次執行時將自動開始偵測。可從系統匣暫停或結束。','同意すると、この端末で次回以降の起動時に検知を自動開始します。トレイから停止または終了できます。','Согласие сохраняется на этом устройстве; при следующих запусках обнаружение начнётся автоматически. Приостановите его или выйдите через меню в трее.','يُحفظ موافقتك على هذا الجهاز ويبدأ الكشف تلقائيًا عند التشغيل لاحقًا. يمكنك الإيقاف المؤقت أو الخروج من قائمة علبة النظام.','Votre consentement est mémorisé sur cet appareil ; la détection démarrera automatiquement aux prochains lancements. Vous pouvez la suspendre ou quitter depuis la zone de notification.']
  );
  const translations=Object.fromEntries(codes.map((code,i)=>[code,Object.freeze(Object.fromEntries(rows.map(row=>[row[0],row[i+1]])))]));
  function normalize(code) {
    if(Object.hasOwn(languages,code)) return code;
    if(typeof code==='string'){
      if(/^zh[-_](TW|HK|MO|Hant)/i.test(code)) return 'zh-Hant';
      if(/^zh(?:[-_]|$)/i.test(code)) return 'zh-Hans';
      const base=code.split(/[-_]/)[0].toLowerCase();
      if(Object.hasOwn(languages,base)) return base;
    }
    return 'ko';
  }
  function t(code,key,params={}) {
    return (translations[normalize(code)][key] ?? translations.ko[key] ?? key).replace(/\{(\w+)\}/g,(match,name)=>String(params[name]??match));
  }
  function apply(doc,code) {
    code=normalize(code);
    doc.documentElement.lang=code;
    doc.documentElement.dir=code==='ar'?'rtl':'ltr';
    for(const el of doc.querySelectorAll('[data-i18n]')) el.textContent=t(code,el.dataset.i18n);
    for(const attr of ['placeholder','title','aria-label']){
      for(const el of doc.querySelectorAll('[data-i18n-'+attr+']')) el.setAttribute(attr,t(code,el.getAttribute('data-i18n-'+attr)));
    }
  }
  const api={languages,translations,normalize,t,apply};
  if(typeof module!=='undefined' && module.exports) module.exports=api;
  else globalThis.villageI18n=api;
})();

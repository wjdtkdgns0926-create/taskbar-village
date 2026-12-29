'use strict';
{
  const i18n=globalThis.villageI18n;
  function localize(code){
    i18n.apply(document,code);
    document.title=i18n.t(code,'title')+' · '+i18n.t(code,document.body.dataset.page);
  }
  localize(new URLSearchParams(location.search).get('lang')||'ko');
  (window.practice||window.info).onLanguage(localize);
}

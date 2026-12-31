'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const vm=require('node:vm');
const {languages,translations,t,normalize,apply}=require('../src/i18n');
const {createLanguageSettings}=require('../src/language-settings');

test('all eight language variants have every required translation',()=>{
  assert.deepEqual(Object.keys(languages),['ko','en','zh-Hans','zh-Hant','ja','ru','ar','fr']);
  const keys=Object.keys(translations.ko);
  for(const [code,dict] of Object.entries(translations)){
    assert.deepEqual(Object.keys(dict),keys);
    for(const key of keys) assert.ok(dict[key]?.trim(),code+': '+key);
    assert.ok(t(code,'ruinCountdown',{n:17}).includes('17'));
    assert.ok(!t(code,'ruinCountdown',{n:17}).includes('{n}'));
  }
  assert.equal(t('ko','title'),'활자침공');
  assert.notEqual(t('zh-Hans','language'),t('zh-Hant','language'));
  assert.equal(normalize('zh-TW'),'zh-Hant');
  assert.equal(normalize('zh-CN'),'zh-Hans');
  assert.equal(normalize('fr-FR'),'fr');
  assert.equal(normalize('invalid'),'ko');
});

test('language settings persist separately from the village save',()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'village-language-'));
  try {
    const town=path.join(dir,'village.json');
    fs.writeFileSync(town,'example existing save');
    const settings=createLanguageSettings(dir);
    assert.equal(settings.load(),'ko');
    for(const code of Object.keys(languages)){
      assert.equal(settings.save(code),true);
      assert.equal(createLanguageSettings(dir).load(),code);
    }
    assert.equal(settings.save('invalid'),false);
    assert.equal(settings.load(),'fr');
    assert.equal(fs.readFileSync(town,'utf8'),'example existing save');
    fs.writeFileSync(path.join(dir,'language.json'),'invalid json');
    assert.equal(settings.load(),'ko');
  } finally {
    for(const name of ['village.json','language.json','language.json.tmp']){
      fs.rmSync(path.join(dir,name),{force:true});
    }
    fs.rmdirSync(dir);
  }
});

test('document localization translates text, accessibility labels and input placeholders',()=>{
  const elem={dataset:{i18n:'inputLabel'},attrs:{'data-i18n-placeholder':'inputPlaceholder','data-i18n-title':'close','data-i18n-aria-label':'close'},
    getAttribute(key){return this.attrs[key];},setAttribute(key,value){this.attrs[key]=value;}};
  const doc={documentElement:{},querySelectorAll:()=>[elem]};
  for(const code of Object.keys(languages)){
    apply(doc,code);
    assert.equal(doc.documentElement.lang,code);
    assert.equal(doc.documentElement.dir,code==='ar'?'rtl':'ltr');
    assert.equal(elem.textContent,t(code,'inputLabel'));
    assert.equal(elem.attrs.placeholder,t(code,'inputPlaceholder'));
    assert.equal(elem.attrs['aria-label'],t(code,'close'));
  }
});

test('tray language menu exposes all variants and broadcasts the selection to open windows',()=>{
  const source=fs.readFileSync(path.join(__dirname,'../src/main.js'),'utf8');
  const selection=source.slice(source.indexOf('let language='),source.indexOf("app.setName("));
  const menu=source.slice(source.indexOf('function updateTray()'),source.indexOf('async function start()'));
  const saved=[],sent=[];
  let template;
  const windowMock={isDestroyed:()=>false,webContents:{send:(...args)=>sent.push(args)}};
  const context=vm.createContext({
    i18n:require('../src/i18n'),bgm:require('../src/renderer/bgm'),overlay:windowMock,practice:windowMock,info:windowMock,
    tray:{setToolTip(){},setContextMenu(value){template=value;}},
    Menu:{buildFromTemplate:value=>value},quitting:false,capture:{running:true},
    hidden:false,paused:false,saveFailed:false,openPractice(){},
    settings:{save:code=>(saved.push(code),true)},
    opacityModes:require('../src/overlay-opacity').modes,
    opacityController:{mode:'auto'},changeOpacityMode(){}
  });
  vm.runInContext(selection+menu+';languageSettings=settings;updateTray();',context);
  const menuFor=()=>template.find(item=>item.submenu);
  assert.deepEqual(Array.from(menuFor().submenu,item=>item.label),Object.values(languages));
  for(const [index,code] of Object.keys(languages).entries()){
    menuFor().submenu[index].click();
    assert.equal(saved.at(-1),code);
    assert.equal(menuFor().label,t(code,'language'));
    assert.equal(menuFor().submenu[index].checked,true);
    assert.equal(menuFor().submenu.filter(item=>item.checked).length,1);
    assert.equal(sent.slice(-3).every(args=>args[0]==='language-change' && args[1]===code),true);
  }
});

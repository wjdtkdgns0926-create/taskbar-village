'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {createStartupSettings,createConsentSettings}=require('../src/startup-settings');

test('installed Windows app reads and changes the exact login entry using its executable',()=>{
  let enabled=true,approved=true;
  const writes=[];
  const executable='C:\\Users\\Example\\AppData\\Local\\Programs\\Glyph Invasion\\app\\GlyphInvasion.exe';
  const app={isPackaged:true,getLoginItemSettings(options){
    assert.deepEqual(options,{path:executable,args:['--autostart']});
    return {openAtLogin:enabled,executableWillLaunchAtLogin:enabled && approved};
  },setLoginItemSettings(options){writes.push(options);enabled=options.openAtLogin;approved=options.enabled;}};
  const settings=createStartupSettings(app,executable,'win32');
  assert.equal(settings.available,true);
  assert.equal(settings.load(),true);
  approved=false; // Windows Settings disabled the entry.
  assert.equal(settings.load(),false);
  assert.equal(settings.set(true),true);
  assert.deepEqual(writes.at(-1),{path:executable,args:['--autostart'],name:'GlyphInvasion',openAtLogin:true,enabled:true});
  assert.equal(settings.set(false),true);
  assert.equal(settings.load(),false);
  assert.equal(writes.at(-1).openAtLogin,false);
});

test('development and other platforms never write login entries',()=>{
  for(const [packaged,platform] of [[false,'win32'],[true,'linux']]){
    const app={isPackaged:packaged,getLoginItemSettings(){throw Error('must not read');},setLoginItemSettings(){throw Error('must not write');}};
    const settings=createStartupSettings(app,'unused',platform);
    assert.equal(settings.available,false);
    assert.equal(settings.load(),false);
    assert.equal(settings.set(true),false);
  }
});

test('each packaged channel has an opt-in tray setting with its own executable and registry name',()=>{
  const entries=new Map();
  const app={isPackaged:true,
    getLoginItemSettings(options){
      const entry=[...entries.values()].find(e=>e.path===options.path);
      return {openAtLogin:!!entry?.openAtLogin,executableWillLaunchAtLogin:!!entry?.enabled};
    },
    setLoginItemSettings(options){entries.set(options.name,options);}
  };
  const channels=['standalone','steam','stove'];
  const settings=channels.map(channel=>createStartupSettings(app,'C:\\\\Games\\\\'+channel+'\\\\GlyphInvasion.exe','win32',channel));
  for(const [i,setting] of settings.entries()){
    assert.equal(setting.available,true);
    assert.equal(setting.load(),false);
    assert.equal(entries.size,i);
    assert.equal(setting.set(true),true);
  }
  assert.deepEqual([...entries.keys()],['GlyphInvasion','GlyphInvasionSteam','GlyphInvasionSTOVE']);
  assert.ok(settings.every(s=>s.load()));
  for(const [i,setting] of settings.entries()){
    assert.equal(setting.set(false),true);
    assert.equal(setting.load(),false);
    assert.ok(settings.slice(i+1).every(s=>s.load()));
  }
  assert.equal(createStartupSettings(app,'unused','win32','unknown').available,false);
});

test('consent requires an explicit versioned record and persists apart from village data',()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'glyph-consent-test-'));
  try {
    const file=path.join(dir,'input-consent.json');
    const settings=createConsentSettings(dir);
    assert.equal(settings.load(),false);
    fs.writeFileSync(file,'{"version":2}');
    assert.equal(settings.load(),false);
    fs.writeFileSync(file,'broken');
    assert.equal(settings.load(),false);
    fs.writeFileSync(path.join(dir,'village.json'),'existing data');
    assert.equal(settings.save(),true);
    assert.equal(createConsentSettings(dir).load(),true);
    assert.equal(createConsentSettings(dir,'steam').load(),false);
    assert.equal(createConsentSettings(dir,'steam').save(),true);
    assert.equal(createConsentSettings(dir,'stove').load(),false);
    assert.equal(createConsentSettings(dir,'stove').save(),true);
    assert.equal(fs.readFileSync(path.join(dir,'village.json'),'utf8'),'existing data');
  } finally {
    for(const name of ['input-consent.json','input-consent.json.tmp','input-consent-steam.json','input-consent-stove.json','village.json']) fs.rmSync(path.join(dir,name),{force:true});
    fs.rmdirSync(dir);
  }
});

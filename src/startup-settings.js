'use strict';
const fs=require('node:fs');
const path=require('node:path');
const STARTUP_NAMES=Object.freeze({
  standalone:'GlyphInvasion',
  steam:'GlyphInvasionSteam',
  stove:'GlyphInvasionSTOVE'
});
function createStartupSettings(app, executable, platform=process.platform, channel='standalone'){
  const name=Object.hasOwn(STARTUP_NAMES,channel)?STARTUP_NAMES[channel]:null;
  const available=platform==='win32' && app.isPackaged && !!name;
  const options={path:executable,args:['--autostart']};
  function load(){
    if(!available) return false;
    const result=app.getLoginItemSettings(options);
    return !!(result.openAtLogin && result.executableWillLaunchAtLogin);
  }
  return {available,load,set(enabled){
    if(!available) return false;
    app.setLoginItemSettings({...options,name,openAtLogin:!!enabled,enabled:!!enabled});
    return load()===!!enabled;
  }};
}
function createConsentSettings(directory,channel='standalone'){
  const file=path.join(directory,channel==='steam'||channel==='stove'?`input-consent-${channel}.json`:'input-consent.json');
  return {load(){
    try {return JSON.parse(fs.readFileSync(file,'utf8')).version===1;} catch {return false;}
  },save(){
    try {
      fs.mkdirSync(directory,{recursive:true});
      fs.writeFileSync(file+'.tmp',JSON.stringify({version:1}),'utf8');
      fs.renameSync(file+'.tmp',file);
      return true;
    } catch {return false;}
  }};
}
module.exports={createStartupSettings,createConsentSettings};

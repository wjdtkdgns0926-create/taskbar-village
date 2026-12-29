'use strict';
const fs=require('node:fs');
const path=require('node:path');
const {languages,normalize}=require('./i18n');
function createLanguageSettings(directory){
  const file=path.join(directory,'language.json');
  return {
    load(fallback='ko'){
      try {
        const code=JSON.parse(fs.readFileSync(file,'utf8'));
        return Object.hasOwn(languages,code)?code:normalize(fallback);
      } catch { return normalize(fallback); }
    },
    save(code){
      if(!Object.hasOwn(languages,code)) return false;
      try {
        fs.mkdirSync(directory,{recursive:true});
        fs.writeFileSync(file+'.tmp',JSON.stringify(code),'utf8');
        fs.renameSync(file+'.tmp',file);
        return true;
      } catch { return false; }
    }
  };
}
module.exports={createLanguageSettings};

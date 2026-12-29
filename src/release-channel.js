'use strict';
const fs=require('node:fs');
const path=require('node:path');
function releaseChannel(appPath){
  try {
    const value=JSON.parse(fs.readFileSync(path.join(appPath,'release-channel.json'),'utf8'));
    if(value.channel==='steam'||value.channel==='stove') return value.channel;
  } catch(error) {
    if(error.code!=='ENOENT') throw error;
    return 'standalone';
  }
  throw new Error('Invalid release channel');
}
module.exports={releaseChannel};

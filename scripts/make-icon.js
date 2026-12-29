'use strict';
// Use the same original goblin artwork as the tray menu, at ICO sizes 16/32/48.
const fs=require('node:fs');
const source=fs.readFileSync(require('node:path').join(__dirname,'../src/main.js'),'utf8');
const rows=[...source.matchAll(/'([.grkthow]{16})'/g)].map(m=>m[1]);
if(rows.length!==16) throw new Error('Missing tray icon source');
const colors={g:0xffd07b,r:0xc44b32,k:0x182331,t:0x286467,h:0x75bbad,o:0xff8425,w:0xfff5be};
const sizes=[16,32,48];
const header=Buffer.alloc(6+16*sizes.length);
header.writeUInt16LE(1,2);header.writeUInt16LE(sizes.length,4);
const images=[];let offset=header.length;
for(const [i,size] of sizes.entries()){
  const maskStride=Math.ceil(size/32)*4;
  const image=Buffer.alloc(40+size*size*4+maskStride*size);
  image.writeUInt32LE(40,0);image.writeInt32LE(size,4);image.writeInt32LE(size*2,8);
  image.writeUInt16LE(1,12);image.writeUInt16LE(32,14);
  for(let y=0;y<size;y++) for(let x=0;x<size;x++){
    const key=rows[Math.floor((size-y-1)*16/size)][Math.floor(x*16/size)];
    if(key!=='.') image.writeUInt32LE(0xff000000+colors[key],40+4*(y*size+x));
    else image[40+size*size*4+y*maskStride+Math.floor(x/8)]|=0x80>>(x%8);
  }
  const entry=6+i*16;header[entry]=size;header[entry+1]=size;
  header.writeUInt16LE(1,entry+4);header.writeUInt16LE(32,entry+6);
  header.writeUInt32LE(image.length,entry+8);header.writeUInt32LE(offset,entry+12);
  images.push(image);offset+=image.length;
}
fs.writeFileSync(process.argv[2],Buffer.concat([header,...images]));

// Drive's ZIP32 exports use stored or raw DEFLATE entries. Never extract paths to disk.
const view = async (file, start, size) => new DataView(await file.slice(start, start+size).arrayBuffer());
const u16 = (v,p)=>v.getUint16(p,true);
const u32 = (v,p)=>v.getUint32(p,true);
function check(ok) { if(!ok) throw Error('Incomplete, unsupported or corrupt Drive ZIP'); }
const table=Uint32Array.from({length:256},(_,i)=>{
  for (let j=0;j<8;j++) i=(i>>>1)^((i&1)?0xedb88320:0);
  return i;
});
export async function inspect(file) {
  const tail=await view(file,Math.max(0,file.size-65557),65557);
  let pos=tail.byteLength-22;
  while(pos>=0&&u32(tail,pos)!==0x06054b50) pos--;
  check(pos>=0&&u16(tail,pos+4)===0&&u16(tail,pos+6)===0);
  const count=u16(tail,pos+10),size=u32(tail,pos+12);
  check(count>0&&count<=500&&size<4000000);
  const directory=await view(file,u32(tail,pos+16),size);
  let p=0;
  const list=[], seen=new Set();
  for(let i=0;i<count;i++) {
    check(u32(directory,p)===0x02014b50);
    const n=u16(directory,p+28),name=new TextDecoder('utf-8',{fatal:true}).decode(new Uint8Array(directory.buffer,p+46,n));
    const item={name,crc:u32(directory,p+16),packed:u32(directory,p+20),length:u32(directory,p+24),offset:u32(directory,p+42),method:u16(directory,p+10)};
    check(!(u16(directory,p+8)&1));
    p+=46+n+u16(directory,p+30)+u16(directory,p+32);
    if(name.endsWith('/'))continue;
    const match=/^(Vertigo|Loose Change) - (.+)\.mp3$/i.exec(name.split('/').pop());
    if(!match)throw Error('Unexpected file in batch: '+name);
    const [,artist,rawTitle]=match;
    // Drive's ZIP export replaces this title's apostrophe with an underscore.
    // Scope the correction to the confirmed recording, preserving other underscores.
    const title=artist.toLowerCase()==='loose change' && rawTitle.trim()==='I_m A Little Weird'
      ? "I'm A Little Weird" : rawTitle.trim();
    check(item.length>0&&item.length<=50*1024*1024&&[0,8].includes(item.method));
    check(!seen.has(name.toLowerCase()));
    seen.add(name.toLowerCase());
    list.push({...item,artist,title,groupId:artist.toLowerCase().replace(' ','-')});
  }
  check(list.length>0);
  return list;
}
export async function extract(file,item) {
  const header=await view(file,item.offset,30);
  check(u32(header,0)===0x04034b50&&u16(header,8)===item.method);
  const start=item.offset+30+u16(header,26)+u16(header,28);
  const data=file.slice(start,start+item.packed);
  const stream=item.method===8?data.stream().pipeThrough(new DecompressionStream('deflate-raw')):data.stream();
  const reader=stream.getReader(), bytes=new Uint8Array(item.length);
  let crc=-1, offset=0;
  while(true) {
    const {done,value}=await reader.read();
    if(done)break;
    if(offset+value.length>bytes.length){await reader.cancel();check(false);}
    bytes.set(value,offset); offset+=value.length;
    for(let i=0;i<value.length;i++)crc=(crc>>>8)^table[(crc^value[i])&255];
  }
  check(offset===bytes.length&&((crc^-1)>>>0)===item.crc);
  return new File([bytes],item.name.split('/').pop(),{type:'audio/mpeg'});
}

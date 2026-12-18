/* BLE framing, application acknowledgements and bounded reassembly. No game data is logged. */
(function(root){
'use strict';
const crc=bytes=>{let n=65535;for(const b of bytes){n^=b<<8;for(let i=0;i<8;i++)n=n&32768?(n<<1)^4129:n<<1;}return n&65535;};
const bytes=v=>v instanceof Uint8Array?v:new Uint8Array(v);
function frame(kind,id,index,total,data=new Uint8Array()){
 const out=new Uint8Array(8+data.length);out.set([78,16|kind,id&255,id>>8,index,total]);out.set(data,8);
 const sum=crc(new Uint8Array([...out.subarray(0,6),...data]));out[6]=sum&255;out[7]=sum>>8;return out;
}
function parse(input){const b=bytes(input);if(b.length<8||b[0]!==78||(b[1]>>4)!==1)return null;
 if(crc(new Uint8Array([...b.subarray(0,6),...b.subarray(8)]))!==(b[6]|b[7]<<8))return null;
 return {kind:b[1]&15,id:b[2]|b[3]<<8,index:b[4],total:b[5],data:b.slice(8)};
}
class Wire{
 constructor({send,onMessage,onError=()=>{},mtu=20,timeout=5000,retries=3,encode,decode}){Object.assign(this,{sendRaw:send,onMessage,onError,mtu,timeout,retries,encode,decode});this.next=1;this.queue=Promise.resolve();this.assemblies=new Map();this.seen=new Map();this.closed=false;this.pending=null;this.inbox=Promise.resolve();}
 send(message){const task=()=>this.transmit(message);const p=this.queue.then(task,task);this.queue=p.catch(()=>{});return p;}
 async transmit(message){
  if(this.closed)throw Error('Conexão Bluetooth encerrada.');
  const data=bytes(await this.encode(message));if(!data.length||data.length>48000)throw Error('Estado da mesa excedeu o limite Bluetooth.');
  const size=Math.max(12,Math.min(504,this.mtu-8)),total=Math.ceil(data.length/size);if(total>255)throw Error('MTU insuficiente para esta mensagem.');
  const id=this.next++;if(this.next>65535)this.next=1;
  let resolve,reject,acked=false;const ack=new Promise((a,b)=>{resolve=a;reject=b;});ack.catch(()=>{});this.pending={id,resolve:()=>{acked=true;resolve();},reject};
  try{
   for(let attempt=0;attempt<=this.retries;attempt++){
    for(let i=0;i<total;i++){if(acked)return;if(this.closed)throw Error('Conexão Bluetooth encerrada.');await this.sendRaw(frame(0,id,i,total,data.subarray(i*size,(i+1)*size)));}
    let timer;const received=await Promise.race([ack.then(()=>true),new Promise(r=>timer=setTimeout(()=>r(false),this.timeout))]).finally(()=>clearTimeout(timer));
    if(received)return;if(attempt===this.retries)throw Error('O aparelho não confirmou a mensagem Bluetooth.');
   }
  }finally{this.pending=null;}
 }
 receive(input){const task=()=>this.accept(input);this.inbox=this.inbox.then(task,task).catch(this.onError);}
 async accept(input){
  if(this.closed)return;const f=parse(input);if(!f)return;
  if(f.kind===1){if(this.pending?.id===f.id)this.pending.resolve();return;}
  if(f.kind!==0||!f.total||f.index>=f.total)return;
  const now=Date.now();for(const [id,a] of this.assemblies)if(now-a.at>15000)this.assemblies.delete(id);
  for(const [id,at] of this.seen)if(now-at>60000)this.seen.delete(id);
  if(this.seen.has(f.id)){await this.sendRaw(frame(1,f.id,0,0));return;}
  let a=this.assemblies.get(f.id);if(!a){if(this.assemblies.size>=8)return;a={at:now,total:f.total,parts:new Map(),length:0};this.assemblies.set(f.id,a);}
  if(a.total!==f.total)return;
  if(!a.parts.has(f.index)){a.parts.set(f.index,f.data);a.length+=f.data.length;}
  if(a.length>48000){this.assemblies.delete(f.id);return;}if(a.parts.size!==a.total)return;
  const data=new Uint8Array(a.length);let offset=0;for(let i=0;i<a.total;i++){const part=a.parts.get(i);data.set(part,offset);offset+=part.length;}
  this.assemblies.delete(f.id);const message=await this.decode(data);
  this.seen.set(f.id,now);while(this.seen.size>128)this.seen.delete(this.seen.keys().next().value);
  // Delivery queues are separate: game replies must not block frame acknowledgements.
  this.delivery=(this.delivery||Promise.resolve()).then(()=>this.onMessage(message)).catch(this.onError);
  await this.sendRaw(frame(1,f.id,0,0));
 }
 close(){this.closed=true;this.pending?.reject(Error('Conexão Bluetooth interrompida.'));this.assemblies.clear();}
}
const base64=b=>{let s='';for(const x of bytes(b))s+=String.fromCharCode(x);return btoa(s);};
const unbase64=s=>{if(typeof s!=='string'||s.length>100000)throw Error('Pacote Bluetooth inválido.');return Uint8Array.from(atob(s),c=>c.charCodeAt(0));};
function codec(zip){return {encode:v=>zip.gzipSync(new TextEncoder().encode(JSON.stringify(v))),decode:b=>{let length=0,chunks=[];const unzip=new zip.Gunzip(chunk=>{length+=chunk.length;if(length>65536)throw Error('Mensagem Bluetooth grande demais.');chunks.push(chunk);});unzip.push(b,true);const out=new Uint8Array(length);let p=0;for(const c of chunks){out.set(c,p);p+=c.length;}return JSON.parse(new TextDecoder().decode(out));}};}
root.NightBleWire={Wire,frame,parse,crc,base64,unbase64,codec};
if(typeof module!=='undefined')module.exports=root.NightBleWire;
})(globalThis);

(function(root){
'use strict';
const {Wire,base64,unbase64,codec}=root.NightBleWire;
const {Publisher,Replica}=root.NightRoomTransport;
const text=new TextEncoder();
function saved(key,fallback=null){try{return JSON.parse(localStorage.getItem(key)||'null')||fallback;}catch{return fallback;}}
function persist(key,value){try{localStorage.setItem(key,JSON.stringify(value));}catch{throw Error('O aparelho não conseguiu salvar o progresso. Libere espaço antes de jogar.');}}
const identity=()=>{let id=saved('ble-identity-v1');if(!id){id={id:crypto.randomUUID(),proof:base64(crypto.getRandomValues(new Uint8Array(32)))};persist('ble-identity-v1',id);}return id;};
async function hostKeys(){let key=saved('ble-host-key-v1');if(!key){const pair=await crypto.subtle.generateKey({name:'ECDH',namedCurve:'P-256'},true,['deriveBits']);key={privateKey:await crypto.subtle.exportKey('jwk',pair.privateKey),publicKey:await crypto.subtle.exportKey('jwk',pair.publicKey)};persist('ble-host-key-v1',key);}return {privateKey:await crypto.subtle.importKey('jwk',key.privateKey,{name:'ECDH',namedCurve:'P-256'},false,['deriveBits']),publicKey:key.publicKey};}
async function shared(privateKey,publicKey,room,nonce){const pub=await crypto.subtle.importKey('jwk',publicKey,{name:'ECDH',namedCurve:'P-256'},false,[]),bits=await crypto.subtle.deriveBits({name:'ECDH',public:pub},privateKey,256),material=await crypto.subtle.importKey('raw',bits,'HKDF',false,['deriveKey']);return crypto.subtle.deriveKey({name:'HKDF',hash:'SHA-256',salt:text.encode(room+'|'+nonce),info:text.encode('Noite-de-Jogos-BLE-v1')},material,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);}
class Session{
 constructor(plugin,{onStatus=()=>{},onView=()=>{},onRooms=()=>{},onError=()=>{},Table,engine,names}){Object.assign(this,{plugin,onStatus,onView,onRooms,onError,Table,engine,names});this.links=new Map();this.pending=new Map();this.replica=new Replica();this.serial=0;this.started=crypto.randomUUID();this.listeners=[];this.closed=false;this.reconnectDelay=1000;this.waiting=false;this.lastRender='';this.candidates=new Map();}
 async initialize(){
  if(!crypto.subtle)throw Error('Este sistema não oferece a criptografia necessária para proteger as cartas.');
  this.me=identity();
  for(const [event,fn] of [['room',r=>{this.candidates.set(r.id,r);this.onRooms(r);} ],['connection',e=>this.connection(e)],['packet',e=>this.links.get(e.peerId)?.wire.receive(unbase64(e.data))],['failure',e=>{this.fail(Error(e.message));if(this.role==='host')this.recoverHost();}]])this.listeners.push(await this.plugin.addListener(event,fn));
  const status=await this.plugin.initialize();this.codec=codec(root.fflate);this.onStatus(status.enabled?'Bluetooth pronto.':'Ative o Bluetooth do aparelho.');
  this.heartbeat=setInterval(()=>{for(const link of this.links.values())if(link.authenticated){if(Date.now()-link.receivedAt>22000)this.drop(link,Error('A conexão Bluetooth não respondeu.'));else if(this.role==='guest')this.secure(link,{t:'ping'}).catch(e=>this.drop(link,e));}},5000);return status;
 }
 async host(maxPlayers=4,resume=false){
  await this.plugin.stopScan();this.role='host';this.keys=await hostKeys();const old=resume?saved('ble-host-room-v1'):null;
  this.names=maxPlayers===6?[...this.names.slice(0,4),'Convidado 1','Convidado 2']:this.names.slice(0,4);
  this.table=new this.Table(this.engine,this.names,{saved:old});this.meta={v:1,game:'sequence',roomId:this.table.roomId,host:'Anfitrião',players:1,maxPlayers:this.names.length};
  await this.plugin.startHost({metadata:JSON.stringify(this.meta),name:'NJ|Mesa|1/'+this.names.length});this.saveHost();this.publish();this.onStatus('Sala criada. Aguardando os amigos próximos.');
  this.tick=setInterval(()=>{if(this.table?.needsBot()){const key=this.table.state.turn+':'+this.table.state.move;if(this.botKey!==key){this.botKey=key;this.botAt=Date.now()+5200;}if(Date.now()>=this.botAt){this.table.bot();this.botKey=null;this.publish();}}else this.botKey=null;},500);
 }
 async scan(){if(this.role)throw Error('Saia da sala atual para buscar outra.');await this.plugin.startScan();this.onStatus('Buscando salas Bluetooth próximas…');}
 async join(room){await this.plugin.stopScan();this.role='guest';this.target=room;persist('ble-last-room-v1',room);this.onStatus('Conectando à sala…');await this.plugin.connect({peerId:room.id});}
 async connection(event){
  if(this.closed)return;
  try{
   if(!event.connected){const link=this.links.get(event.peerId);link?.wire.close();this.links.delete(event.peerId);if(this.role==='host'&&link?.identity){this.table.disconnect(link.identity);this.publish();}else if(this.role==='guest'){this.waiting=true;this.onStatus('Conexão perdida. Reconectando à mesma sala…');this.scheduleReconnect();}return;}
   if(this.role==='guest'&&event.metadata){const meta=JSON.parse(event.metadata);if(meta.v!==1||meta.game!=='sequence'||!meta.roomId)throw Error('Sala incompatível. Atualize os aplicativos.');if(this.target?.roomId&&meta.roomId!==this.target.roomId){await this.plugin.disconnect({peerId:event.peerId});this.waiting=true;this.reconnectDelay=Math.min(10000,this.reconnectDelay*1.5);this.scheduleReconnect();return;}this.target={...this.target,id:event.peerId,roomId:meta.roomId};persist('ble-last-room-v1',this.target);this.roomId=meta.roomId;}
   const previous=this.links.get(event.peerId);previous?.wire.close();
   const link={peerId:event.peerId,sendCount:0,receiveCount:0,publisher:new Publisher(),outbox:Promise.resolve(),receivedAt:Date.now()};
   link.wire=new Wire({send:data=>this.plugin.send({peerId:event.peerId,data:base64(data)}),mtu:Math.max(20,event.mtu||20),...this.codec,onMessage:m=>this.message(link,m),onError:e=>this.drop(link,e)});this.links.set(event.peerId,link);
   link.handshakeTimer=setTimeout(()=>{if(!link.identity&&!link.authenticated)this.drop(link,Error('Tempo de conexão Bluetooth esgotado.'));},15000);
   if(this.role==='guest'){link.ephemeral=await crypto.subtle.generateKey({name:'ECDH',namedCurve:'P-256'},true,['deriveBits']);link.nonce=base64(crypto.getRandomValues(new Uint8Array(24)));await link.wire.send({t:'key',v:1,roomId:this.roomId,nonce:link.nonce,pub:await crypto.subtle.exportKey('jwk',link.ephemeral.publicKey)});}
  }catch(e){this.fail(e);await this.plugin.disconnect({peerId:event.peerId}).catch(()=>{});}
 }
 async message(link,message){
  try{
   if(message.t==='key'){
    if(link.key)throw Error('Handshake Bluetooth duplicado.');
    if(this.role==='host'){
     if(message.v!==1||message.roomId!==this.table.roomId||typeof message.nonce!=='string'||message.nonce.length>80)throw Error('Sala Bluetooth incompatível.');
     link.nonce=message.nonce;link.key=await shared(this.keys.privateKey,message.pub,this.table.roomId,link.nonce);
     await link.wire.send({t:'key',v:1,pub:this.keys.publicKey,roomId:this.table.roomId});
    }else{
     if(message.v!==1||message.roomId!==this.roomId)throw Error('Resposta de outra sala.');
     const pin=saved('ble-host-pin-'+this.roomId),current=JSON.stringify([message.pub.x,message.pub.y]);if(pin&&pin!==current)throw Error('A identidade do anfitrião mudou. Saia e confirme a sala antes de entrar novamente.');persist('ble-host-pin-'+this.roomId,current);
     link.key=await shared(link.ephemeral.privateKey,message.pub,this.roomId,link.nonce);await this.secure(link,{t:'hello',id:this.me.id,proof:this.me.proof});
    }return;
   }
   if(!link.key||message.t!=='secure'||!Number.isSafeInteger(message.n)||message.n<=link.receiveCount)throw Error('Mensagem Bluetooth fora de ordem.');
   const room=this.role==='host'?this.table.roomId:this.roomId,dir=this.role==='host'?'c2h':'h2c';
   const raw=await crypto.subtle.decrypt({name:'AES-GCM',iv:unbase64(message.iv),additionalData:text.encode(room+'|'+link.nonce+'|'+dir+'|'+message.n)},link.key,unbase64(message.data));if(raw.byteLength>65536)throw Error('Mensagem grande demais.');const body=await this.codec.decode(new Uint8Array(raw));link.receiveCount=message.n;link.receivedAt=Date.now();
   if(this.role==='host'){
    if(body.t==='hello'){
     if(link.identity)throw Error('Identificação duplicada.');this.table.connect(body.id,body.proof);for(const other of this.links.values())if(other!==link&&other.identity===body.id){other.identity=null;this.drop(other,Error('O aparelho reconectou.'));}
     link.identity=body.id;link.authenticated=true;clearTimeout(link.handshakeTimer);await this.secure(link,{t:'accepted'});this.publish(true);return;
    }
    if(!link.identity)throw Error('Identifique o aparelho primeiro.');
    if(body.t==='sync'){await this.secure(link,link.publisher.packet(this.table.view(link.identity),true));return;}
    if(body.t==='ping'){await this.secure(link,{t:'pong'});return;}
    if(body.t==='leave'){if(!this.table.state){this.table.remove(link.identity);this.table.proofs.delete(link.identity);}else this.table.disconnect(link.identity);link.identity=null;this.publish();await this.plugin.disconnect({peerId:link.peerId});return;}
    if(body.t!=='command'||JSON.stringify(body).length>4096)throw Error('Comando Bluetooth inválido.');
    const result=this.table.command(link.identity,body);this.saveHost();await this.secure(link,{t:'ack',...result});this.publish(!!result.error||!!result.duplicate);return;
   }
   if(body.t==='accepted'){link.authenticated=true;clearTimeout(link.handshakeTimer);this.waiting=false;this.reconnectDelay=1000;clearTimeout(this.reconnectTimer);this.reconnectTimer=null;if(this.reconnectScanning){this.reconnectScanning=false;await this.plugin.stopScan();}this.onStatus('Conectado à mesa Bluetooth.');return;}
   if(body.t==='snapshot'||body.t==='delta'){try{this.onView(this.replica.apply(body));}catch{await this.secure(link,{t:'sync'});}return;}
   if(body.t==='ack'){const request=this.pending.get(body.id);if(request){clearTimeout(request.timer);this.pending.delete(body.id);body.ok?request.resolve(true):request.reject(Error(body.error));}return;}
   if(body.t==='closed'){this.waiting=true;this.onStatus('O anfitrião encerrou a sala. O progresso ficou salvo no aparelho dele.');return;}
  }catch(e){this.drop(link,e);}
 }
 secure(link,body){const task=async()=>{if(this.closed||!link.key)throw Error('Bluetooth desconectado.');const n=++link.sendCount,iv=crypto.getRandomValues(new Uint8Array(12)),room=this.role==='host'?this.table.roomId:this.roomId,dir=this.role==='host'?'h2c':'c2h';const data=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:text.encode(room+'|'+link.nonce+'|'+dir+'|'+n)},link.key,await this.codec.encode(body));await link.wire.send({t:'secure',n,iv:base64(iv),data:base64(data)});};const result=link.outbox.then(task);link.outbox=result.catch(()=>{});return result;}
 async request(action,params={},revision){
  const command={t:'command',id:this.me.id+':'+this.started+':'+(++this.serial),action,params,revision};
  if(this.role==='host'){const result=this.table.command('host',command);this.publish(!!result.error);if(result.error)throw Error(result.error);return true;}
  const link=[...this.links.values()].find(l=>l.authenticated);if(!link||this.waiting)throw Error('Aguarde a reconexão ao anfitrião.');
  return new Promise((resolve,reject)=>{const timer=setTimeout(()=>{this.pending.delete(command.id);this.secure(link,{t:'sync'}).catch(()=>{});reject(Error('Aguardando confirmação da mesa. Confira a conexão.'));},25000);this.pending.set(command.id,{resolve,reject,timer});this.secure(link,command).catch(e=>{clearTimeout(timer);this.pending.delete(command.id);reject(e);});});
 }
 publish(force=false){if(!this.table||this.closed)return;this.saveHost();this.onView(this.table.view('host'));
  for(const link of this.links.values())if(link.identity){link.latestForce=link.latestForce||force;if(link.publishing){link.dirty=true;continue;}
   const send=async()=>{link.publishing=true;try{do{link.dirty=false;const full=link.latestForce;link.latestForce=false;await this.secure(link,link.publisher.packet(this.table.view(link.identity),full));}while(link.dirty&&!this.closed);}catch(e){this.drop(link,e);}finally{link.publishing=false;}};send();}
  const chosen=this.table.members.get('host').seat;this.meta.host=chosen===null?'Anfitrião':this.names[chosen];this.meta.players=[...this.table.members.values()].filter(m=>m.online).length;
  const signature=JSON.stringify(this.meta);if(signature!==this.metaSignature){this.metaSignature=signature;this.plugin.updateHost({metadata:signature,name:'NJ|'+this.meta.host.slice(0,8)+'|'+this.meta.players+'/'+this.names.length}).catch(e=>this.fail(e));}
 }
 saveHost(){if(this.table)persist('ble-host-room-v1',{...this.table.save(),names:this.names});}
 recoverHost(){if(this.closed||this.hostRecovering||!this.table)return;this.hostRecovering=true;for(const link of this.links.values()){clearTimeout(link.handshakeTimer);link.wire.close();if(link.identity)this.table.disconnect(link.identity);}this.links.clear();this.saveHost();this.onStatus('Bluetooth do anfitrião interrompido. Tentando reabrir a mesma sala…');
  const attempt=async()=>{if(this.closed)return;try{await this.plugin.startHost({metadata:JSON.stringify(this.meta),name:'NJ|Mesa|1/'+this.names.length});this.hostRecovering=false;this.onStatus('Sala Bluetooth reaberta. Aguardando a reconexão dos amigos.');this.publish(true);}catch{this.hostRecoveryTimer=setTimeout(attempt,2500);}};this.hostRecoveryTimer=setTimeout(attempt,600);
 }
 scheduleReconnect(){if(this.closed||this.reconnectTimer)return;this.reconnectTimer=setTimeout(async()=>{this.reconnectTimer=null;try{if(!this.reconnectScanning){await this.plugin.startScan();this.reconnectScanning=true;}const alternate=this.reconnectDelay>2000?[...this.candidates.values()].find(r=>r.id!==this.target.id&&Date.now()-(r.tried||0)>15000):null;if(alternate)alternate.tried=Date.now();await this.plugin.connect({peerId:alternate?.id||this.target.id});}catch{this.reconnectDelay=Math.min(10000,this.reconnectDelay*1.5);this.scheduleReconnect();}},this.reconnectDelay);}
 drop(link,error){if(this.closed||link.dropping||this.links.get(link.peerId)!==link)return;link.dropping=true;clearTimeout(link.handshakeTimer);link.wire.close();this.plugin.disconnect({peerId:link.peerId}).catch(()=>{});this.fail(error);}
 fail(error){this.onError(error);}
 async close(){if(this.closed)return;clearInterval(this.tick);clearInterval(this.heartbeat);clearTimeout(this.reconnectTimer);clearTimeout(this.hostRecoveryTimer);this.saveHost();if(this.role==='guest'){const link=[...this.links.values()].find(l=>l.authenticated);if(link)await Promise.race([this.secure(link,{t:'leave'}),new Promise(r=>setTimeout(r,1000))]).catch(()=>{});}this.closed=true;for(const link of this.links.values()){clearTimeout(link.handshakeTimer);link.wire.close();}for(const request of this.pending.values()){clearTimeout(request.timer);request.reject(Error('Você saiu da sala.'));}this.pending.clear();await this.plugin.stop();for(const l of this.listeners)await l.remove();}
}
root.NightBleSession={Session,saved,persist,shared,hostKeys,identity};
if(typeof module!=='undefined')module.exports=root.NightBleSession;
})(globalThis);

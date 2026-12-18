/* Shared room protocol. Rules and private projections stay in the existing NearbyTable. */
(function(root){
'use strict';
function diff(old,next){const out={};for(const key of Object.keys(next)){const a=old?.[key],b=next[key];if(JSON.stringify(a)===JSON.stringify(b))continue;if(Array.isArray(a)&&Array.isArray(b)&&a.length===b.length){const changes=[];b.forEach((v,i)=>{if(JSON.stringify(a[i])!==JSON.stringify(v))changes.push([i,v]);});if(JSON.stringify(changes).length<JSON.stringify(b).length)out[key]={a:changes};else out[key]={v:b};}else out[key]={v:b};}return out;}
function patch(old,changes){const out=structuredClone(old);for(const [key,value] of Object.entries(changes)){if('a'in value){if(!Array.isArray(out[key]))throw Error('Estado divergente.');for(const [i,v] of value.a){if(!Number.isInteger(i)||i<0||i>=out[key].length)throw Error('Índice inválido.');out[key][i]=v;}}else out[key]=value.v;}return out;}
function checksum(value){const s=JSON.stringify(value);let h=2166136261;for(let i=0;i<s.length;i++)h=Math.imul(h^s.charCodeAt(i),16777619);return(h>>>0).toString(16);}
class Publisher{
 constructor(){this.last=null;}
 packet(view,force=false){const next=structuredClone(view);if(!this.last||force){this.last=next;return {t:'snapshot',view:next,hash:checksum(next)};}
  const packet={t:'delta',base:this.last.room.revision,revision:next.room.revision,changes:diff(this.last,next),stateChanges:this.last.state&&next.state?diff(this.last.state,next.state):null,hash:checksum(next)};
  if(packet.stateChanges)delete packet.changes.state;
  this.last=next;return packet;
 }
}
class Replica{
 constructor(){this.view=null;}
 apply(message){let next;if(message.t==='snapshot')next=message.view;else{if(!this.view||message.base!==this.view.room.revision)throw Error('Revisão Bluetooth divergente.');next=patch(this.view,message.changes);if(message.stateChanges)next.state=patch(this.view.state,message.stateChanges);}if(checksum(next)!==message.hash)throw Error('A mesa precisa sincronizar novamente.');this.view=next;return structuredClone(next);}
}
function tableClass(Base){return class BluetoothTable extends Base{
 constructor(E,names,{saved,now=()=>Date.now()}={}){super(E,'sequence',names);this.now=now;this.roomId=saved?.roomId||crypto.randomUUID();this.receipts=new Map(saved?.receipts||[]);this.proofs=new Map(saved?.proofs||[]);this.members.get('host').online=true;
  if(saved?.state){this.state=saved.state;this.revision=saved.revision||0;this.members=new Map(saved.members);for(const [id,m] of this.members){m.online=id==='host';if(id!=='host')m.disconnectedAt=now();}}
 }
 connect(id,proof){if(!/^[a-f0-9-]{16,80}$/i.test(id)||typeof proof!=='string'||proof.length<32||proof.length>100)throw Error('Identidade Bluetooth inválida.');if(this.proofs.has(id)&&this.proofs.get(id)!==proof)throw Error('Este lugar pertence a outro aparelho.');if(!this.members.has(id)){if(this.members.size>=this.names.length)throw Error('A sala está cheia.');this.members.set(id,{seat:null});this.proofs.set(id,proof);}const m=this.members.get(id);m.online=true;delete m.disconnectedAt;this.revision++;}
 disconnect(id){const m=this.members.get(id);if(m&&id!=='host'){m.online=false;m.disconnectedAt=this.now();this.revision++;}}
 command(id,request){if(!request||typeof request.id!=='string'||request.id.length>140)throw Error('Comando inválido.');let list=this.receipts.get(id)||[];const receipt=list.find(x=>x.id===request.id);if(receipt)return {...receipt,duplicate:true};if(!this.members.get(id)?.online)throw Error('Reconecte-se à mesa.');
  if(!['pick','chat','start','rematch','play','draw','exchange','pass'].includes(request.action))throw Error('Comando indisponível nesta mesa.');
  let error=null;try{super.dispatch(id,request.action,request.params||{},request.revision);}catch(e){error=e.message;}
  const result={id:request.id,ok:!error,error};list.push(result);this.receipts.set(id,list.slice(-128));return result;
 }
 needsBot(){const s=this.state;if(!s||s.winner!==null)return false;const m=[...this.members.values()].find(m=>this.names[m.seat]===s.players[s.turn].name);return !m||(!m.online&&this.now()-m.disconnectedAt>=20000);}
 view(id){const v=super.view(id);v.room.id=this.roomId;v.room.maxPlayers=this.names.length;v.room.host=this.names[this.members.get('host')?.seat]||'Anfitrião';v.members=[...this.members].map(([key,m])=>({seat:m.seat,you:key===id,online:!!m.online}));if(v.state)for(const p of v.state.players){const m=[...this.members.values()].find(m=>this.names[m.seat]===p.name);p.human=!!m;p.online=!!m?.online;}return v;}
 save(){return {v:1,roomId:this.roomId,state:this.state,revision:this.revision,members:[...this.members],proofs:[...this.proofs],receipts:[...this.receipts]};}
 };}
// Same intention/snapshot contract for cloud and BLE; no rules in either adapter.
root.NightRoomTransport={supabase:request=>({request,kind:'supabase'}),bluetooth:request=>({request,kind:'bluetooth'}),Publisher,Replica,diff,patch,checksum,tableClass};
if(typeof module!=='undefined')module.exports=root.NightRoomTransport;
})(globalThis);

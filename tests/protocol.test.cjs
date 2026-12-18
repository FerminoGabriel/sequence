const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const W=require('../bluetooth/wire.js'),R=require('../bluetooth/room.js'),zip=require('../vendor/fflate.js');
const html=fs.readFileSync(__dirname+'/../index.html','utf8');
function engines(){const ctx={structuredClone,crypto:globalThis.crypto};vm.createContext(ctx);vm.runInContext(html.slice(html.indexOf('/* Sequence: rules'),html.indexOf('/* Regras de Phase 10')),ctx);vm.runInContext(html.slice(html.indexOf('class NearbyTable {'),html.indexOf('/* Pareamento manual WebRTC')),ctx);return {E:ctx.Sequence,Base:vm.runInContext('NearbyTable',ctx)};}
const {E,Base}=engines();const names=['Iverson','Ana Paula','Gabriela','Gabriel','Convidado 1','Convidado 2'];
function room(count=6){const Table=R.tableClass(Base),t=new Table(E,names.slice(0,count));t.command('host',{id:'pick',action:'pick',params:{seat:0}});for(let i=1;i<count;i++){const id='00000000-0000-4000-8000-'+String(i).padStart(12,'0');t.connect(id,'x'.repeat(40));t.command(id,{id:'pick'+i,action:'pick',params:{seat:i}});}t.command('host',{id:'start',action:'start',params:{partner:'Ana Paula',difficulty:'easy'}});return t;}
test('compiled browser scripts parse and Bluetooth routes before Supabase',()=>{
 for(const s of html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g))new vm.Script(s[1]);
 const start=html.lastIndexOf("if(params.get('bluetooth')==='1')");assert(start>0);assert(start<html.lastIndexOf('window.supabase.createClient'));assert(html.includes('O multiplayer Bluetooth exige a versão nativa'));assert(html.includes('function startNearby()'));
});
test('four-player defaults preserved; six players use five cards and alternating trios',()=>{
 for(const name of names.slice(0,4)){const s=E.create({name});assert.equal(s.players.length,4);assert.equal(s.hands[0].length,6);assert.equal(s.config.partner,{Iverson:'Ana Paula','Ana Paula':'Iverson',Gabriel:'Gabriela',Gabriela:'Gabriel'}[name]);}
 const t=room();assert.equal(t.state.players.length,6);assert(t.state.hands.every(h=>h.length===5));assert.deepEqual(Array.from(t.state.players,p=>p.team),[0,1,0,1,0,1]);
});
test('each of six views hides all other hands and the stock',()=>{
 const t=room();for(const id of t.members.keys()){const s=t.view(id).state;assert.equal(s.players.length,6);assert.equal(s.deck.length,0);assert.equal(s.hands[0].length,5);assert(s.hands.slice(1).every(h=>!h.length));assert.equal(s.handCounts.length,6);assert.equal(s.deckCount,74);}
});
test('duplicate commands, stale revisions and another player cannot play twice',()=>{
 const t=room(4),id=[...t.members].find(([,m])=>t.names[m.seat]===t.state.players[t.state.turn].name)[0],move=E.choose(t.state,'easy',()=>.1),request={id:'play-once',action:'play',revision:t.revision,params:{ci:move.ci,i:move.i}};
 assert(t.command(id,request).ok);const after=JSON.stringify(t.state);assert(t.command(id,request).duplicate);assert.equal(JSON.stringify(t.state),after);assert(!t.command(id,{...request,id:'stale'}).ok);assert.equal(JSON.stringify(t.state),after);
});
test('reconnect restores identity, protects reserved seat, and delays bot takeover',()=>{
 let now=1000;const t=room(6);t.now=()=>now;const id=[...t.members.keys()][1],seat=t.members.get(id).seat;t.state.turn=t.state.players.findIndex(p=>p.name===t.names[seat]);t.disconnect(id);assert(!t.needsBot());now+=20001;assert(t.needsBot());assert.throws(()=>t.connect(id,'wrong'.repeat(8)));t.connect(id,'x'.repeat(40));assert.equal(t.members.get(id).seat,seat);assert(!t.needsBot());
 const Saved=R.tableClass(Base),restored=new Saved(E,names,{saved:t.save(),now:()=>now});assert.equal(JSON.stringify(restored.state),JSON.stringify(t.state));restored.connect(id,'x'.repeat(40));assert.equal(restored.members.get(id).seat,seat);
});
test('private delta replica detects missed events, corrupt data, and resynchronizes',()=>{
 const t=room(6),p=new R.Publisher(),r=new R.Replica(),first=p.packet(t.view('host'));r.apply(first);t.state.board[17]=1;t.revision++;const delta=p.packet(t.view('host'));assert(delta.stateChanges.board.a.length===1);assert.equal(JSON.stringify(r.apply(delta)),JSON.stringify(t.view('host')));assert.throws(()=>r.apply({...delta,base:0}));t.revision++;const bad=p.packet(t.view('host'));bad.hash='bad';assert.throws(()=>r.apply(bad));assert.equal(JSON.stringify(r.apply(p.packet(t.view('host'),true))),JSON.stringify(t.view('host')));
});
test('BLE fragments reassemble out of order; CRC failure is rejected',async()=>{
 const encoded=W.codec(zip).encode({board:Array(100).fill(1),message:'Festa em família'});let delivered;const receiver=new W.Wire({send:async()=>{},onMessage:m=>delivered=m,...W.codec(zip)});const size=12,total=Math.ceil(encoded.length/size);const fragments=Array.from({length:total},(_,i)=>W.frame(0,33,i,total,encoded.slice(i*size,(i+1)*size)));const broken=fragments[0].slice();broken[8]^=1;assert.equal(W.parse(broken),null);for(const f of fragments.reverse())receiver.receive(f);await receiver.inbox;await receiver.delivery;assert.equal(delivered.message,'Festa em família');receiver.close();
});
test('ACK loss retransmits once without delivering duplicate game commands',async()=>{
 let deliveries=0,drop=true;let a,b;const code=W.codec(zip);a=new W.Wire({mtu:20,timeout:25,retries:2,...code,onMessage:()=>{},send:async f=>b.receive(f)});b=new W.Wire({...code,onMessage:()=>deliveries++,send:async f=>{if(W.parse(f).kind===1&&drop){drop=false;return}a.receive(f)}});await a.send({id:'move',text:'Olá família'});await b.inbox;await b.delivery;assert.equal(deliveries,1);a.close();b.close();
});
test('protocol handles six independent device links with minimum BLE payload',async()=>{
 const codec=W.codec(zip),pairs=[];let total=0;for(let i=0;i<5;i++){let a,b;a=new W.Wire({mtu:20,timeout:100,...codec,onMessage:()=>{},send:async f=>b.receive(f)});b=new W.Wire({mtu:20,timeout:100,...codec,onMessage:m=>{assert.equal(m.player,i);total++},send:async f=>a.receive(f)});pairs.push([a,b]);}await Promise.all(pairs.map(([a],i)=>a.send({player:i,view:room().view('host')})));await Promise.all(pairs.map(([,b])=>b.delivery));assert.equal(total,5);pairs.flat().forEach(p=>p.close());
});
test('bots finish complete four- and six-player matches with existing rules',()=>{
 for(const count of [4,6]){const s=E.create({name:'Gabriel',count,difficulty:'easy'});for(let i=0;i<1000&&s.winner===null;i++){if(s.phase==='draw')E.finish(s);const dead=s.hands[s.turn].findIndex(c=>E.dead(s,c));if(dead>=0&&!s.exchanged)E.exchange(s,dead);const move=E.choose(s,'easy');if(move){E.play(s,move.ci,move.i);if(s.winner===null)E.finish(s);}else E.pass(s);}assert.notEqual(s.winner,null);}
});

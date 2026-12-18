import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import crypto from 'node:crypto';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
let html=read('source/site.html');
function once(from,to){if(html.split(from).length!==2)throw Error('Source anchor changed: '+from.slice(0,90));html=html.replace(from,to);}
// Preserve the established four-player rules. Native BLE may additionally use two trios.
once("const bots=['Iverson','Ana Paula','Gabriela','Gabriel'];","const bots=config.count===6?['Iverson','Ana Paula','Gabriela','Gabriel','Convidado 1','Convidado 2']:['Iverson','Ana Paula','Gabriela','Gabriel'];");
once('config={...config,count:4,name,partner};',"config={...config,count:config.count===6?6:4,name,partner};");
once("const players=[{name,team:0},{name:rivals[0],team:1},{name:partner,team:0},{name:rivals[1],team:1}];",`let players=[{name,team:0},{name:rivals[0],team:1},{name:partner,team:0},{name:rivals[1],team:1}];
 if(config.count===6){const blue=['Gabriel','Gabriela','Convidado 1'],green=['Iverson','Ana Paula','Convidado 2'],own=blue.includes(name)?blue:green,other=blue.includes(name)?green:blue,allies=own.filter(n=>n!==name);players=[name,other[0],allies[0],other[1],allies[1],other[2]].map((n,i)=>({name:n,team:i%2}));}`);
once('i<(config.count===4?6:7)','i<(config.count===6?5:config.count===4?6:7)');
// NearbyTable is the single rules/authority implementation for local transports.
once("if(this.members.size>=4)throw Error('A mesa já tem quatro pessoas.');","if(this.members.size>=this.names.length)throw Error('A mesa está cheia.');");
once('p.seat<0||p.seat>3','p.seat<0||p.seat>=this.names.length');
once('this.state=E.create({count:4,','this.state=E.create({count:this.names.length,');
once('p.target<4?(s.turn+p.target)%4:-1','p.target<s.players.length?(s.turn+p.target)%s.players.length:-1');
once('order=[0,1,2,3].map(n=>(viewer+n)%4)','order=s.players.map((_,n)=>(viewer+n)%s.players.length)');
const lib=['bluetooth/wire.js','bluetooth/room.js','bluetooth/session.js'].map(read).join('\n');
once('class NearbyTable {',lib+'\nclass NearbyTable {');
const sequence=html.indexOf('const E=Sequence,$=');if(sequence<0)throw Error('Sequence UI missing');const point=html.indexOf('function startNearby(){',sequence);html=html.slice(0,point)+read('bluetooth/ui.js')+'\n'+html.slice(point);
// Supabase and BLE expose the same intention contract; cloud validation remains on its server.
html=html.replaceAll(" const voice=createRoomVoice({request,getInfo:()=>info,audio,toast});"," const voice=createRoomVoice({request,getInfo:()=>info,audio,toast});\n const roomTransport=NightRoomTransport.supabase((type,params)=>request(type,params));");
html=html.replaceAll("apply(await request('join'));","apply(await roomTransport.request('join'));");
html=html.replaceAll('const next=await request(type,','const next=await roomTransport.request(type,');
html=html.replaceAll('const data=await request(type,','const data=await roomTransport.request(type,');
// Never create a cloud client while entering Bluetooth.
const anchor=" if(params.get('nearby')==='1'){startNearby();return;}";
const phaseAt=html.indexOf(anchor);if(phaseAt<0)throw Error('Phase routing missing');html=html.slice(0,phaseAt)+" if(params.get('bluetooth')==='1'){location.replace(location.pathname+'?game=sequence&bluetooth=1');return;}\n"+html.slice(phaseAt);
const at=html.lastIndexOf(anchor);if(at<0)throw Error('Online routing anchor missing');html=html.slice(0,at)+" if(params.get('bluetooth')==='1'){startBluetooth();return;}\n"+html.slice(at);
once("const choices=[['On-line',''],['Offline · bots','&solo=1'],['Amigos próximos','&nearby=1']];","const choices=[['On-line',''],['Offline · bots','&solo=1'],['Amigos próximos','&nearby=1'],['Bluetooth','&bluetooth=1']];");
once("for(const a of document.querySelectorAll('.game-choice')){const game=a.classList.contains('phase-choice')?'phase10':'sequence';a.href='?game='+game+suffix;}","for(const a of document.querySelectorAll('.game-choice')){const game=a.classList.contains('phase-choice')?'phase10':'sequence';a.href='?game='+game+(game==='phase10'&&suffix==='&bluetooth=1'?'&solo=1':suffix);}");
once("hint.textContent=suffix==='&nearby=1'?","hint.textContent=suffix==='&bluetooth=1'?'Sequence · Bluetooth exige aplicativo Android/iPhone':suffix==='&nearby=1'?");
once("chooseMode(navigator.onLine?'':'&solo=1');","chooseMode(window.Capacitor?.isNativePlatform?.()?'&bluetooth=1':navigator.onLine?'':'&solo=1');");
once("const paintCache=()=>{if(document.documentElement.dataset.appCache==='ready')", "const paintCache=()=>{if(window.Capacitor?.isNativePlatform?.()){cache.textContent='✓ Jogos instalados neste aparelho · Bluetooth nativo';return;}if(document.documentElement.dataset.appCache==='ready')");
// Native packages contain their own web resources, independent of GitHub and PWA caches.
once(" if (!('serviceWorker' in navigator)"," if(window.Capacitor?.isNativePlatform?.())return;\n if (!('serviceWorker' in navigator)");
once("state.players.length===2?'seat-top':k===0?'seat-left':k===1?'seat-top':'seat-right'","state.players.length===6?['seat-left','seat-top-left','seat-top','seat-top-right','seat-right'][k]:state.players.length===2?'seat-top':k===0?'seat-left':k===1?'seat-top':'seat-right'");
once("(state.config.count===4?'DUPLAS · ':'DUELO · ')","(state.config.count===6?'TRIOS · ':state.config.count===4?'DUPLAS · ':'DUELO · ')");
once("state.config.count===4?'Sua dupla':'Você'","state.config.count===6?'Seu trio':state.config.count===4?'Sua dupla':'Você'");
once("state.config.count===4?'Dupla rival':escapeHTML(state.players[1].name)","state.config.count===6?'Trio rival':state.config.count===4?'Dupla rival':escapeHTML(state.players[1].name)");
once('<h3>Quatro personagens, duas duplas</h3>',"${new URLSearchParams(location.search).get('bluetooth')==='1'?'<h3>Mesa Bluetooth</h3><p>Quatro pessoas jogam em duas duplas, com seis cartas por pessoa. Seis pessoas jogam em dois trios alternados, com cinco cartas por pessoa. São necessárias duas sequências. O anfitrião valida as jogadas e salva a partida; após vinte segundos de desconexão, um bot pode assumir temporariamente. Mantenham o aplicativo aberto.</p>':''}<h3>Quatro personagens, duas duplas</h3>");
once('</style>',read('bluetooth/style.css')+'\n</style>');
html=html.trimEnd()+'\n';fs.writeFileSync(path.join(root,'index.html'),html);
const sw=read('source/sw.js').replace(/const CACHE = '[^']+';/,"const CACHE = 'noite-public-ble-"+crypto.createHash('sha256').update(html).digest('hex').slice(0,12)+"';");fs.writeFileSync(path.join(root,'sw.js'),sw);
console.log('Web bundle and offline cache prepared.');

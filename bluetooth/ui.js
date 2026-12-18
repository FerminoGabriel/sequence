function startBluetooth(){
 const setup=$('setup'),startButton=setup.querySelector('button[type=submit]');
 const native=!!window.Capacitor?.isNativePlatform?.();
 setup.querySelector('h2').textContent='Mesa Bluetooth';toggle('continue',false);
 if(!native||!window.SequenceBleNative){
  startButton.disabled=true;const note=document.createElement('p');note.className='lineup';note.textContent='O multiplayer Bluetooth exige a versão nativa do Noite de Jogos para Android ou iPhone. No navegador, use os modos on-line, bots ou amigos próximos pelo Wi-Fi.';setup.prepend(note);
  showModal('<h2>Bluetooth no aplicativo</h2><p>As salas Bluetooth funcionam no aplicativo nativo para Android e iPhone. Este navegador não oferece o servidor e a descoberta necessários.</p><p>Use os outros modos enquanto estiver na versão web.</p><button class="primary" id="ble-web-back">Escolher outro modo</button>');$('ble-web-back').onclick=()=>location.assign(location.pathname);return;
 }
 let session=null,initializing=null,info=null,confirmed=null,optimistic=null,busy=false,ended=false,lastMessage=0,gameSignature='',wake=null;
 const roomList=new Map();const namesFor=count=>count===6?[...Family.names,'Convidado 1','Convidado 2']:Family.names;
 const status=document.createElement('p');status.className='lineup';status.setAttribute('role','status');setup.prepend(status);status.textContent='Crie uma sala ou entre em uma mesa próxima. Basta ativar o Bluetooth e permitir o acesso.';
 const controls=document.createElement('div');controls.className='ble-controls';controls.innerHTML='<label class="field">Mesa<select id="ble-size"><option value="4">4 jogadores · duas duplas</option><option value="6">6 jogadores · dois trios</option></select></label><div class="online-actions"><button type="button" class="secondary" id="ble-create">Criar sala</button><button type="button" class="secondary" id="ble-search">Buscar salas próximas</button></div><div id="ble-rooms" class="ble-rooms" role="list" aria-live="polite"></div><button type="button" class="quiet hidden" id="ble-leave">Sair da sala</button>';setup.append(controls);
 const nav=document.createElement('button');nav.className='quiet';nav.textContent='Bluetooth';document.querySelector('.topbar nav').prepend(nav);
 const panel=document.createElement('section');panel.id='room-chat';panel.innerHTML='<div id="chat-messages" role="log" aria-live="polite"></div><form id="chat-form"><span id="chat-title">Bluetooth</span><input id="chat-input" maxlength="300" autocomplete="off" aria-label="Mensagem para a sala Bluetooth" placeholder="Fale com a mesa…" disabled><button type="submit" class="primary" disabled>Enviar ↗</button></form><p id="chat-status" role="status"></p>';document.body.append(panel);
 const empty=new Option('Escolha seu personagem…','');empty.disabled=true;$('character').prepend(empty);$('character').value='';$('character').disabled=true;startButton.disabled=true;
 function paintRooms(){const box=$('ble-rooms');box.replaceChildren();const rooms=[...roomList.values()].filter(r=>Date.now()-r.seen<16000);if(!rooms.length){const p=document.createElement('p');p.className='lineup';p.textContent='Nenhuma sala encontrada ainda. Peça para um amigo tocar em Criar sala.';box.append(p);}for(const room of rooms){const row=document.createElement('div');row.className='ble-room';row.setAttribute('role','listitem');const label=document.createElement('span');label.textContent=room.name+' · '+room.players+'/'+room.maxPlayers+' jogadores';const enter=document.createElement('button');enter.type='button';enter.className='secondary';enter.textContent='Entrar';enter.onclick=async()=>{enter.disabled=true;try{await session.join(room);}catch(e){toast(e.message);enter.disabled=false;}};row.append(label,enter);box.append(row);}}
 const prune=setInterval(()=>{if(session&&!session.role)paintRooms();},4000);
 async function initialize(){if(session)return session;if(initializing)return initializing;initializing=(async()=>{
  if(!window.fflate)await new Promise((resolve,reject)=>{const script=document.createElement('script');script.src='vendor/fflate.js';script.onload=resolve;script.onerror=()=>reject(Error('Os arquivos Bluetooth não foram incluídos no aplicativo.'));document.head.append(script);});
  const Table=NightRoomTransport.tableClass(NearbyTable),random=()=>crypto.getRandomValues(new Uint32Array(1))[0]/4294967296;
  const engine={...E,create:c=>E.create(c,random),choose:(s,l)=>E.choose(s,l,random),exchange:(s,i)=>E.exchange(s,i,random),finish:s=>E.finish(s,random)};
  const created=new NightBleSession.Session(window.SequenceBleNative,{Table,engine,names:Family.names,onView:apply,onStatus:text=>{status.textContent=text;if(state)render();},onRooms:r=>{roomList.set(r.id,{...r,seen:Date.now()});paintRooms();},onError:e=>{status.textContent=e.message;toast(e.message);}});
  try{const capabilities=await created.initialize();session=created;$('ble-create').disabled=!capabilities.canHost;return created;}catch(e){await created.close().catch(()=>{});throw e;}
 })();try{return await initializing;}finally{initializing=null;}}
 function apply(next){
  if(info?.room.id===next.room.id&&next.room.revision<info.room.revision)return;
  info=next;confirmed=structuredClone(next.state);if(optimistic&&next.room.revision>optimistic.revision){optimistic=null;busy=false;}
  const names=namesFor(next.room.maxPlayers),chosen=Number.isInteger(next.seat);document.body.classList.toggle('ble-six',names.length===6);
  if($('character').options.length!==names.length+1){$('character').replaceChildren(empty,...names.map(n=>new Option(n,n)));}
  $('character').value=chosen?names[next.seat]:'';$('character').disabled=next.room.status!=='waiting'&&chosen;
  for(const option of $('character').options){const seat=names.indexOf(option.value);option.disabled=seat<0||next.members.some(m=>m.seat===seat&&!m.you);}
  $('companion').closest('label').classList.toggle('hidden',names.length===6);$('companion').disabled=!next.host;
  setup.querySelectorAll('input[name=difficulty]').forEach(el=>el.disabled=!next.host);
  $('ble-size').disabled=true;$('ble-create').classList.add('hidden');$('ble-search').classList.add('hidden');$('ble-rooms').classList.add('hidden');$('ble-leave').classList.remove('hidden');
  startButton.disabled=!next.host||next.room.status!=='waiting'||next.members.some(m=>m.seat===null);
  startButton.textContent=!chosen?'Escolha seu personagem':next.host?'Iniciar partida':'Aguardando o anfitrião';
  setup.querySelector('h2').textContent='Sala de '+(next.members.find(m=>m.you&&next.host)?.seat!==undefined&&next.host?names[next.seat]||'Anfitrião':'amigos')+' · '+next.members.filter(m=>m.online).length+'/'+names.length;
  $('chat-input').disabled=!chosen;$('chat-form').querySelector('button').disabled=!chosen;
  for(const message of next.chat)if(message.id>lastMessage){if(Date.now()-Date.parse(message.created_at)<22000)Speech.say(message.speaker,message.body,true);lastMessage=message.id;}
  const chat=$('chat-messages');chat.replaceChildren();for(const m of next.chat.slice(-3)){const p=document.createElement('p');p.textContent=m.speaker+': '+m.body;chat.append(p);}
  if(names.length===4)updateLineup();else{renderLobby();$('lineup').textContent='Dois trios · cinco cartas por pessoa · duas sequências para vencer.';}
  window.NightAppSession={active:next.room.status==='playing',mode:'bluetooth'};
  if(next.state){
   document.body.classList.toggle('ble-six',names.length===6);
   if(!optimistic){const signature=JSON.stringify(next.state);const previous=state;state=next.state;if(previous&&JSON.stringify(previous.hands[0])!==JSON.stringify(state.hands[0]))selected=-1;
    if($('game').classList.contains('hidden')){closeModal();showGame();}else if(signature!==gameSignature)render();gameSignature=signature;
    if(previous&&state.move>previous.move)audio.fx(state.winner!==null?'win':state.last?.claims?'sequence':'place');
   }
   if(state.winner!==null&&!ended){ended=true;setTimeout(()=>multiplayer.result(),400);}
  }else if(next.room.status==='waiting'){const previous=state;state=null;ended=false;toggle('home',true);toggle('game',false);toggle('pause',false);if(previous){closeModal();nextChat();}}
  if(state)$('game-mode').textContent='BLUETOOTH · '+(names.length===6?'TRIOS':'DUPLAS');queueFit();
 }
 async function action(type,params={}){
  if(type==='leave'){await leave();return true;}if(!session||!info)return false;
  const gameplay=['play','draw','exchange','pass'].includes(type);if(gameplay&&(busy||session.waiting))return false;
  try{if(gameplay){state=projectGameAction(E,state,'sequence',type,params);optimistic={revision:info.room.revision};busy=true;selected=-1;render();}
   const transport=NightRoomTransport.bluetooth((t,p)=>session.request(t,p,info.room.revision));await transport.request(type,params);return true;
  }catch(e){optimistic=null;busy=false;state=structuredClone(confirmed);if(state)render();toast(e.message);return false;
  }finally{if(!optimistic){busy=false;if(state)render();}}
 }
 function decorateLobby(){if(!info)return;const names=namesFor(info.room.maxPlayers);if(names.length===6)for(const n of names.slice(4)){const item=document.createElement('div');item.className='lobby-person';item.dataset.intro=n;item.innerHTML=portrait(n)+'<strong>'+n+'</strong><small></small>';$('family-lobby').append(item);}
  document.querySelectorAll('[data-intro]').forEach(el=>{const seat=names.indexOf(el.dataset.intro),member=info.members.find(m=>m.seat===seat);el.classList.toggle('taken',!!member&&!member.you);el.querySelector('small').textContent=member?(member.you?'Você':member.online?'Conectado':'Reconectando…'):'Bot · lugar disponível';});}
 async function leave(){clearInterval(prune);await session?.close();await wake?.release().catch(()=>{});location.assign(location.pathname);}
 function menu(){showModal('<h2>Mesa Bluetooth</h2><p>'+escapeHTML(status.textContent)+'</p><p>Mantenha os aparelhos próximos e o aplicativo aberto. O anfitrião salva a partida e coordena os turnos.</p><div class="actions"><button class="primary" id="ble-return">Voltar</button><button class="secondary" id="ble-exit">Sair da sala</button></div>');$('ble-return').onclick=closeModal;$('ble-exit').onclick=leave;}
 multiplayer={enabled:true,get pending(){return busy||!!session?.waiting;},action,decorateLobby,start:()=>action('start',{partner:$('companion').value,difficulty:new FormData(setup).get('difficulty')}),menu,result:()=>{showModal('<div class="result">'+finaleMarkup()+'<h2>'+(state.winner==='draw'?'Deu empate!':state.winner===0?'Sua equipe venceu!':'A equipe rival venceu!')+'</h2><p>Placar: '+state.sequences[0].length+' × '+state.sequences[1].length+'</p><div class="actions">'+(info.host?'<button class="primary" id="ble-rematch">Jogar outra</button>':'<p>Aguarde o anfitrião iniciar outra.</p>')+'<button class="secondary" id="ble-end-exit">Sair da sala</button></div></div>');if($('ble-rematch'))$('ble-rematch').onclick=()=>action('rematch');$('ble-end-exit').onclick=leave;}};
 $('character').onchange=()=>action('pick',{seat:namesFor(info?.room.maxPlayers).indexOf($('character').value)});
 $('family-lobby').onclick=e=>{const item=e.target.closest('[data-intro]');if(item&&info&&!item.classList.contains('taken'))action('pick',{seat:namesFor(info.room.maxPlayers).indexOf(item.dataset.intro)});};
 $('chat-form').onsubmit=async e=>{e.preventDefault();const input=$('chat-input'),text=input.value.trim();if(text&&await action('chat',{text}))input.value='';};nav.onclick=menu;
 $('ble-create').onclick=async()=>{try{const s=await initialize(),old=NightBleSession.saved('ble-host-room-v1');
   const host=async resume=>{closeModal();await s.host(resume?old.names.length:Number($('ble-size').value),resume);};
   if(old?.state?.winner===null){showModal('<h2>Retomar a mesa salva?</h2><p>Os amigos reconectam automaticamente quando a mesma sala reaparecer.</p><button id="ble-restore" class="primary">Retomar partida</button><button id="ble-new" class="secondary">Criar nova sala</button>');$('ble-restore').onclick=()=>host(true).catch(e=>toast(e.message));$('ble-new').onclick=()=>host(false).catch(e=>toast(e.message));}else await host(false);
  }catch(e){status.textContent=e.message;toast(e.message);}};
 $('ble-search').onclick=async()=>{try{const s=await initialize();roomList.clear();paintRooms();await s.scan();}catch(e){status.textContent=e.message;toast(e.message);}};
 $('ble-leave').onclick=leave;$('brand').onclick=e=>{e.preventDefault();if(session?.role)menu();else location.assign(location.pathname);};
 window.addEventListener('pagehide',()=>session?.saveHost());
 initialize().then(s=>s.scan()).catch(e=>{status.textContent=e.message;});
}

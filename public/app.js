const app=document.querySelector('#app');
const cats=['2007','2008','2009','2026'], colors=['pink','blue','green','orange'];
let state, ix=0, busy=false, review=false, err='', saved='', hostData, resultsData;
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const api=async(path,body)=>{const r=await fetch('/api/'+path,{method:body===undefined?'GET':'POST',headers:body===undefined?{}:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body),cache:'no-store'});const d=await r.json();if(!r.ok)throw Error(d.error||'Try again.');return d};
const btn=(id,label,cl='')=>'<button id="'+id+'" class="btn '+cl+'">'+label+'</button>';
const header=(right='')=>'<header><a class="logo" href="/">oh no, it’s 2027!</a>'+right+'</header>';
const error=()=>err?'<p role="alert" class="error">'+esc(err)+'</p>':'';
const footer=()=>'<div class="footer">Made for New Year’s Eve · No Googling, please ✷</div>';
const bind=(id,fn)=>document.getElementById(id)?.addEventListener('click',fn);
const lock=async fn=>{if(busy)return;busy=true;err='';try{await fn()}catch(e){err=e.message}finally{busy=false;await paint()}};
async function load(){state=await api('state');if(state.player&&!state.player.submitted){const next=state.questions.findIndex(q=>state.player.answers[q.id]===undefined);ix=next<0?0:next;review=next<0}await paint()}
function home(){
 app.innerHTML='<section class="cover"><div class="spark" aria-hidden="true">✷</div><div class="spark right" aria-hidden="true">✧</div><h1>oh no, it’s</h1><div class="year" aria-label="2027"><span>2</span><span>0</span><span>2</span><span>7</span></div><p class="tagline">A Millennial Lookback</p></section><div class="paper space"><p>28 questions about the best of times (2007–2009) and the worst of times (2026).</p><p><strong>Real prize. No Googling.</strong></p><form id="join"><label for="name">Nickname</label><input id="name" maxlength="28" required autocomplete="nickname" enterkeyhint="go"><button class="btn wide" type="submit">Let’s play! →</button></form>'+error()+'<p class="center"><a href="/leaderboard">Leaderboard →</a></p><p class="note center">Nickname and score are public.</p></div>';
 document.querySelector('#join').onsubmit=e=>{e.preventDefault();const name=document.querySelector('#name').value;lock(async()=>{await api('join',{name});state=await api('state');ix=0})};
}
function play(){
 const p=state.player, qs=state.questions, count=Object.keys(p.answers).length, q=qs[ix], ci=cats.indexOf(q.category);
 app.innerHTML=header('<small>'+esc(p.name)+'</small>')+'<div class="line"><strong>'+count+' / 28 answered</strong><small>'+esc(saved||'Progress saved')+'</small></div><nav class="progress" aria-label="Question navigation">'+qs.map((x,i)=>'<button data-jump="'+i+'" aria-label="Question '+(i+1)+(p.answers[x.id]!==undefined?', answered':'')+'" class="'+(p.answers[x.id]!==undefined?'done ':'')+(!review&&i===ix?'current':'')+'"></button>').join('')+'</nav>';
 if(review){
 app.innerHTML+='<section class="paper"><h2>Final answer?</h2><p class="note">Tap any question to change your answer. Submission is permanent.</p><div class="review">'+qs.map((x,i)=>'<button class="review-item '+(p.answers[x.id]===undefined?'missing':'')+'" data-jump="'+i+'"><strong>'+ (i+1)+'. '+esc(x.text)+'</strong><span>'+esc(x.options[p.answers[x.id]]??'Not answered')+' · Edit →</span></button>').join('')+'</div>'+error()+'<div class="actions">'+btn('submit','Submit all 28 answers','wide')+'</div></section>'+footer();
 document.getElementById('submit').disabled=count!==28;
 bind('submit',()=>{if(confirm('Submit all answers? You cannot change them afterward.'))lock(async()=>{const d=await api('submit',{});state.player=d.player})});
 }else{
 app.innerHTML+='<section class="paper question"><div class="qtop"><span class="qnumber">#'+(ix+1)+'</span><span class="tag '+colors[ci]+'">'+esc(q.category)+'</span></div><h2>'+esc(q.text)+'</h2><div class="options" role="group" aria-label="Answer choices">'+q.options.map((a,i)=>'<button class="option '+(p.answers[q.id]===i?'chosen':'')+'" data-answer="'+i+'" aria-pressed="'+(p.answers[q.id]===i)+'"><span class="letter">'+String.fromCharCode(65+i)+'</span><span>'+esc(a)+'</span></button>').join('')+'</div>'+error()+'<div class="actions">'+btn('prev','← Back','secondary')+btn('next',ix===qs.length-1?'Review →':'Next →')+'</div><div class="status center" aria-live="polite">'+esc(saved)+'</div></section><div class="center"><button id="review" class="btn secondary">Review all answers</button></div>'+footer();
 document.getElementById('prev').disabled=ix===0;
 bind('prev',()=>{if(busy)return;ix--;saved='';paint();window.scrollTo(0,0)});
 bind('next',()=>{if(busy)return;if(ix===qs.length-1)review=true;else ix++;saved='';paint();window.scrollTo(0,0)});
 bind('review',()=>{if(busy)return;review=true;paint();window.scrollTo(0,0)});
 document.querySelectorAll('[data-answer]').forEach(b=>b.onclick=()=>lock(async()=>{saved='Saving…';const d=await api('answer',{id:q.id,answer:Number(b.dataset.answer)});state.player=d.player;saved='Saved ✓'}));
 }
 document.querySelectorAll('[data-jump]').forEach(b=>b.onclick=()=>{if(busy)return;ix=Number(b.dataset.jump);review=false;saved='';paint();window.scrollTo(0,0)});
}
const keyRows=questions=>questions.map((q,i)=>'<div class="answer"><strong>'+(i+1)+'. '+esc(q.text)+'</strong><span>✓ '+esc(q.options[q.correct])+'</span><p class="note">'+esc(q.explanation)+'</p><a href="'+esc(q.source)+'" target="_blank" rel="noopener noreferrer">Source →</a></div>').join('');
async function results(){
 try{
 const r=await api('results');resultsData=r;const wins=r.leaderboard.filter(p=>p.rank===1);
 const winner=r.closed&&wins.length?'<div class="winner"><h2>★ '+wins.map(p=>esc(p.name)).join(' &amp; ')+'</h2><p>'+wins[0].score+' / 28 correct</p></div>':'';
 app.innerHTML=header()+'<section class="paper result"><h2>'+(r.closed?'Final leaderboard':'Live leaderboard')+'</h2><p class="note">'+(r.closed?'The quiz is closed.':'Scores appear as players submit. Rankings are not final until Ben closes the quiz.')+'</p>'+(r.your_score!==undefined?'<p><strong>Your score: '+r.your_score+' / 28</strong></p>':'')+winner+(r.leaderboard.length?r.leaderboard.map(p=>'<div class="row"><strong>#'+p.rank+'</strong><span>'+esc(p.name)+'</span><span class="score">'+p.score+'/28</span></div>').join(''):'<p>No entries have been submitted yet.</p>')+'<div class="actions"><a class="btn secondary" href="/">Back to quiz</a>'+btn('refresh-results','Refresh','secondary')+'</div></section>'+(r.closed&&r.questions?'<section class="paper"><h2>The answer key</h2>'+keyRows(r.questions)+'</section>':'')+footer();
 bind('refresh-results',results);
 }catch(e){app.innerHTML=header()+'<div class="paper space"><h2>Hang on…</h2><p>'+esc(e.message)+'</p><a class="btn" href="/">Back to quiz</a></div>'}
}
function missedAnswers(p,questions,open){
 const missed=questions.map((q,i)=>({q,i})).filter(({q})=>p.answers?.[q.id]!==q.correct);
 return '<details class="player-answers" data-player="'+esc(p.name)+'" '+(open?'open':'')+'><summary>View missed answers ('+missed.length+')</summary>'+ (missed.length?missed.map(({q,i})=>'<div class="missed-answer"><strong>'+(i+1)+'. '+esc(q.text)+'</strong><p class="incorrect">Their answer: '+esc(q.options[p.answers?.[q.id]]??'Not answered')+'</p><p class="correct">Correct: '+esc(q.options[q.correct])+'</p></div>').join(''):'<p class="note">Perfect score — nothing missed.</p>')+'</details>';
}
async function host(){
 try{hostData=await api('host')}catch(e){app.innerHTML=header()+'<section class="paper"><h2>Host login</h2><form id="hostlogin"><label for="password">Game password</label><input id="password" type="password" required autocomplete="current-password"><button class="btn wide">Open dashboard</button></form>'+error()+'</section>';document.getElementById('hostlogin').onsubmit=e=>{e.preventDefault();const password=document.getElementById('password').value;lock(()=>api('host/login',{password}))};return}
 const d=hostData,n=d.players.filter(p=>p.submitted).length,keyOpen=document.getElementById('host-key')?.open;
 const openPlayers=new Set(Array.from(document.querySelectorAll('.player-answers[open]'),el=>el.dataset.player));
 app.innerHTML=header('<strong>'+(d.closed?'CLOSED':'OPEN')+'</strong>')+'<section class="paper space"><h2>Party HQ ✷</h2><p>Share this QR code or the game link with your guests.</p><img class="qr" src="/qr" alt="Scan to join the quiz"><p class="center"><a href="/">'+esc(location.origin)+'</a></p>'+btn('copy','Copy game link','secondary wide')+'</section><section class="paper"><h2>Entries</h2><div class="hoststats"><div><strong>'+d.players.length+'</strong>Joined</div><div><strong>'+n+'</strong>Submitted</div><div><strong>'+(d.players.length-n)+'</strong>In progress</div></div>'+ (d.players.length?d.players.slice().sort((a,b)=>(b.score??-1)-(a.score??-1)).map(p=>'<div class="row"><span>'+esc(p.name)+'</span><span class="score">'+(p.submitted?'✓ '+p.score+'/28':p.answered+'/28 answered')+'</span>'+(!d.closed?'<button type="button" class="btn secondary" data-remove="'+esc(p.name)+'">Remove</button>':'')+'</div>'+(p.submitted?missedAnswers(p,d.questions,openPlayers.has(p.name)):'' )).join(''):'<p>No one has joined yet.</p>')+error()+'<div class="actions">'+btn('refresh','Refresh','secondary')+(d.closed?'<a class="btn" href="/results">Results →</a>':btn('close','Close & reveal','danger'))+'</div><p class="center"><a href="/leaderboard" target="_blank" rel="noopener">Public leaderboard →</a></p></section><details class="paper" id="host-key" '+(keyOpen?'open':'')+'><summary><strong>Answer key · Host only</strong></summary><p class="note">Keep this private until the quiz closes.</p>'+keyRows(d.questions)+'</details>'+footer();
 bind('copy',async()=>{try{await navigator.clipboard.writeText(location.origin);document.getElementById('copy').textContent='Copied ✓'}catch{prompt('Copy this link',location.origin)}});
 document.querySelectorAll('[data-remove]').forEach(button=>button.onclick=()=>{const name=button.dataset.remove;if(confirm('Permanently remove '+name+' and their answers?'))lock(()=>api('host/remove',{name}))});
 bind('refresh',()=>paint());
 bind('close',()=>{if(confirm('Close the quiz now? Unsubmitted entries will be excluded and the answer key will become public. This cannot be undone.'))lock(()=>api('host/close',{}))});
}
async function paint(){
 if(location.pathname==='/host')return host();
 if(location.pathname==='/results'||location.pathname==='/leaderboard')return results();
 if(!state)return;
 if(state.closed)return results();
 if(!state.player)return home();
 if(state.player.submitted){app.innerHTML=header()+'<div class="paper center space"><div class="hand" style="font-size:4rem">✷</div><h2>You’re locked in!</h2><p>Thanks, '+esc(state.player.name)+'. Your 28 answers are officially submitted. Go enjoy the party.</p><p class="title-sticker">Your score</p><h2 class="final-score">'+state.player.score+' / 28</h2><a class="btn wide" href="/leaderboard">View live leaderboard →</a></div>'+footer();return}
 play();
}
if(['/host','/results','/leaderboard'].includes(location.pathname))paint();else load().catch(e=>{app.innerHTML='<div class="paper"><h2>Hang on…</h2><p>'+esc(e.message)+'</p><a href="/">Retry</a></div>'});
setInterval(async()=>{if(busy)return;try{if(location.pathname==='/host'){const d=await api('host');if(JSON.stringify(d)!==JSON.stringify(hostData))await paint()}else if(['/results','/leaderboard'].includes(location.pathname)){const r=await api('results');if(JSON.stringify(r)!==JSON.stringify(resultsData))await results()}else if(location.pathname==='/'){const s=await api('state');if(s.closed&&!state?.closed){state=s;paint()}}}catch{}},10000);

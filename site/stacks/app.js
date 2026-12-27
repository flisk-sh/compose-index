const $=(i)=>document.getElementById(i),esc=(s)=>String(s).replace(/[&<>"']/g,(c)=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const G={full:'Everything kept',most:'Some settings left out',some:'Services missing',none:'Not imported'};
const fmt=(x)=>x>=1e4?Math.round(x/1e3)+'k':x.toLocaleString('en-US');
let rows=[],shown=50,ask=false,ready=false;
const newest=()=>rows.reduce((a,r)=>r.pushed>a?r.pushed:a,'');
const good=(r,from)=>r.grade==='full'&&r.services.length>=4&&r.stars<=5000&&r.pushed>=from;
const inside=(r)=>{const lost=Object.entries(r.lost);return `<div class="in"><div><h3>Services</h3><ul>${r.services.map((s)=>`<li>${esc(s.name)}${r.missing.includes(s.name)?' (not imported)':''} <code>${s.build?'built from source':esc(s.image||'image named in another file')}</code></li>`).join('')}</ul></div><div><h3>Left out by the import</h3><ul>${lost.length?lost.map(([k,v])=>`<li>${esc(k)}${v>1?` (${v} times)`:''}</li>`).join(''):'<li>Nothing</li>'}</ul></div><div class="cmd"><code>git clone https://github.com/${esc(r.repo)} && cd ${esc(r.repo.split('/')[1])} && npx flisk-import . --dry-run</code><button data-copy>Copy</button><a href="https://github.com/${esc(r.repo)}">Open on GitHub</a>${r.definition?`<a href="https://github.com/flisk-sh/flisk-service-definitions/tree/main/${esc(r.definition)}">Ready definition</a>`:''}</div></div>`};
const row=(r)=>{const t=[...new Set(r.services.map((s)=>s.tool).filter(Boolean))];return `<details data-r="${esc(r.repo)}"><summary><div><strong>${esc(r.repo)}</strong><p>${esc(r.about)}</p><div class="chips">${t.slice(0,6).map((x)=>`<span>${esc(x)}</span>`).join('')}</div></div><div class="res"><span class="dot ${r.grade}">${G[r.grade]}</span><small>${r.imported} of ${r.services.length} services</small></div><div class="st">${fmt(r.stars)}<small>stars</small></div></summary></details>`};
function draw(){
  const q=$('q').value.trim().toLowerCase(),tool=$('tool').value,g=$('grade').value,l=$('lang').value,s=$('sort').value;
  const d=new Date(newest()+'T12:00:00Z');d.setUTCDate(d.getUTCDate()-30);const from=d.toISOString().slice(0,10);
  const hit=rows.filter((r)=>(!q||r.text.includes(q))&&(!tool||r.services.some((x)=>x.tool===tool))&&(!g||r.grade===g)&&(!l||r.lang===l)&&(!ask||good(r,from))&&(!ready||r.definition));
  hit.sort((a,b)=>s==='pushed'?b.pushed.localeCompare(a.pushed)||b.stars-a.stars:s==='size'?b.services.length-a.services.length||b.stars-a.stars:b.stars-a.stars);
  $('n').textContent=(hit.length?`${hit.length.toLocaleString('en-US')} project${hit.length===1?'':'s'}`:'No project matches. Clear a filter or search for something else.')+(ask&&hit.length?': nothing left out, 4 or more services, up to 5,000 stars, updated in the last 30 days':'');
  $('list').innerHTML=hit.slice(0,shown).map(row).join('');$('more').hidden=hit.length<=shown;
}
const reset=()=>{shown=50;draw()};
for(const i of['tool','grade','lang','sort'])$(i).addEventListener('change',reset);$('q').addEventListener('input',reset);
$('more').addEventListener('click',()=>{shown+=50;draw()});
$('ask').addEventListener('click',()=>{ask=!ask;$('ask').setAttribute('aria-pressed',ask);reset()});
$('ready').addEventListener('click',()=>{ready=!ready;$('ready').setAttribute('aria-pressed',ready);reset()});
$('list').addEventListener('toggle',(e)=>{const d=e.target;if(d.open&&d.children.length<2)d.insertAdjacentHTML('beforeend',inside(rows.find((r)=>r.repo===d.dataset.r)))},true);
$('list').addEventListener('click',async(e)=>{const b=e.target.closest('[data-copy]');if(!b)return;try{await navigator.clipboard.writeText(b.previousElementSibling.textContent);b.textContent='Copied'}catch{b.textContent='Select the text to copy'}});
fetch('/stacks/projects.json').then((r)=>{if(!r.ok)throw new Error(r.status);return r.json()}).then((j)=>{
  rows=j.map((r)=>({...r,text:[r.repo,r.about,...r.services.flatMap((s)=>[s.name,s.image||'',s.tool||''])].join(' ').toLowerCase()}));
  const c=Object.keys(G).map((g)=>[g,rows.filter((r)=>r.grade===g).length]);
  $('meter').innerHTML=c.filter(([,v])=>v).map(([g,v])=>`<i class="${g}" style="flex:${v};background:var(--c)"></i>`).join('');
  $('keys').innerHTML=c.map(([g,v])=>`<li class="${g}"><b>${v.toLocaleString('en-US')}</b><span class="dot">${G[g]}</span></li>`).join('');
  draw();
}).catch(()=>{$('n').textContent='The list did not load. Reload the page to try again.'});

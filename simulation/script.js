/* 
   LRU Page Replacement Simulator
   */
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

let last = null;      // result of the latest simulation
let cur = 0;          // current step shown in the live view
let timer = null;     // autoplay timer

function parseRefs(str){ return str.split(/[\s,;]+/).filter(x => x !== ''); }
function fmt(arr){ return '[' + arr.map(x => x === null ? '–' : x).join(', ') + ']'; }


function simulate(refs, n){
  const frames = Array(n).fill(null);
  const lastUsed = Array(n).fill(-1);
  let faults = 0, hits = 0;
  const steps = [];

  refs.forEach((page, i) => {
    const t = i + 1;
    const lines = [];
    let hit = false, changedIdx = -1, evicted = null;

    lines.push(`Request #${t}: page ${page}.`);
    lines.push('Frames before: ' + fmt(frames) + '.');
    const used = frames
      .map((p, f) => p === null ? null : `${p} (last used at #${lastUsed[f]})`)
      .filter(x => x !== null);
    if(used.length) lines.push('Last-used times: ' + used.join(', ') + '.');

    const found = frames.indexOf(page);
    if(found !== -1){
      // ---- HIT ----
      hit = true; hits++;
      lastUsed[found] = t;
      lines.push(`Page ${page} is in frame ${found+1}, so this is a HIT.`);
      lines.push(`Its last-used time becomes #${t}, making it the most recently used page.`);
    } else {
      // ---- PAGE FAULT ----
      faults++;
      const emptyIdx = frames.indexOf(null);
      lines.push(`Page ${page} is not in memory, so this is a PAGE FAULT.`);
      if(emptyIdx !== -1){
        frames[emptyIdx] = page; lastUsed[emptyIdx] = t; changedIdx = emptyIdx;
        lines.push(`Frame ${emptyIdx+1} is free, so page ${page} is loaded there. No replacement needed.`);
      } else {
        let v = 0;
        for(let f = 1; f < n; f++) if(lastUsed[f] < lastUsed[v]) v = f;
        evicted = frames[v];
        lines.push(`All ${n} frames are full. LRU removes the page used longest ago: page ${evicted} (last used at #${lastUsed[v]}, the smallest time).`);
        frames[v] = page; lastUsed[v] = t; changedIdx = v;
        lines.push(`Page ${evicted} is replaced by page ${page} in frame ${v+1}.`);
      }
    }

    let lruIdx = -1;
    if(frames.indexOf(null) === -1){
      lruIdx = 0;
      for(let f = 1; f < n; f++) if(lastUsed[f] < lastUsed[lruIdx]) lruIdx = f;
      lines.push(`Next victim if a fault happens: page ${frames[lruIdx]} (frame ${lruIdx+1}), the least recently used.`);
    }
    lines.push(`Running count: faults = ${faults}, hits = ${hits}.`);

    steps.push({
      page, hit, evicted,
      snapshot: frames.slice(), times: lastUsed.slice(),
      changedIdx, lruIdx, lines, faultsSoFar: faults, hitsSoFar: hits
    });
  });

  return {steps, faults, hits, total: refs.length, n};
}

/* ---------------------------------------------------------
   Run / validate
   --------------------------------------------------------- */
function run(){
  stopPlay();
  const refs = parseRefs($('refStr').value);
  const n = parseInt($('frames').value, 10);
  if(!refs.length){ msg('Enter a reference string first, for example: 7 0 1 2 0 3.'); return false; }
  if(refs.length > 60){ msg('Please use at most 60 page references so the table stays readable.'); return false; }
  if(!(n >= 1 && n <= 10)){ msg('Number of frames must be between 1 and 10.'); return false; }
  msg('');
  last = simulate(refs, n);
  render();
  buildExplain();
  showStep(0);
  $('results').scrollIntoView({behavior:'smooth'});
  return true;
}
function msg(t){ $('msg').textContent = t; }

/* ---------------------------------------------------------
   Table + result
   --------------------------------------------------------- */
function render(){
  const {steps, faults, hits, total, n} = last;

  let t = '<table class="sim"><tr><th class="rowhead">Page</th>' +
          steps.map((s, i) => `<th data-s="${i}">${esc(s.page)}</th>`).join('') + '</tr>';
  for(let f = 0; f < n; f++){
    t += `<tr><th class="rowhead">Frame ${f+1}</th>`;
    steps.forEach((s, i) => {
      const v = s.snapshot[f];
      const cls = (s.hit ? 'hit' : 'fault') + (s.changedIdx === f ? ' new' : '');
      const marker = s.lruIdx === f ? '<span class="lrumark">▲</span>' : '';
      t += `<td class="${cls}" data-s="${i}">${v === null ? '' : esc(v)}${marker}</td>`;
    });
    t += '</tr>';
  }
  t += '<tr><th class="rowhead">Result</th>' +
       steps.map((s, i) => `<td data-s="${i}"><span class="tag ${s.hit?'h':'f'}">${s.hit?'HIT':'FAULT'}</span></td>`).join('') +
       '</tr></table>';
  $('simTable').innerHTML = t;

  const hr = hits / total, fr = faults / total;
  $('stats').innerHTML = `
    <div class="stat"><b>${total}</b><span>Total references</span></div>
    <div class="stat"><b style="color:var(--danger)">${faults}</b><span>Page faults</span></div>
    <div class="stat"><b style="color:var(--ok)">${hits}</b><span>Page hits</span></div>
    <div class="stat"><b>${(fr*100).toFixed(2)}%</b><span>Fault ratio (${fr.toFixed(3)})</span></div>`;
  $('ring').style.background =
    `conic-gradient(var(--ok) ${hr*360}deg, rgba(255,255,255,.08) ${hr*360}deg)`;
  $('ringPct').textContent = (hr*100).toFixed(1) + '%';
  $('formulas').innerHTML = `
    <b>Hit ratio</b> = hits ÷ total references = ${hits} ÷ ${total} = <b>${hr.toFixed(3)}</b> (${(hr*100).toFixed(2)}%)<br>
    <b>Fault ratio</b> = faults ÷ total references = ${faults} ÷ ${total} = <b>${fr.toFixed(3)}</b> (${(fr*100).toFixed(2)}%)`;
  $('results').classList.remove('hidden');
}

/* 
   Live memory view (Prev / Play / Next)
 */
function showStep(i){
  if(!last) return;
  const total = last.steps.length;
  cur = Math.max(0, Math.min(total - 1, i));
  const s = last.steps[cur];

  $('vizTitle').textContent = `Request ${cur+1} of ${total}: page ${s.page}`;
  $('vizSub').textContent = `Faults so far: ${s.faultsSoFar}   |   Hits so far: ${s.hitsSoFar}`;
  const b = $('vizBadge');
  b.textContent = s.hit ? 'HIT' : 'PAGE FAULT';
  b.className = 'badge ' + (s.hit ? 'hit' : 'fault');
  $('progressBar').style.width = ((cur + 1) / total * 100) + '%';

  $('vizFrames').innerHTML = s.snapshot.map((v, f) => {
    const cls = ['vframe', v === null ? 'empty' : 'filled'];
    if(s.changedIdx === f) cls.push('changed');
    if(s.lruIdx === f) cls.push('lru');
    return `<div class="${cls.join(' ')}">
      <div class="label">Frame ${f+1}</div>
      <div class="box">${v === null ? '–' : esc(v)}</div>
      <div class="time">${v === null ? 'empty' : 'last used #' + s.times[f]}</div>
      <div class="tagline">${s.lruIdx === f ? 'LRU (next victim)' : (s.changedIdx === f ? (s.hit ? '' : 'just loaded') : '')}</div>
    </div>`;
  }).join('');

  $('vizLog').innerHTML = '<ul>' + s.lines.map(l => `<li>${esc(l)}</li>`).join('') + '</ul>';

  // highlight the matching table column
  document.querySelectorAll('#simTable .cur').forEach(el => el.classList.remove('cur'));
  document.querySelectorAll(`#simTable [data-s="${cur}"]`).forEach(el => el.classList.add('cur'));

  $('btnPrev').disabled  = cur === 0;
  $('btnFirst').disabled = cur === 0;
  $('btnNext').disabled  = cur === total - 1;
  $('btnLast').disabled  = cur === total - 1;
}
function goNext(){ stopPlay(); showStep(cur + 1); }
function goPrev(){ stopPlay(); showStep(cur - 1); }
function goFirst(){ stopPlay(); showStep(0); }
function goLast(){ stopPlay(); showStep(last.steps.length - 1); }

function togglePlay(){
  if(!last) return;
  if(timer){ stopPlay(); return; }
  if(cur >= last.steps.length - 1) showStep(0);   // restart if at the end
  $('btnPlay').textContent = '⏸ Pause';
  timer = setInterval(() => {
    if(cur >= last.steps.length - 1){ stopPlay(); return; }
    showStep(cur + 1);
  }, 1300);
}
function stopPlay(){
  if(timer){ clearInterval(timer); timer = null; }
  $('btnPlay').textContent = '▶ Play';
}

/* 
   Step-by-step explanation
 */
function buildExplain(){
  if(!last) return;
  const {steps, n, faults, hits, total} = last;
  let h = `
  <div class="step">
    <h3>How this simulation works</h3>
    <ul>
      <li>Memory has <b>${n}</b> frame(s). A request is a <b>hit</b> if the page is already in a frame, otherwise a <b>page fault</b>.</li>
      <li>On a fault with a free frame, the page is simply loaded.</li>
      <li>On a fault with all frames full, LRU evicts the page that was <b>used least recently</b>. FIFO would evict the oldest loaded page instead.</li>
      <li>Every hit counts as a use, so it refreshes that page's last-used time.</li>
      <li>LRU does not suffer from Belady's anomaly: adding frames never increases the number of faults.</li>
    </ul>
  </div>`;

  steps.forEach((s, i) => {
    h += `<div class="step ${s.hit ? 'hit-step' : 'fault-step'}">
      <h3>Step ${i+1}: page ${esc(s.page)} → ${s.hit ? 'HIT' : 'PAGE FAULT'}</h3>
      <ul>${s.lines.map(l => `<li>${esc(l)}</li>`).join('')}</ul>
      <div class="frames">${s.snapshot.map((v, f) =>
        `<div class="fwrap"><div class="frame ${v===null?'empty':''} ${s.changedIdx===f?'changed':''} ${s.lruIdx===f?'lru':''}" title="Frame ${f+1}">${v===null?'–':esc(v)}</div>${v===null?'&nbsp;':'used #'+s.times[f]}</div>`).join('')}</div>
      <div class="note">Purple = just loaded or replaced, yellow ring = least recently used (next victim).</div>
    </div>`;
  });

  h += `<div class="step"><h3>Final calculation</h3><ul>
    <li>Total references = ${total}, page faults = ${faults}, hits = ${hits} (hits = total − faults = ${total} − ${faults}).</li>
    <li>Hit ratio = ${hits} / ${total} = ${(hits/total).toFixed(3)} (${(hits/total*100).toFixed(2)}%).</li>
    <li>Fault ratio = ${faults} / ${total} = ${(faults/total).toFixed(3)} (${(faults/total*100).toFixed(2)}%).</li>
  </ul></div>`;
  $('explainBody').innerHTML = h;
}

function toggleExplain(){
  const c = $('explainCard');
  if(!last){
    if(!run()) return;
    c.classList.remove('hidden');
    c.scrollIntoView({behavior:'smooth'});
    return;
  }
  c.classList.toggle('hidden');
  if(!c.classList.contains('hidden')) c.scrollIntoView({behavior:'smooth'});
}

/* ---------------------------------------------------------
   Sample / random / reset
   --------------------------------------------------------- */
function loadSample(){
  $('refStr').value = '7 0 1 2 0 3 0 4 2 3 0 3 2 1 2 0 1 7 0 1';
  $('frames').value = 3;
  run();
}

function randomInput(){
  const len = 12 + Math.floor(Math.random() * 9);      // 12 to 20 requests
  const maxPage = 5 + Math.floor(Math.random() * 4);   // pages 0..5 up to 0..9
  const arr = Array.from({length: len}, () => Math.floor(Math.random() * (maxPage + 1)));
  $('refStr').value = arr.join(' ');
  $('frames').value = 3 + Math.floor(Math.random() * 2); // 3 or 4 frames
  run();
}

function resetAll(){
  stopPlay();
  $('refStr').value = '';
  $('frames').value = 3;
  last = null; cur = 0;
  msg('');
  $('results').classList.add('hidden');
  $('explainCard').classList.add('hidden');
  $('explainBody').innerHTML = '';
  $('simTable').innerHTML = '';
}

$('refStr').addEventListener('keydown', e => { if(e.key === 'Enter') run(); });
$('frames').addEventListener('keydown', e => { if(e.key === 'Enter') run(); });

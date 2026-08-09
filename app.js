// Simple client-side app to capture up to 3 photos, call Brickognize, and build a Bricklink "Appears In" URL.

const maxSlots = 3;
const photosEl = document.getElementById('photos');
const addPhotoBtn = document.getElementById('addPhoto');
const processAllBtn = document.getElementById('processAll');
const endpointInput = document.getElementById('endpoint');
const apiKeyInput = document.getElementById('apiKey');
const apiHeaderSelect = document.getElementById('apiHeader');
const resultsEl = document.getElementById('results');

let slots = [];

function createSlot(index){
  const slot = document.createElement('div');
  slot.className = 'slot';
  slot.dataset.index = index;

  const preview = document.createElement('img');
  preview.className = 'preview';
  preview.alt = 'Preview';

  const meta = document.createElement('div');
  meta.className = 'meta';

  const fileLabel = document.createElement('label');
  fileLabel.textContent = 'Photo (tap to take/choose)';
  const fileInput = document.createElement('input');
  fileInput.type = 'file';
  fileInput.accept = 'image/*';
  fileInput.capture = 'environment';
  fileInput.className = 'small';
  fileLabel.appendChild(fileInput);

  const partLabel = document.createElement('label');
  partLabel.textContent = 'Piece ID (Bricklink itemNo)';
  const partInput = document.createElement('input');
  partInput.type = 'text';
  partInput.placeholder = 'e.g. 73092 or 30374';
  partLabel.appendChild(partInput);

  const colorLabel = document.createElement('label');
  colorLabel.textContent = 'Color ID (Bricklink colorID)';
  const colorInput = document.createElement('input');
  colorInput.type = 'text';
  colorInput.placeholder = 'e.g. 1 or 71';
  colorLabel.appendChild(colorInput);

  const controls = document.createElement('div');
  controls.style.display = 'flex';
  controls.style.gap = '8px';

  const removeBtn = document.createElement('button');
  removeBtn.className = 'small ghost';
  removeBtn.textContent = 'Remove';

  const retakeBtn = document.createElement('button');
  retakeBtn.className = 'small';
  retakeBtn.textContent = 'Retake';

  const status = document.createElement('div');
  status.className = 'muted';
  status.style.fontSize = '0.8rem';

  controls.appendChild(retakeBtn);
  controls.appendChild(removeBtn);

  meta.appendChild(fileLabel);
  meta.appendChild(partLabel);
  meta.appendChild(colorLabel);
  meta.appendChild(controls);
  meta.appendChild(status);

  slot.appendChild(preview);
  slot.appendChild(meta);

  // state
  const entry = {slot, preview, fileInput, partInput, colorInput, removeBtn, retakeBtn, status, file:null};

  // handlers
  fileInput.addEventListener('change', (e)=>{
    const f = e.target.files && e.target.files[0];
    entry.file = f || null;
    if(f){
      entry.preview.src = URL.createObjectURL(f);
      entry.preview.style.display = 'block';
      entry.status.textContent = '';
    } else {
      entry.preview.src = '';
    }
  });

  retakeBtn.addEventListener('click', ()=>{
    fileInput.value = '';
    entry.file = null;
    entry.preview.src = '';
    entry.partInput.value = '';
    entry.colorInput.value = '';
    entry.status.textContent = '';
  });

  removeBtn.addEventListener('click', ()=>{
    removeSlot(index);
  });

  return entry;
}

function addSlot(){
  if(slots.length >= maxSlots) return;
  const idx = slots.length + 1;
  const entry = createSlot(idx);
  slots.push(entry);
  photosEl.appendChild(entry.slot);
  updateAddButton();
}

function removeSlot(idx){
  // idx is 1-based index; find slot by its position
  const pos = slots.findIndex(s=>s.slot.dataset.index==idx);
  if(pos>=0){
    const entry = slots[pos];
    photosEl.removeChild(entry.slot);
    slots.splice(pos,1);
    // renumber remaining
    slots.forEach((s,i)=> s.slot.dataset.index = i+1);
  }
  updateAddButton();
}

function updateAddButton(){
  addPhotoBtn.disabled = slots.length >= maxSlots;
}

function showResults(html){
  resultsEl.innerHTML = html;
}

function prettyJson(obj){
  try{return JSON.stringify(obj,null,2)}catch(e){return String(obj)}
}

// Try to extract piece and color suggestions from API response
function extractSuggestion(obj){
  const suggestions = {part:null,color:null,raw:obj};

  // If response follows the documented structure, prefer items[0].id
  if(obj && Array.isArray(obj.items) && obj.items.length>0){
    const first = obj.items[0];
    if(first && first.id){
      suggestions.part = String(first.id);
    }
    // sometimes color info may be available in candidate colors (not present in the example)
    if(first && first.color_id) suggestions.color = String(first.color_id);
    // also try to find Bricklink external site URL and extract P= value
    if(first && Array.isArray(first.external_sites)){
      for(const site of first.external_sites){
        if(site && site.name && site.name.toLowerCase().includes('bricklink') && site.url){
          const m = String(site.url).match(/[?&]P=([^&]+)/i);
          if(m){ suggestions.part = decodeURIComponent(m[1]); break; }
        }
      }
    }
  }

  // Generic walk fallback for other shapes
  function walk(x){
    if(!x) return;
    if(Array.isArray(x)){
      for(const it of x) walk(it);
    } else if(typeof x === 'object'){
      for(const k of Object.keys(x)){
        const v = x[k];
        const key = k.toLowerCase();
        if(!suggestions.part && (key.includes('bricklink') || key.includes('itemno') || key.includes('part') || key.includes('piece') || key.includes('item') || key=== 'id')){
          if(typeof v === 'string' && v.trim()) suggestions.part = v.trim();
          if(typeof v === 'number' && !suggestions.part) suggestions.part = String(v);
        }
        if(!suggestions.color && (key.includes('color') || key.includes('colour') || key.includes('colorid')|| key.includes('colourid'))){
          if(typeof v === 'string' && v.trim()) suggestions.color = v.trim();
          if(typeof v === 'number' && !suggestions.color) suggestions.color = String(v);
        }
        walk(v);
      }
    }
  }

  if(!suggestions.part || !suggestions.color) walk(obj);

  // fallback: look for numeric-like tokens in strings
  if(!suggestions.part){
    const text = JSON.stringify(obj);
    const m = text.match(/"itemNo"\s*:\s*"?([A-Za-z0-9-_.]+)"?/i) || text.match(/"partNo"\s*:\s*"?([A-Za-z0-9-_.]+)"?/i) || text.match(/"id"\s*:\s*"?([A-Za-z0-9-_.]+)"?/i);
    if(m) suggestions.part = m[1];
  }
  return suggestions;
}

async function processAll(){
  resultsEl.innerHTML = '';
  const endpoint = endpointInput.value.trim();
  if(!endpoint){
    showResults('<div class="muted">Please enter the Brickognize endpoint URL.</div>');
    return;
  }
  if(slots.length===0){
    showResults('<div class="muted">Add at least one photo slot.</div>');
    return;
  }

  const apiKey = apiKeyInput.value.trim();
  const apiHeader = apiHeaderSelect.value;

  const allResults = [];
  for(let i=0;i<slots.length;i++){
    const s = slots[i];
    if(!s.file){
      s.status.textContent = 'No photo';
      continue;
    }
    s.status.textContent = 'Uploading...';
    try{
      const fd = new FormData();
      // Brickognize expects multipart files under field name 'query_image' (array) per OpenAPI
      fd.append('query_image', s.file);

      const headers = {};
      if(apiKey){
        if(apiHeader === 'Authorization') headers['Authorization'] = 'Bearer ' + apiKey;
        else headers['x-api-key'] = apiKey;
      }

      const resp = await fetch(endpoint, {method:'POST', body:fd, headers});
      const data = await resp.json().catch(()=>({error:'non-json response'}));
      s.status.textContent = resp.ok ? 'Processed' : ('Error: '+resp.status);

      const suggestion = extractSuggestion(data);
      if(suggestion.part) s.partInput.value = suggestion.part;
      if(suggestion.color) s.colorInput.value = suggestion.color;

      allResults.push({index:i+1,data,suggestion,ok:resp.ok,status:resp.status});

    }catch(err){
      s.status.textContent = 'Request failed';
      allResults.push({index:i+1,error:String(err)});
    }
  }

  // Show summary and raw JSON for each
  let html = '<h3>Results</h3>';
  html += '<div class="muted">Verify the Piece ID (itemNo) and Color ID fields before opening Bricklink.</div>';
  allResults.forEach(r=>{
    html += `<div style="margin-top:10px;padding:8px;background:#fff;border-radius:8px">`;
    html += `<strong>Photo ${r.index}</strong> — ${r.ok?`Status ${r.status}`:'Error'}<br>`;
    if(r.suggestion){
      html += `Suggested Piece: <code>${escapeHtml(r.suggestion.part||'')}</code> `;
      html += `Color: <code>${escapeHtml(r.suggestion.color||'')}</code><br>`;
    }
    html += `<details><summary>Raw response</summary><pre class='result-json'>${escapeHtml(prettyJson(r.data||r.error||{}))}</pre></details>`;
    html += `</div>`;
  });

  // Build Bricklink URL builder UI
  html += `<div style="margin-top:12px;padding:10px;background:#fff;border-radius:8px">`;
  html += `<h4>Bricklink "Appears In" URL</h4>`;

  // create parameterized URL with current fields
  const params = new URLSearchParams();
  params.set('fromForm','Y');
  params.set('viewMulti','Y');
  params.set('itemType','P');
  for(let i=0;i<3;i++){
    const itemNo = (slots[i] && slots[i].partInput.value.trim()) || '';
    const colorID = (slots[i] && slots[i].colorInput.value.trim()) || '';
    params.set(`itemNo${i+1}`, itemNo);
    params.set(`itemSeq${i+1}`, '1');
    params.set(`colorID${i+1}`, colorID);
  }
  params.set('in','S');

  const bricklinkUrl = 'https://www.bricklink.com/catalogItemIn.asp?' + params.toString();
  html += `<div style="word-break:break-all"><input id='bricklinkUrl' type='text' value='${escapeHtml(bricklinkUrl)}' style='width:100%;padding:8px;border-radius:6px;border:1px solid #ddd'></div>`;
  html += `<div style='margin-top:8px;display:flex;gap:8px'><a id='openBricklink' class='primary' href='${escapeHtml(bricklinkUrl)}' target='_blank' style='display:inline-block;padding:10px 12px;border-radius:8px;background:${getCssVar('--accent')};color:#fff;text-decoration:none'>Open Bricklink</a>`;
  html += `<button id='rebuild' class='small'>Rebuild URL</button></div>`;

  html += `</div>`;

  showResults(html);

  // hook rebuild and update field
  document.getElementById('rebuild').addEventListener('click', ()=>{
    const params2 = new URLSearchParams();
    params2.set('fromForm','Y');
    params2.set('viewMulti','Y');
    params2.set('itemType','P');
    for(let i=0;i<3;i++){
      const itemNo = (slots[i] && slots[i].partInput.value.trim()) || '';
      const colorID = (slots[i] && slots[i].colorInput.value.trim()) || '';
      params2.set(`itemNo${i+1}`, itemNo);
      params2.set(`itemSeq${i+1}`, '1');
      params2.set(`colorID${i+1}`, colorID);
    }
    params2.set('in','S');
    const url2 = 'https://www.bricklink.com/catalogItemIn.asp?' + params2.toString();
    const input = document.getElementById('bricklinkUrl');
    const open = document.getElementById('openBricklink');
    input.value = url2;
    open.href = url2;
  });
}

function escapeHtml(s){
  if(s==null) return '';
  return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
}

function getCssVar(name){
  return getComputedStyle(document.documentElement).getPropertyValue(name) || '#0066cc';
}

addPhotoBtn.addEventListener('click', addSlot);
processAllBtn.addEventListener('click', processAll);

// initial: create one slot
addSlot();

// allow up to 3 by default
addSlot();

// expose a helpful global for debugging
window._slots = slots;

// End of file

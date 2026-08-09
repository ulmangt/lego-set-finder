// Simple client-side app to capture up to 3 photos, call Brickognize, and build a Bricklink "Appears In" URL.

const maxSlots = 3;
const photosEl = document.getElementById('photos');
const addPhotoBtn = document.getElementById('addPhoto');
const processAllBtn = document.getElementById('processAll');
const resultsEl = document.getElementById('results');
const proxyEndpoint = '/api/recognize'; // local proxy endpoint (server adds API key)

let slots = [];

// Create a slot element for an already-captured file. The slot contains preview, editable part/color fields, and controls.
function createSlotFromFile(file){
  const slot = document.createElement('div');
  slot.className = 'slot';

  const preview = document.createElement('img');
  preview.className = 'preview';
  preview.alt = 'Preview';
  preview.src = URL.createObjectURL(file);

  const meta = document.createElement('div');
  meta.className = 'meta';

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

  const retakeBtn = document.createElement('button');
  retakeBtn.className = 'small';
  retakeBtn.textContent = 'Retake';

  const removeBtn = document.createElement('button');
  removeBtn.className = 'small ghost';
  removeBtn.textContent = 'Remove';

  const status = document.createElement('div');
  status.className = 'muted';
  status.style.fontSize = '0.8rem';

  controls.appendChild(retakeBtn);
  controls.appendChild(removeBtn);

  meta.appendChild(partLabel);
  meta.appendChild(colorLabel);
  meta.appendChild(controls);
  meta.appendChild(status);

  slot.appendChild(preview);
  slot.appendChild(meta);

  const entry = { slot, preview, partInput, colorInput, retakeBtn, removeBtn, status, file };

  // retake opens camera and replaces the file
  retakeBtn.addEventListener('click', ()=>{
    openCameraForRetake(entry);
  });

  // remove slot
  removeBtn.addEventListener('click', ()=>{
    removeEntry(entry);
  });

  return entry;
}

function addSlotWithFile(file){
  if(slots.length >= maxSlots) return;
  const entry = createSlotFromFile(file);
  // prepend newest first
  slots.unshift(entry);
  if(photosEl.firstChild){
    photosEl.insertBefore(entry.slot, photosEl.firstChild);
  } else {
    photosEl.appendChild(entry.slot);
  }
  // set dataset index
  slots.forEach((s,i)=> s.slot.dataset.index = i+1);
  updateAddButton();
}

function removeEntry(entry){
  const pos = slots.indexOf(entry);
  if(pos>=0){
    if(entry.preview && entry.preview.src) URL.revokeObjectURL(entry.preview.src);
    photosEl.removeChild(entry.slot);
    slots.splice(pos,1);
    slots.forEach((s,i)=> s.slot.dataset.index = i+1);
  }
  updateAddButton();
}

function openCameraForNewSlot(){
  if(slots.length >= maxSlots) return;
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = 'image/*';
  input.capture = 'environment';
  input.style.display = 'none';
  document.body.appendChild(input);
  input.addEventListener('change', (e)=>{
    const f = e.target.files && e.target.files[0];
    if(f) addSlotWithFile(f);
    document.body.removeChild(input);
  });
  input.click();
}

function openCameraForRetake(entry){
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = 'image/*';
  input.capture = 'environment';
  input.style.display = 'none';
  document.body.appendChild(input);
  input.addEventListener('change', (e)=>{
    const f = e.target.files && e.target.files[0];
    if(f){
      entry.file = f;
      entry.preview.src = URL.createObjectURL(f);
      entry.partInput.value = '';
      entry.colorInput.value = '';
      entry.status.textContent = '';
    }
    document.body.removeChild(input);
  });
  input.click();
}

function updateAddButton(){
  addPhotoBtn.disabled = slots.length >= maxSlots;
  // show Process button only when there's at least one photo
  processAllBtn.style.display = slots.length>0 ? '' : 'none';
}

function showResults(html){
  resultsEl.innerHTML = html;
}

function prettyJson(obj){
  try{return JSON.stringify(obj,null,2)}catch(e){return String(obj)}
}

// Simple extractor: assume response follows documented format and use items[0].id
function extractSuggestion(obj){
  const suggestions = {part:null,color:null,raw:obj};
  if(!obj || !Array.isArray(obj.items) || obj.items.length===0) return suggestions;
  const first = obj.items[0];
  if(first && first.id) suggestions.part = String(first.id);
  return suggestions;
}

async function processAll(){
  resultsEl.innerHTML = '';
  const endpoint = proxyEndpoint; // call local proxy which holds the API key server-side
  if(slots.length===0){
    showResults('<div class="muted">Add at least one photo slot.</div>');
    return;
  }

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

      const headers = {}; // proxy will add API key header server-side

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

  // Show results
  showResults(html);

  // Build Bricklink URL at the top controls and show that container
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
  const bricklinkInput = document.getElementById('bricklinkUrlTop');
  const openTop = document.getElementById('openBricklinkTop');
  const containerTop = document.getElementById('bricklinkContainer');
  if(bricklinkInput && openTop && containerTop){
    bricklinkInput.value = bricklinkUrl;
    openTop.href = bricklinkUrl;
    containerTop.style.display = '';
  }
}

function escapeHtml(s){
  if(s==null) return '';
  return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
}

function getCssVar(name){
  return getComputedStyle(document.documentElement).getPropertyValue(name) || '#0066cc';
}

addPhotoBtn.addEventListener('click', openCameraForNewSlot);
processAllBtn.addEventListener('click', processAll);

// rebuild button at top should rebuild URL from current fields
const rebuildTopBtn = document.getElementById('rebuildTop');
if(rebuildTopBtn){
  rebuildTopBtn.addEventListener('click', ()=>{
    // rebuild using same logic as after processing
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
    const bricklinkInput = document.getElementById('bricklinkUrlTop');
    const openTop = document.getElementById('openBricklinkTop');
    if(bricklinkInput && openTop){
      bricklinkInput.value = url2;
      openTop.href = url2;
    }
  });
}

// expose a helpful global for debugging
window._slots = slots;
// initialize UI state
updateAddButton();

// End of file

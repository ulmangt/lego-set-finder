// Simple client-side app to capture up to 3 photos, call Brickognize, and build a Bricklink "Appears In" URL.

const maxSlots = 3;
const photosEl = document.getElementById('photos');
const addPhotoBtn = document.getElementById('addPhoto');
const processAllBtn = document.getElementById('processAll');
const resultsEl = document.getElementById('results');
const proxyEndpoint = '/api/recognize'; // local proxy endpoint (server adds API key)

let colors = [];
// load static colors list (colors.json) once at startup
fetch('colors.json').then(r=>r.json()).then(c=>{
  colors = Array.isArray(c)?c:[];
  // create a datalist for quick selection
  const dl = document.createElement('datalist');
  dl.id = 'colorOptions';
  colors.forEach(cl => {
    const opt = document.createElement('option');
    // option value is "id — name" so users can search by id or name
    opt.value = `${cl.id} — ${cl.name}`;
    dl.appendChild(opt);
  });
  document.body.appendChild(dl);
}).catch(err=>{
  console.warn('Failed to load colors.json', err);
});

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
  colorLabel.textContent = 'Color (Bricklink colorID)';
  const colorInput = document.createElement('input');
  colorInput.type = 'text';
  colorInput.placeholder = 'e.g. 1 or select from list';
  // attach list populated from colors.json (datalist id 'colorOptions')
  colorInput.setAttribute('list','colorOptions');

  // color swatch next to input
  const colorSwatch = document.createElement('span');
  colorSwatch.style.display = 'inline-block';
  colorSwatch.style.width = '28px';
  colorSwatch.style.height = '20px';
  colorSwatch.style.marginLeft = '8px';
  colorSwatch.style.border = '1px solid #ccc';
  colorSwatch.style.verticalAlign = 'middle';
  colorSwatch.style.borderRadius = '4px';

  // when user selects or types a value, normalize to ID if possible and show swatch
  colorInput.addEventListener('change', (e)=>{
    // mark as user-selected only when the event was a real user action
    if(e && e.isTrusted){
      colorInput.dataset.userSelected = '1';
    }
    const val = colorInput.value.trim();
    if(!val) return;
    // if user picked an option like "id — name"
    const m = val.match(/^(\d+)\s*[\-–—]\s*(.*)$/);
    let id = null;
    if(m){ id = m[1]; }
    else if(/^[0-9]+$/.test(val)){ id = val; }
    else {
      // try to find by name (loose match)
      const found = colors.find(x=>x.name.toLowerCase()===val.toLowerCase());
      if(found) id = String(found.id);
    }
    if(id){
      colorInput.value = String(id);
      const found = colors.find(x=>String(x.id)===String(id));
      if(found && found.hex){ colorSwatch.style.backgroundColor = found.hex; }
      else { colorSwatch.style.backgroundColor = 'transparent'; }
    }
  });

  // add a color picker button that opens a swatch modal
  const pickBtn = document.createElement('button');
  pickBtn.className = 'small';
  pickBtn.textContent = 'Pick';
  pickBtn.style.marginLeft = '8px';
  pickBtn.addEventListener('click', (ev)=>{
    ev.preventDefault();
    openColorPicker({ colorInput, colorSwatch });
  });

  colorLabel.appendChild(colorInput);
  colorLabel.appendChild(colorSwatch);
  colorLabel.appendChild(pickBtn);

  // quantity controls for this slot (itemSeq)
  const qtyWrap = document.createElement('div');
  qtyWrap.style.display = 'flex';
  qtyWrap.style.alignItems = 'center';
  qtyWrap.style.gap = '8px';
  const qtyLabel = document.createElement('div');
  qtyLabel.textContent = 'Qty:';
  const qtyMinus = document.createElement('button');
  qtyMinus.className = 'small';
  qtyMinus.textContent = '−';
  const qtyDisplay = document.createElement('div');
  qtyDisplay.style.minWidth = '28px';
  qtyDisplay.style.textAlign = 'center';
  qtyDisplay.textContent = '1';
  const qtyPlus = document.createElement('button');
  qtyPlus.className = 'small';
  qtyPlus.textContent = '+';
  qtyWrap.appendChild(qtyLabel);
  qtyWrap.appendChild(qtyMinus);
  qtyWrap.appendChild(qtyDisplay);
  qtyWrap.appendChild(qtyPlus);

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
  meta.appendChild(qtyWrap);
  meta.appendChild(controls);
  meta.appendChild(status);

  slot.appendChild(preview);
  slot.appendChild(meta);

  const entry = { slot, preview, partInput, colorInput, retakeBtn, removeBtn, status, file, quantity: 1, qtyDisplay:null, qtyMinus:null, qtyPlus:null };

  // wire up qty buttons
  entry.qtyDisplay = qtyDisplay;
  entry.qtyMinus = qtyMinus;
  entry.qtyPlus = qtyPlus;
  qtyMinus.addEventListener('click', ()=>{
    entry.quantity = Math.max(1, entry.quantity - 1);
    entry.qtyDisplay.textContent = String(entry.quantity);
  });
  qtyPlus.addEventListener('click', ()=>{
    entry.quantity = Math.min(maxSlots, entry.quantity + 1);
    entry.qtyDisplay.textContent = String(entry.quantity);
  });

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
  // animation: add class then remove after animation ends
  entry.slot.classList.add('slot-enter');
  entry.slot.addEventListener('animationend', ()=>{
    entry.slot.classList.remove('slot-enter');
  }, { once: true });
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
      // keep quantity unchanged
      if(entry.qtyDisplay) entry.qtyDisplay.textContent = String(entry.quantity || 1);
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
      // set suggested color only if the user has not manually picked a color
      if(suggestion.color && !s.colorInput.dataset.userSelected){
        s.colorInput.value = suggestion.color;
        // trigger change so swatch updates (programmatic event will not mark as userSelected)
        s.colorInput.dispatchEvent(new Event('change'));
      }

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
  // set up itemNo/itemSeq/color for up to maxSlots
  for(let i=0;i<maxSlots;i++){
    const itemNo = (slots[i] && slots[i].partInput.value.trim()) || '';
    const colorID = (slots[i] && slots[i].colorInput.value.trim()) || '';
    const seq = (slots[i] && slots[i].quantity) ? String(slots[i].quantity) : '1';
    params.set(`itemNo${i+1}`, itemNo);
    params.set(`itemSeq${i+1}`, seq);
    params.set(`colorID${i+1}`, colorID);
  }
  params.set('in','S');
  const bricklinkUrl = 'https://www.bricklink.com/catalogItemIn.asp?' + params.toString();
  const bricklinkInput = document.getElementById('bricklinkUrlTop');
  const openTop = document.getElementById('openBricklinkTop');
  const containerTop = document.getElementById('bricklinkTopContainer');
  if(bricklinkInput && openTop && containerTop){
    bricklinkInput.value = bricklinkUrl;
    openTop.href = bricklinkUrl;
    containerTop.style.display = '';
    // scroll to top so results are visible on mobile
    window.scrollTo({ top: 0, behavior: 'smooth' });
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
    for(let i=0;i<maxSlots;i++){
      const itemNo = (slots[i] && slots[i].partInput.value.trim()) || '';
      const colorID = (slots[i] && slots[i].colorInput.value.trim()) || '';
      const seq = (slots[i] && slots[i].quantity) ? String(slots[i].quantity) : '1';
      params2.set(`itemNo${i+1}`, itemNo);
      params2.set(`itemSeq${i+1}`, seq);
      params2.set(`colorID${i+1}`, colorID);
    }
    params2.set('in','S');
    const url2 = 'https://www.bricklink.com/catalogItemIn.asp?' + params2.toString();
    const bricklinkInput = document.getElementById('bricklinkUrlTop');
    const openTop = document.getElementById('openBricklinkTop');
    if(bricklinkInput && openTop){
      bricklinkInput.value = url2;
      openTop.href = url2;
      // scroll to top so user sees the result
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  });
}

// expose a helpful global for debugging
window._slots = slots;
// color picker modal implementation
function openColorPicker({ colorInput, colorSwatch }){
  // build modal overlay
  const overlay = document.createElement('div');
  overlay.style.position = 'fixed';
  overlay.style.left = 0;
  overlay.style.top = 0;
  overlay.style.right = 0;
  overlay.style.bottom = 0;
  overlay.style.background = 'rgba(0,0,0,0.4)';
  overlay.style.display = 'flex';
  overlay.style.alignItems = 'center';
  overlay.style.justifyContent = 'center';
  overlay.style.zIndex = 9999;

  const panel = document.createElement('div');
  panel.style.width = 'min(720px, 96%)';
  panel.style.maxHeight = '80%';
  panel.style.overflow = 'auto';
  panel.style.background = '#fff';
  panel.style.padding = '12px';
  panel.style.borderRadius = '8px';
  panel.style.boxShadow = '0 8px 24px rgba(0,0,0,0.2)';

  const title = document.createElement('div');
  title.textContent = 'Pick a color';
  title.style.fontWeight = '600';
  title.style.marginBottom = '8px';
  panel.appendChild(title);

  // search box
  const search = document.createElement('input');
  search.type = 'search';
  search.placeholder = 'Filter colors by name or id...';
  search.style.width = '100%';
  search.style.marginBottom = '8px';
  panel.appendChild(search);

  const grid = document.createElement('div');
  grid.style.display = 'grid';
  grid.style.gridTemplateColumns = 'repeat(auto-fill, minmax(120px, 1fr))';
  grid.style.gap = '8px';

  function renderGrid(filter){
    grid.innerHTML = '';
    const list = colors.filter(c=>{
      if(!filter) return true;
      const f = filter.toLowerCase();
      return String(c.id).includes(f) || c.name.toLowerCase().includes(f);
    });
    list.forEach(c=>{
      const cell = document.createElement('button');
      cell.style.display = 'flex';
      cell.style.alignItems = 'center';
      cell.style.gap = '8px';
      cell.style.padding = '6px';
      cell.style.border = '1px solid #eee';
      cell.style.borderRadius = '6px';
      cell.style.background = '#fff';
      cell.style.cursor = 'pointer';
      cell.style.textAlign = 'left';

      const sw = document.createElement('span');
      sw.style.width = '36px';
      sw.style.height = '20px';
      sw.style.border = '1px solid #ccc';
      sw.style.borderRadius = '4px';
      sw.style.flexShrink = 0;
      sw.style.background = c.hex ? c.hex : 'transparent';

      const lbl = document.createElement('div');
      lbl.style.fontSize = '0.9rem';
      lbl.innerHTML = `<div style="font-weight:600">${c.id} — ${c.name}</div>`;

      cell.appendChild(sw);
      cell.appendChild(lbl);
      cell.addEventListener('click', ()=>{
        colorInput.value = String(c.id);
        colorInput.dataset.userSelected = '1';
        if(c.hex) colorSwatch.style.backgroundColor = c.hex; else colorSwatch.style.backgroundColor = 'transparent';
        document.body.removeChild(overlay);
      });
      grid.appendChild(cell);
    });
  }

  renderGrid('');
  search.addEventListener('input', ()=> renderGrid(search.value));

  panel.appendChild(grid);

  const closeRow = document.createElement('div');
  closeRow.style.display = 'flex';
  closeRow.style.justifyContent = 'flex-end';
  closeRow.style.marginTop = '8px';
  const closeBtn = document.createElement('button');
  closeBtn.textContent = 'Close';
  closeBtn.className = 'small ghost';
  closeBtn.addEventListener('click', ()=> document.body.removeChild(overlay));
  closeRow.appendChild(closeBtn);
  panel.appendChild(closeRow);

  overlay.appendChild(panel);
  document.body.appendChild(overlay);
}

// initialize UI state
updateAddButton();

// End of file

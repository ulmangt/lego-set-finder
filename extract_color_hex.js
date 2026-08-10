const fs = require('fs');
const path = require('path');

const htmlPath = path.resolve('C:/Users/geoff/Downloads/Color Guide _ BrickLink.html');
const colorsJsonPath = path.resolve(__dirname, 'colors.json');

if (!fs.existsSync(htmlPath)) {
  console.error('HTML file not found:', htmlPath);
  process.exit(1);
}
if (!fs.existsSync(colorsJsonPath)) {
  console.error('colors.json not found:', colorsJsonPath);
  process.exit(1);
}

const html = fs.readFileSync(htmlPath, 'utf8');
let colors = JSON.parse(fs.readFileSync(colorsJsonPath, 'utf8'));

// Build a map from id -> hex by scanning the HTML for data-testid entries and searching nearby for swatch hexes.
const idHexMap = {};
// primary id pattern observed in the saved HTML
const idRegex = /data-testid="color-(\d+)-detail"/g;
let match;
while ((match = idRegex.exec(html)) !== null) {
  const id = Number(match[1]);
  const idx = match.index;

  // expand search window substantially to be robust to different markup/layouts
  const window = 3000;
  const start = Math.max(0, idx - window);
  const end = Math.min(html.length, idx + window);
  const snippet = html.slice(start, end);

  // Try several targeted patterns in order of reliability
  const patterns = [
    /--bl-castor-table-swatch-with-image-background-color:\s*#([0-9A-Fa-f]{6})/i,
    /--bl-castor-table-swatch-background-color:\s*#([0-9A-Fa-f]{6})/i,
    /background-color:\s*#([0-9A-Fa-f]{6})/i,
    /style=["'][^"']*#([0-9A-Fa-f]{6})[^"']*["']/i,
    /fill:\s*#([0-9A-Fa-f]{6})/i,
    /stroke:\s*#([0-9A-Fa-f]{6})/i
  ];

  let found = null;
  for (const p of patterns) {
    const m = p.exec(snippet);
    if (m) {
      found = '#' + m[1].toUpperCase();
      break;
    }
  }

  // Fallback: find any #RRGGBB in the snippet and choose the one closest to the data-testid location
  if (!found) {
    const globalHex = /#([0-9A-Fa-f]{6})/g;
    let gm;
    const candidates = [];
    while ((gm = globalHex.exec(snippet)) !== null) {
      const pos = start + gm.index; // position in full html
      const dist = Math.abs(pos - idx);
      candidates.push({hex: '#' + gm[1].toUpperCase(), dist});
    }
    if (candidates.length) {
      candidates.sort((a,b)=>a.dist - b.dist);
      found = candidates[0].hex;
    }
  }

  if (found) idHexMap[id] = found;
}

// Additional pass: sometimes the page places swatches in a different area without the data-testid.
// Try to detect blocks like <div data-color-id="<id>" ... style="--bl-castor-table-swatch-...:#HEX">
const altRegex = /data-color-id="(\d+)"[^>]{0,2000}?--bl-castor-table-swatch-with-image-background-color:\s*#([0-9A-Fa-f]{6})/g;
while ((match = altRegex.exec(html)) !== null) {
  const id = Number(match[1]);
  const hex = '#' + match[2].toUpperCase();
  if (!idHexMap[id]) idHexMap[id] = hex;
}

// New pass: for any colors still missing, search by the color name text in the HTML and take the nearest hex code
const missingByName = colors.filter(c => !idHexMap[c.id]);
for (const c of missingByName) {
  // build a loose regex for the name (allow multiple whitespace and optional punctuation)
  const namePattern = c.name.replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&').replace(/\s+/g, '\\s+');
  const nameRegex = new RegExp(namePattern, 'i');
  const nm = nameRegex.exec(html);
  if (nm) {
    const nmIdx = nm.index;
    const window = 2000;
    const start = Math.max(0, nmIdx - window);
    const end = Math.min(html.length, nmIdx + window);
    const snippet = html.slice(start, end);
    // find any #RRGGBB in the snippet and pick the closest to the name occurrence
    const globalHex = /#([0-9A-Fa-f]{6})/g;
    let gm;
    const candidates = [];
    while ((gm = globalHex.exec(snippet)) !== null) {
      const pos = start + gm.index; // position in full html
      const dist = Math.abs(pos - nmIdx);
      candidates.push({hex: '#' + gm[1].toUpperCase(), dist});
    }
    if (candidates.length) {
      candidates.sort((a,b)=>a.dist - b.dist);
      idHexMap[c.id] = candidates[0].hex;
    }
  }
}

console.log('After name-based pass, hex entries for', Object.keys(idHexMap).length, 'colors');

let updated = 0;
colors = colors.map(c => {
  const hex = idHexMap[c.id];
  if (hex && c.hex !== hex) {
    updated++;
    return Object.assign({}, c, { hex });
  }
  return c;
});

if (updated === 0) {
  console.log('No updates to colors.json were necessary.');
} else {
  fs.writeFileSync(colorsJsonPath, JSON.stringify(colors, null, 2), 'utf8');
  console.log('Updated', updated, 'entries in', colorsJsonPath);
}

// For convenience, write a small output file listing id -> hex found and the ids still missing
const out = Object.keys(idHexMap).sort((a,b)=>a-b).map(id=>`${id}: ${idHexMap[id]}`).join('\n');
fs.writeFileSync(path.resolve(__dirname, 'extracted_color_hex.txt'), out, 'utf8');

const missing = colors.filter(c => !idHexMap[c.id]).map(c => c.id).sort((a,b)=>a-b);
fs.writeFileSync(path.resolve(__dirname, 'extracted_color_hex_missing.txt'), missing.join('\n'), 'utf8');

console.log('Wrote extracted_color_hex.txt with the raw mappings and extracted_color_hex_missing.txt with missing ids.');

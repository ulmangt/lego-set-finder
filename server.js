// server.js — local proxy and static server for Set Finder
// Usage:
//   BRICKOGNIZE_API_KEY=your_key node server.js
// Optional env vars:
//   PORT (default 3000)
//   HOST (default 0.0.0.0) — use 0.0.0.0 to expose on local network
//   BRICKOGNIZE_ENDPOINT (default https://api.brickognize.com/predict/parts/)
//   BRICKOGNIZE_API_KEY_HEADER (default x-api-key) — or Authorization to send Bearer <key>

const express = require('express');
const multer = require('multer');
const FormData = require('form-data');
const fetch = require('node-fetch');
const path = require('path');
const cors = require('cors');

const app = express();
const upload = multer({ storage: multer.memoryStorage() });

const PORT = process.env.PORT ? Number(process.env.PORT) : 3000;
const HOST = process.env.HOST || '0.0.0.0';
const BRICKOGNIZE_ENDPOINT = process.env.BRICKOGNIZE_ENDPOINT || 'https://api.brickognize.com/predict/parts/';
const BRICKOGNIZE_API_KEY = process.env.BRICKOGNIZE_API_KEY || '';
const BRICKOGNIZE_API_KEY_HEADER = process.env.BRICKOGNIZE_API_KEY_HEADER || 'x-api-key';

app.use(cors());
// Serve static frontend from current directory
app.use(express.static(path.join(__dirname)));

// Health
app.get('/_health', (req, res) => res.json({ ok: true }));

// Proxy endpoint to Brickognize. Accepts multipart/form-data with file field name 'query_image' (array) as specified in the OpenAPI docs (/predict/parts/).
// Forwards all form fields and files. Does not allow passing-through a client-supplied API key — server uses BRICKOGNIZE_API_KEY env var.
app.post('/api/recognize', upload.any(), async (req, res) => {
  try{
    /*
    if(!BRICKOGNIZE_API_KEY){
      return res.status(400).json({ error: 'Server not configured: set BRICKOGNIZE_API_KEY environment variable' });
    }
    */

    const form = new FormData();

    // append original text fields
    Object.keys(req.body || {}).forEach(k => {
      form.append(k, req.body[k]);
    });

    // append files
    (req.files || []).forEach((f)=>{
      // use originalname and buffer
      form.append(f.fieldname || 'image', f.buffer, { filename: f.originalname, contentType: f.mimetype });
    });

    const headers = Object.assign({}, form.getHeaders());
    // add API key header
    if(BRICKOGNIZE_API_KEY_HEADER.toLowerCase() === 'authorization'){
      headers['Authorization'] = 'Bearer ' + BRICKOGNIZE_API_KEY;
    } else {
      headers[BRICKOGNIZE_API_KEY_HEADER] = BRICKOGNIZE_API_KEY;
    }

    const upstream = await fetch(BRICKOGNIZE_ENDPOINT, { method: 'POST', body: form, headers });

    // forward status and content-type
    res.status(upstream.status);
    upstream.headers.forEach((value, name) => {
      // avoid hop-by-hop headers
      if(['transfer-encoding','content-length','connection'].includes(name.toLowerCase())) return;
      res.setHeader(name, value);
    });

    const buffer = await upstream.buffer();
    res.send(buffer);

  }catch(err){
    console.error('Proxy error', err);
    res.status(500).json({ error: 'proxy_failed', detail: String(err) });
  }
});

app.listen(PORT, HOST, ()=>{
  console.log(`Server listening on http://${HOST}:${PORT}/ (serving ${__dirname})`);
  console.log(`Proxying to Brickognize endpoint: ${BRICKOGNIZE_ENDPOINT}`);
});

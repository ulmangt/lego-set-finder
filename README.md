# Set Finder — Brickognize → Bricklink

A small single-page web app and local proxy that let you take 1–3 photos of individual LEGO pieces, identify the Bricklink piece ID (using the Brickognize API), and open Bricklink's "Appears In" page for those pieces.

This is a learning / experimental project created while exploring agentic coding tools.

Features
- Mobile-first single-page UI for taking photos with a phone camera
- Local Node.js proxy to forward photos to Brickognize while keeping the API key on the server
- Builds a Bricklink "Appears In" URL from identified piece and color IDs
- No user accounts or persistent storage — local only

How to run
1. Install dependencies:

   npm install

2. Copy the example env file and set your Brickognize API key in `.env`:

   Copy-Item .env.example .env   # PowerShell

   Edit `.env` and set `BRICKOGNIZE_API_KEY=your_key_here`.

3. Start the server (dev mode loads `.env` automatically):

   npm run start:dev

4. From a phone on the same Wi-Fi, open `http://<your-computer-ip>:3000/` and use the app.

Notes
- The Brickognize API key is stored in the server environment (`BRICKOGNIZE_API_KEY`) — it is not sent to or stored in the browser.
- If Brickognize changes their API, you may need to update the proxy `BRICKOGNIZE_ENDPOINT` in `.env`.

AI tools used
- This project was scaffolded and iteratively developed with the assistance of an AI coding assistant running in the Copilot CLI/VS Code environment.
- The AI helped generate frontend and backend code, suggestions for UI layout, and implementation details. The resulting code was reviewed and refined manually.

License
MIT

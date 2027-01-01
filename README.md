# Janitha Samaraweera, portfolio

Live at https://sjpjanitha.github.io/

A static site with no build step and no dependencies. GitHub Pages serves the files as they are.

| File | What it does |
| --- | --- |
| `index.html`, `style.css` | The page and its look |
| `dive.js` | Draws the sea and seabed (WebGL) from `seabed.webp`. `SURVEYS` lists the survey that runs at each stop |
| `site.js` | Soundings, the survey planner and page controls |
| `chat-facts.js` | Everything Ask Janitha, the chat assistant, knows. Edit the answers here |
| `chat.js` | The chat panel and the contact options |
| `fonts/` | Archivo, under the SIL Open Font License |

The assistant runs in the visitor's browser. Nothing typed into it is sent or stored.

After any change, raise the number after `?v=` on every file in `index.html` and in `dive.js`, so that browsers don't mix old and new files. Then run `node tests/page.mjs`. After changing `chat-facts.js`, also run `node tests/talks.mjs`. To look at the site on your own computer, run `python3 -m http.server` in this folder and open http://localhost:8000.

Seabed data: NOAA ETOPO1 and USGS, served as Terrain Tiles. Not for navigation.

© 2027 Janitha Samaraweera. All rights reserved, except the fonts.

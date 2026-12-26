# Jungle Survival — design notes

Kind: gaming (a game launch page). Main action: Play now.

## Direction
Dark jungle editorial. The game's own screenshots are the key art — full-bleed hero,
huge uppercase Archivo type, amber (#ffbe55) on deep jungle green (#07130b).
Restraint borrowed from the design-md refs (Linear/Vercel: one system, equal edges,
no decorative gradients); identity, palette and imagery are the game's own.
No 21st.dev/Skiper component was forced in — the page is static HTML/CSS/JS and
hand-built components fit better than React/Tailwind imports here.

## Tokens
- bg #07130b, panel #0e2413, line rgba(190,255,200,.14)
- ink #f2ecdd, muted #b9c9a8, amber #ffbe55, green #57b84d / #3c8f36
- Archivo 500–900 (Google Fonts), radius 18px, wrap 1180px

## Rules kept
- One section per screen-ish, equal wrap edges, no captions under images
- Hover lift/zoom micro-animations, reveal-on-scroll, counters; reduced-motion respected
- Landing loads no three.min.js; images lazy except hero
- Focus-visible rings, skip link, 44px+ targets, labelled controls, alt text

## Assets / licences
- All screenshots captured from the game itself (code-generated world, own work)
- Icons/OG image derived from game screenshots
- Fonts: Archivo (OFL, Google Fonts)
- No third-party components or stock assets; nothing to credit on the page

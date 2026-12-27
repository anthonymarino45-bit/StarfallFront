# Starfall Front

A sci-fi third-person battlefield game that runs in the browser. Capture command posts across 12 worlds, ride skimmers, pilot walkers, play as special characters, or fight for the whole map in Galaxy Conquest. All art and sound are generated in code.

## Play

Play in your browser: https://anthonymarino45-bit.github.io/StarfallFront/

Or download `StarfallFront.html` and double-click it. No install or server needed.

## Build from source

Needs [Node.js](https://nodejs.org).

```
npm install
npm run build   # writes StarfallFront.html
npm run dev     # same, with a local server that rebuilds on reload
```

The source is in `src/`. Built with three.js and esbuild.

## Play together

Up to 4 players on the same side, each on their own computer. Choose **Play together**, then **Host** to get a 5 character code. Friends choose **Play together**, type the code and press **Join**, before or during the battle. The host's computer runs the battle, so it has to stay open. Needs an internet connection. Everything else works offline.

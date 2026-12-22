# Eclipse Dark-to-Light Mode Toggle

An interactive, zero-dependency recreation of a liquid-glass **solar eclipse dark-to-light mode toggle**, powered by a custom WebGL silk wave shader and phased SVG icon morphing.

## Features

- **Liquid-Glass Toggle:** Translucent pill track and convex glass lens knob with Fresnel rim lighting, curved caustic highlights, and a warm golden eclipse halo.
- **Moon → Eclipse → Sun Morph:** SVG mask occluder glides seamlessly from a crescent moon into a centered solar eclipse ring with 8 emerging radial rays before inverting to a crisp sun icon.
- **WebGL Silk Wave Background:** Smooth, velvety metallic bronze-to-champagne satin drapes rendered in real time with a feathered radial light bloom originating from the knob center (includes a 2D canvas fallback).
- **Direction-Aware Choreography:** Separate pacing curves for **Dark → Light** (`950ms`) and **Light → Dark** (`1100ms`), so nightfall holds brightness until the eclipse midpoint before dimming inward.
- **Inspector HUD:** Toggle button, playback speed controls (`0.25×`, `0.5×`, `1×`), and a continuous phase scrubber (`0%`–`100%`) to freeze or inspect any frame. Supports click, pointer drag across the track, and `Space` / `Enter` keyboard shortcuts.

## Run Locally

Start any static server in the project directory:

```bash
python3 -m http.server 8765
```

Then open [http://localhost:8765](http://localhost:8765) (or open `index.html` directly in a browser).

## Files

- `index.html` — Layout, accessible `role="switch"` toggle markup, morphing SVG icon, and inspector HUD.
- `styles.css` — Glassmorphism styling driven live by `--p`, `--light`, and `--eclipse` CSS variables.
- `shader.js` — `SilkWaveRenderer` WebGL fragment shader (plus 2D canvas fallback).
- `main.js` — Direction-aware phased choreography engine, pointer drag, and HUD controls.

(() => {
  const root = document.documentElement;
  const canvas = document.getElementById("bg-canvas");
  const toggleBtn = document.getElementById("theme-toggle");
  const knobEl = document.getElementById("toggle-knob");
  const trackSunEl = document.getElementById("track-sun");
  const trackMoonEl = document.getElementById("track-moon");

  const maskOccluder = document.getElementById("mask-occluder");
  const coronaRing = document.getElementById("corona-ring");
  const celestialDisc = document.getElementById("celestial-disc");
  const sunRaysGroup = document.getElementById("sun-rays");
  const rayLines = Array.from(sunRaysGroup.querySelectorAll("line"));

  const hudToggleBtn = document.getElementById("hud-toggle-btn");
  const speedBtns = Array.from(document.querySelectorAll(".speed-btn"));
  const scrubber = document.getElementById("scrubber");
  const phaseLabel = document.getElementById("phase-label");
  const phasePct = document.getElementById("phase-pct");

  const renderer = new SilkWaveRenderer(canvas);

  // ===== Math helpers =====
  const clamp = (v, min = 0, max = 1) => Math.min(max, Math.max(min, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const smoothstep = (e0, e1, x) => {
    const t = clamp((x - e0) / (e1 - e0));
    return t * t * (3 - 2 * t);
  };
  const easeInOutSine = (t) => 0.5 - 0.5 * Math.cos(t * Math.PI);

  const mixRGB = (c1, c2, t) => {
    const r = Math.round(lerp(c1[0], c2[0], t));
    const g = Math.round(lerp(c1[1], c2[1], t));
    const b = Math.round(lerp(c1[2], c2[2], t));
    return `rgb(${r}, ${g}, ${b})`;
  };

  // Precompute ray unit vectors around (32, 32)
  const rayDirs = rayLines.map((line) => {
    const deg = parseFloat(line.dataset.angle || "0");
    const rad = ((deg - 90) * Math.PI) / 180;
    return {
      el: line,
      cos: Math.cos(rad),
      sin: Math.sin(rad),
    };
  });

  // ===== State =====
  const BASE_DURATION_TO_LIGHT_MS = 950;
  const BASE_DURATION_TO_DARK_MS = 1100;
  let speedMultiplier = 1;
  let progress = 0; // 0 = dark (knob right), 1 = light (knob left)
  let targetProgress = 0;
  let curveMode = "toLight"; // "toLight" | "toDark"
  let anim = null; // { from, to, startTime, duration }
  let maxTravelX = 0;
  let lastChecked = false;
  let startClock = performance.now();

  // Drag tracking
  let dragState = null;
  let suppressClick = false;

  const measureGeometry = () => {
    const trackRect = toggleBtn.getBoundingClientRect();
    const knobSize = knobEl.offsetWidth;
    const padLeft = parseFloat(getComputedStyle(knobEl).left) || 10;
    maxTravelX = Math.max(0, trackRect.width - knobSize - padLeft * 2);
  };

  const getPhaseName = (p) => {
    if (curveMode === "toDark") {
      const q = 1 - p;
      if (q < 0.04) return "Light";
      if (q < 0.36) return "Transit";
      if (q < 0.58) return "Eclipse";
      if (q < 0.96) return "Nightfall";
      return "Dark";
    }
    if (p < 0.04) return "Dark";
    if (p < 0.36) return "Transit";
    if (p < 0.56) return "Eclipse";
    if (p < 0.70) return "Sun Rays";
    if (p < 0.96) return "Light Bloom";
    return "Light";
  };

  // ===== Continuous Phased Choreography driven by p ∈ [0, 1] & curveMode =====
  const applyChoreography = (p, timeSec) => {
    const clampedP = clamp(p);

    // 1. Knob travel: p=0 -> RIGHT (maxTravelX), p=1 -> LEFT (0)
    // easeInOutSine sits dead center at p=0.50
    const knobEase = easeInOutSine(clampedP);
    const knobX = lerp(maxTravelX, 0, knobEase);

    // Subtle organic press/stretch swell right around eclipse midpoint
    const swell = Math.sin(clampedP * Math.PI) * 0.032;
    const knobScale = dragState && dragState.moved ? 1.03 : 1 + swell;

    const white = [255, 255, 255];
    const warmGold = [255, 232, 184];
    const charcoal = [31, 30, 28];

    let eclipseGlow;
    let raysT;
    let localLight;
    let waveRadius;
    let waveEnergy;
    let lightMix;
    let occCx;
    let occCy;
    let occR;
    let occOpacity;
    let discR;
    let discColor;
    let rayColor;
    let rayStrokeWidth;
    let innerR;
    let outerR;
    let leftSunOpacity;
    let rightMoonOpacity;

    if (curveMode === "toDark") {
      // Direction-aware Light -> Dark choreography (q=0 Light -> q=1 Dark)
      const q = 1 - clampedP;

      // Sun rays retract smoothly before eclipse (q = 0.06 -> 0.34)
      raysT = 1 - smoothstep(0.06, 0.34, q);

      // Solid sun expands into eclipsed ring (q = 0.24 -> 0.48)
      const discExpandT = smoothstep(0.24, 0.48, q);
      discR = lerp(8.2, 11.5, discExpandT);

      const occluderGrowT = smoothstep(0.28, 0.48, q);
      const moonOpenT = smoothstep(0.54, 0.92, q);

      occCx = lerp(32.0, 38.5, moonOpenT);
      occCy = lerp(32.0, 26.5, moonOpenT);
      occR = q < 0.54
        ? lerp(0.0, 10.25, occluderGrowT)
        : lerp(10.25, 10.6, moonOpenT);
      occOpacity = smoothstep(0.24, 0.38, q);

      // Eclipse golden halo peaks cleanly at midpoint (q ≈ 0.52 - 0.64)
      eclipseGlow = smoothstep(0.30, 0.52, q) * (1 - smoothstep(0.64, 0.86, q));

      // Icon polarity & colors
      const toGoldT = smoothstep(0.32, 0.52, q);
      const toWhiteT = smoothstep(0.64, 0.88, q);
      discColor = q < 0.56
        ? mixRGB(charcoal, warmGold, toGoldT)
        : mixRGB(warmGold, white, toWhiteT);
      rayColor = mixRGB(charcoal, warmGold, toGoldT);
      rayStrokeWidth = lerp(2.6, 2.2, toGoldT);
      innerR = lerp(12.6, 14.0, toGoldT);
      outerR = lerp(14.0, 19.6, raysT);

      // Keep glass pill bright until eclipse begins, then dim smoothly
      localLight = 1 - smoothstep(0.46, 0.78, q);

      // Smooth inward twilight contraction after eclipse (q = 0.38 -> 0.98)
      const darkWaveLinear = clamp((q - 0.38) / 0.60);
      const waveT = 1 - easeInOutSine(darkWaveLinear);
      waveRadius = lerp(-0.36, 1.44, waveT);
      waveEnergy = Math.sin(darkWaveLinear * Math.PI) * 0.75;
      lightMix = 1 - smoothstep(0.0, 0.08, darkWaveLinear);

      // Static track icons crossfade opposite the knob
      rightMoonOpacity = 0.52 * (1 - smoothstep(0.18, 0.48, q));
      leftSunOpacity = 0.24 * smoothstep(0.62, 0.92, q);
    } else {
      // Original Dark -> Light choreography (p=0 Dark -> p=1 Light)
      const eclipseMorphT = smoothstep(0.0, 0.46, clampedP);

      // Eclipse glow bell peaking cleanly around 46%–62%
      const glowIn = smoothstep(0.18, 0.46, clampedP);
      const glowOut = 1 - smoothstep(0.62, 0.80, clampedP);
      eclipseGlow = glowIn * glowOut;

      // Sun rays emergence (0.48 -> 0.63) while knob glass is still dark for crisp contrast
      raysT = smoothstep(0.48, 0.63, clampedP);

      // Icon polarity inversion & disc fill (0.64 -> 0.78)
      const polarityT = smoothstep(0.64, 0.78, clampedP);

      // Local glass pill illumination (0.63 -> 0.84) — keeps knob dark at 62% so golden rays pop!
      localLight = smoothstep(0.63, 0.84, clampedP);

      // Feathered radial background light wave (0.56 -> 1.00)
      const waveLinear = clamp((clampedP - 0.56) / 0.44);
      const waveT = easeInOutSine(waveLinear);
      waveRadius = lerp(-0.36, 1.44, waveT);
      waveEnergy = Math.sin(waveLinear * Math.PI);
      lightMix = smoothstep(0.92, 1.0, clampedP);

      // Animate SVG mask occluder: crescent cutout -> centered eclipse ring -> solid sun
      occCx = lerp(38.5, 32.0, eclipseMorphT);
      occCy = lerp(26.5, 32.0, eclipseMorphT);
      occR = clampedP < 0.64
        ? lerp(10.6, 10.25, eclipseMorphT)
        : lerp(10.25, 0.0, polarityT);
      occOpacity = 1 - smoothstep(0.68, 0.80, clampedP);

      // Tighten celestial disc radius slightly as eclipsed ring fills into crisp sun core
      discR = lerp(11.5, 8.2, polarityT);

      // Icon color transition: crisp white -> warm golden-ivory -> dark charcoal
      discColor = clampedP < 0.64
        ? mixRGB(white, warmGold, eclipseGlow * 0.65)
        : mixRGB(warmGold, charcoal, smoothstep(0.64, 0.78, clampedP));

      rayColor = mixRGB(warmGold, charcoal, smoothstep(0.64, 0.78, clampedP));
      rayStrokeWidth = lerp(2.2, 2.6, polarityT);

      innerR = lerp(14.0, 12.6, polarityT);
      outerR = lerp(14.5, 21.8, raysT) - polarityT * 2.2;

      // Static track icons fade gracefully opposite the knob
      leftSunOpacity = 0.24 * (1 - smoothstep(0.25, 0.65, clampedP));
      rightMoonOpacity = 0.52 * smoothstep(0.72, 0.95, clampedP);
    }

    // Update CSS custom properties
    root.style.setProperty("--p", clampedP.toFixed(4));
    root.style.setProperty("--light", localLight.toFixed(4));
    root.style.setProperty("--eclipse", eclipseGlow.toFixed(4));
    root.style.setProperty("--knob-x", `${knobX.toFixed(2)}px`);
    root.style.setProperty("--knob-scale", knobScale.toFixed(4));

    maskOccluder.setAttribute("cx", occCx.toFixed(2));
    maskOccluder.setAttribute("cy", occCy.toFixed(2));
    maskOccluder.setAttribute("r", Math.max(0, occR).toFixed(2));
    maskOccluder.setAttribute("opacity", occOpacity.toFixed(3));

    celestialDisc.setAttribute("r", discR.toFixed(2));
    celestialDisc.setAttribute("fill", discColor);

    // Golden eclipse corona halo ring
    const coronaScaleR = lerp(11.5, 11.9, eclipseGlow);
    coronaRing.setAttribute("r", coronaScaleR.toFixed(2));
    coronaRing.setAttribute("stroke-width", lerp(1.2, 2.2, eclipseGlow).toFixed(2));
    coronaRing.setAttribute("opacity", (eclipseGlow * 0.95).toFixed(3));

    // 8 radial sun rays
    sunRaysGroup.setAttribute("stroke", rayColor);
    sunRaysGroup.setAttribute("opacity", raysT.toFixed(3));
    sunRaysGroup.setAttribute("stroke-width", rayStrokeWidth.toFixed(2));

    for (let i = 0; i < rayDirs.length; i++) {
      const { el, cos, sin } = rayDirs[i];
      el.setAttribute("x1", (32 + cos * innerR).toFixed(2));
      el.setAttribute("y1", (32 + sin * innerR).toFixed(2));
      el.setAttribute("x2", (32 + cos * Math.max(innerR + 0.5, outerR)).toFixed(2));
      el.setAttribute("y2", (32 + sin * Math.max(innerR + 0.5, outerR)).toFixed(2));
    }

    trackSunEl.style.opacity = leftSunOpacity.toFixed(3);
    trackMoonEl.style.opacity = rightMoonOpacity.toFixed(3);

    // Sync ARIA checked state once crossing midpoint
    const isChecked = clampedP >= 0.5;
    if (isChecked !== lastChecked) {
      lastChecked = isChecked;
      toggleBtn.setAttribute("aria-checked", String(isChecked));
    }

    // Sync inspector HUD
    scrubber.value = String(Math.round(clampedP * 1000));
    phaseLabel.textContent = getPhaseName(clampedP);
    phasePct.textContent = `${Math.round(clampedP * 100)}%`;

    // Measure knob's live screen center for WebGL radial light bloom origin
    const knobRect = knobEl.getBoundingClientRect();
    const originX = (knobRect.left + knobRect.width * 0.5) / Math.max(window.innerWidth, 1);
    const originY = 1 - (knobRect.top + knobRect.height * 0.5) / Math.max(window.innerHeight, 1);

    renderer.render({
      time: timeSec,
      originX,
      originY,
      lightRadius: waveRadius,
      lightMix,
      waveEnergy,
    });
  };

  // ===== Animation Loop =====
  const startTransition = (to) => {
    const clampedTo = clamp(to);
    const dist = Math.abs(clampedTo - progress);
    if (dist < 0.001) {
      progress = clampedTo;
      targetProgress = clampedTo;
      anim = null;
      return;
    }

    // Only switch curve mode when starting near an endpoint to guarantee zero pop on mid-flight reversal
    if (progress <= 0.05 && clampedTo > progress) {
      curveMode = "toLight";
    } else if (progress >= 0.95 && clampedTo < progress) {
      curveMode = "toDark";
    }

    const baseDuration =
      clampedTo < progress ? BASE_DURATION_TO_DARK_MS : BASE_DURATION_TO_LIGHT_MS;

    targetProgress = clampedTo;
    anim = {
      from: progress,
      to: clampedTo,
      startTime: performance.now(),
      duration: Math.max(120, (baseDuration / speedMultiplier) * Math.max(0.35, dist)),
    };
  };

  const toggleTheme = () => {
    const next = targetProgress >= 0.5 ? 0 : 1;
    startTransition(next);
  };

  const tick = (now) => {
    if (anim) {
      const elapsed = now - anim.startTime;
      const t = clamp(elapsed / anim.duration);
      progress = lerp(anim.from, anim.to, t);
      if (t >= 1) {
        progress = anim.to;
        anim = null;
      }
    }

    const timeSec = (now - startClock) * 0.001;
    applyChoreography(progress, timeSec);
    requestAnimationFrame(tick);
  };

  // ===== Event Handlers =====
  toggleBtn.addEventListener("click", (e) => {
    if (suppressClick) {
      suppressClick = false;
      e.preventDefault();
      return;
    }
    toggleTheme();
  });

  // Pointer drag scrubbing directly on the toggle track / knob
  toggleBtn.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    toggleBtn.setPointerCapture(e.pointerId);
    anim = null;
    if (progress <= 0.05) {
      curveMode = "toLight";
    } else if (progress >= 0.95) {
      curveMode = "toDark";
    }
    dragState = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startProgress: progress,
      moved: false,
    };
  });

  toggleBtn.addEventListener("pointermove", (e) => {
    if (!dragState || dragState.pointerId !== e.pointerId) return;
    const dx = e.clientX - dragState.startX;
    if (!dragState.moved && Math.abs(dx) > 5) {
      dragState.moved = true;
    }
    if (dragState.moved && maxTravelX > 0) {
      // Moving LEFT (negative dx) increases progress toward Light (1)
      progress = clamp(dragState.startProgress - dx / maxTravelX);
      targetProgress = progress >= 0.5 ? 1 : 0;
    }
  });

  const endDrag = (e) => {
    if (!dragState || dragState.pointerId !== e.pointerId) return;
    const wasMoved = dragState.moved;
    dragState = null;

    if (wasMoved) {
      suppressClick = true;
      startTransition(progress >= 0.5 ? 1 : 0);
      // Clear suppressClick next macrotask in case pointerup doesn't fire click
      setTimeout(() => {
        suppressClick = false;
      }, 60);
    }
  };

  toggleBtn.addEventListener("pointerup", endDrag);
  toggleBtn.addEventListener("pointercancel", endDrag);

  // HUD controls
  hudToggleBtn.addEventListener("click", toggleTheme);

  speedBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      speedMultiplier = parseFloat(btn.dataset.speed || "1");
      speedBtns.forEach((b) => b.classList.toggle("is-active", b === btn));
    });
  });

  scrubber.addEventListener("input", () => {
    anim = null;
    progress = clamp(parseFloat(scrubber.value) / 1000);
    targetProgress = progress >= 0.5 ? 1 : 0;
  });

  // Global keyboard shortcut: Space toggles unless interacting with range input or button
  window.addEventListener("keydown", (e) => {
    if (e.code !== "Space") return;
    const tag = document.activeElement?.tagName;
    if (tag === "INPUT" || tag === "BUTTON") return;
    e.preventDefault();
    toggleTheme();
  });

  window.addEventListener("resize", () => {
    measureGeometry();
    renderer.resize();
  });

  // Initialize
  measureGeometry();
  applyChoreography(0, 0);
  requestAnimationFrame(tick);
})();

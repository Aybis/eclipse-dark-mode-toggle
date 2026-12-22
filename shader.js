/* WebGL brushed metallic silk ribbon shader with feathered radial light bloom.
 * Includes a graceful 2D Canvas fallback when WebGL is unavailable.
 */

class SilkWaveRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.gl = null;
    this.program = null;
    this.uniforms = {};
    this.ctx2d = null;
    this.width = 1;
    this.height = 1;
    this.dpr = 1;

    this.state = {
      time: 0,
      originX: 0.5,
      originY: 0.5,
      lightRadius: -0.4,
      lightMix: 0,
      waveEnergy: 0,
    };

    this._initGL();
    this.resize();
  }

  _initGL() {
    const gl =
      this.canvas.getContext("webgl", { antialias: true, alpha: false }) ||
      this.canvas.getContext("experimental-webgl", { antialias: true, alpha: false });

    if (!gl) {
      this.ctx2d = this.canvas.getContext("2d");
      return;
    }

    const vertexSrc = `
      attribute vec2 aPosition;
      varying vec2 vUv;
      void main() {
        vUv = aPosition * 0.5 + 0.5;
        gl_Position = vec4(aPosition, 0.0, 1.0);
      }
    `;

    const fragmentSrc = `
      precision highp float;

      varying vec2 vUv;

      uniform vec2 uResolution;
      uniform float uTime;
      uniform vec2 uWaveOrigin;
      uniform float uLightRadius;
      uniform float uLightMix;
      uniform float uWaveEnergy;

      // Smooth ridge fold shaping function with crisp satin crest
      float ridge(float d, float sharpness) {
        return exp(-d * d * sharpness);
      }

      // Sculptural diagonal metallic silk ribbon heightfield (100% smooth, zero high-freq grain)
      float silkHeight(vec2 p, float t) {
        // Gentle slow breathing motion
        float drift = sin(t * 0.22) * 0.024;
        float drift2 = cos(t * 0.17) * 0.020;

        // Primary broad diagonal silk drape sweeping from upper-left to lower-right
        float c1 = p.y - (0.32 - p.x * 0.56 + 0.16 * sin(p.x * 1.95 + 0.50 + drift));
        float fold1 = ridge(c1, 3.8) * 1.05;
        float crest1 = ridge(c1 - 0.02, 24.0) * 0.28;

        // Secondary sweeping ribbon curving across the bottom-left toward mid-right
        float c2 = p.y - (-0.36 + 0.34 * sin(p.x * 1.32 - 0.32 + drift2) + p.x * 0.22);
        float fold2 = ridge(c2, 3.2) * 0.96;
        float crest2 = ridge(c2 + 0.015, 20.0) * 0.24;

        // Tertiary gentle upper-right counter-swell avoiding sharp X-intersections
        float c3 = p.y - (0.66 + 0.24 * cos(p.x * 1.55 - 0.5 - drift) - p.x * 0.38);
        float fold3 = ridge(c3, 4.5) * 0.62;

        // Broad undulating silk swell underneath the ribbons
        float swell =
          0.18 * sin(p.x * 1.8 + p.y * 1.5 + t * 0.14) +
          0.12 * cos(p.x * 2.4 - p.y * 2.0 - t * 0.11);

        return fold1 + fold2 + fold3 + crest1 + crest2 + swell;
      }

      // Soft velvety satin rim highlights along fold crests
      float crestLines(vec2 p, float t) {
        float drift = sin(t * 0.22) * 0.024;
        float drift2 = cos(t * 0.17) * 0.020;

        float c1 = p.y - (0.32 - p.x * 0.56 + 0.16 * sin(p.x * 1.95 + 0.50 + drift));
        float c2 = p.y - (-0.36 + 0.34 * sin(p.x * 1.32 - 0.32 + drift2) + p.x * 0.22);
        float c3 = p.y - (0.66 + 0.24 * cos(p.x * 1.55 - 0.5 - drift) - p.x * 0.38);

        float l1 = exp(-c1 * c1 * 38.0) * 0.72;
        float l2 = exp(-c2 * c2 * 34.0) * 0.62;
        float l3 = exp(-c3 * c3 * 42.0) * 0.38;

        return clamp(l1 + l2 + l3, 0.0, 1.0);
      }

      void main() {
        float aspect = uResolution.x / max(uResolution.y, 1.0);
        vec2 p = (vUv - 0.5) * vec2(aspect, 1.0) * 1.12;

        // Smooth finite-difference surface normal for velvety satin shading
        float eps = 0.012;
        float hC = silkHeight(p, uTime);
        float hX = silkHeight(p + vec2(eps, 0.0), uTime);
        float hY = silkHeight(p + vec2(0.0, eps), uTime);
        vec3 N = normalize(vec3((hC - hX) / eps * 0.36, (hC - hY) / eps * 0.36, 1.0));

        // Dual directional studio lighting matching metallic satin photography
        vec3 V = vec3(0.0, 0.0, 1.0);
        vec3 L1 = normalize(vec3(-0.46, 0.60, 0.76));
        vec3 H1 = normalize(L1 + V);
        vec3 L2 = normalize(vec3(0.64, -0.40, 0.66));
        vec3 H2 = normalize(L2 + V);

        float diff1 = max(dot(N, L1), 0.0);
        float spec1 = pow(max(dot(N, H1), 0.0), 16.0);
        float sheen1 = pow(max(dot(N, H1), 0.0), 4.2);

        float diff2 = max(dot(N, L2), 0.0);
        float spec2 = pow(max(dot(N, H2), 0.0), 12.0);
        float sheen2 = pow(max(dot(N, H2), 0.0), 3.8);

        float ribbonLine = crestLines(p, uTime);

        // Edge vignette for dramatic depth around the centered glass pill
        float cornerDist = length((vUv - 0.5) * vec2(1.08, 1.12));
        float darkVig = smoothstep(1.22, 0.16, cornerDist);
        float lightVig = smoothstep(1.36, 0.12, cornerDist);

        // === DARK PALETTE: deep obsidian charcoal, smoky bronze, warm champagne crests ===
        vec3 darkTrough = vec3(0.025, 0.021, 0.018);
        vec3 darkMid = vec3(0.18, 0.142, 0.104);
        vec3 darkSpec = vec3(0.84, 0.74, 0.60);
        vec3 darkRim = vec3(0.96, 0.88, 0.74);

        float dTone = clamp(hC * 0.34 + sheen1 * 0.32 + sheen2 * 0.22 + diff1 * 0.14, 0.0, 1.0);
        vec3 darkColor = mix(darkTrough, darkMid, smoothstep(0.10, 0.82, dTone));
        darkColor += darkSpec * (spec1 * 0.42 + spec2 * 0.28);
        darkColor += darkRim * ribbonLine * 0.26;
        darkColor *= (0.48 + 0.58 * darkVig);

        // === LIGHT PALETTE: rich taupe-silver troughs, pearl satin midtones, ivory crests ===
        vec3 lightTrough = vec3(0.46, 0.42, 0.38);
        vec3 lightMid = vec3(0.75, 0.71, 0.66);
        vec3 lightIvory = vec3(0.95, 0.94, 0.91);
        vec3 lightEdge = vec3(0.99, 0.98, 0.96);

        float lTone = clamp(hC * 0.32 + sheen1 * 0.34 + sheen2 * 0.24 + diff1 * 0.16 + diff2 * 0.06, 0.0, 1.0);
        vec3 lightColor = mix(lightTrough, lightMid, smoothstep(0.08, 0.68, lTone));
        lightColor = mix(lightColor, lightIvory, smoothstep(0.60, 1.0, lTone + spec1 * 0.26 + spec2 * 0.16));
        lightColor += lightEdge * ribbonLine * 0.12;
        lightColor *= (0.78 + 0.24 * lightVig);

        // Soft-knee highlight compression so light crests never blow out to flat white
        lightColor = lightColor / (1.0 + max(lightColor - vec3(0.85), vec3(0.0)) * 0.65);

        // === FEATHERED RADIAL ILLUMINATION WAVE FROM KNOB ===
        vec2 originVec = (vUv - uWaveOrigin) * vec2(aspect, 1.0);
        float dist = length(originVec);
        float feather = 0.34;
        float radialLight = smoothstep(uLightRadius + feather, uLightRadius - feather, dist);

        // Combine smooth radial wave with global settle endpoints
        float lightFactor = clamp(mix(radialLight, uLightMix, uLightMix * uLightMix * 0.15), 0.0, 1.0);
        if (uLightRadius <= -feather) {
          lightFactor = 0.0;
        }
        if (uLightMix >= 0.999) {
          lightFactor = 1.0;
        }

        vec3 color = mix(darkColor, lightColor, lightFactor);

        // Warm golden wavefront glow riding the expanding light edge
        float frontGlow = exp(-pow((dist - uLightRadius) / 0.18, 2.0));
        color += vec3(1.0, 0.91, 0.72) * frontGlow * uWaveEnergy * 0.20;

        // Subtle anti-banding dither
        float dither = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
        color += dither * 0.004;

        gl_FragColor = vec4(clamp(color, 0.0, 1.0), 1.0);
      }
    `;

    const vs = this._compileShader(gl, gl.VERTEX_SHADER, vertexSrc);
    const fs = this._compileShader(gl, gl.FRAGMENT_SHADER, fragmentSrc);
    if (!vs || !fs) {
      this.ctx2d = this.canvas.getContext("2d");
      return;
    }

    const program = gl.createProgram();
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);

    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      console.error("Shader link error:", gl.getProgramInfoLog(program));
      this.ctx2d = this.canvas.getContext("2d");
      return;
    }

    const quadBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, quadBuffer);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
      gl.STATIC_DRAW
    );

    const aPos = gl.getAttribLocation(program, "aPosition");
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

    gl.useProgram(program);
    this.gl = gl;
    this.program = program;
    this.uniforms = {
      uResolution: gl.getUniformLocation(program, "uResolution"),
      uTime: gl.getUniformLocation(program, "uTime"),
      uWaveOrigin: gl.getUniformLocation(program, "uWaveOrigin"),
      uLightRadius: gl.getUniformLocation(program, "uLightRadius"),
      uLightMix: gl.getUniformLocation(program, "uLightMix"),
      uWaveEnergy: gl.getUniformLocation(program, "uWaveEnergy"),
    };
  }

  _compileShader(gl, type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      console.error("Shader compile error:", gl.getShaderInfoLog(shader));
      gl.deleteShader(shader);
      return null;
    }
    return shader;
  }

  resize() {
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = Math.max(window.innerWidth, 1);
    this.height = Math.max(window.innerHeight, 1);
    this.canvas.width = Math.round(this.width * this.dpr);
    this.canvas.height = Math.round(this.height * this.dpr);

    if (this.gl) {
      this.gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    }
  }

  render(nextState) {
    Object.assign(this.state, nextState);

    if (this.gl && this.program) {
      const gl = this.gl;
      gl.useProgram(this.program);
      gl.uniform2f(this.uniforms.uResolution, this.canvas.width, this.canvas.height);
      gl.uniform1f(this.uniforms.uTime, this.state.time);
      gl.uniform2f(this.uniforms.uWaveOrigin, this.state.originX, this.state.originY);
      gl.uniform1f(this.uniforms.uLightRadius, this.state.lightRadius);
      gl.uniform1f(this.uniforms.uLightMix, this.state.lightMix);
      gl.uniform1f(this.uniforms.uWaveEnergy, this.state.waveEnergy);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
      return;
    }

    // 2D Canvas fallback if WebGL is unavailable
    if (this.ctx2d) {
      const ctx = this.ctx2d;
      const w = this.canvas.width;
      const h = this.canvas.height;
      const m = this.state.lightMix;

      const grad = ctx.createRadialGradient(
        this.state.originX * w,
        (1 - this.state.originY) * h,
        Math.max(0, this.state.lightRadius * Math.min(w, h) * 0.6),
        w * 0.5,
        h * 0.5,
        Math.hypot(w, h) * 0.7
      );
      const l = Math.round(28 + m * 208);
      grad.addColorStop(0, `rgb(${l + 12}, ${l + 8}, ${l})`);
      grad.addColorStop(1, `rgb(${Math.round(14 + m * 120)}, ${Math.round(12 + m * 112)}, ${Math.round(10 + m * 102)})`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
    }
  }
}

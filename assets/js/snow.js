/*
 * Snow mode (Advent 2026, day 15).
 *
 * A switch (#snowToggle) flips the `snow` class on <html> and the page becomes
 * a field of snow. The cursor ploughs through it, leaving a groove with snow
 * pushed up along its edges, and the snow slowly fills back in.
 *
 * How it works: the cursor's path is kept as short segments in page
 * coordinates. Each frame they're stamped into a small height map (how deep is
 * the groove, how high is the ridge beside it), then a second pass lights that
 * height map from the top left. The canvas sits behind the content and scrolls
 * with the page, so prints stay where they were made.
 */
(function () {
  var toggle = document.getElementById('snowToggle');
  if (!toggle) return;

  /* ---------- Feel ---------- */
  var WIDE = 15, NARROW = 9;  // groove radius in px: slow drags press wider, fast ones skim
  var FAST = 2400;            // px/s at which the groove is at its narrowest
  var FOLLOW = 30;            // how tightly the groove tracks the cursor, per second
  var HOLD = 2.5;             // seconds a print stays crisp
  var LIFE = 8;               // seconds until the snow has filled it in
  var SPREAD = 2.9;           // how far loose crumbs scatter, in groove radii
  var MAX_SEGMENTS = 3000;
  var FADE_MS = 400;          // matches .snow-field's opacity transition

  var root = document.documentElement;
  var on = root.classList.contains('snow');
  var canvas, gl, res;        // res: GL programs, buffers and textures
  var failed = false;

  // The canvas covers the viewport plus half a screen either side, at `top` px
  // down the page. It only moves when scrolling gets near its edge.
  var W = 0, H = 0, top = 0, scale = 1;

  var segments = [];          // {x0,y0,r0,t0, x1,y1,r1,t1} in page px / seconds
  var data = new Float32Array(MAX_SEGMENTS * 8);
  var raf = 0, lastT = 0, offTimer = 0;
  var dirty = null;           // area drawn last frame that needs repainting

  var pen = { down: false, x: 0, y: 0, tx: 0, ty: 0, px: 0, py: 0, r: WIDE, node: null };

  /* ---------- Shaders ---------- */
  // Pass 1: stamp one segment. R = groove depth, G = ridge height, B = loose crumbs.
  var STAMP_VS = `#version 300 es
    layout(location=0) in vec2 corner;
    layout(location=1) in vec4 a;   // x, y, radius, age
    layout(location=2) in vec4 b;
    uniform vec2 size; uniform float top; uniform float spread;
    out vec2 p; flat out vec4 va; flat out vec4 vb;
    void main() {
      vec2 d = b.xy - a.xy;
      float len = length(d);
      vec2 u = len > 0.001 ? d / len : vec2(1.0, 0.0);
      float pad = max(a.z, b.z) * spread;
      p = mix(a.xy - u * pad, b.xy + u * pad, corner.x) + vec2(-u.y, u.x) * pad * (corner.y * 2.0 - 1.0);
      va = a; vb = b;
      gl_Position = vec4(p.x / size.x * 2.0 - 1.0, 1.0 - (p.y - top) / size.y * 2.0, 0.0, 1.0);
    }`;
  var STAMP_FS = `#version 300 es
    precision highp float;
    in vec2 p; flat in vec4 va; flat in vec4 vb;
    uniform float hold; uniform float life; uniform float spread;
    out vec4 o;
    void main() {
      vec2 d = vb.xy - va.xy;
      float k = clamp(dot(p - va.xy, d) / max(dot(d, d), 0.0001), 0.0, 1.0);
      vec2 ra = mix(va.zw, vb.zw, k);
      float x = length(p - va.xy - d * k) / ra.x;
      float left = 1.0 - smoothstep(hold, life, ra.y);
      float groove = 1.0 - smoothstep(0.3, 1.0, x);
      float ridge = exp(-pow((x - 1.22) / 0.25, 2.0));
      float crumbs = 1.0 - smoothstep(1.0, spread, x);
      o = vec4(groove, ridge, crumbs * crumbs, 1.0) * left;
    }`;

  // Pass 2: light the surface.
  var LIGHT_VS = `#version 300 es
    layout(location=0) in vec2 corner;
    void main() { gl_Position = vec4(corner * 2.0 - 1.0, 0.0, 1.0); }`;
  var LIGHT_FS = `#version 300 es
    precision highp float;
    uniform sampler2D trail; uniform sampler2D noise; uniform sampler2D grains;
    uniform vec2 size; uniform float top; uniform float scale;
    out vec4 o;

    const vec3 SNOW   = vec3(0.980, 0.976, 0.965);  // --bg in snow mode
    const vec3 HOLLOW = vec3(0.953, 0.953, 0.948);
    const vec3 FLOOR  = vec3(0.880, 0.900, 0.922);
    const vec3 SHADE  = vec3(0.610, 0.670, 0.745);
    const vec2 LIGHT  = vec2(-0.6, -0.8);           // towards the light, y down

    vec3 track(vec2 p) { return texture(trail, vec2(p.x / size.x, 1.0 - p.y / size.y)).rgb; }

    // The groove and its banks, before any grain.
    float shape(vec3 t, float lumps) {
      return t.g * (0.08 + 0.62 * smoothstep(0.3, 0.72, lumps)) * (1.0 - t.r) - t.r;
    }

    // Full surface height: shape, the granules it's made of, and loose crumbs.
    float height(vec2 p) {
      vec2 page = p + vec2(0.0, top);
      vec4 n = texture(noise, page / 512.0);
      vec3 g = texture(grains, page / 512.0).rgb;
      // Two sizes of raggedness: clods breaking away, then single granules.
      vec2 q = p + (n.gb - 0.5) * 10.0 + (g.r - 0.45) * vec2(3.4, -3.0);
      vec3 t = track(q);
      float bank = clamp(t.g + t.r * (1.0 - t.r) * 3.0, 0.0, 1.0);
      float loose = track(p).b;
      float crumb = g.g * smoothstep(0.0, 0.12, loose * 0.62 - g.b) * (1.0 - t.r * 0.75);
      return shape(t, n.g)
        + g.r * (0.016 + 0.14 * bank + 0.025 * t.r)
        + crumb * 0.36;
    }

    void main() {
      vec2 p = vec2(gl_FragCoord.x / scale, size.y - gl_FragCoord.y / scale);
      vec2 page = p + vec2(0.0, top);
      float drift = texture(noise, page / 1300.0).r;
      vec4 n = texture(noise, page / 512.0);
      float g = texture(grains, page / 512.0).r;

      float e = 0.8;
      vec2 slope = vec2(
        height(p + vec2(e, 0.0)) - height(p - vec2(e, 0.0)),
        height(p + vec2(0.0, e)) - height(p - vec2(0.0, e))) / (2.0 * e);

      vec2 q = p + (n.gb - 0.5) * 10.0 + (g - 0.45) * vec2(3.4, -3.0);
      vec3 t = track(q);
      float here = shape(t, n.g);

      // Shadow the near bank throws into the groove, softer the further it falls.
      float umbra = 0.0;
      for (int i = 1; i <= 4; i++) {
        float d = float(i) * 3.5;
        umbra = max(umbra, (shape(track(q + LIGHT * d), n.g) - here - d * 0.045) * (1.0 - d / 22.0));
      }
      umbra = smoothstep(0.0, 0.75, umbra);

      vec3 c = mix(SNOW, HOLLOW, smoothstep(0.42, 0.8, drift) * 0.8);
      c += (n.a - 0.5) * 0.016;
      c = mix(c, FLOOR, t.r * 0.85);
      c = mix(c, SHADE, umbra * 0.62);

      float lit = -dot(slope, LIGHT);
      c = mix(c, vec3(1.0), (1.0 - exp(-max(lit, 0.0) * 6.0)) * (1.0 - umbra * 0.5));
      c = mix(c, SHADE, (1.0 - exp(-max(-lit, 0.0) * 5.0)) * 0.78);
      o = vec4(c, 1.0);
    }`;

  function program(vs, fs) {
    var p = gl.createProgram();
    [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]].forEach(function (s) {
      var sh = gl.createShader(s[0]);
      gl.shaderSource(sh, s[1]);
      gl.compileShader(sh);
      gl.attachShader(p, sh);
    });
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) {
      throw new Error('snow: ' + gl.getProgramInfoLog(p) + gl.getAttachedShaders(p).map(function (s) { return gl.getShaderInfoLog(s); }).join(' '));
    }
    var u = {}, count = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) || 0;
    for (var i = 0; i < count; i++) {
      var name = gl.getActiveUniform(p, i).name;
      u[name] = gl.getUniformLocation(p, name);
    }
    return { p: p, u: u };
  }

  // Seamless noise tile. R: broad drifts, G/B: lumps, A: single grains.
  function noiseTile(n) {
    var out = new Uint8Array(n * n * 4);
    function layer(channel, octaves) {
      var sum = new Float32Array(n * n), total = 0;
      octaves.forEach(function (o) {
        var cells = o[0], amp = o[1], lattice = [];
        for (var i = 0; i < cells * cells; i++) lattice.push(Math.random());
        total += amp;
        for (var y = 0; y < n; y++) {
          var fy = y / n * cells, y0 = fy | 0, ty = fy - y0, y1 = (y0 + 1) % cells;
          ty = ty * ty * (3 - 2 * ty);
          for (var x = 0; x < n; x++) {
            var fx = x / n * cells, x0 = fx | 0, tx = fx - x0, x1 = (x0 + 1) % cells;
            tx = tx * tx * (3 - 2 * tx);
            var a = lattice[y0 * cells + x0], b = lattice[y0 * cells + x1];
            var c = lattice[y1 * cells + x0], d = lattice[y1 * cells + x1];
            sum[y * n + x] += amp * (a + (b - a) * tx + (c - a + (a - b - c + d) * tx) * ty);
          }
        }
      });
      for (var i = 0; i < n * n; i++) out[i * 4 + channel] = sum[i] / total * 255;
    }
    layer(0, [[4, 1], [8, 0.5], [16, 0.2]]);
    layer(1, [[32, 1], [64, 0.8], [128, 0.5]]);
    layer(2, [[32, 1], [64, 0.8], [128, 0.5]]);
    for (var i = 0; i < n * n; i++) out[i * 4 + 3] = Math.random() * 255;
    return out;
  }

  // Seamless tile of little domes. R: the granules the snow is made of,
  // G: bigger loose crumbs, B: a random number per crumb, so they can be
  // scattered thickly near the groove and thinly further out.
  function grainTile(n) {
    var out = new Uint8Array(n * n * 4);
    var px = n / 512;
    function scatter(count, small, big, channel, tagged) {
      for (var i = 0; i < count; i++) {
        var r = (small + (big - small) * Math.pow(Math.random(), 2.5)) * px;
        var cx = Math.random() * n, cy = Math.random() * n;
        var tall = 150 + Math.random() * 105, tag = Math.random() * 255;
        var squash = 0.7 + Math.random() * 0.6;  // no two quite round
        var R = Math.ceil(r * 1.3);
        for (var y = -R; y <= R; y++) for (var x = -R; x <= R; x++) {
          var d = (x * x * squash + y * y / squash) / (r * r);
          if (d >= 1) continue;
          var at = (((cy | 0) + y + n) % n * n + ((cx | 0) + x + n) % n) * 4;
          var h = tall * Math.sqrt(1 - d) * Math.min(1, r / (big * px) + 0.35);
          if (h > out[at + channel]) {
            out[at + channel] = h;
            if (tagged) out[at + 2] = tag;
          }
        }
      }
    }
    scatter(52000, 0.9, 2.6, 0, false);
    scatter(7000, 1.1, 4.2, 1, true);
    return out;
  }

  function texture(wrap) {
    var t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
    return t;
  }

  function buildGL() {
    var float = gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float');
    res = { float: !!float, stamp: program(STAMP_VS, STAMP_FS), light: program(LIGHT_VS, LIGHT_FS) };

    res.noise = texture(gl.REPEAT);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 512, 512, 0, gl.RGBA, gl.UNSIGNED_BYTE, noiseTile(512));
    res.grains = texture(gl.REPEAT);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1024, 1024, 0, gl.RGBA, gl.UNSIGNED_BYTE, grainTile(1024));
    res.trail = texture(gl.CLAMP_TO_EDGE);
    res.fbo = gl.createFramebuffer();

    res.vao = gl.createVertexArray();
    gl.bindVertexArray(res.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    res.segments = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, res.segments);
    gl.bufferData(gl.ARRAY_BUFFER, data.byteLength, gl.DYNAMIC_DRAW);
    [1, 2].forEach(function (loc, i) {
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 4, gl.FLOAT, false, 32, i * 16);
      gl.vertexAttribDivisor(loc, 1);
    });
  }

  /* ---------- Surface ---------- */
  function setup() {
    if (canvas || failed) return;
    var c = document.createElement('canvas');
    // preserveDrawingBuffer lets each frame repaint only the part that changed.
    gl = c.getContext('webgl2', { alpha: false, antialias: false, depth: false, preserveDrawingBuffer: true });
    if (!gl) { failed = true; return; }  // the page still turns white
    canvas = c;
    canvas.className = 'snow-field';
    canvas.setAttribute('aria-hidden', 'true');
    buildGL();
    // First in the body, so anything else tucked behind the text stays above it.
    document.body.insertBefore(canvas, document.body.firstChild);
    canvas.addEventListener('webglcontextlost', function (e) { e.preventDefault(); res = null; });
    canvas.addEventListener('webglcontextrestored', function () { buildGL(); W = 0; layout(); });
    if (window.ResizeObserver) new ResizeObserver(layout).observe(document.body);
    window.addEventListener('resize', layout);
  }

  function pageHeight() { return Math.max(root.offsetHeight, window.innerHeight); }

  function layout() {
    if (!on || !res) return;
    var w = root.clientWidth;
    var h = Math.min(Math.ceil(window.innerHeight * 2), pageHeight());
    var s = Math.min(window.devicePixelRatio || 1, 1.5);
    if (w !== W || h !== H || s !== scale) {
      W = w; H = h; scale = s;
      canvas.width = Math.round(W * scale);
      canvas.height = Math.round(H * scale);
      canvas.style.width = W + 'px';
      canvas.style.height = H + 'px';
      gl.bindTexture(gl.TEXTURE_2D, res.trail);
      if (res.float) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, W, H, 0, gl.RGBA, gl.HALF_FLOAT, null);
      else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, W, H, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, res.fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, res.trail, 0);
    }
    anchor();
  }

  function anchor() {
    var want = window.scrollY - (H - window.innerHeight) / 2;
    top = Math.round(Math.max(0, Math.min(want, pageHeight() - H)));
    canvas.style.transform = 'translateY(' + top + 'px)';
    draw(true);
  }

  function draw(everything) {
    if (!res) return;
    var now = performance.now() / 1000;
    var x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, n = 0;
    for (var i = 0; i < segments.length; i++) {
      var s = segments[i], pad = WIDE * SPREAD + 14;
      var lo = Math.min(s.y0, s.y1) - pad, hi = Math.max(s.y0, s.y1) + pad;
      if (hi < top || lo > top + H) continue;
      x0 = Math.min(x0, s.x0 - pad, s.x1 - pad); x1 = Math.max(x1, s.x0 + pad, s.x1 + pad);
      y0 = Math.min(y0, lo); y1 = Math.max(y1, hi);
      data.set([s.x0, s.y0, s.r0, now - s.t0, s.x1, s.y1, s.r1, now - s.t1], n++ * 8);
    }

    gl.bindVertexArray(res.vao);
    gl.disable(gl.SCISSOR_TEST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, res.fbo);
    gl.viewport(0, 0, W, H);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    if (n) {
      gl.bindBuffer(gl.ARRAY_BUFFER, res.segments);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, data, 0, n * 8);
      gl.useProgram(res.stamp.p);
      gl.uniform2f(res.stamp.u.size, W, H);
      gl.uniform1f(res.stamp.u.top, top);
      gl.uniform1f(res.stamp.u.hold, HOLD);
      gl.uniform1f(res.stamp.u.life, LIFE);
      gl.uniform1f(res.stamp.u.spread, SPREAD);
      // MAX, so overlapping segments join into one groove instead of adding up.
      gl.enable(gl.BLEND);
      gl.blendEquation(gl.MAX);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
      gl.disable(gl.BLEND);
    }

    var area = n ? [x0, y0, x1, y1] : null;
    var paint = everything ? [0, top, W, top + H]
      : area && dirty ? [Math.min(area[0], dirty[0]), Math.min(area[1], dirty[1]), Math.max(area[2], dirty[2]), Math.max(area[3], dirty[3])]
      : area || dirty;
    dirty = area;
    if (!paint) return;

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.enable(gl.SCISSOR_TEST);
    var sx = Math.max(0, Math.floor(paint[0] * scale));
    var sy = Math.max(0, Math.floor((H - (paint[3] - top)) * scale));
    gl.scissor(sx, sy,
      Math.max(0, Math.min(canvas.width, Math.ceil(paint[2] * scale)) - sx),
      Math.max(0, Math.min(canvas.height, Math.ceil((H - (paint[1] - top)) * scale)) - sy));
    gl.useProgram(res.light.p);
    gl.uniform1i(res.light.u.trail, 0);
    gl.uniform1i(res.light.u.noise, 1);
    gl.uniform1i(res.light.u.grains, 2);
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, res.grains);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, res.noise);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, res.trail);
    gl.uniform2f(res.light.u.size, W, H);
    gl.uniform1f(res.light.u.top, top);
    gl.uniform1f(res.light.u.scale, scale);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  /* ---------- Ploughing ---------- */
  function carve(x, y) {  // page coordinates
    pen.tx = x; pen.ty = y;
    if (!pen.down) {
      pen.down = true;
      pen.x = pen.px = x; pen.y = pen.py = y;
      pen.r = WIDE;
      pen.node = null;
    }
    if (!raf) {
      lastT = performance.now();
      raf = requestAnimationFrame(frame);
    }
  }
  function lift() { pen.down = false; }

  // Press a single dent, for taps.
  function press(x, y) {
    lift();
    carve(x, y);
    var t = performance.now() / 1000;
    segments.push({ x0: x, y0: y, r0: WIDE, t0: t, x1: x, y1: y, r1: WIDE, t1: t });
  }

  function advance(dt, now) {
    // The groove's tip chases the cursor in small steps, which rounds off the
    // corners between the browser's mouse events.
    var steps = 4, k = 1 - Math.exp(-FOLLOW * dt / steps);
    for (var i = 1; i <= steps; i++) {
      var gx = pen.px + (pen.tx - pen.px) * i / steps;
      var gy = pen.py + (pen.ty - pen.py) * i / steps;
      var mx = (gx - pen.x) * k, my = (gy - pen.y) * k;
      pen.x += mx; pen.y += my;
      var speed = Math.hypot(mx, my) / (dt / steps);
      var r = WIDE + (NARROW - WIDE) * Math.min(1, speed / FAST);
      pen.r += (r - pen.r) * 0.12;
      if (!pen.node) pen.node = { x: pen.x, y: pen.y, r: pen.r, t: now };
      if (Math.hypot(pen.x - pen.node.x, pen.y - pen.node.y) >= 2.5) {
        var next = { x: pen.x, y: pen.y, r: pen.r, t: now }, a = pen.node;
        segments.push({ x0: a.x, y0: a.y, r0: a.r, t0: a.t, x1: next.x, y1: next.y, r1: next.r, t1: next.t });
        pen.node = next;
      }
    }
    pen.px = pen.tx; pen.py = pen.ty;
  }

  function frame(ms) {
    raf = 0;
    if (!res) return;
    var dt = Math.max(0.001, Math.min((ms - lastT) / 1000, 1 / 20));
    var now = performance.now() / 1000;
    lastT = ms;

    if (pen.down) advance(dt, now);
    var gone = Math.max(0, segments.length - MAX_SEGMENTS);
    while (gone < segments.length && now - segments[gone].t1 > LIFE) gone++;
    if (gone) segments.splice(0, gone);
    draw(false);

    // Keep going until the cursor has been caught up with and the snow is smooth.
    var chasing = pen.down && Math.hypot(pen.tx - pen.x, pen.ty - pen.y) > 0.5;
    if (segments.length || chasing) raf = requestAnimationFrame(frame);
  }

  /* ---------- On / off ---------- */
  function apply(next) {
    on = next;
    clearTimeout(offTimer);
    root.classList.toggle('snow', on);
    toggle.setAttribute('aria-checked', String(on));
    lift();
    if (on) {
      setup();
      layout();
    } else {
      // Let the field fade out with its prints, then smooth it over.
      offTimer = setTimeout(function () { segments.length = 0; }, FADE_MS);
    }
  }

  toggle.addEventListener('click', function () {
    apply(!on);
    try { localStorage.setItem('snow', on ? '1' : '0'); } catch (e) { /* private mode */ }
  });

  window.addEventListener('pointermove', function (e) {
    if (on && res && e.pointerType !== 'touch') carve(e.clientX + window.scrollX, e.clientY + window.scrollY);
  }, { passive: true });
  // Coming back into the window somewhere else shouldn't draw a line across it.
  root.addEventListener('pointerleave', lift);

  // A finger leaves a print where it lands, and a groove when it drags sideways.
  // (Dragging up or down scrolls, so the finger stays put on the page.)
  var touching = false;
  window.addEventListener('touchstart', function (e) {
    touching = true;
    var t = e.touches[0];
    if (on && res) press(t.clientX + window.scrollX, t.clientY + window.scrollY);
  }, { passive: true });
  window.addEventListener('touchmove', function (e) {
    var t = e.touches[0];
    if (on && res) carve(t.clientX + window.scrollX, t.clientY + window.scrollY);
  }, { passive: true });
  ['touchend', 'touchcancel'].forEach(function (type) {
    window.addEventListener(type, function () { touching = false; lift(); }, { passive: true });
  });

  window.addEventListener('scroll', function () {
    if (!on || !res) return;
    // The page slid under the cursor; that isn't the cursor ploughing.
    if (!touching) lift();
    var slack = window.innerHeight * 0.12, y = window.scrollY;
    if ((y - slack < top && top > 0) ||
        (y + window.innerHeight + slack > top + H && top + H < pageHeight())) anchor();
  }, { passive: true });

  apply(on);
})();

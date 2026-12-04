(()=>{const reducedMotion=matchMedia("(prefers-reduced-motion: reduce)");const hexToVec3=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)/255);const CONFIG={"bgColor": "#f2c9c0", "colorA": "#b9b4e8", "colorB": "#e8a6b4", "colorC": "#f5b8ae", "colorD": "#fbeae4", "scale": 1.2, "speed": 0.32, "angle": 2.2, "sweep": 0.25, "drift": 0.5, "sourceFar": 1.9, "sourceSoft": 3.6, "sourceStretch": 1.3, "ring": 0.0, "keyAmt": 0.42, "floorAmt": 0.34, "radiusA": 0.9, "radiusB": 0.8, "spread": 0.9, "contact": 0.3, "decay": 0.5, "shadowAmt": 0.28, "grain": 0.0429, "grainAnim": 0.3375, "dither": 1.5, "vignette": 0.11, "edgeCrush": 0.0, "cursor": 1.0, "pointerRadius": 0.5, "pointerShadow": 0.35, "glow": 0.08, "parallax": 0.003, "maxDpr": 1.0};const canvas = document.getElementById('gl')
const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance' })
if (!gl) { document.body.classList.add("grain-fallback"); return }

const VERT = `#version 300 es
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`

/* ====== THE SHADER — the only part that changes between gradients ====== */
/* GNOMON — the reason a shadow near its object is crisp and the same shadow a metre away is a
   vague smudge is geometry, not blur: the penumbra of an area source widens in proportion to
   the distance from the occluder, and as it widens it must also go fainter, because the same
   missing light is spread over more ground. Both facts are one line here — the shadow's width
   grows with distance down-light, and its depth is scaled by r/w so the integral is conserved.
   That single rule is what stops these from reading as painted grey ellipses. The ground is lit
   by a source placed off-frame, so the brightness gradient across the floor and the direction
   every shadow points are the same vector, which is the thing eyes actually check. The cursor
   casts one too: it is an occluder like any other, riding a lagged pole, so the shadow it throws
   sweeps the floor a beat behind the hand instead of snapping to it. */
const FRAG = "#version 300 es\nprecision highp float;\nout vec4 fragColor;\n\nuniform vec2  iResolution;\nuniform float iTime;\nuniform vec2  iMouse;          // the head of the pointer chain, in the same space as uv\nuniform float uScale;          // zoom of the whole picture \u2014 uv and the pointer together\nuniform vec2  iLag;            // one follower behind it\nuniform vec2  iTail;           // and one behind that \u2014 about a second of history, no arrays\nuniform float iEnergy;         // how disturbed the scene is: charges fast, releases over ~2 s\nuniform float iIntro;          // 0 to 1 once the pointer is first seen, so nothing pops in\n\nuniform vec3  uBgColor, uColorA, uColorB, uColorC, uColorD;\nuniform float uSpeed, uAngle, uSweep, uDrift;\nuniform float uSourceFar, uSourceSoft, uKeyAmt, uFloorAmt;\nuniform float uSourceStretch;  // the SHAPE of the source: 1 a round pool, >1 a beam down the light axis\nuniform float uRing;           // pushes the falloff off centre \u2014 the same term draws a halo, not a blob\nuniform float uRadiusA, uRadiusB, uSpread, uContact, uDecay, uShadowAmt;\nuniform float uGrain, uDither, uVignette, uEdgeCrush;\nuniform float uPointerRadius, uPointerShadow, uGlow, uParallax;\n\nfloat hash1(vec2 p) {\n  vec3 p3 = fract(vec3(p.xyx) * 0.1031);\n  p3 += dot(p3, p3.yzx + 33.33);\n  return fract((p3.x + p3.y) * p3.z);\n}\n\n// four overlapping stops \u2014 never butt-jointed, or the ramp shows a crease\nvec3 ramp4(float t) {\n  vec3 c = mix(uColorA, uColorB, smoothstep(0.00, 0.38, t));\n  c = mix(c, uColorC, smoothstep(0.34, 0.74, t));\n  c = mix(c, uColorD, smoothstep(0.70, 1.00, t));\n  return c;\n}\n\nfloat triDither(vec2 fc) { return (hash1(fc) + hash1(fc + 17.0) - 1.0) / 255.0; }\n\n/* one occluder's shadow. Two lines carry it: the width grows with the distance down-light, and\n   the depth is scaled by r/w so the same missing light is only ever spread thinner, never\n   invented. Take that second factor out and these read as painted grey ellipses. */\nfloat shade(vec2 p, vec2 c, float r, vec2 dir, vec2 nrm) {\n  float along  = dot(p - c, dir);\n  float across = dot(p - c, nrm);\n  float w = max(1e-3, r + uSpread * max(0.0, along));\n  float pen = exp(-(across * across) / (w * w));\n  float start = smoothstep(-uContact, uContact, along);     // the contact point stays tight\n  float far = exp(-max(0.0, along) * uDecay);\n  return pen * start * far * (r / w);\n}\n\n\n// ---- house grain. ONE look across the collection: an integer hash (no sin() streaks),\n// triangular so it reads as film rather than static, weighted into the midtones so it\n// never crusts a black or a white. Static by default; uGrainAnim re-seeds it 24\u00d7/s.\nuniform float uGrainAnim;\nfloat houseGrain(vec2 fc) {\n  uvec2 q = uvec2(fc) * uvec2(1597334677u, 3812015801u)\n          + 0u * 2654435769u;\n  uint n = q.x ^ q.y; n = n * 1664525u + 1013904223u; n ^= n >> 16u; n *= 2246822519u; n ^= n >> 13u;\n  float a = float(n & 0xffffu) / 65535.0;\n  n *= 3266489917u; n ^= n >> 16u;\n  float b = float(n & 0xffffu) / 65535.0;\n  return a + b - 1.0;\n}\nvoid main() {\n  vec2 uv = (gl_FragCoord.xy - 0.5 * iResolution) / iResolution.y;\n  uv *= uScale;                             // scale: zoom of the whole picture\n  vec2 iM = iMouse * uScale;                // the pointer, in the same zoomed space\n  float t = iTime * uSpeed;\n\n  vec2 p  = uv - iM * uParallax;\n  vec2 ml = iLag - iM * uParallax;\n\n  float a = uAngle + sin(t * 0.13) * uSweep;\n  vec2 dir = vec2(cos(a), sin(a));          // the way the light travels\n  vec2 nrm = vec2(-dir.y, dir.x);\n\n  /* the source itself, placed off-frame up-light. The brightness gradient across the floor and\n     the direction every shadow points are then the SAME vector, which is what an eye checks. */\n  vec2 src = -dir * uSourceFar;\n  vec2 ds = p - src;\n  /* the source has a shape as well as a place. uSourceStretch stretches it ALONG the light axis,\n     which turns the round pool into a beam without moving where the light comes from; uRing moves\n     the falloff off the centre, so the same one term draws a halo instead of a blob. Both are\n     identity \u2014 at stretch 1, ring 0 the two lines below are exp(-|ds|\u00b2/soft\u00b2) exactly as before. */\n  float sd = length(vec2(dot(ds, dir) / max(0.05, uSourceStretch), dot(ds, nrm))) - uRing;\n  float key = uKeyAmt * exp(-(sd * sd) / max(1e-4, uSourceSoft * uSourceSoft));\n  float lit = key + uFloorAmt;\n\n  vec2 ca = vec2(sin(t * 0.19) * 0.5, cos(t * 0.23) * 0.34) + vec2(-0.3, 0.15) * uDrift;\n  vec2 cb = vec2(cos(t * 0.27 + 2.4) * 0.45, sin(t * 0.17 + 1.2) * 0.4) + vec2(0.4, -0.2) * uDrift;\n\n  float charge = (0.4 + 0.6 * iEnergy) * iIntro;\n  float sh = shade(p, ca, uRadiusA, dir, nrm)\n           + shade(p, cb, uRadiusB, dir, nrm)\n           + shade(p, ml, uPointerRadius, dir, nrm) * uPointerShadow * iIntro;\n\n  lit *= 1.0 - uShadowAmt * clamp(sh, 0.0, 1.0);\n\n  // and a little light carried by the hand itself, so the dark side still pays to visit\n  vec2 dm = p - ml;\n  lit += exp(-dot(dm, dm) / max(1e-4, uPointerRadius * uPointerRadius * 6.0)) * uGlow * charge;\n\n  vec3 col = ramp4(clamp(lit, 0.0, 1.0));\n  col = mix(col, uBgColor, 0.16 * dot(uv, uv));                  // the far floor cools to the ground\n\n  /* the FRAME's edge, not the picture's. vignette is radial and rides the scaled uv, so it leaves\n     the long sides of a wide window almost untouched; this one is measured in the window itself\n     and lands equally on all four, which is what \"crushed corners\" actually asks for. */\n  { vec2 q = abs(gl_FragCoord.xy / iResolution * 2.0 - 1.0);\n    col *= 1.0 - uEdgeCrush * smoothstep(0.35, 1.0, max(q.x, q.y)); }\n\n  col *= 1.0 - uVignette * dot(uv, uv);\n  { float hgL = clamp(dot(col, vec3(0.299, 0.587, 0.114)), 0.0, 1.0);\n    col += houseGrain(gl_FragCoord.xy) * uGrain * (0.96 + 0.04 * sin(iTime * uGrainAnim)) * mix(1.0, 4.0 * hgL * (1.0 - hgL), 0.6); }\n  col += triDither(gl_FragCoord.xy) * uDither;\n\n  fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);\n}"

function compile(type, src) {
  const sh = gl.createShader(type)
  gl.shaderSource(sh, src)
  gl.compileShader(sh)
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh))
  return sh
}

const program = gl.createProgram()
gl.attachShader(program, compile(gl.VERTEX_SHADER, VERT))
gl.attachShader(program, compile(gl.FRAGMENT_SHADER, FRAG))
gl.linkProgram(program)
if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program))
gl.useProgram(program)
gl.bindVertexArray(gl.createVertexArray())

const LOC = {}
const loc = n => (n in LOC ? LOC[n] : (LOC[n] = gl.getUniformLocation(program, n)))
const u1f = (n, v) => gl.uniform1f(loc(n), v)
const u2f = (n, x, y) => gl.uniform2f(loc(n), x, y)
const u3c = (n, hex) => { const c = hexToVec3(hex); gl.uniform3f(loc(n), c[0], c[1], c[2]) }

/* ====== CONFIG → UNIFORMS ====== */
/* One pass over CONFIG: 'foo' becomes uFoo, colours as vec3 and everything else as float.
   maxDpr is the one key that is a renderer setting rather than a shader input. */
function applyConfig() {
  gl.useProgram(program)
  for (const k in CONFIG) {
    if (k === 'maxDpr') continue
    const n = 'u' + k[0].toUpperCase() + k.slice(1)
    if (typeof CONFIG[k] === 'string') u3c(n, CONFIG[k]); else u1f(n, CONFIG[k])
  }
  resize()
}

/* ====== RESIZE ====== */
let dpr = 1
function resize() {
  dpr = Math.min(window.devicePixelRatio || 1, CONFIG.maxDpr)
  const w = Math.max(1, Math.round(innerWidth * dpr))
  const h = Math.max(1, Math.round(innerHeight * dpr))
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h }
  gl.viewport(0, 0, w, h)
  gl.useProgram(program)
  u2f('iResolution', w, h)
}
/* Coalesced to one resize per frame: a window drag fires far faster than the display
   refreshes, and every raw call reallocates the drawing buffer. */
let resizeQueued = false
addEventListener('resize', () => {
  if (resizeQueued) return
  resizeQueued = true
  requestAnimationFrame(() => { resizeQueued = false; resize() })
}, { passive: true })

/* ====== POINTER (nine scalars — the only per-frame CPU maths allowed) ====== */
const P = { tx: 0, ty: 0, hx: 0, hy: 0, mx: 0, my: 0, sx: 0, sy: 0, e: 0 }
let seeded = false
/* One handler for both events, and it does exactly one job: write the target. Everything
   that moves is integrated in the render loop, so a flick that fires forty events inside a
   single frame costs the same as one that fires one. */
const aim = e => {
  const a = innerWidth / innerHeight
  P.tx = (e.clientX / innerWidth - 0.5) * a
  P.ty = (0.5 - e.clientY / innerHeight)
  if (!seeded) {                                   // first sighting: start there, never fly across
    seeded = true
    P.hx = P.mx = P.sx = P.tx
    P.hy = P.my = P.sy = P.ty
  }
}
addEventListener('pointermove', aim, { passive: true })
addEventListener('pointerdown', aim, { passive: true })

/* ====== RENDER LOOP ====== */

let visible = true
new IntersectionObserver(es => { visible = es[0].isIntersecting }, { threshold: 0 }).observe(canvas)

let prevT = performance.now(), clock = 0, intro = 0, fpsT = prevT, fpsN = 0
function frame(now) {
  requestAnimationFrame(frame)

  /* PACING — one clamped interval drives everything below it. Every smoothing term is
     1 - e^(-rate·dt) rather than a fixed per-frame fraction, so the trail has the identical
     curve at 60, 120 or 144 Hz instead of a chase that doubles when the monitor does. The
     shader clock is accumulated from the same clamped interval instead of read off the wall:
     rAF stops in a background tab but wall time does not, and handing the shader that gap is
     exactly what makes a field lurch on the way back. */
  const raw = now - prevT
  prevT = now
  if (!visible || document.hidden) return
  const dt = raw > 50 ? 0.05 : raw < 4.167 ? 0.004167 : raw * 0.001
  clock += reducedMotion.matches ? 0 : dt

  const kh = 1 - Math.exp(-5.6 * dt)               // head: still perceptibly behind the cursor
  const km = 1 - Math.exp(-2.4 * dt)               // middle of the trail
  const ks = 1 - Math.exp(-1.15 * dt)              // tail: about a second of memory
  P.hx += (P.tx - P.hx) * kh; P.hy += (P.ty - P.hy) * kh
  P.mx += (P.hx - P.mx) * km; P.my += (P.hy - P.my) * km
  P.sx += (P.mx - P.sx) * ks; P.sy += (P.my - P.sy) * ks

  /* How far the head runs ahead of the tail IS the stroke — already filtered, unlike a
     per-frame velocity. It charges quickly and releases slowly, so a flick sets the surface
     going and a resting cursor lets it settle. */
  const ex = P.hx - P.sx, ey = P.hy - P.sy
  const want = Math.min(Math.sqrt(ex * ex + ey * ey) * 5.5, 1)
  P.e += (want - P.e) * (1 - Math.exp(-(want > P.e ? 4.5 : 0.42) * dt))
  intro += ((seeded ? 1 : 0) - intro) * (1 - Math.exp(-3.0 * dt))

  u1f('iTime', clock)
  u1f('iIntro', intro)
  u1f('iEnergy', P.e)
  /* cursor 0: the hand is ignored and the pointer eases back to where it rested — the
     gradient goes fully ambient. Nothing else changes, so it can be flipped live. */
  P.rest === undefined ? (P.rest = { x: P.tx, y: P.ty }) : 0
  if (!CONFIG.cursor) { P.tx = P.rest.x; P.ty = P.rest.y }
  u2f('iMouse', P.hx, P.hy)
  u2f('iLag', P.mx, P.my)
  u2f('iTail', P.sx, P.sy)
  gl.drawArrays(gl.TRIANGLES, 0, 3)

  fpsN++
  if (now - fpsT > 500) {
    fpsT = now; fpsN = 0
  }
}

applyConfig()
gl.drawArrays(gl.TRIANGLES, 0, 3)        // one draw before the reveal, so we never fade onto a blank canvas
requestAnimationFrame(frame)})();
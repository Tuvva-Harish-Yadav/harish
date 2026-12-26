{
// 3D photo gallery: every photo is a window with real depth behind it.
// Each room has a photo (name.jpg) and a depth picture (d-name.jpg; white = near).
const ROOMS = {
  3: [['h3balcony', 'Balcony'], ['h3living', 'Living room'], ['h3tv', 'TV wall'], ['h3kitchen', 'Kitchen'], ['h3dining', 'Dining'], ['h3bed1', 'Bedroom 1'], ['h3bed2', 'Bedroom 2'], ['h3bed3', 'Bedroom 3'], ['h3bath', 'Bathroom']],
  2: [['h2view', 'Balcony view'], ['h2living', 'Living room'], ['h2hall', 'Hall'], ['h2tv', 'TV wall'], ['h2kitchen', 'Kitchen'], ['h2table', 'Dining'], ['h2bed1', 'Bedroom 1'], ['h2bed2', 'Bedroom 2'], ['h2bath', 'Bathroom'], ['h2parking2', 'Parking'], ['h2building', 'Building']],
  4: [['h4hall', 'Hall and dining'], ['h4bed1', 'Bedroom'], ['h4balcony', 'Balcony view'], ['h4bath', 'Bathroom']]
};
window.ROOMS3D = ROOMS;
const el = i => document.getElementById(i), stage = el('stage'), cv = el('home3d'), bar = el('rooms'), cap = el('cap'), tourBtn = el('tour');
const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
const gl = cv.getContext('webgl2', {alpha: true, antialias: true, premultipliedAlpha: true});

const VS = `#version 300 es
in vec2 p; uniform mat4 M; uniform vec2 S; uniform float R; out vec2 u; out float fy;
void main(){ u = p*.5+.5; vec4 w = M*vec4(p*S,0,1); if(R>.5) w.y = 2.*(-1.08) - w.y; fy = w.y;
 float C = 5.2; w.z -= C; gl_Position = vec4(w.x*PX, (w.y+SY)*PY, -w.z*1.02-.4, -w.z); }`;
const FS = `#version 300 es
precision highp float; in vec2 u; in float fy; out vec4 o;
uniform sampler2D T, Z; uniform vec2 S, V; uniform float R, dim, show, crop;
void main(){
 vec2 q = abs(u-.5)*2.*S, c = S-vec2(.07); float r = length(max(q-c,0.))-.07 + min(max(q.x-c.x,q.y-c.y),0.), a = 1.-smoothstep(-fwidth(r),fwidth(r)*.4,r);
 vec2 b = .5+(vec2(u.x,1.-u.y)-.5)*vec2(crop,1.)*.92, k = vec2(V.x*crop,-V.y)*.2/(2.*S);
 float h = 1., st = 1./48., last = 1., d = 0.; vec2 at = b;
 if(R<.5){ for(int i=0;i<49;i++){ at = b+k*(h-.45); d = textureLod(Z,at,0.).r; if(d>=h) break; last = h-d; h -= st; }
  float over = d-h; h += st*over/max(over+last,1e-4); at = b+k*(h-.45); }
 vec3 col = mix(vec3(.05,.17,.15), texture(T,at).rgb, show);
 col *= dim; float edge = smoothstep(-.03,-.022,r);
 col = mix(col, vec3(.886,.71,.4)*(.55+.45*dim), edge);
 if(R>.5) a *= .3*smoothstep(-1.95,-1.08,fy);
 o = vec4(col*a, a);
}`;

let prog, L = {}, vh = 1.32, W = 1, H = 1, list = ROOMS[3], pos = 0, goal = 0, born = 0, tour = 0, drag = null, tilt = [0, 0], want = [0, 0], shownAt = -1, live = true, last = 0;
const cache = {};
const fail = () => { stage.style.background = `url(${list[0][0]}.jpg) center/cover`; cv.style.display = 'none'; el('acts').hidden = true; };

const sh = (t, s) => { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(x)); return x; };
const setup = () => {
  prog = gl.createProgram();
  gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS.replace('uniform mat4 M;', 'uniform mat4 M; uniform float PX, PY, SY;')));
  gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog); gl.useProgram(prog);
  for (const n of ['M', 'S', 'V', 'R', 'T', 'Z', 'dim', 'show', 'crop', 'PX', 'PY', 'SY']) L[n] = gl.getUniformLocation(prog, n);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const p = gl.getAttribLocation(prog, 'p'); gl.enableVertexAttribArray(p); gl.vertexAttribPointer(p, 2, gl.FLOAT, false, 0, 0);
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.uniform1i(L.T, 0); gl.uniform1i(L.Z, 1);
  for (const k in cache) delete cache[k];
};
const pic = (src, mip) => new Promise((ok, no) => {
  const im = new Image(); im.onerror = no;
  im.onload = () => { try {
    const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, im);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR); if (mip) gl.generateMipmap(gl.TEXTURE_2D);
    ok([t, im.naturalWidth / im.naturalHeight]);
  } catch (e) { no(e); } };
  im.src = src;
});
const get = n => {
  if (!cache[n]) { const c = cache[n] = {asp: /^h2(?!bath)|^h3(living|tv|bed1)$/.test(n) ? 1.5 : .7, show: 0};
    Promise.all([pic(n + '.jpg', true), pic('d-' + n + '.jpg')]).then(([a, d]) => { c.tex = a[0]; c.asp = a[1]; c.dep = d[0]; }).catch(() => { if (n == list[0][0]) fail(); }); }
  return cache[n];
};
// half width and half height of a card, kept inside the screen
const size = c => { const hw = vh * W / H * .86, a = Math.min(c.asp, Math.max(.7, hw / .8)), s = Math.min(1, hw / a); return [a * s, s]; };

const names = () => { bar.replaceChildren(...list.map(([, name], i) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = name; b.onclick = () => { stop(); goal = i; }; return b; })); };
const mark = i => { if (i == shownAt) return; shownAt = i; window.backdrop?.(list[i][0]); cap.textContent = `${list[i][1]}, ${i + 1} of ${list.length}`;
  [...bar.children].forEach((b, k) => b.setAttribute('aria-pressed', k == i)); const b = bar.children[i]; bar.scrollTo({left: b.offsetLeft - bar.offsetLeft - bar.clientWidth / 2 + b.offsetWidth / 2, behavior: calm ? 'auto' : 'smooth'}); };
const stop = () => { tour = 0; tourBtn.textContent = 'Play tour'; };
const play = () => { tour = performance.now() + 4200; tourBtn.textContent = 'Stop tour'; };
tourBtn.onclick = () => tour ? stop() : (goal = (goal + 1) % list.length, play());
window.show3d = h => { list = ROOMS[h]; pos = goal = 0; shownAt = -1; born = performance.now(); names(); mark(0); if (cv.style.display == 'none') fail(); };

const card = (i, now, e) => {
  const c = get(list[i][0]), off = i - pos, a = Math.abs(off), lo = Math.floor(pos), fr = pos - lo;
  const at = n => { let x = 0; for (let k = 0; k < n; k++) x += (size(get2(k))[0] + size(get2(k + 1))[0]) * .84 + .16; return x; };
  const x = at(i) - (at(lo) * (1 - fr) + at(Math.min(list.length - 1, lo + 1)) * fr);
  const near = Math.max(0, 1 - a), t = now / 1000, sway = calm ? 0 : 1;
  const ry = -Math.max(-1.2, Math.min(1.2, off)) * .62 + near * (Math.sin(t * .75) * .15 * sway + tilt[0]) + (1 - e) * 1.1, rx = near * (Math.sin(t * .55 + 1) * .035 * sway + tilt[1]);
  const z = -Math.min(a, 2) * .75 - (1 - e) * 4;
  const cy = Math.cos(ry), sy = Math.sin(ry), cx = Math.cos(rx), sx = Math.sin(rx), S = size(c);
  // columns of Ry*Rx
  const X = [cy, 0, -sy], Y = [sy * sx, cx, cy * sx], N = [sy * cx, -sx, cy * cx], D = [-x, 0, 5.2 - z], dot = v => v[0] * D[0] + v[1] * D[1] + v[2] * D[2], nz = Math.max(1.2, dot(N));
  const lim = v => Math.max(-.75, Math.min(.75, v));
  c.show = Math.min(1, c.show + (c.tex ? .05 : 0));
  gl.uniformMatrix4fv(L.M, false, [...X, 0, ...Y, 0, ...N, 0, x, 0, z, 1]); gl.uniform2f(L.S, ...S); gl.uniform2f(L.V, lim(dot(X) / nz), lim(dot(Y) / nz));
  gl.uniform1f(L.dim, (1 - Math.min(a, 2) * .3) * e); gl.uniform1f(L.show, c.show); gl.uniform1f(L.crop, S[0] / S[1] / c.asp);
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, c.tex || null); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, c.dep || null);
  for (const r of [1, 0]) { gl.uniform1f(L.R, r); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); }
};
const guess = {}, get2 = k => cache[list[k][0]] || (guess[list[k][0]] ||= {asp: /^h2(?!bath)|^h3(living|tv|bed1)$/.test(list[k][0]) ? 1.5 : .7});

const frame = now => {
  requestAnimationFrame(frame); if (!live || !W || gl.isContextLost()) return;
  const dt = Math.min(.05, (now - last) / 1000); last = now;
  if (tour && now > tour) { goal = (Math.round(goal) + 1) % list.length; tour = now + 4200; }
  if (!drag) { const d = goal - pos; pos = calm || Math.abs(d) < .001 ? goal : pos + d * (1 - Math.exp(-dt * 5)); }
  for (const i of [0, 1]) tilt[i] += (want[i] - tilt[i]) * (1 - Math.exp(-dt * 6));
  mark(Math.max(0, Math.min(list.length - 1, Math.round(pos))));
  const t = calm ? 1 : Math.min(1, (now - born) / 1500), e = 1 - (1 - t) ** 3;
  gl.viewport(0, 0, cv.width, cv.height); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
  gl.uniform1f(L.PY, 5.2 / vh); gl.uniform1f(L.PX, 5.2 / vh * H / W); gl.uniform1f(L.SY, .22);
  const seen = list.map((_, i) => i).filter(i => Math.abs(i - pos) < 2.6).sort((a, b) => Math.abs(b - pos) - Math.abs(a - pos));
  for (const i of seen) card(i, now, e);
};

const move = e => { const r = cv.getBoundingClientRect();
  if (drag) { const dx = e.clientX - drag.x; if (Math.abs(dx) > 6) drag.moved = true; pos = Math.max(-.3, Math.min(list.length - .7, drag.pos - dx / (r.width * .6))); drag.v = e.clientX - drag.lx; drag.lx = e.clientX; pos = Math.max(0, Math.min(list.length - 1, pos)); }
  else if (e.pointerType == 'mouse' && e.target == cv) want = [((e.clientX - r.left) / r.width - .5) * .4, ((e.clientY - r.top) / r.height - .5) * .12]; };
stage.addEventListener('pointerdown', e => { if (e.target != cv || e.button) return; stop(); drag = {x: e.clientX, lx: e.clientX, pos, v: 0}; });
addEventListener('pointermove', move);
addEventListener('pointerup', e => { if (!drag) return; const g = drag; drag = null;
  if (g.moved) { goal = Math.max(0, Math.min(list.length - 1, Math.round(pos - Math.sign(g.v) * (Math.abs(g.v) > 2 ? .4 : 0)))); return; }
  const r = cv.getBoundingClientRect(), s = (e.clientX - r.left) / r.width, half = size(get2(Math.round(pos)))[0] / (vh * W / H) / 2;
  if (s < .5 - half) goal = Math.max(0, Math.round(pos) - 1); else if (s > .5 + half) goal = Math.min(list.length - 1, Math.round(pos) + 1); else window.openPhoto?.(list[Math.round(pos)][0]); });
addEventListener('pointercancel', () => { if (drag) { drag = null; goal = Math.round(pos); } });
stage.addEventListener('pointerleave', () => { want = [0, 0]; });
cv.addEventListener('keydown', e => { const d = {ArrowRight: 1, ArrowLeft: -1}[e.key]; if (d) { e.preventDefault(); stop(); goal = Math.max(0, Math.min(list.length - 1, goal + d)); } });

window.show3d(3);
if (!gl) fail(); else try {
  setup(); cv.addEventListener('webglcontextlost', e => e.preventDefault()); cv.addEventListener('webglcontextrestored', setup);
  const fit = new ResizeObserver(() => { W = cv.clientWidth; H = cv.clientHeight; const k = Math.min(devicePixelRatio || 1, 2); cv.width = W * k; cv.height = H * k; }); fit.observe(cv);
  const view = new IntersectionObserver(x => { live = x[0].isIntersecting; }); view.observe(cv);
  if (!calm) play(); requestAnimationFrame(frame);
} catch (e) { console.error(e); fail(); }
}

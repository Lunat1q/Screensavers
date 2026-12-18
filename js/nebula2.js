// --- Animation 32: Nebula II ---
// An endless flight through a chain of star-blown bubbles, the way an HII region looks. At the heart of each bubble
// sits a cluster of hot stars; their wind has swept the gas into a thin, crumpled shell. The gas is optically thin, so
// brightness adds up along each ray and the shell glows brightest where we see it edge-on: the folds of the shell
// become the sharp filaments. The shell is layered like a real one: oxygen teal on the inside, hydrogen red in the
// middle, sulphur at the outer edge. Dark dust pillars rise from the shell toward the stars, their tips lit by them
// (ionization fronts), and between the bubbles lie dust lanes and faint threads of gas. The flight path runs through
// every bubble off-center, so the camera never leaves the nebula. Noise comes from Cloud Lab's tileable volume
// (vendor/cloud-lab, MIT). Frames accumulate with reprojection, then bloom; bright stars get diffraction spikes.
// Speed: each ray only shades a bubble along the stretch where it can see its shell, takes longer steps where nothing
// fine can be missed, and picks the few cluster stars that show at its pixel before marching. Auto resolution lowers the
// render size while frames run slow.
const NEB2_PALETTES = { // emission colors of hydrogen-alpha, oxygen III and sulphur II, and dust-scattered starlight
    natural: { ha: [1.0, 0.1, 0.16], o3: [0.05, 0.75, 0.9], s2: [0.75, 0.05, 0.05], ref: [0.3, 0.45, 1.0] },
    hubble: { ha: [0.95, 0.72, 0.25], o3: [0.1, 0.5, 1.0], s2: [1.0, 0.32, 0.08], ref: [0.45, 0.6, 1.0] },
};
const NEB2_SPEED = 2.2; // flight speed, units per second

const NEB2_TRACE = `#version 300 es
precision highp float;
precision highp sampler3D;
uniform sampler3D cells;
uniform sampler2D history;
uniform vec2 res, subpixel;
uniform vec3 eye, prevEye, cHa, cO3, cS2, cRef;
uniform mat3 cam, prevCam;
uniform float tanF, prevTanF, jitterSeq, blend, spikes, exposure;
out vec4 frag;
const float GAP = 52.;  // flight distance between bubbles
const int NB = 5;       // bubbles considered: one behind, the one we are in, three ahead
const float FAR = 170.; // how far a ray marches

vec4 noise3(vec3 p) { return textureLod(cells, p, 0.); }
float sat(float x) { return clamp(x, 0., 1.); }
float ridge(float n, float k) { return sat(1. - abs(n - .5) * k); }
float hash(vec3 p) { p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
vec3 pathAt(float z) { return vec3(14. * sin(z * .011) + 6. * sin(z * .027 + 1.3), 8. * sin(z * .008 + 1.) + 3. * sin(z * .031), z); }
// Bubble number k: center beside the path (so the path crosses it off-center) and radius in w
vec4 bubbleAt(float k) {
    float a = hash(vec3(k, 1., 7.)) * 6.2832, R = 20. + 12. * hash(vec3(k, 2., 3.)), o = R * (.3 + .25 * hash(vec3(k, 4., 9.)));
    return vec4(pathAt(k * GAP + (hash(vec3(k, 6., 2.)) - .5) * 12.) + vec3(cos(a) * o, sin(a) * o * .8, 0.), R);
}

// A star's image at screen offset dl (screen units; px is one pixel): core, halo, and diffraction spikes for bright ones
vec3 psf(vec2 dl, float px, float lum, vec3 tint) {
    float r2 = dot(dl, dl) / (px * px);
    float g = exp(-.6 * r2) + .04 / (1. + .03 * r2);
    float sp = 0.;
    if (spikes > 0. && lum > 2.) {
        float len = 22. * sqrt(lum), axes = spikes * .5; // each axis makes two opposite spikes
        for (int k = 0; k < 3; k++) {
            if (float(k) >= axes) break;
            float an = 3.14159265 * float(k) / axes + .3;
            vec2 ax = vec2(cos(an), sin(an));
            float al = abs(dot(dl, ax)) / px, pe = abs(dot(dl, vec2(-ax.y, ax.x))) / px;
            sp += exp(-pe * pe * 1.5) * exp(-al / len) * .15;
        }
        sp *= smoothstep(2., 4., lum);
    }
    return tint * lum * (g + sp);
}
vec3 bgStars(vec3 d, float S, float rad) {
    vec3 p = d * S, id = floor(p);
    vec3 at = id + .2 + .6 * vec3(hash(id), hash(id + 11.1), hash(id + 23.7));
    float b = pow(hash(id + 5.5), 8.) * 2. + .012;
    return smoothstep(rad, 0., length(p - at)) * b * mix(vec3(1., .8, .6), vec3(.7, .85, 1.), hash(id + 3.3));
}

void main() {
    vec2 uv = (2. * (gl_FragCoord.xy + subpixel) - res) / res.y;
    float px = 2. / res.y;
    vec3 rd = normalize(cam * vec3(uv * tanF, 1.));
    float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))) + jitterSeq);

    // The bubbles near us, and the stretch of this ray that passes close enough to each to see its shell
    vec4 B[NB];
    vec3 seed[NB];
    float lum[NB];
    vec2 span[NB];
    // The cluster stars that show at this pixel (at most four, the brightest), with the depth where the ray passes them
    vec4 starT = vec4(1e9);
    vec3 starC[4];
    starC[0] = starC[1] = starC[2] = starC[3] = vec3(0.);
    float k0 = floor(eye.z / GAP) - 1.;
    for (int b = 0; b < NB; b++) {
        float k = k0 + float(b);
        vec4 bb = bubbleAt(k);
        B[b] = bb;
        seed[b] = vec3(hash(vec3(k, 8., 1.)), hash(vec3(k, 9., 5.)), hash(vec3(k, 3., 8.))) * 7.;
        lum[b] = .8 + .6 * hash(vec3(k, 5., 5.));
        float Rm = 1.4 * bb.w + 4. * (.6 + .05 * bb.w); // the shell reaches no further out than this, halo included
        vec3 oc = eye - bb.xyz;
        float tb = dot(oc, rd), disc = tb * tb - dot(oc, oc) + Rm * Rm;
        span[b] = disc > 0. ? vec2(-tb - sqrt(disc), -tb + sqrt(disc)) : vec2(1e9, -1e9);
        for (int s = 0; s < 4; s++) {
            vec3 hp = vec3(hash(vec3(k, float(s), 11.)), hash(vec3(k, float(s), 13.)), hash(vec3(k, float(s), 17.))) - .5;
            vec3 sp = bb.xyz + (s == 0 ? vec3(0.) : hp * 6.), sv = (sp - eye) * cam;
            if (sv.z < .1) continue;
            vec3 c = psf(sv.xy / (sv.z * tanF) - uv, px, s == 0 ? 3.5 * lum[b] : .5 + 1.5 * fract(hp.x * 9.1), vec3(.8, .9, 1.));
            float m = max(c.r, max(c.g, c.b)), tc = dot(sp - eye, rd);
            if (m < 2e-3) continue;
            // keep the four brightest: replace the faintest slot when this one is brighter
            int lo = 0;
            float lm = 1e9;
            for (int j = 0; j < 4; j++) {
                float mj = starT[j] > 1e8 ? -1. : max(starC[j].r, max(starC[j].g, starC[j].b));
                if (mj < lm) { lm = mj; lo = j; }
            }
            if (m > lm) { starT[lo] = tc; starC[lo] = c; }
        }
    }

    vec3 col = vec3(0.);
    float T = 1., dw = 0., dsum = 0., t = .2;
    vec3 lastCell = vec3(1e9);
    bool deep = false;
    for (int i = 0; i < 200; i++) {
        if (t > FAR || T < .01) break;
        float ds = .17 + .014 * t;
        bool inSpan = false;
        float nextIn = 1e9;
        for (int b = 0; b < NB; b++) {
            inSpan = inSpan || (t >= span[b].x && t <= span[b].y);
            if (span[b].x > t) nextIn = min(nextIn, span[b].x);
        }
        // Longer steps where nothing fine can be missed: between the bubbles, where only lanes and threads lie (but never
        // past the next shell), and deep inside a bubble, where only its soft inner glow is
        if (!inSpan) ds = min(ds * 1.8, max(ds, nextIn - t));
        else if (deep) ds *= 1.6;
        deep = inSpan;
        vec3 p = eye + rd * (t + jitter * ds);
        vec3 e = vec3(0.);
        float dust = 0., outside = 1.;
        for (int b = 0; b < NB; b++) {
            if (t < span[b].x || t > span[b].y) continue;
            vec3 v = p - B[b].xyz;
            float R = B[b].w, r2 = dot(v, v), L = lum[b];
            e += L * .06 / (r2 + 2.) * cRef; // starlight scattered by fine dust near the cluster
            float r = sqrt(r2);
            vec3 dir = v / r, sd = seed[b], q = v / R;
            // The shell: a sphere crumpled by two octaves of noise, about two units thick, brighter on some sides.
            // The second octave and the filaments share one lookup.
            vec4 n1 = noise3(q * .45 + sd), tn = noise3(p * .07 + sd.zxy);
            float rs = R * (.95 + .55 * (n1.r - .5) + .25 * (tn.b - .5));
            float W = .6 + .05 * R, x = (r - rs) / W;
            outside *= smoothstep(1., 4., x);
            if (x > -6.) deep = false;
            if (x > 4.) continue; // beyond the halo: nothing more to see of this shell
            float fil = ridge(tn.r, 5.);
            if (x > -3.) { // on the shell: crumple the filaments further with a finer octave, so the folds come out sharp
                vec4 tf = noise3(p * .23 + sd.xzy);
                float f2 = ridge(tn.r + .22 * (tf.r - .5), 6.);
                fil = max(f2, fil * .7);
            }
            float bright = .55 + n1.g;
            float sh = exp(-x * x) * (.25 + 1.6 * fil * fil) * bright;
            // Layered like a real shell: teal inside, red in the middle, sulphur at the outer edge
            vec3 sc = mix(cO3 * 1.1 + .08, cHa, smoothstep(-.7, .5, x));
            sc = mix(sc, cS2, smoothstep(.6, 2.2, x));
            float inner = smoothstep(-1., -8., x) * (.004 + .06 / (r2 * .04 + 1.)), halo = x > 0. ? exp(-x * .6) * .012 : 0.;
            e += L * (sh * .035 * sc + inner * (.3 + 1.4 * fil) * cO3 + halo * cHa * (.5 + fil) * bright);
            // Dust pillars: columns rising from the inner wall toward the stars, wide at the root and tapering to a lit head.
            // Their cross-section comes from noise over the direction, so each column points at the cluster.
            float h = (rs - r) / (.45 * R); // 0 at the wall, 1 at .45 R inside it
            if (h < 1.3) deep = false;
            if (h > -.5 && h < 1.1) {
                vec4 pa = noise3(dir * .6 + sd.yxz);
                float reach = .5 + .5 * pa.b, hh = max(h, 0.) / reach; // each column has its own length
                float g = pa.g * smoothstep(.3, .6, pa.a);              // columns gather in groups
                if (g > .68 && hh < 1.05) {
                    vec4 pr = noise3(p * .16 + sd.zyx); // lumpy, ragged edges
                    g += .06 * (pr.r - .5) + .03 * (tn.g - .5);
                    // nearly even width up the column, flaring at the root and closing in a rounded head
                    float c1 = sat((hh - .62) / .38), c2 = sat((hh - .48) / .38);
                    float thr = .795 + .09 * c1 * c1 - .05 * smoothstep(.35, 0., hh), thr2 = .795 + .09 * c2 * c2 - .05 * smoothstep(.49, .14, hh);
                    float root = smoothstep(-.5, -.1, h);
                    float dp = smoothstep(thr, thr + .035, g) * root;
                    float dn = smoothstep(thr2, thr2 + .035, g); // a step closer to the stars
                    float rim = sat(dp - dn) * 2. + dp * (1. - dp) * 1.5; // the lit head, and the ionized skin along the sides
                    e += L * rim * (cHa * .9 + cO3 * .2 + .1) * .3 + L * dp * (cHa + .3 * cS2) * .006; // dust glows faintly red too
                    dust += dp * 1.3 * smoothstep(2., 12., t); // thin out those right in front of us, so we never fly into a black wall
                }
            }
        }
        if (outside > .02) { // between the bubbles: dust lanes along creases of their own noise, and faint threads of hydrogen
            vec4 m = noise3(p * .008 + .37);
            vec4 a = noise3(p * .04 + .12 * (m.gba - .5) + .21), c = noise3(p * .035 + .8 * (m.rgb - .5) + .29);
            float lane = ridge(a.r, 7.);
            dust += lane * lane * smoothstep(.45, .7, m.g) * outside * 1.2;
            e += ridge(c.r, 9.) * smoothstep(.4, .65, m.a) * outside * cHa * .02;
        }
        vec3 add = T * e * ds * exp(-.008 * t) * smoothstep(.2, 2., t);
        col += add;
        float w = dot(add, vec3(.3, .5, .2));
        dw += w * t; dsum += w;
        T *= exp(-dust * ds);
        // cluster stars, dimmed by the dust in front of them
        if (any(lessThan(starT, vec4(t + ds)))) for (int s = 0; s < 4; s++) if (starT[s] < t + ds) {
            col += T * starC[s];
            starT[s] = 1e9;
        }

        // Field stars: about one in ten cells of a 3-unit grid, drawn once as the ray enters the cell
        vec3 cid = floor(p / 3.);
        if (cid != lastCell) {
            lastCell = cid;
            if (hash(cid) < .1) {
                vec3 sp = (cid + .2 + .6 * vec3(hash(cid + 1.3), hash(cid + 2.7), hash(cid + 5.1))) * 3., sv = (sp - eye) * cam;
                if (sv.z > .2) {
                    float br = (.15 + 5. * pow(hash(cid + 7.7), 24.)) * exp(-.01 * sv.z);
                    col += T * psf(sv.xy / (sv.z * tanF) - uv, px, br, mix(vec3(1., .75, .5), vec3(.75, .87, 1.), hash(cid + 3.3))) * .5;
                }
            }
        }
        t += ds;
    }
    col += T * (bgStars(rd, 90., 90. * px * .8) + .5 * bgStars(rd, 200., 200. * px * .8)) * .7;
    // Tone map on the brightest channel, so bright hydrogen stays red instead of clipping to pink; only the very brightest goes white
    float Lb = max(col.r, max(col.g, col.b)), Lm = 1. - exp(-Lb * exposure);
    col *= Lm / max(Lb, 1e-4);
    col = mix(col, vec3(Lm), smoothstep(.8, 1., Lm) * .4);

    // Accumulate: find this pixel's mean glowing depth in the previous frame and blend where the two agree
    float depth = dsum > 1e-5 ? dw / dsum : 1e4;
    vec3 v = (eye + rd * depth - prevEye) * prevCam;
    vec2 huv = (v.xy / (max(v.z, 1e-4) * prevTanF) * res.y + res) / (2. * res);
    vec4 old = textureLod(history, huv, 0.);
    vec3 df = old.rgb - col;
    // History alpha holds its depth (log-encoded); a different depth there means something new came into view
    float enc = log(1. + depth) / log(1e4 + 1.), ddepth = abs(old.a - enc) * log(1e4 + 1.);
    bool inside = v.z > 0. && all(greaterThan(huv, vec2(0.))) && all(lessThan(huv, vec2(1.)));
    float w = inside ? blend * (1. - smoothstep(.15, .35, ddepth)) * exp(-dot(df, df) * 4.) : 0.;
    frag = vec4(mix(col, old.rgb, w) + (jitter - .5) / 255., enc);
}`;

const NEB2_FINISH = `#version 300 es
precision highp float;
uniform sampler2D img;
uniform vec2 res;
out vec4 frag;
void main() {
    vec2 uv = gl_FragCoord.xy / res;
    vec3 c = textureLod(img, uv, 0.).rgb;
    vec3 bloom = textureLod(img, uv, 2.).rgb * .45 + textureLod(img, uv, 4.).rgb * .35 + textureLod(img, uv, 6.).rgb * .2;
    c += max(bloom - .3, 0.) * .6 * (1. - c);
    c = mix(c, c * c * (3. - 2. * c), .3); // a touch more contrast: deeper space between the clouds
    vec2 d = uv - .5;
    c *= 1. - .4 * dot(d, d);              // and a soft vignette
    float grain = fract(52.982 * fract(dot(gl_FragCoord.yx, vec2(.06711056, .00583715)))) - .5;
    frag = vec4(c + grain * .008, 1.);
}`;

const NEB2_VERT = '#version 300 es\nvoid main() { gl_Position = vec4(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1., 0., 1.); }';
const nebula2 = { cv: document.createElement('canvas'), t: Math.random() * 2000, seq: 0 }; // start somewhere new each time

function neb2Program(gl, frag) {
    const pr = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, NEB2_VERT], [gl.FRAGMENT_SHADER, frag]]) {
        const s = gl.createShader(type);
        gl.shaderSource(s, src);
        gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw Error('Nebula II shader: ' + gl.getShaderInfoLog(s));
        gl.attachShader(pr, s);
    }
    gl.linkProgram(pr);
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw Error('Nebula II: ' + gl.getProgramInfoLog(pr));
    const us = [];
    for (let i = 0; i < gl.getProgramParameter(pr, gl.ACTIVE_UNIFORMS); i++) {
        const { name, type } = gl.getActiveUniform(pr, i);
        us.push([name, type, gl.getUniformLocation(pr, name)]);
    }
    return values => { // sets every active uniform; samplers take texture units
        gl.useProgram(pr);
        for (const [n, type, loc] of us) {
            const v = values[n];
            if (v === undefined) throw Error('Nebula II: missing uniform ' + n);
            if (type === gl.FLOAT) gl.uniform1f(loc, v);
            else if (type === gl.FLOAT_VEC2) gl.uniform2fv(loc, v);
            else if (type === gl.FLOAT_VEC3) gl.uniform3fv(loc, v);
            else if (type === gl.FLOAT_MAT3) gl.uniformMatrix3fv(loc, false, v);
            else gl.uniform1i(loc, v);
        }
    };
}

async function neb2Init(N) {
    // The frame is copied to the page canvas right after it is drawn, so the drawing buffer need not be kept
    const gl = N.cv.getContext('webgl2', { alpha: false, depth: false, antialias: false, powerPreference: 'high-performance' });
    if (!gl) throw Error('Nebula II needs WebGL 2, which this browser has turned off.');
    const res = await fetch(new URL('vendor/cloud-lab/engine/cells.dat', document.baseURI));
    if (!res.ok) throw Error('Nebula II could not load its noise volume.');
    const cells = new Uint8Array(await res.arrayBuffer());
    const tex = (unit, target, mips, wrap) => {
        const t = gl.createTexture();
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(target, t);
        gl.texParameteri(target, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
        gl.texParameteri(target, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        for (const w of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R]) gl.texParameteri(target, w, wrap);
        return t;
    };
    tex(0, gl.TEXTURE_3D, false, gl.REPEAT); // the noise volume tiles, so the nebula never ends
    gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA8, 96, 96, 96, 0, gl.RGBA, gl.UNSIGNED_BYTE, cells);
    N.targets = [0, 1].map(() => {
        const fb = gl.createFramebuffer(), t = tex(1, gl.TEXTURE_2D, true, gl.CLAMP_TO_EDGE);
        gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
        return { fb, t };
    });
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.disable(gl.DITHER);
    // Half floats keep faint gas from banding as frames accumulate, and keep the depth in alpha precise; 8 bits otherwise
    N.half = !!gl.getExtension('EXT_color_buffer_float');
    N.gl = gl;
    N.trace = neb2Program(gl, NEB2_TRACE);
    N.finish = neb2Program(gl, NEB2_FINISH);
    N.size = '';
}

// Same path as pathAt in the shader
const neb2Path = z => [14 * Math.sin(z * 0.011) + 6 * Math.sin(z * 0.027 + 1.3), 8 * Math.sin(z * 0.008 + 1) + 3 * Math.sin(z * 0.031), z];

// Camera at flight time t: on the path, looking along it with a slow wandering glance and a gentle bank
function neb2Camera(t) {
    const z = t * NEB2_SPEED, eye = neb2Path(z), ahead = neb2Path(z + 10);
    const norm = v => { const l = Math.hypot(...v) || 1; return v.map(c => c / l); };
    const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    let f = norm(ahead.map((c, i) => c - eye[i]));
    const yaw = 0.45 * Math.sin(t * 0.043) + 0.2 * Math.sin(t * 0.11), pitch = 0.25 * Math.sin(t * 0.031 + 1);
    f = norm([f[0] * Math.cos(yaw) + f[2] * Math.sin(yaw), f[1], f[2] * Math.cos(yaw) - f[0] * Math.sin(yaw)]);
    f = norm([f[0], f[1] + Math.sin(pitch), f[2]]);
    const roll = 0.15 * Math.sin(t * 0.023), worldUp = [Math.sin(roll), Math.cos(roll), 0];
    const r = norm(cross(worldUp, f)), up = cross(f, r);
    return { eye, cam: [...r, ...up, ...f] }; // columns: right, up, forward
}

// Auto resolution: when frames come slower than about 45 a second, render fewer pixels; step back up while they come fast,
// but not to the scale that was last too slow until a good while has passed. Scales move in steps of 5%, so small
// changes don't restart the accumulation every time.
function neb2Scale(N, dt) {
    const q = v => Math.round(v * 20) / 20, max = q(num('nebula2Detail') / 100);
    if (!document.getElementById('nebula2Auto').checked) return max;
    if (!N.auto || dt > 0.25) { // first frame, or back from a pause: start over from the last scale
        N.auto = Math.min(N.auto ?? max, max);
        N.ft = 1 / 60;
        N.wait = 0.5;
        return N.auto;
    }
    N.ft += (dt - N.ft) * 0.1;
    N.wait -= dt;
    N.ceil = Math.min(max, (N.ceil ?? max) + dt * 0.001);
    N.auto = Math.min(N.auto, max);
    if (N.wait > 0) return N.auto;
    const slow = 1 / 45, fast = 1 / 57; // a 50 Hz display sits between the two and is left alone
    if (N.ft > slow && N.auto > 0.3) {
        N.ceil = N.auto - 0.05;
        const cut = Math.min(0.95, Math.max(0.7, Math.sqrt(slow * 0.9 / N.ft))); // the cost goes with the pixel count
        N.auto = Math.max(0.3, Math.min(N.auto - 0.05, q(N.auto * cut)));
        N.wait = 1;
    } else if (N.ft < fast && N.auto + 0.05 <= Math.min(max, N.ceil) + 1e-6) {
        N.auto = q(N.auto + 0.05);
        N.wait = 2;
    }
    return N.auto;
}

function drawNebula2(color) {
    const N = nebula2;
    N.load ??= neb2Init(N).then(() => { N.ready = true; }, err => { console.error(err); N.error = err.message; });
    if (!N.ready) return cloudMessage(N.error ?? 'Lighting the nebula…');
    const gl = N.gl, dt = frameDt(N);
    N.t += dt * num('nebula2Speed');

    const now = performance.now(), scale = neb2Scale(N, (now - (N.wall ?? now)) / 1000);
    N.wall = now;
    const w = Math.max(1, Math.round(width * scale)), h = Math.max(1, Math.round(height * scale));
    if (N.cv.width !== w || N.cv.height !== h) { N.cv.width = w; N.cv.height = h; }
    if (N.size !== w + 'x' + h) {
        gl.activeTexture(gl.TEXTURE1);
        for (const { t } of N.targets) {
            gl.bindTexture(gl.TEXTURE_2D, t);
            if (N.half) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
            else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        }
        N.size = w + 'x' + h;
        N.seq = 0;
    }
    let P = NEB2_PALETTES[document.getElementById('nebula2Colors').value];
    if (!P) {
        const c = hexToRgb(color), b = [c.r / 255, c.g / 255, c.b / 255];
        P = { ha: b, o3: b.map(v => 0.4 + 0.6 * v), s2: b.map(v => 0.6 * v), ref: b.map(v => 0.2 + 0.6 * v) };
    }
    const view = neb2Camera(N.t), tanF = Math.tan(0.5 * 60 * Math.PI / 180);
    const prev = N.seq > 0 && N.prev ? N.prev : { ...view, tanF };
    const write = N.targets[N.seq % 2], read = N.targets[1 - (N.seq % 2)];
    gl.bindFramebuffer(gl.FRAMEBUFFER, write.fb);
    gl.viewport(0, 0, w, h);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, read.t);
    N.trace({
        cells: 0, history: 1, res: [w, h],
        subpixel: [((N.seq * 0.754877666) % 1) - 0.5, ((N.seq * 0.56984029) % 1) - 0.5], jitterSeq: (N.seq * 0.61803398875) % 1,
        eye: view.eye, cam: view.cam, tanF, prevEye: prev.eye, prevCam: prev.cam, prevTanF: prev.tanF,
        blend: N.seq > 0 ? 0.85 : 0, cHa: P.ha, cO3: P.o3, cS2: P.s2, cRef: P.ref,
        spikes: { webb: 6, hubble: 4, none: 0 }[document.getElementById('nebula2Spikes').value], exposure: 1.2,
    });
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindTexture(gl.TEXTURE_2D, write.t);
    gl.generateMipmap(gl.TEXTURE_2D);
    N.finish({ img: 1, res: [w, h] });
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    N.prev = { ...view, tanF };
    N.seq++;
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(N.cv, 0, 0, width, height);
}

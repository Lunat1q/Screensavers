// --- Animation 32: Nebula II ---
// An endless flight through a chain of cavities blown by hot star clusters, the way an HII region looks. Each cluster's
// light and wind have cleared a cave in the gas; its walls are billowing clouds of gas and dust, with pillars reaching
// in toward the stars. Built the way Cloud Lab builds its clouds: the gas is baked into a 3D texture ahead of the
// camera, together with how much starlight reaches each point through the gas in between, so the camera pass only
// reads that texture and adds fine erosion where a cloud's edge is near. The light makes the forms: the gas glows where
// the stars' light falls on it (oxygen teal and hydrogen red, mixed by a slow drift of composition, sulphur in the
// outer layers), thin enough to see stars inside it, while cold dust outside the cavities stays dark, and the pillars
// come out lit at their heads with dark bodies behind. A tunnel along the flight
// path keeps the camera from flying into a wall. Noise comes from Cloud Lab's tileable volume (vendor/cloud-lab, MIT).
// Frames accumulate with reprojection, then bloom; bright stars get diffraction spikes. Auto resolution lowers the
// render size while frames run slow.
const NEB2_PALETTES = { // emission colors of hydrogen-alpha, oxygen III and sulphur II, and dust-scattered starlight
    natural: { ha: [1.0, 0.1, 0.16], o3: [0.05, 0.75, 0.9], s2: [0.75, 0.05, 0.05], ref: [0.3, 0.45, 1.0] },
    hubble: { ha: [0.95, 0.72, 0.25], o3: [0.1, 0.5, 1.0], s2: [1.0, 0.32, 0.08], ref: [0.45, 0.6, 1.0] },
};
const NEB2_SPEED = 2.2; // flight speed, units per second
// The baked volume: one texel per unit, a box across the flight path that follows its bends (so every cavity fits), and a
// ring of slices along it (z wraps around)
const NEB2_VOL = { nx: 168, ny: 140, nz: 224, vox: 1, x0: -84, y0: -70, behind: 24 };

// Shared by the bake and the camera pass: the noise, the flight path and where the clusters sit
const NEB2_COMMON = `
precision highp float;
precision highp sampler3D;
uniform sampler3D cells;
const float GAP = 52.; // flight distance between clusters
vec4 noise3(vec3 p) { return textureLod(cells, p, 0.); }
float sat(float x) { return clamp(x, 0., 1.); }
float cell(vec4 a) { return dot(a.gba, vec3(.64, .265, .095)) - .485; } // billows, as Cloud Lab uses them
float hash(vec3 p) { p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
vec3 pathAt(float z) { return vec3(14. * sin(z * .011) + 6. * sin(z * .027 + 1.3), 8. * sin(z * .008 + 1.) + 3. * sin(z * .031), z); }
// Cavity number k: center beside the path (so the path crosses it off-center) and radius in w
vec4 bubbleAt(float k) {
    float a = hash(vec3(k, 1., 7.)) * 6.2832, R = 20. + 12. * hash(vec3(k, 2., 3.)), o = R * (.3 + .25 * hash(vec3(k, 4., 9.)));
    return vec4(pathAt(k * GAP + (hash(vec3(k, 6., 2.)) - .5) * 12.) + vec3(cos(a) * o, sin(a) * o * .8, 0.), R);
}
vec3 seedOf(float k) { return vec3(hash(vec3(k, 8., 1.)), hash(vec3(k, 9., 5.)), hash(vec3(k, 3., 8.))) * 7.; }
float lumOf(float k) { return .8 + .6 * hash(vec3(k, 5., 5.)); }
`;

// Bakes four slices of the volume per draw: r = the gas (signed, positive inside a cloud, before fine erosion),
// g = starlight reaching this point through the gas, b = which gas glows there (0 oxygen, 1 hydrogen), a = the thin
// glowing gas that fills the cavity (below .5) or the cold dust outside it (above .5)
const NEB2_BAKE = `#version 300 es
${NEB2_COMMON}
uniform vec2 boxMin, dims;
uniform float iz0, vox;
layout(location = 0) out vec4 o0;
layout(location = 1) out vec4 o1;
layout(location = 2) out vec4 o2;
layout(location = 3) out vec4 o3;

// The gas of cavity B at p. pa is the pillar noise for p's direction from the cluster; fine adds the third octave.
// rs returns the radius of the cavity's inner wall in that direction.
float gas(vec3 p, vec4 B, vec3 sd, vec4 pa, bool fine, out float rs) {
    vec3 v = p - B.xyz;
    float R = B.w, r = length(v);
    vec4 m = noise3(v / R * .32 + sd);                            // the cavity's overall shape
    vec4 a = noise3(p * .042 + .35 * (m.rgb - .5) + sd.zxy);      // billows
    rs = R * (.8 + .32 * (m.r - .5) + .2 * (a.r - .5));
    float ro = R * (1.28 + .3 * (m.g - .5));
    // Dense right at the inner wall, thinning outward into loose clouds
    float wall = smoothstep(rs - 2., rs + 1., r) * (1. - smoothstep(rs + 1., ro, r));
    wall *= .55 + .9 * smoothstep(.25, .65, m.b); // thick on some sides, torn open on others
    float f = 1.15 * wall - .62 + .75 * cell(a) + .3 * (a.g - .5);
    vec4 b = vec4(.5);
    if (fine) {
        b = noise3(p * .11 + .12 * (a.gbr - .5) + sd.yzx);
        f += .32 * cell(b) + .1 * (b.r - .5);
    }
    // Pillars: columns standing on the wall and pointing at the cluster, gathered in groups, each with its own length,
    // closing in a rounded head
    float h = (rs - r) / (.5 * R);
    float g = pa.g * smoothstep(.5, .75, pa.a), reach = .25 + .35 * pa.b;
    float col = (g - .74) * 8. - 2.5 * smoothstep(reach * .55, reach, h) - 3. * smoothstep(-.1, -.45, h) + .35 * cell(a) + .2 * cell(b);
    f = max(f, col);
    // Dark lanes of dust between the cavities
    if (r > R) {
        vec3 pl = mat3(.8, .36, -.48, -.6, .48, -.64, 0., .8, .6) * p; // turned off the grid, so the noise tile never lines up
        vec4 d1 = noise3(pl * .011 + .37), d2 = noise3(pl * .029 + .4 * (d1.gba - .5) + .61);
        // from the smooth octave: the cellular ones would make a lattice of round blobs
        float lane = 2.4 * (d1.r - .58) + .45 * cell(d2) + .15 * (d2.r - .5) - 1.5 * (1. - smoothstep(1., 1.3, r / R));
        f = max(f, lane);
    }
    f -= 2. * smoothstep(.55 * R, .3 * R, r); // the stars' wind has cleared the middle of the cavity
    // A clear tunnel along the flight path, so the camera never flies into a wall
    // (its sides as ragged as the clouds, so it doesn't read as a hole cut out of them)
    f -= 1.3 * smoothstep(7., 2., length(p.xy - pathAt(p.z).xy) + 9. * (a.b - .5) + 4. * (b.g - .5));
    return f;
}

vec4 voxel(vec2 ij, float iz) {
    float z = (iz + .5) * vox;
    vec3 p = vec3(boxMin + ij * vox + pathAt(z).xy, z);
    // The cavity this point belongs to
    float k0 = floor(p.z / GAP + .5), kb = k0, best = 1e9;
    for (int j = -1; j <= 1; j++) {
        vec4 bb = bubbleAt(k0 + float(j));
        float d = length(p - bb.xyz) / bb.w;
        if (d < best) { best = d; kb = k0 + float(j); }
    }
    vec4 B = bubbleAt(kb);
    vec3 sd = seedOf(kb), v = p - B.xyz;
    float r = max(length(v), 1e-3), R = B.w, rs;
    vec4 pa = noise3(v / r * .65 + sd.yxz);
    float f = gas(p, B, sd, pa, true, rs);
    // Starlight: march toward the cluster through the gas, as far as the pillar heads (past them the cavity is clear)
    float len = max(0., r - (rs - .55 * R)), st = len / 10., tau = 0.;
    vec3 dir = -v / r;
    for (int i = 0; i < 10; i++) {
        float rs2, fg = gas(p + dir * st * (float(i) + .5), B, sd, pa, false, rs2);
        tau += st * smoothstep(-.05, .25, fg);
    }
    float q = r / (.55 * R);
    float light = min(1., exp(-1.4 * tau) * 1.5 / (1. + q * q) * lumOf(kb) * .8);
    // The thin gas in the cavity glows, brightest toward the stars
    float haze = (1. - smoothstep(rs - 3., rs + 1., r)) * (.2 + .8 * smoothstep(rs - 2., rs - .55 * R, r)) * sat(.65 + 1.1 * cell(noise3(p * .06 + sd.xzy)));
    // Fade out at the sides of the box, where the volume ends
    vec2 e = abs(ij / dims * 2. - 1.);
    float edge = smoothstep(.86, .98, max(e.x, e.y));
    f = mix(f, -1., edge);
    // The thin gas is lit softly: ionizing light also arrives scattered, so the clouds' shadows in it are faint
    haze *= min(1., (.35 + .65 * exp(-.5 * tau)) * 1.5 / (1. + q * q) * lumOf(kb) * .8);
    // Which gas glows where: oxygen (0) toward the stars, hydrogen (1) further out, in shells around each cluster as
    // in a real HII region. The mix drifts only over several cavities, so some lean teal and some red, without
    // marbling the colors inside one. The trace adds how strongly the light falls.
    float hue = sat(.02 + .85 * smoothstep(.55, 1.15, r / R) + .9 * (noise3(p * .005 + .31).r - .48) + .25 * (noise3(p * .03 + .7).r - .48));
    // Haze lives inside the cavities and cold dust outside them, never in one place, so they share a channel
    float dust = smoothstep(1., 1.3, r / R);
    return vec4(clamp(f * .5 + .5, 0., 1.), light, hue, sat(.5 + .5 * dust - .5 * haze * (1. - edge)));
}

void main() {
    o0 = voxel(gl_FragCoord.xy, iz0);
    o1 = voxel(gl_FragCoord.xy, iz0 + 1.);
    o2 = voxel(gl_FragCoord.xy, iz0 + 2.);
    o3 = voxel(gl_FragCoord.xy, iz0 + 3.);
}`;

const NEB2_TRACE = `#version 300 es
${NEB2_COMMON}
precision highp sampler2D;
uniform sampler3D vol;
uniform sampler2D history;
uniform vec2 res, subpixel, boxMin, boxSize;
uniform vec3 eye, prevEye, cHa, cO3, cS2, cRef;
uniform mat3 cam, prevCam;
uniform float tanF, prevTanF, jitterSeq, blend, spikes, exposure, zLo, zHi, zWrap;
out vec4 frag;
const int NB = 5; // clusters considered for their stars: one behind, the one we are in, three ahead

vec3 coordOf(vec3 p) { return vec3((p.xy - pathAt(p.z).xy - boxMin) / boxSize, p.z / zWrap); }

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
    // Stars are drawn smooth at their true place, without the frame's sub-pixel offset: they are sharp and bright, so
    // the history often can't hold them, and an offset there makes them jump about by a pixel as the view moves
    vec2 uvS = (2. * gl_FragCoord.xy - res) / res.y;
    vec3 rdS = normalize(cam * vec3(uvS * tanF, 1.));
    float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))) + jitterSeq);

    // The cluster stars that show at this pixel (at most four, the brightest), with the depth where the ray passes them
    vec4 starT = vec4(1e9);
    vec3 starC[4];
    starC[0] = starC[1] = starC[2] = starC[3] = vec3(0.);
    float k0 = floor(eye.z / GAP) - 1.;
    for (int b = 0; b < NB; b++) {
        float k = k0 + float(b);
        vec4 bb = bubbleAt(k);
        float L = lumOf(k);
        for (int s = 0; s < 8; s++) {
            vec3 hp = vec3(hash(vec3(k, float(s), 11.)), hash(vec3(k, float(s), 13.)), hash(vec3(k, float(s), 17.))) - .5;
            vec3 sp = bb.xyz + (s == 0 ? vec3(0.) : hp * (s < 4 ? 6. : bb.w * 1.5)), sv = (sp - eye) * cam;
            if (sv.z < .1) continue;
            vec3 c = psf(sv.xy / (sv.z * tanF) - uvS, px, s == 0 ? 3.5 * L : s < 4 ? .5 + 1.5 * fract(hp.x * 9.1) : .3 + 2.2 * pow(fract(hp.y * 7.3), 3.), vec3(.8, .9, 1.));
            float m = max(c.r, max(c.g, c.b)), tc = dot(sp - eye, rd);
            if (m < 2e-3) continue;
            int lo = 0; // keep the four brightest: replace the faintest slot when this one is brighter
            float lm = 1e9;
            for (int j = 0; j < 4; j++) {
                float mj = starT[j] > 1e8 ? -1. : max(starC[j].r, max(starC[j].g, starC[j].b));
                if (mj < lm) { lm = mj; lo = j; }
            }
            if (m > lm) { starT[lo] = tc; starC[lo] = c; }
        }
    }

    // March only through the slices that are baked
    float tEnd = 150.;
    if (rd.z > 1e-4) tEnd = min(tEnd, (zHi - eye.z) / rd.z);
    else if (rd.z < -1e-4) tEnd = min(tEnd, (zLo - eye.z) / rd.z);
    vec3 col = vec3(0.);
    float T = 1., dw = 0., dsum = 0., t = .2;
    vec3 lastCell = vec3(1e9);
    // Stars sit inside the gas, not only in front of it: they are dimmed by the clouds less than the gas behind is,
    // so they show through the glow and the thinner dust, as they do in a real nebula
    for (int i = 0; i < 220; i++) {
        if (t > tEnd || T < .025) break;
        float ds = .4 + .028 * t;
        vec3 p = eye + rd * (t + jitter * ds);
        vec4 s = textureLod(vol, coordOf(p), 0.);
        float f = s.r * 2. - 1., hz = sat(1. - 2. * s.a);
        // Far from any cloud nothing fine can be missed: step further, and further still outside the cavities
        if (f < -.34) ds *= hz < .01 ? 2.5 : 1.6;
        float k = 0., kIn = 0.;
        // Far off, a step is longer than the finest grain: leave that octave out, so distant clouds don't break up into
        // dots. The skin itself keeps one thickness at every distance, so clouds don't change shape as you approach.
        float wide = max(1., ds / .55);
        if (f > -.34) {
            // Near a cloud's edge, erode it at the fine scales the volume can't hold. Deep inside the edge noise can't
            // change anything, and far off it is finer than a pixel, so it fades out with distance and is left out there.
            float er = 1. - smoothstep(70., 100., t);
            if (f < .85 && er > 0.) {
                vec4 n = noise3(p * .3);
                float d = .34 * cell(n) + .06 * (n.r - .5);
                if (wide < 2.) {
                    vec4 n2 = noise3(p * .8 + .1 * (n.gba - .5));
                    d += .16 * cell(n2) * (2. - wide);
                }
                f += d * er;
            }
            k = smoothstep(-.04, .22, f);
            kIn = smoothstep(.15, .5, f);
        }
        if (k > 0. || hz > .002) {
            float G = s.g, dust = sat(2. * s.a - 1.), near = smoothstep(.5, 5., t);
            k *= near;
            // The cluster's light ionizes the gas: oxygen glows teal where the light is strong and near the stars,
            // hydrogen red where it is weaker and further out, sulphur in the outermost layers; a slow drift of
            // composition mixes the two. The lit skin glows brightest, and the gas behind it glows too, faintly enough
            // to see into. Outside the cavities lies cold dust, which only hides what is behind it.
            float hue = sat(s.b + .3 * (1. - G));
            vec3 lit = mix(cO3 * .9 + .06, cHa, smoothstep(.2, .8, hue));
            lit = mix(lit, cS2 * 1.2, smoothstep(.8, 1., hue) * .5);
            vec3 hc = mix(cO3, cHa * .6, smoothstep(.3, .8, hue));
            float skin = max(k - kIn * .85, 0.);
            vec3 e = G * lit * (skin * .55 + k * (1. - dust) * .4) + G * k * cRef * .012 + k * lit * .002 + hz * hc * .05;
            vec3 add = T * e * ds * exp(-.006 * t);
            col += add;
            float w = dot(add, vec3(.3, .5, .2));
            dw += w * t; dsum += w;
            // The glowing gas is thin and the cold dust is what hides things. Both hide the same at every distance, so
            // nothing grows clearer or murkier as you fly toward it.
            T *= exp(-(kIn * mix(.7, 2.6, dust) + k * .05) * near * ds);
        }
        // cluster stars, dimmed by the clouds in front of them
        if (any(lessThan(starT, vec4(t + ds)))) for (int j = 0; j < 4; j++) if (starT[j] < t + ds) {
            vec3 sc = pow(T, .3) * starC[j];
            col += sc;
            float sw = dot(sc, vec3(.3, .5, .2)) * 4.; // stars count in the depth too, so they don't smear as the view moves
            dw += sw * starT[j]; dsum += sw;
            starT[j] = 1e9;
        }
        // Field stars: about one in ten cells of a 3-unit grid, drawn once as the ray enters the cell
        vec3 cid = floor(p / 3.);
        if (cid != lastCell) {
            lastCell = cid;
            if (hash(cid) < .05) {
                vec3 sp = (cid + .2 + .6 * vec3(hash(cid + 1.3), hash(cid + 2.7), hash(cid + 5.1))) * 3., sv = (sp - eye) * cam;
                if (sv.z > .2) {
                    float br = (.22 + 5. * pow(hash(cid + 7.7), 24.)) * exp(-.01 * sv.z);
                    vec3 sc = pow(T, .3) * psf(sv.xy / (sv.z * tanF) - uvS, px, br, mix(vec3(1., .75, .5), vec3(.75, .87, 1.), hash(cid + 3.3))) * .5;
                    col += sc;
                    float sw = dot(sc, vec3(.3, .5, .2)) * 4.;
                    dw += sw * sv.z; dsum += sw;
                }
            }
        }
        t += ds;
    }
    col += T * (bgStars(rdS, 90., 90. * px * .8) + .5 * bgStars(rdS, 200., 200. * px * .8)) * .7;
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
    // History alpha holds its depth (log-encoded); a very different depth there means something new came into view.
    // Seen through thin gas the mean depth wavers from frame to frame, so only a large change counts.
    float enc = log(1. + depth) / log(1e4 + 1.), ddepth = abs(old.a - enc) * log(1e4 + 1.);
    bool inside = v.z > 0. && all(greaterThan(huv, vec2(0.))) && all(lessThan(huv, vec2(1.)));
    float w = inside ? blend * (1. - smoothstep(.35, .8, ddepth)) * exp(-dot(df, df) * 4.) : 0.;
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
    // The nebula volume around the flight path, baked a few slices at a time ahead of the camera (see NEB2_VOL). Its slices
    // are reused in a ring, so it wraps along z.
    const V = NEB2_VOL;
    N.vol = tex(2, gl.TEXTURE_3D, false, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_R, gl.REPEAT);
    gl.texStorage3D(gl.TEXTURE_3D, 1, gl.RGBA8, V.nx, V.ny, V.nz);
    N.bakeFb = gl.createFramebuffer();
    N.bake = neb2Program(gl, NEB2_BAKE);
    N.baked = null; // the next slice to bake, in slices along z from the origin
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

// Bakes the volume up to the slices the camera will need, at most `max` slices this frame. While flying, pass `rows`
// to bake only that many rows of the next four slices each frame, so baking never costs one frame much.
// Returns false while the volume ahead of the camera is still filling.
function neb2Bake(N, eyeZ, max, rows) {
    const gl = N.gl, V = NEB2_VOL;
    const target = Math.floor((eyeZ + V.nz * V.vox - V.behind) / V.vox / 4) * 4;
    if (N.baked === null || target - N.baked > V.nz || target < N.baked - V.nz) { N.baked = target - V.nz; N.row = 0; } // a jump: start over
    if (N.baked >= target) return true;
    gl.bindFramebuffer(gl.FRAMEBUFFER, N.bakeFb);
    gl.viewport(0, 0, V.nx, V.ny);
    gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1, gl.COLOR_ATTACHMENT2, gl.COLOR_ATTACHMENT3]);
    if (rows) { gl.enable(gl.SCISSOR_TEST); gl.scissor(0, N.row, V.nx, rows); }
    for (let n = 0; n < max && N.baked < target; n += 4) { // four slices per draw, one per attachment
        for (let a = 0; a < 4; a++) {
            const layer = (((N.baked + a) % V.nz) + V.nz) % V.nz;
            gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + a, N.vol, 0, layer);
        }
        N.bake({ cells: 0, boxMin: [V.x0, V.y0], dims: [V.nx, V.ny], iz0: N.baked, vox: V.vox });
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        if (rows) {
            N.row += rows;
            if (N.row < V.ny) break;
            N.row = 0;
        }
        N.baked += 4;
    }
    gl.disable(gl.SCISSOR_TEST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return N.baked >= target;
}

function drawNebula2(color) {
    const N = nebula2;
    N.load ??= neb2Init(N).then(() => { N.ready = true; }, err => { console.error(err); N.error = err.message; });
    if (!N.ready) return cloudMessage(N.error ?? 'Lighting the nebula…');
    const gl = N.gl, dt = frameDt(N);
    // The first fill of the volume takes a moment: bake it in pieces, with the time stopped, behind the message
    if (!N.filled) {
        N.filled = neb2Bake(N, neb2Camera(N.t).eye[2], 32);
        if (!N.filled) return cloudMessage('Lighting the nebula…');
    }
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
    neb2Bake(N, view.eye[2], 4, 20); // four slices every seven frames: far faster than even top speed uses them
    const V = NEB2_VOL;
    const prev = N.seq > 0 && N.prev ? N.prev : { ...view, tanF };
    const write = N.targets[N.seq % 2], read = N.targets[1 - (N.seq % 2)];
    gl.bindFramebuffer(gl.FRAMEBUFFER, write.fb);
    gl.viewport(0, 0, w, h);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, read.t);
    N.trace({
        cells: 0, history: 1, vol: 2, res: [w, h],
        boxMin: [V.x0, V.y0], boxSize: [V.nx * V.vox, V.ny * V.vox], zWrap: V.nz * V.vox,
        zLo: (N.baked - V.nz + 1) * V.vox, zHi: (N.baked - 1) * V.vox, // the slices baked so far
        // a quarter pixel either way at most: enough to smooth the gas's edges, too little to show as a shake
        subpixel: [(((N.seq * 0.754877666) % 1) - 0.5) * 0.5, (((N.seq * 0.56984029) % 1) - 0.5) * 0.5], jitterSeq: (N.seq * 0.61803398875) % 1,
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

// --- Animation 33: Nebula III ---
// Fly between banks of dust with hot, luminous edges. Sample each bank on planes fixed
// in its own coordinates, so movement reveals parallax without a changing jitter pattern.
const nebula3 = { t: 0 };

const NEB3_VIEW = `
precision highp float;
uniform vec2 res, drift, bank;
uniform vec3 eye;
out vec4 frag;

mat2 turn(vec2 cs) { return mat2(cs.x, cs.y, -cs.y, cs.x); }
vec2 ray() { return turn(bank) * ((gl_FragCoord.xy - .5 * res) / res.y) + drift; }
float rand(vec3 p) {
    p = fract(p * vec3(.1031, .1030, .0973));
    p += dot(p, p.yzx + 33.33);
    return fract((p.x + p.y) * p.z);
}
`;

const NEB3_TRACE = `#version 300 es
${NEB3_VIEW}
precision highp sampler3D;
uniform sampler3D cells;
uniform vec3 hot, cold, edge;
vec4 cloud(vec3 p) { return textureLod(cells, p, 0.) - .48; }

void main() {
    vec2 slope = ray();
    vec3 light = vec3(0.);
    float T = 1.;
    for (int b = 1; b <= 5; b++) {
        float id = floor(eye.z / 10.) + float(b);
        float z = id * 10. - eye.z;
        if (z < 1.) continue;
        vec3 seed = fract(vec3(.337, .619, .873) * id);
        float angle = .6 + 2.56 * id + .96 * sin(id * 1.38);
        mat2 rot = turn(vec2(cos(angle), -sin(angle)));
        vec2 center = rot * (eye.xy + slope * z);
        vec2 axis = rot * slope;
        float offset = 3.5 + 2.2 * sin(id * 3.85);
        float fade = smoothstep(1., 12., z) * (1. - smoothstep(25., 50., z));
        float heat = .5 + .48 * sin(id * 1.77);
        // Integrate the lit surface and the absorbing core from front to back.
        for (int i = 0; i < 24; i++) {
            float dz = (float(i) - 11.5) / 6.;
            vec2 xy = center + axis * dz * .34;
            vec3 p = vec3(xy, dz);
            vec4 a = cloud(p * vec3(.014, .019, .018) + seed);
            vec3 q = p * vec3(1., 1., .38) + 3.6 * a.rgb;
            vec4 m = cloud(q * vec3(.051, .048, .052) + seed.yzx);
            vec4 n = cloud(q * .145 + .145 * m.rgb + seed.zxy);
            vec4 f = cloud(q * .59 + .19 * n.gbr);
            float billow = 15. * a.r + 6. * a.g + 4. * m.g + 1.45 * n.g + .74 * n.b + .32 * f.g + .17 * f.b;
            float d = .68 * xy.y + offset + billow + .63 * dz * dz + 2.4 * sin(xy.x * .49 + id);
            float volume = (2. / 3.) * fade * (1. - smoothstep(1., 2., abs(dz)));
            float dust = (1. - smoothstep(-2.8, .1, d)) * (.65 + .55 * m.b);
            float veil = a.r - .64 * a.g + .61 * m.r + .23 * n.r + .1 * f.g;
            dust += 1.6 * smoothstep(.09, .25, veil) * (1. - smoothstep(-1.6, 0., dz));
            float lit = smoothstep(-.28, .31, a.b + .8 * m.r + .38 * n.g);
            float skin = exp(-abs(d) * 2.3) + .48 * exp(-abs(d + .66) * 5.);
            float mist = exp(-abs(d - .7) * .37);
            float strand = exp(-abs(m.r + .46 * n.r + .2 * f.r) * 48.);
            mist *= .7 + .8 * strand + .65 * a.g;
            vec3 tint = mix(cold, hot, smoothstep(.12, .88, heat + .85 * a.r + .58 * m.r));
            vec3 rim = mix(tint + cold * .09, edge, .65 * heat);
            vec3 gas = .051 * mist * tint + .41 * skin * rim;
            // Cool wisps on the observer's side cast fine, irregular silhouettes.
            float lane = n.r + .36 * f.r + .17 * m.g;
            dust += (1. - smoothstep(-1.5, -.5, dz)) * 1.95 * smoothstep(.085, .23, lane);
            light += T * volume * gas * (.13 + 2.44 * lit) * (.75 + 1.2 * n.b + 1.15 * f.g);
            T *= exp(-volume * (dust * .67 + mist * .018));
        }
    }
    frag = vec4(1. - exp(-light), T);
}`;

const NEB3_FINISH = `#version 300 es
${NEB3_VIEW}
uniform highp sampler2D img;
precision highp sampler3D;
uniform sampler3D cells;
uniform float spikes;

// Project the star centers analytically at display resolution, independent of the gas scale.
vec3 stars(vec2 slope, float z, float spacing, float layer, float bright) {
    vec2 p = (eye.xy + slope * z) / spacing;
    vec3 cell = vec3(floor(p), layer);
    vec2 shift = vec2(rand(cell), rand(cell + 5.3));
    vec2 dp = (fract(p) - .18 - .64 * shift) * spacing;
    // Fade to zero before a star can touch its cell boundary.
    float radius = length(dp) / spacing;
    if (radius >= .18) return vec3(0.);
    float unit = max(1., res.y / 950.);
    vec2 dl = dp * res.y / z / unit;
    float r2 = dot(dl, dl);
    float power = rand(cell + 9.1);
    float mag = .065 + 1.9 * pow(power, 8.) + bright * pow(power, 17.);
    float core = exp(-r2 / (.51 + .51 * mag));
    float halo = .08 / (1. + .21 * r2) + .015 / (1. + .006 * r2);
    float glow = core + halo;
    glow += .024 * smoothstep(2., 5., mag) * exp(-sqrt(r2) / 25.);
    if (spikes > 0. && mag > 2.) {
        float axes = spikes * .5;
        for (int i = 0; i < 3; i++) {
            if (float(i) >= axes) break;
            float a = .24 + float(i) * 3.141593 / axes;
            float crossDist = dot(dl, vec2(cos(a), sin(a)));
            glow += .17 * exp(-crossDist * crossDist * 2. - sqrt(r2) / 23.);
        }
    }
    vec3 tint = mix(vec3(1., .59, .31), vec3(.48, .78, 1.), rand(cell + 3.1));
    return mix(tint, vec3(1.), core * .6) * mag * glow * (1. - smoothstep(.11, .18, radius));
}

void main() {
    vec2 uv = gl_FragCoord.xy / res, slope = ray();
    vec4 gas = textureLod(img, uv, 0.);
    vec3 bloom = textureLod(img, uv, 3.).rgb * .6 + textureLod(img, uv, 5.).rgb * .4;
    vec3 c = gas.rgb + .58 * (gas.rgb - textureLod(img, uv, 2.).rgb) + bloom * .2 * (1. - gas.rgb) + vec3(.009, .016, .044);
    vec3 field = stars(slope, 95., 1.04, 1., 0.) * .67 + stars(slope, 66., 2.3, 2., 0.);
    float cluster = textureLod(cells, vec3((eye.xy / 95. + slope) * 1.6, .3), 0.).r;
    field *= (.37 + .63 * gas.a) * (.54 + 1.65 * smoothstep(.3, .7, cluster));
    for (int i = 1; i <= 3; i++) {
        float layer = floor(eye.z / 12.) + float(i);
        float z = layer * 12. - eye.z;
        float fade = smoothstep(1., 10., z) * (1. - smoothstep(21., 36., z));
        field += stars(slope, z, 4.4, layer + 11., 11.) * fade * mix(1., gas.a, smoothstep(6., 38., z));
    }
    c = clamp(c, 0., 1.);
    c += (1. - c) * (1. - exp(-field));
    c *= 1. - .58 * dot(uv - .5, uv - .5);
    frag = vec4(c + (rand(gl_FragCoord.xyx) - .5) / 255., 1.);
}`;

function drawNebula3(color) {
    const N = nebula3;
    if (!prepareNebula(N, NEB3_TRACE, NEB3_FINISH, 1)) return;
    N.t += frameDt(N) * num('nebula3Speed');
    const t = N.t, res = resizeNebula(N, 'nebula3', true);
    const roll = .22 * Math.sin(.047 * t);
    const view = {
        eye: [2.1 * Math.sin(t * .08), 1.4 * Math.sin(t * .057), t * .52],
        drift: [.092 * Math.cos(.06 * t), .06 * Math.sin(.083 * t)],
        bank: [Math.cos(roll), Math.sin(roll)],
    };
    const palette = document.getElementById('nebula3Colors').value;
    let hot = [1, .105, .032], cold = [.015, .41, .77], edge = [1, .56, .14];
    if (palette === 'orchid') {
        hot = [.85, .08, .55];
        cold = [.18, .12, 1];
        edge = [1, .42, .48];
    } else if (palette === 'base') {
        const { r, g, b } = hexToRgb(color);
        hot = [r / 255, g / 255, b / 255];
        cold = hot.map(v => .48 * v);
        edge = hot.map(v => .48 + .52 * v);
    }
    const target = N.targets[0];
    const style = palette === 'base' ? color : palette;
    if (N.lastTime !== t || N.style !== style || N.lastSize !== N.size) {
        traceNebula(N, target, { cells: 0, res, ...view, hot, cold, edge });
        N.lastTime = t;
        N.lastSize = N.size;
        N.style = style;
    }
    const spikes = { webb: 6, hubble: 4, none: 0 }[document.getElementById('nebula3Spikes').value];
    presentNebula(N, target, { ...view, spikes, cells: 0 });
}

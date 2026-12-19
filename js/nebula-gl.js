// Shared WebGL 2 setup, render targets and adaptive resolution for Nebula II and III.
const nebulaGL = { cv: document.createElement('canvas') };
const NEBULA_VERT = '#version 300 es\nvoid main() { gl_Position = vec4(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1., 0., 1.); }';

function nebulaProgram(gl, frag) {
    const pr = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, NEBULA_VERT], [gl.FRAGMENT_SHADER, frag]]) {
        const s = gl.createShader(type);
        gl.shaderSource(s, src);
        gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw Error('Nebula shader: ' + gl.getShaderInfoLog(s));
        gl.attachShader(pr, s);
    }
    gl.linkProgram(pr);
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw Error('Nebula: ' + gl.getProgramInfoLog(pr));
    const us = [];
    for (let i = 0; i < gl.getProgramParameter(pr, gl.ACTIVE_UNIFORMS); i++) {
        const { name, type } = gl.getActiveUniform(pr, i);
        us.push([name, type, gl.getUniformLocation(pr, name)]);
    }
    return values => { // sets every active uniform; samplers take texture units
        gl.useProgram(pr);
        for (const [n, type, loc] of us) {
            const v = values[n];
            if (v === undefined) throw Error('Nebula: missing uniform ' + n);
            if (type === gl.FLOAT) gl.uniform1f(loc, v);
            else if (type === gl.FLOAT_VEC2) gl.uniform2fv(loc, v);
            else if (type === gl.FLOAT_VEC3) gl.uniform3fv(loc, v);
            else if (type === gl.FLOAT_MAT3) gl.uniformMatrix3fv(loc, false, v);
            else gl.uniform1i(loc, v);
        }
    };
}

async function initNebulaGL(N) {
    // The frame is copied to the page canvas right after it is drawn, so the drawing buffer need not be kept
    const gl = N.cv.getContext('webgl2', { alpha: false, depth: false, antialias: false, powerPreference: 'high-performance' });
    if (!gl) throw Error('Nebula needs WebGL 2, which this browser has turned off.');
    if (location.protocol === 'file:') throw Error('Serve the page over HTTP to load the nebula.');
    const res = await fetch(new URL('vendor/cloud-lab/engine/cells.dat', document.baseURI));
    if (!res.ok) throw Error('Nebula could not load its noise volume.');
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
    gl.disable(gl.DITHER);
    return { gl, cv: N.cv, tex, half: !!gl.getExtension('EXT_color_buffer_float') };
}

function prepareNebula(N, trace, finish, count, setup) {
    if (!N.load) {
        nebulaGL.load ??= initNebulaGL(nebulaGL);
        N.load = nebulaGL.load.then(({ gl, cv, tex, half }) => {
            N.gl = gl;
            N.cv = cv;
            N.half = half;
            if (setup) setup(N, tex);
            N.targets = Array.from({ length: count }, () => {
                const fb = gl.createFramebuffer(), t = tex(1, gl.TEXTURE_2D, true, gl.CLAMP_TO_EDGE);
                gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
                gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
                return { fb, t };
            });
            gl.bindFramebuffer(gl.FRAMEBUFFER, null);
            N.trace = nebulaProgram(gl, trace);
            N.finish = nebulaProgram(gl, finish);
            N.ready = true;
        }).catch(err => { console.error(err); N.error = err.message; });
    }
    if (!N.ready) cloudMessage(N.error ?? 'Lighting the nebula…');
    return N.ready;
}

// Auto resolution: when frames come slower than about 45 a second, render fewer pixels; step back up while they come fast,
// but not to the scale that was last too slow until a good while has passed. Scales move in steps of 5%, so small
// changes don't restart the accumulation every time.
function nebulaScale(N, key, dt) {
    const q = v => Math.round(v * 20) / 20, max = q(num(key + 'Detail') / 100);
    if (!document.getElementById(key + 'Auto').checked) return max;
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

function resizeNebula(N, key, fullSize = false) {
    const gl = N.gl;
    const now = performance.now(), scale = nebulaScale(N, key, (now - (N.wall ?? now)) / 1000);
    N.wall = now;
    const w = Math.max(1, Math.round(width * scale)), h = Math.max(1, Math.round(height * scale));
    const cw = fullSize ? width : w, ch = fullSize ? height : h;
    if (N.cv.width !== cw || N.cv.height !== ch) { N.cv.width = cw; N.cv.height = ch; }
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
    return [w, h];
}

function traceNebula(N, target, uniforms) {
    const gl = N.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, target.fb);
    gl.viewport(0, 0, ...uniforms.res);
    N.trace(uniforms);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, target.t);
    gl.generateMipmap(gl.TEXTURE_2D);
}

function presentNebula(N, target, uniforms) {
    const gl = N.gl, w = N.cv.width, h = N.cv.height;
    gl.viewport(0, 0, w, h);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, target.t);
    N.finish({ img: 1, res: [w, h], ...uniforms });
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(N.cv, 0, 0, width, height);
}

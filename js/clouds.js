// --- Animation 31: Clouds ---
// Flights through volumetric clouds rendered by Cloud Lab (github.com/lovisdotio/cloud-lab, MIT), copied unchanged
// into vendor/cloud-lab. Its engine splats a seeded scaffold of ellipsoids for each cloud family, bakes it into an
// eroded 3D density texture and a sun-visibility cache, then ray-marches that with multiple scattering, light
// shafts, bloom and a film curve. Each flight follows Cloud Lab's route for the family and ends where it began;
// every pass grows a new formation from a fresh seed, Tour and Cycle step to the next family and light, and a
// short dip through black hides the change (and the bake).
const CLOUD_FAMILIES = ['cumulus', 'cumulonimbus', 'cirrus', 'lenticular', 'mammatus', 'stratocumulus', 'supercell', 'sea'];
const CLOUD_LIGHTS = ['gold', 'silver', 'alpine', 'dawn', 'ember', 'storm', 'moon'];
const CLOUD_FADE = 1.5; // seconds of black at each change of formation
const cloudLab = { cv: document.createElement('canvas'), t: 0 };

function loadCloudLab(C) {
    const at = path => new URL('vendor/cloud-lab/' + path, document.baseURI).href;
    return Promise.all(['engine/index.js', 'examples/camera.js', 'examples/experiences.js'].map(p => import(at(p))))
        .then(async mods => {
            C.lib = Object.assign({}, ...mods);
            C.r = await C.lib.createCloudRenderer(C.cv);
        })
        .catch(err => {
            console.error(err);
            C.error = location.protocol === 'file:' ? 'Clouds needs the page served over HTTP, not opened as a file.' : err.message;
        });
}

function cloudMessage(text) {
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = '#888';
    ctx.font = '20px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(text, width / 2, height / 2);
    ctx.textAlign = 'start';
}

// The scene for flight number `pass`: family, light, a fresh seed, and the airflow Cloud Lab's own preset gives that family
function cloudScene(C, type, light, pass) {
    const cloud = type === 'tour' ? CLOUD_FAMILIES[(C.first + pass) % CLOUD_FAMILIES.length] : type;
    const lighting = light === 'cycle' ? CLOUD_LIGHTS[(C.first + pass) % CLOUD_LIGHTS.length] : light;
    const preset = Object.values(C.lib.experiences).find(e => e.cloud === cloud) ?? {};
    const flow = {};
    for (const k of ['wind', 'lift', 'shear', 'swirl', 'exposure']) if (k in preset) flow[k] = preset[k];
    C.lead = preset.lead ?? 0;
    return C.lib.scene({ ...flow, cloud, lighting, seed: Math.random() * 2 ** 32 });
}

function drawClouds() {
    const C = cloudLab;
    C.load ??= loadCloudLab(C);
    if (!C.r) return cloudMessage(C.error ?? 'Preparing the sky…');
    const type = document.getElementById('cloudsType').value, light = document.getElementById('cloudsLight').value;
    if (type + light !== C.key) { // new choice: start over from black
        C.key = type + light;
        C.t = 0;
        C.pass = -1;
        C.first = Math.floor(Math.random() * 56);
    }
    const D = C.lib.duration;
    C.t += frameDt(C) * num('cloudsSpeed');
    const pass = Math.floor(C.t / D), tp = C.t - pass * D;
    if (pass !== C.pass) {
        C.pass = pass;
        C.state = cloudScene(C, type, light, pass);
    }
    const scale = num('cloudsDetail') / 100;
    const w = Math.max(1, Math.round(width * scale)), h = Math.max(1, Math.round(height * scale));
    if (C.cv.width !== w || C.cv.height !== h) { C.cv.width = w; C.cv.height = h; }
    C.r.draw(C.state, C.lib.flight(C.state.cloud, tp + C.lead, w / h), tp, { quality: 0, accumulate: true, history: 0.85, reproject: true });

    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, width, height);
    ctx.globalAlpha = Math.max(0, Math.min(1, tp / CLOUD_FADE, (D - tp) / CLOUD_FADE));
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(C.cv, 0, 0, width, height);
    ctx.globalAlpha = 1;
}

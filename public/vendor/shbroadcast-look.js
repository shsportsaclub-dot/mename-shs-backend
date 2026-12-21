// SH BROADCAST LOOK: Scoring Heroes' own picture finish for the 3D match, so it reads like a TV broadcast and today's console
// cricket games instead of a flat 3D scene. Our own grade (not copied from any game):
//  - filmic contrast and a gentle saturation lift, with skin tones protected
//  - turf colour: the outfield reads as sunlit grass (yellow-green), not flat dark green
//  - split tone per light: day = clean and warm, dusk = golden, night = floodlit with cool shadows and a soft glow on lamps and LEDs
//  - lens vignette and a very light animated film grain
// Phone friendly: "lite" (one cheap pass, no glow) on phones, "full" (with glow) on computers, and it steps down by itself
// when the frame rate drops, then to "off" (plain picture) if the phone still struggles. ?fx=off|lite|full forces a level.
// Free: three.js post-processing (MIT) from the same three.js build the game already loads.

export const GRADES = {
  day:   { gain: 1.06, gamma: 0.96, contrast: 0.22, sat: 1.10, vib: 0.22, warm: [0.024, 0.012, -0.012], cool: [-0.010, 0.004, 0.018], lift: 0.010, turf: 0.65, vig: 0.16, grain: 0.012, bloom: 0.16, thr: 0.93 },
  dusk:  { gain: 1.16, gamma: 0.90, contrast: 0.24, sat: 1.16, vib: 0.22, warm: [0.045, 0.022, -0.020], cool: [-0.012, 0.002, 0.024], lift: 0.012, turf: 0.80, vig: 0.18, grain: 0.014, bloom: 0.30, thr: 0.86 },
  night: { gain: 1.14, gamma: 0.90, contrast: 0.26, sat: 1.12, vib: 0.24, warm: [0.020, 0.014, 0.002], cool: [-0.018, 0.004, 0.034], lift: 0.012, turf: 0.72, vig: 0.20, grain: 0.016, bloom: 0.42, thr: 0.80 },
};

// The grade, in display colours (after tone mapping). Kept as plain GLSL so it compiles on WebGL1 phones too.
export const GRADE_SHADER = {
  uniforms: {
    tDiffuse: { value: null }, uGain: { value: 1.1 }, uGamma: { value: 0.92 }, uContrast: { value: 0.18 }, uSat: { value: 1.1 }, uVib: { value: 0.18 },
    uWarm: { value: [0.02, 0.01, -0.01] }, uCool: { value: [-0.01, 0.0, 0.02] }, uLift: { value: 0.015 }, uTurf: { value: 0.4 },
    uVig: { value: 0.22 }, uGrain: { value: 0.014 }, uTime: { value: 0 }, uAspect: { value: 1.78 },
  },
  vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
  fragmentShader: `precision highp float;
uniform sampler2D tDiffuse;uniform float uGain,uGamma,uContrast,uSat,uVib,uLift,uTurf,uVig,uGrain,uTime,uAspect;uniform vec3 uWarm,uCool;varying vec2 vUv;
float luma(vec3 c){return dot(c,vec3(0.2126,0.7152,0.0722));}
vec3 rgb2hsv(vec3 c){vec4 K=vec4(0.,-1./3.,2./3.,-1.);vec4 p=mix(vec4(c.bg,K.wz),vec4(c.gb,K.xy),step(c.b,c.g));vec4 q=mix(vec4(p.xyw,c.r),vec4(c.r,p.yzx),step(p.x,c.r));float d=q.x-min(q.w,q.y);float e=1.0e-10;return vec3(abs(q.z+(q.w-q.y)/(6.*d+e)),d/(q.x+e),q.x);}
vec3 hsv2rgb(vec3 c){vec3 p=abs(fract(c.xxx+vec3(1.,2./3.,1./3.))*6.-3.);return c.z*mix(vec3(1.),clamp(p-1.,0.,1.),c.y);}
float hash(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
void main(){vec4 s=texture2D(tDiffuse,vUv);vec3 c=pow(clamp(s.rgb*uGain,0.0,1.0),vec3(uGamma));   // exposure and mid-tones like a TV camera's
  vec3 h=rgb2hsv(c);
  // turf: greens (hue ~0.22-0.42) lean toward sunlit yellow-green and lift a little; skin and kits are outside this band
  float g=smoothstep(0.20,0.26,h.x)*(1.0-smoothstep(0.40,0.46,h.x))*smoothstep(0.12,0.30,h.y);
  h.x-=0.03*uTurf*g;h.z*=1.0+0.22*uTurf*g;h.y*=1.0+0.05*uTurf*g;
  // skin band (orange hues) keeps its own saturation
  float skin=smoothstep(0.02,0.05,h.x)*(1.0-smoothstep(0.10,0.14,h.x));
  float vib=uVib*(1.0-h.y)*(1.0-skin);h.y=clamp(h.y*mix(uSat,1.0,skin)+vib*h.y,0.0,1.0);
  c=hsv2rgb(h);
  // filmic S-curve around mid grey, slight black lift
  vec3 x=clamp(c,0.0,1.0);c=mix(x,x*x*(3.0-2.0*x),uContrast);c=c*(1.0-uLift)+uLift;
  // split tone: warm light, cool shade
  float L=luma(c);c+=uWarm*smoothstep(0.45,1.0,L)+uCool*(1.0-smoothstep(0.0,0.55,L));
  // lens vignette (oval for wide screens)
  vec2 d=(vUv-0.5)*vec2(uAspect/1.78,1.0);c*=1.0-uVig*smoothstep(0.32,0.95,dot(d,d)*2.2);
  // very light grain, so flat areas do not band
  c+=(hash(vUv*vec2(1920.,1080.)+fract(uTime)*91.7)-0.5)*uGrain;
  gl_FragColor=vec4(clamp(c,0.0,1.0),s.a);}`,
};

export function pickTier({ phone = false, query = '' } = {}) {
  const q = String(query || '').toLowerCase();
  if (q === 'off' || q === 'lite' || q === 'full') return q;
  return phone ? 'lite' : 'full';
}

// Frame-rate guard: averages the frame time over windows; full -> lite below 26 fps, lite -> off below 18 fps.
export function makeGuard(start, { win = 3, full = 26, lite = 18 } = {}) {
  let tier = start, acc = 0, n = 0, settle = 2;
  return {
    get tier() { return tier; },
    frame(dt) {
      if (!(dt > 0) || dt > 0.5) return tier;   // tab hidden or a pause: ignore
      acc += dt; n++;
      if (acc < win) return tier;
      const fps = n / acc; acc = 0; n = 0;
      if (settle > 0) { settle--; return tier; }   // the first windows include loading the players
      if (tier === 'full' && fps < full) tier = 'lite'; else if (tier === 'lite' && fps < lite) tier = 'off';
      return tier;
    },
  };
}

export async function createLook(THREE, renderer, scene, camera, { phone = false, query = '', mood = 'night' } = {}) {
  let tier = pickTier({ phone, query }), composer = null, grade = null, bloom = null, ready = false, t = 0, cur = mood;
  const forced = ['off', 'lite', 'full'].includes(String(query || '').toLowerCase()), guard = makeGuard(tier);   // a level asked for in the address is kept
  const plain = () => renderer.render(scene, camera);
  if (tier === 'off') return { tier: () => 'off', render: plain, setSize() {}, setMood() {}, ready: () => false };
  const [{ EffectComposer }, { RenderPass }, { ShaderPass }, { OutputPass }] = await Promise.all([
    import('three/addons/postprocessing/EffectComposer.js'), import('three/addons/postprocessing/RenderPass.js'),
    import('three/addons/postprocessing/ShaderPass.js'), import('three/addons/postprocessing/OutputPass.js')]);
  const size = new THREE.Vector2(); renderer.getSize(size);
  composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType }));
  composer.setPixelRatio(renderer.getPixelRatio()); composer.setSize(size.x, size.y);
  composer.addPass(new RenderPass(scene, camera));
  if (tier === 'full') {
    const { UnrealBloomPass } = await import('three/addons/postprocessing/UnrealBloomPass.js');
    bloom = new UnrealBloomPass(new THREE.Vector2(size.x / 2, size.y / 2), 0.3, 0.55, 0.85); composer.addPass(bloom);
  }
  composer.addPass(new OutputPass());
  grade = new ShaderPass(GRADE_SHADER); composer.addPass(grade);
  const apply = m => {
    const G = GRADES[m] || GRADES.night; cur = GRADES[m] ? m : 'night'; const u = grade.uniforms;
    u.uGain.value = G.gain; u.uGamma.value = G.gamma; u.uContrast.value = G.contrast; u.uSat.value = G.sat; u.uVib.value = G.vib; u.uWarm.value = G.warm; u.uCool.value = G.cool;
    u.uLift.value = G.lift; u.uTurf.value = G.turf; u.uVig.value = G.vig; u.uGrain.value = phone ? G.grain * 0.6 : G.grain;
    if (bloom) { bloom.strength = G.bloom; bloom.threshold = G.thr; }
  };
  apply(mood); ready = true;
  let lastNow = performance.now();
  return {
    tier: () => tier, ready: () => ready,
    setMood: m => apply(m),
    setSize(w, h) { if (!composer) return; composer.setPixelRatio(renderer.getPixelRatio()); composer.setSize(w, h); grade.uniforms.uAspect.value = w / Math.max(1, h); },
    render() {
      const now = performance.now(), dt = (now - lastNow) / 1000; lastNow = now;
      const nt = forced ? tier : guard.frame(dt);
      if (nt !== tier) {   // step down: drop the glow, then the whole finish
        tier = nt; if (bloom && tier !== 'full') { bloom.enabled = false; }
        try { console.info('LOOK tier', tier); } catch {}
      }
      if (tier === 'off') return plain();
      t += dt; grade.uniforms.uTime.value = t; renderer.getSize(size); grade.uniforms.uAspect.value = size.x / Math.max(1, size.y);
      composer.render(dt);
    },
  };
}

// Chennai, 12 December 2026: locally drawn, unbranded interpretations of the
// official match shirt palettes. No product photos, sponsors or crest art.
// cricket.com.au/matches/CA:40719
// shop.cricket.com.au/products/renegades-2026-27-chennai-playing-tee-craumz0120
// shop.cricket.com.au/products/scorchers-2026-27-chennai-playing-tee-craumz0121
// WNCL match 7, Dec 14, 2026: CA match footage attests the colors, not a license
// to copy logos or kit artwork. These shapes use SH's existing materials.
// cricket.com.au/videos/4623340/maddie-penna-continues-rich-vein-of-form-with-classy-ton-wncl-south-australia-v-western-australia-highlights-latest-news
const kits = Object.freeze({
  'wncl-sa-1214': Object.freeze({ id:'wncl-sa-1214', shirt:'#c72237', shade:'#c72237', collar:'#b51b2f', trousers:'#17243e', head:'#c72237', fit:'clean-waist' }),
  'wncl-wa-1214': Object.freeze({ id:'wncl-wa-1214', shirt:'#edbd29', shade:'#19202a', collar:'#19202a', trousers:'#19202a', head:'#19202a', fit:'clean-waist' }),
  'test-whites': Object.freeze({ id:'test-whites', shirt:'#f8f7f0', shade:'#f8f7f0', collar:'#eeece4', piping:'#f8f7f0' }),
  'chennai-renegades': Object.freeze({ id: 'chennai-renegades', shirt: '#ce2028', shade: '#9f1621', collar: '#202020', piping: '#e3caca' }),
  'chennai-scorchers': Object.freeze({ id: 'chennai-scorchers', shirt: '#ed7027', shade: '#874724', collar: '#e46c24', piping: '#cca262' }),
});

export const fixtureKitById = id => Object.hasOwn(kits, id) ? kits[id] : null;

export function chennaiTeamKits(fixture, A, B) {
  if (fixture?.id !== 'ykm480b57c493' || !/^(?:t20|twenty20)$/i.test(String(fixture.type || '').trim())) return null;
  const id = name => {
    const n = String(name || '').trim().toLowerCase().replace(/\s+/g,' ').replace(/ men$/,'');
    if (n === 'melbourne renegades') return 'chennai-renegades';
    if (n === 'perth scorchers') return 'chennai-scorchers';
    return '';
  };
  const a = id(A?.name), b = id(B?.name);
  return a && b && a !== b ? { A: kits[a], B: kits[b] } : null;
}

export function matchTeamKits(fixture, A, B) {
  const format=String(fixture?.type||'').trim().toLowerCase();
  if(/(?:^|[^a-z])tests?(?:[^a-z]|$)|^first[ -]?class$/.test(format))
    return {A:kits['test-whites'], B:kits['test-whites']};
  if(fixture?.id==='ykme965c08864' && /^(?:odi|list[ -]?a|one[ -]?day|50[ -]?over)$/.test(format)){
    const id=t=>{
      const n=String(t?.name||'').toLowerCase().replace(/[’']/g,'').trim().replace(/\s+/g,' ');
      if(/^(?:south australia(?:n)?(?: scorpions)?|sa scorpions)(?: women(?:s)?| wom| w| \(w\))?$/.test(n))return 'wncl-sa-1214';
      if(/^western australia(?: women(?:s)?| wom| w| \(w\))?$/.test(n))return 'wncl-wa-1214';
      return '';
    };
    const a=id(A),b=id(B);
    if(a&&b&&a!==b)return {A:kits[a],B:kits[b]};
  }
  return chennaiTeamKits(fixture,A,B);
}
const jerseyMasks = {
  'test-whites': 'float shTint = 0.0;',
  'chennai-renegades': `
    float band = fract((vSHRest.x + .36) * 15.6);
    float width = max(fwidth(band) * .55, .012);
    float shTint = smoothstep(.46 - width, .46 + width, band);
  `,
  'chennai-scorchers': `
    float x = vSHRest.x, y = vSHRest.y - 1.38, z = vSHRest.z;
    float drift = x * 19.0 + y * 22.0 + 2.1 * sin(y * 22.0 - x * 10.0 + z * 10.0);
    float broad = sin(drift + .9 * sin(x * 25.0 + y * 11.0));
    float shTint = .88 * smoothstep(.05, .64, broad);
  `,
};

// Apply the color on the rest shape so it moves with the cloth, not the camera.
export function addFixtureShirtPattern(THREE, shader, kit, rocketbox=false) {
  if(kit.id==='wncl-sa-1214')return; // solid red as seen in match footage
  if(kit.id==='wncl-wa-1214'){
    shader.uniforms.shKitShade={value:new THREE.Color(kit.shade)};
    shader.uniforms.shSleeveEdge={value:rocketbox?21:.183};
    shader.uniforms.shSleeveBlend={value:rocketbox?1.4:.012};
    shader.vertexShader='varying float vSHKitX;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>','#include <begin_vertex>\n vSHKitX=abs(position.x);');
    shader.fragmentShader='varying float vSHKitX;\nuniform vec3 shKitShade;\nuniform float shSleeveEdge;\nuniform float shSleeveBlend;\n'+shader.fragmentShader.replace(
      '#include <map_fragment>', `#include <map_fragment>
      float mask=smoothstep(shSleeveEdge,shSleeveEdge+shSleeveBlend,vSHKitX);
      diffuseColor.rgb=mix(diffuseColor.rgb,shKitShade*clamp(length(diffuseColor.rgb)*1.35,.62,1.0),mask);`);
    return;
  }
  shader.uniforms.shKitShade = { value: new THREE.Color(kit.shade) };
  shader.uniforms.shKitPiping = { value: new THREE.Color(kit.piping) };
  shader.vertexShader = 'varying vec3 vSHRest;\n' + shader.vertexShader.replace(
    '#include <begin_vertex>', '#include <begin_vertex>\n vSHRest = position;');
  shader.fragmentShader = 'varying vec3 vSHRest;\nuniform vec3 shKitShade;\nuniform vec3 shKitPiping;\n' + shader.fragmentShader.replace(
    '#include <map_fragment>', `#include <map_fragment>
    ${jerseyMasks[kit.id]}
    diffuseColor.rgb = mix(diffuseColor.rgb, shKitShade * .92, shTint);
    float shoulder = abs(vSHRest.x);
    float edge = abs(vSHRest.y - (1.655 - shoulder * .27));
    float line = (1.0 - smoothstep(.004, .009, edge)) * smoothstep(.07, .125, shoulder);
    diffuseColor.rgb = mix(diffuseColor.rgb, shKitPiping, line * .78);
  `);
}

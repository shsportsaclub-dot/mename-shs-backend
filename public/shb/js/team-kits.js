// Universal cricket kit resolver for national sides and major franchise teams.
// Recognised teams get a stable home-kit palette; unknown teams retain the colour
// selected in Match Control. Test whites are applied by the 3D match engine.
const PROFILES = [
  [/melbourne renegades|\bmlr\b/i, '#cb1732', '#221f26', '#f5f5f5'],
  [/perth scorchers|\bprs\b/i, '#f46b23', '#26242a', '#f5f5f5'],
  [/mumbai indians|mi emirates|mi new york|mi cape town|\bmi\b/i, '#0756a5', '#f5f7fb', '#d6ad3a'],
  [/chennai super kings|\bcsk\b|joburg super kings|texas super kings/i, '#f2c400', '#f2c400', '#172554'],
  [/royal challengers|\brcb\b/i, '#b51f32', '#171717', '#d7b56d'],
  [/kolkata knight riders|\bkkr\b|abu dhabi knight riders/i, '#4b287d', '#f2f2f2', '#d4af37'],
  [/sunrisers|\bsrh\b|eastern cape sunrisers/i, '#f36b21', '#202b46', '#f7c948'],
  [/delhi capitals|pretoria capitals/i, '#17449b', '#d7193f', '#f5f5f5'],
  [/punjab kings|\bpbks\b/i, '#d51f36', '#d51f36', '#f5f5f5'],
  [/rajasthan royals|paarl royals/i, '#e4007c', '#173b7a', '#f5f5f5'],
  [/gujarat titans/i, '#18233c', '#18233c', '#b7c5d8'],
  [/lucknow super giants|durban super giants/i, '#0757bd', '#0757bd', '#f2c400'],
  [/islamabad united/i, '#d7193f', '#171717', '#f5f5f5'],
  [/lahore qalandars/i, '#d7193f', '#171717', '#f5f5f5'],
  [/karachi kings/i, '#0756a5', '#0756a5', '#d7193f'],
  [/peshawar zalmi/i, '#f2c400', '#171717', '#d7193f'],
  [/quetta gladiators/i, '#5b2c83', '#5b2c83', '#f2c400'],
  [/multan sultans/i, '#168b8b', '#168b8b', '#f5f5f5'],
  [/\bindia\b|\bind\b/i, '#1769d2', '#1769d2', '#f2c94c'],
  [/australia|\baus\b/i, '#d6a900', '#d6a900', '#176b45'],
  [/england|\beng\b/i, '#183b70', '#183b70', '#e6edf5'],
  [/pakistan|\bpak\b/i, '#087443', '#087443', '#f5f5f5'],
  [/south africa|\brsa\b/i, '#087443', '#087443', '#f2c94c'],
  [/new zealand|\bnz\b|black caps/i, '#17191d', '#17191d', '#f5f5f5'],
  [/sri lanka|\bsl\b/i, '#174b9b', '#174b9b', '#f2c94c'],
  [/bangladesh|\bban\b/i, '#087443', '#087443', '#d7193f'],
  [/afghanistan|\bafg\b/i, '#1768a8', '#1768a8', '#d7193f'],
  [/west indies|windies|\bwi\b/i, '#702044', '#702044', '#f2c94c'],
  [/ireland|\bire\b/i, '#168b55', '#168b55', '#f5f5f5'],
  [/zimbabwe|\bzim\b/i, '#c8102e', '#c8102e', '#f2c94c'],
  [/nepal|\bnep\b/i, '#c8102e', '#c8102e', '#173b7a'],
  [/netherlands|dutch|\bned\b/i, '#ef7622', '#ef7622', '#173b7a'],
  [/scotland|\bsco\b/i, '#263b83', '#263b83', '#f5f5f5'],
  [/united arab emirates|\buae\b|emirates/i, '#b51f32', '#b51f32', '#f5f5f5'],
  [/oman|\boma\b/i, '#c8102e', '#c8102e', '#f5f5f5'],
  [/united states|\busa\b|america/i, '#173b7a', '#c8102e', '#f5f5f5'],
  [/canada|\bcan\b/i, '#c8102e', '#c8102e', '#f5f5f5'],
  [/namibia|\bnam\b/i, '#1769d2', '#1769d2', '#d7193f'],
  [/uganda|\buga\b/i, '#e5b400', '#171717', '#d7193f'],
  [/hong kong/i, '#c8102e', '#c8102e', '#f5f5f5'],
  [/papua new guinea|\bpng\b/i, '#c8102e', '#c8102e', '#f2c94c'],
];
const DEFAULT_ACCENT = '#f2c94c';
export function resolveTeamKit(name, fallback) {
  const label = String(name || '').trim();
  const match = PROFILES.find(([pattern]) => pattern.test(label));
  const primary = match ? match[1] : (/^#[0-9a-f]{6}$/i.test(fallback || '') ? fallback : '#1d4ed8');
  return {
    primary,
    pants: match ? match[2] : primary,
    accent: match ? match[3] : DEFAULT_ACCENT,
    profile: match ? 'team-profile' : 'custom-colour',
  };
}

export function resolveMatchTeamKit(name, {format, fallback} = {}) {
  if (String(format || '').trim().toLowerCase() === 'test')
    return { primary: '#f8fafc', pants: '#f8fafc', accent: '#f8fafc', profile: 'test-white' };
  const kit = resolveTeamKit(name, fallback);
  return { ...kit, profile: kit.profile === 'team-profile' ? 'team-palette' : 'fallback-palette' };
}

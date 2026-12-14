import type { Palette, ThemeId } from '../types';
import { THEME_INDEX, THEME_ORDER } from '../constants';

export { THEME_INDEX, THEME_ORDER };

export const PALETTES: Record<ThemeId, Palette> = {
  noir: { id: 'noir', name: '夜雨霓虹', nameEn: 'NEON NOIR', blurb: '雨幕、霓虹与一池颠倒的灯。', ui: { bg:'#060911', ink:'#F5F1E8', muted:'#98A3BD', accent:'#FF3D7F', accent2:'#2EE6FF', accent3:'#FFB35C', panel:'rgba(8,12,24,0.66)', hairline:'rgba(213,225,255,0.14)' }, scene: { neon:['#FF3D7F','#2EE6FF','#FFB35C','#9E7BFF','#7CFFC4'], windows:'#FFC77A', skyTop:'#040714', skyHorizon:'#1D123F', skyGround:'#090B1A', fog:'#14102E', hemiSky:'#3B3C8F', hemiGround:'#1A1026', sun:'#FFD3A8', moon:'#8EA6FF', road:'#0C101C', sidewalk:'#1B2030', facade:['#2D3349','#373E57','#242A3E'], water:'#06101E', silhouette:'#0B0E1A', carColors:['#B9C6DD','#4B5878','#A33A62','#D9A441'] }, bloom:{ strength:.62, radius:.48, threshold:.78 } },
  miami: { id:'miami', name:'落日汽水', nameEn:'SUNSET SODA', blurb:'潮热暮色里，粉与青在街角冒泡。', ui:{ bg:'#150A18', ink:'#FFF5EA', muted:'#D0ACB7', accent:'#FF5C9E', accent2:'#35E0CF', accent3:'#FFC15E', panel:'rgba(28,12,26,0.62)', hairline:'rgba(255,230,220,0.16)' }, scene:{ neon:['#FF5C9E','#35E0CF','#FFC15E','#8C6BFF','#FF7A6B'], windows:'#FFD49A', skyTop:'#25124B', skyHorizon:'#FF7B5C', skyGround:'#2A1338', fog:'#4A1F4C', hemiSky:'#FF9B78', hemiGround:'#2D1640', sun:'#FFB069', moon:'#FFC4D8', road:'#151019', sidewalk:'#2B1F2B', facade:['#46305A','#503768','#3A254B'], water:'#1C0F2A', silhouette:'#150D1C', carColors:['#FFD5C2','#2E5D6E','#E0507F','#FFC15E'] }, bloom:{ strength:.55, radius:.50, threshold:.76 } },
  acid:{ id:'acid', name:'酸雨电台', nameEn:'ACID RADIO', blurb:'天还没亮，电台先醒了。', ui:{ bg:'#06100B', ink:'#F0FFE8', muted:'#92B39C', accent:'#B8FF3D', accent2:'#A57BFF', accent3:'#FFD34D', panel:'rgba(7,18,12,0.66)', hairline:'rgba(216,255,200,0.14)' }, scene:{ neon:['#B8FF3D','#A57BFF','#FFD34D','#2BF5C8','#FF5C8A'], windows:'#FFE27A', skyTop:'#030D0A', skyHorizon:'#163A22', skyGround:'#06110C', fog:'#0E2417', hemiSky:'#4B7E5A', hemiGround:'#0E1A12', sun:'#D8FFB0', moon:'#C8FF9E', road:'#0B1410', sidewalk:'#18231B', facade:['#243D30','#2D4A3B','#1D3328'], water:'#07140F', silhouette:'#0A110C', carColors:['#D9FFA8','#2F5A48','#7B5AC8','#E8C04A'] }, bloom:{ strength:.60, radius:.46, threshold:.76 } },
  arctic:{ id:'arctic', name:'极夜雪巷', nameEn:'POLAR SNOW', blurb:'雪落在霓虹上，整条街安静了一拍。', ui:{ bg:'#071018', ink:'#EEF7FF', muted:'#8FA8BE', accent:'#6BE8FF', accent2:'#FF8FB8', accent3:'#FFE08A', panel:'rgba(8,18,28,0.66)', hairline:'rgba(214,238,255,0.16)' }, scene:{ neon:['#6BE8FF','#FF8FB8','#FFE08A','#9C8CFF','#5CFFD6'], windows:'#FFE3A8', skyTop:'#030A15', skyHorizon:'#163B58', skyGround:'#08121F', fog:'#0B2335', hemiSky:'#5A8FBC', hemiGround:'#0B1522', sun:'#E6F2FF', moon:'#DCEBFF', road:'#0E1722', sidewalk:'#1C2A38', facade:['#293F58','#324C69','#22364B'], water:'#071722', silhouette:'#0A121D', carColors:['#DCEBFA','#3C5870','#B05676','#D8C078'] }, bloom:{ strength:.60, radius:.50, threshold:.78 } },
};

export function applyPaletteToDocument(palette: Palette, root: HTMLElement | Document = document): void {
  const isDocument = 'documentElement' in root;
  const target = isDocument ? root.documentElement : root;
  const doc = isDocument ? root : root.ownerDocument;
  const values: Record<string, string> = { '--bg':palette.ui.bg, '--ink':palette.ui.ink, '--muted':palette.ui.muted, '--accent':palette.ui.accent, '--accent-2':palette.ui.accent2, '--accent-3':palette.ui.accent3, '--panel':palette.ui.panel, '--hairline':palette.ui.hairline };
  for (const [key, value] of Object.entries(values)) target.style.setProperty(key, value);
  target.setAttribute('data-theme', palette.id);
  let meta = doc.querySelector('meta[name="theme-color"]');
  if (!meta) { meta = doc.createElement('meta'); meta.setAttribute('name','theme-color'); doc.head.append(meta); }
  meta.setAttribute('content', palette.ui.bg);
}

export function neonColor(palette: Palette, role: number): string { return palette.scene.neon[Math.max(0, Math.min(4, Math.trunc(role)))]; }

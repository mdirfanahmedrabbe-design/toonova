// Lightweight flat-colour village art: thick outlines, original characters and locations.
import type { Resident, VillageLocation } from '../../lib/world/types';
import { VILLAGE_LOCATIONS } from '../../lib/villageStyle';

const OUTLINE = '#2A1F2D';

export function VillageAvatar({ resident, size = 72, className = '' }: { resident: Resident; size?: number; className?: string }) {
  const l = resident.look;
  const isFemale = resident.gender === 'female';
  const isChild = resident.age < 16;
  const headY = isChild ? 64 : 58;
  const headR = isChild ? 25 : 28;
  const bodyTop = isChild ? 90 : 86;
  const hijabColor = l.outfitAccent && isFemale ? l.outfitAccent : l.outfitPrimary;
  const headColor = isFemale ? hijabColor : l.topiColor || l.outfitAccent;
  const faceFill = l.skin;
  const stroke = { stroke: OUTLINE, strokeWidth: 4.5, strokeLinejoin: 'round' as const, strokeLinecap: 'round' as const };
  return (
    <svg
      className={`v-avatar ${className}`}
      width={size}
      height={Math.round(size * 1.12)}
      viewBox="0 0 120 134"
      role="img"
      aria-label={`${resident.name} character sheet portrait`}
    >
      <rect x="2" y="2" width="116" height="130" rx="24" fill="#F5E7D2" stroke="rgba(42,31,45,0.12)" strokeWidth="2" />
      <circle cx="92" cy="28" r="15" fill="#FFD98A" opacity="0.75" />
      <path d="M2 108 Q34 94 62 104 Q92 114 118 100 L118 108 Q118 130 96 130 L24 130 Q2 130 2 108 Z" fill="#A9D47C" opacity="0.65" />
      {/* Body / outfit */}
      <path
        d={isChild ? `M34 ${bodyTop + 34} L38 ${bodyTop} Q60 ${bodyTop - 8} 82 ${bodyTop} L86 ${bodyTop + 34} Q60 ${bodyTop + 42} 34 ${bodyTop + 34} Z` : `M26 130 L34 ${bodyTop + 4} Q60 ${bodyTop - 10} 86 ${bodyTop + 4} L94 130 Z`}
        fill={l.outfitPrimary}
        {...stroke}
      />
      {isFemale ? (
        <path d={`M40 ${bodyTop + 2} Q60 ${bodyTop + 18} 80 ${bodyTop + 2}`} fill="none" stroke={l.outfitAccent} strokeWidth="6" strokeLinecap="round" />
      ) : (
        <>
          <path d={`M60 ${bodyTop - 2} L60 ${bodyTop + 30}`} stroke={l.outfitAccent} strokeWidth="4" strokeLinecap="round" />
          <path d={`M48 ${bodyTop + 2} L60 ${bodyTop + 12} L72 ${bodyTop + 2}`} fill="none" stroke={OUTLINE} strokeWidth="3.5" strokeLinejoin="round" />
        </>
      )}
      {/* Neck */}
      <rect x="52" y={headY + headR - 6} width="16" height="16" rx="6" fill={faceFill} {...stroke} />
      {/* Hijab back / long drape */}
      {isFemale && (
        <path
          d={l.hijabStyle === 'long' ? `M26 ${headY + 2} Q20 ${headY - 34} 60 ${headY - 36} Q100 ${headY - 34} 94 ${headY + 2} Q98 ${headY + 36} 88 ${bodyTop + 22} L32 ${bodyTop + 22} Q22 ${headY + 36} 26 ${headY + 2} Z` : `M27 ${headY + 4} Q22 ${headY - 32} 60 ${headY - 34} Q98 ${headY - 32} 93 ${headY + 4} Q92 ${headY + 26} 76 ${headY + 30} L44 ${headY + 30} Q28 ${headY + 26} 27 ${headY + 4} Z`}
          fill={headColor}
          {...stroke}
        />
      )}
      {/* Head */}
      <ellipse cx="60" cy={headY} rx={headR} ry={headR + 2} fill={faceFill} {...stroke} />
      {/* Ears for men */}
      {!isFemale && (
        <>
          <circle cx={60 - headR - 1} cy={headY + 2} r="6" fill={faceFill} {...stroke} />
          <circle cx={60 + headR + 1} cy={headY + 2} r="6" fill={faceFill} {...stroke} />
        </>
      )}
      {/* Face opening for hijab */}
      {isFemale && <ellipse cx="60" cy={headY + 2} rx={headR - 7} ry={headR - 2} fill={faceFill} stroke={OUTLINE} strokeWidth="3" />}
      {/* Topi for men */}
      {!isFemale && (
        <>
          <path d={`M${60 - headR + 2} ${headY - 14} Q${60 - headR + 4} ${headY - headR - 10} 60 ${headY - headR - 10} Q${60 + headR - 4} ${headY - headR - 10} ${60 + headR - 2} ${headY - 14} Z`} fill={headColor} {...stroke} />
          <path d={`M${60 - headR + 2} ${headY - 14} Q60 ${headY - 8} ${60 + headR - 2} ${headY - 14}`} fill="none" stroke={OUTLINE} strokeWidth="3.5" />
        </>
      )}
      {/* Eyes */}
      {l.eyeStyle === 'smiling' ? (
        <>
          <path d={`M${60 - 15} ${headY + 1} q5 -6 10 0`} fill="none" stroke={OUTLINE} strokeWidth="4" strokeLinecap="round" />
          <path d={`M${60 + 5} ${headY + 1} q5 -6 10 0`} fill="none" stroke={OUTLINE} strokeWidth="4" strokeLinecap="round" />
        </>
      ) : (
        <>
          <ellipse cx={60 - 10} cy={headY + 1} rx={l.eyeStyle === 'almond' ? 4.2 : 4.8} ry={l.eyeStyle === 'almond' ? 5.2 : 5.8} fill="#FFFFFF" stroke={OUTLINE} strokeWidth="3" />
          <ellipse cx={60 + 10} cy={headY + 1} rx={l.eyeStyle === 'almond' ? 4.2 : 4.8} ry={l.eyeStyle === 'almond' ? 5.2 : 5.8} fill="#FFFFFF" stroke={OUTLINE} strokeWidth="3" />
          <circle cx={60 - 9.5} cy={headY + 1.5} r="2.6" fill={OUTLINE} />
          <circle cx={60 + 10.5} cy={headY + 1.5} r="2.6" fill={OUTLINE} />
        </>
      )}
      {/* Brows */}
      <path d={`M${60 - 16} ${headY - 9} q6 -3 11 -1`} fill="none" stroke={OUTLINE} strokeWidth="3.2" strokeLinecap="round" />
      <path d={`M${60 + 5} ${headY - 10} q5 -2 11 1`} fill="none" stroke={OUTLINE} strokeWidth="3.2" strokeLinecap="round" />
      {/* Nose */}
      <path d={`M60 ${headY + 5} q-3 5 1 6`} fill="none" stroke={OUTLINE} strokeWidth="2.8" strokeLinecap="round" />
      {/* Beard */}
      {l.hasBeard && (
        <path d={`M${60 - headR + 6} ${headY + 10} Q${60 - 18} ${headY + headR + 10} 60 ${headY + headR + 12} Q${60 + 18} ${headY + headR + 10} ${60 + headR - 6} ${headY + 10} Q60 ${headY + 24} ${60 - headR + 6} ${headY + 10} Z`} fill={l.beardColor || '#ECE7DD'} stroke={OUTLINE} strokeWidth="3.5" strokeLinejoin="round" />
      )}
      {/* Mouth */}
      <path d={`M${60 - 9} ${headY + 15} q9 8 18 0`} fill="none" stroke={OUTLINE} strokeWidth="4" strokeLinecap="round" />
      {/* Cheeks */}
      <circle cx={60 - 19} cy={headY + 10} r="4" fill="#E8796A" opacity="0.35" />
      <circle cx={60 + 19} cy={headY + 10} r="4" fill="#E8796A" opacity="0.35" />
      {/* Glasses */}
      {l.hasGlasses && (
        <>
          <circle cx={60 - 10} cy={headY + 1} r="9" fill="none" stroke={OUTLINE} strokeWidth="3" />
          <circle cx={60 + 10} cy={headY + 1} r="9" fill="none" stroke={OUTLINE} strokeWidth="3" />
          <path d={`M${60 - 1} ${headY + 1} L${60 + 1} ${headY + 1}`} stroke={OUTLINE} strokeWidth="3" />
        </>
      )}
      {/* Age lines */}
      {l.ageLines && (
        <>
          <path d={`M${60 - 20} ${headY - 12} q4 -2 7 0`} fill="none" stroke={OUTLINE} strokeWidth="2" opacity="0.5" />
          <path d={`M${60 + 13} ${headY - 12} q4 -2 7 0`} fill="none" stroke={OUTLINE} strokeWidth="2" opacity="0.5" />
        </>
      )}
    </svg>
  );
}

function Tree({ x, y, s = 1, color = '#3F8F5B' }: { x: number; y: number; s?: number; color?: string }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <rect x="-3" y="-18" width="6" height="22" rx="2" fill="#7A4B32" stroke={OUTLINE} strokeWidth="2.4" />
      <circle cx="0" cy="-28" r="15" fill={color} stroke={OUTLINE} strokeWidth="2.4" />
      <circle cx="-11" cy="-20" r="10" fill={color} stroke={OUTLINE} strokeWidth="2.4" />
      <circle cx="11" cy="-21" r="10" fill={color} stroke={OUTLINE} strokeWidth="2.4" />
    </g>
  );
}

export function LocationArt({ id, className = '' }: { id: string; className?: string }) {
  const loc: VillageLocation = VILLAGE_LOCATIONS.find((l) => l.id === id) || VILLAGE_LOCATIONS[0];
  const [sky, ground, accent] = loc.palette;
  const st = { stroke: OUTLINE, strokeWidth: 2.4, strokeLinejoin: 'round' as const, strokeLinecap: 'round' as const };
  const scene = () => {
    switch (loc.id) {
      case 'tin-house':
        return (
          <>
            <rect x="0" y="62" width="160" height="28" fill={ground} />
            <Tree x={132} y={64} s={0.9} />
            <rect x="38" y="42" width="62" height="34" fill="#F4E3C3" {...st} />
            <path d="M28 44 L69 20 L110 44 Z" fill={accent} {...st} />
            <path d="M34 44 L69 24 M104 44 L69 24" stroke="#FFFFFF" strokeWidth="1.6" opacity="0.5" />
            <rect x="60" y="54" width="16" height="22" rx="2" fill="#7A4B32" {...st} />
            <rect x="44" y="52" width="11" height="11" rx="2" fill="#BFE8FF" {...st} />
            <rect x="83" y="52" width="11" height="11" rx="2" fill="#BFE8FF" {...st} />
          </>
        );
      case 'mud-house':
        return (
          <>
            <rect x="0" y="62" width="160" height="28" fill={ground} />
            <Tree x={136} y={64} s={0.85} />
            <rect x="42" y="44" width="64" height="32" rx="3" fill="#D9A06B" {...st} />
            <path d="M32 46 L74 20 L116 46 Z" fill="#C9A15C" {...st} />
            <path d="M40 44 L74 24 L108 44" fill="none" stroke="#8B5E3C" strokeWidth="2" />
            <rect x="66" y="56" width="16" height="20" rx="2" fill="#8B4A32" {...st} />
            <rect x="48" y="54" width="10" height="10" rx="2" fill="#FFE3B8" {...st} />
          </>
        );
      case 'tube-well':
        return (
          <>
            <rect x="0" y="62" width="160" height="28" fill={ground} />
            <rect x="52" y="68" width="56" height="10" rx="3" fill="#C96A4B" {...st} />
            <rect x="76" y="34" width="8" height="38" fill="#5B8FB9" {...st} />
            <path d="M80 34 L80 24 L100 24 L100 34" fill="none" {...st} />
            <path d="M100 34 L100 48" {...st} />
            <circle cx="80" cy="34" r="5" fill="#3B6FD4" {...st} />
            <path d="M60 62 Q56 54 66 52 L70 52 L70 62 Z" fill="#E07A3F" {...st} />
            <path d="M104 66 Q100 58 110 56 L114 56 L114 66 Z" fill="#E07A3F" {...st} />
            <path d="M80 48 Q74 54 80 58 Q86 54 80 48 Z" fill="#6BB7FF" {...st} />
          </>
        );
      case 'pond':
        return (
          <>
            <rect x="0" y="58" width="160" height="32" fill={ground} />
            <ellipse cx="80" cy="72" rx="66" ry="14" fill="#5BB7D9" {...st} />
            <path d="M44 68 L60 68 L64 80 L40 80 Z" fill="#D9C3A3" {...st} />
            <path d="M48 72 L58 72 M46 76 L60 76" stroke={OUTLINE} strokeWidth="1.8" />
            <Tree x={136} y={62} s={0.8} />
            <g transform="translate(96 66)">
              <ellipse cx="0" cy="0" rx="9" ry="5" fill="#FFFFFF" {...st} />
              <circle cx="7" cy="-4" r="4" fill="#FFFFFF" {...st} />
              <path d="M9 -4 L14 -2 L9 -1 Z" fill="#F0A23B" {...st} />
            </g>
            <path d="M28 76 q6 -3 12 0 M112 80 q6 -3 12 0" fill="none" stroke="#FFFFFF" strokeWidth="1.8" opacity="0.7" />
          </>
        );
      case 'paddy-field':
        return (
          <>
            <rect x="0" y="48" width="160" height="42" fill={ground} />
            <path d="M0 48 Q40 38 80 46 Q120 54 160 44 L160 58 L0 58 Z" fill="#8FD46B" {...st} />
            <path d="M70 90 Q78 66 92 48" fill="none" stroke="#E8C98A" strokeWidth="7" strokeLinecap="round" />
            {[18, 36, 54, 118, 136].map((x, i) => (
              <g key={x} transform={`translate(${x} ${62 + (i % 2) * 8})`}>
                <path d="M0 8 L0 -8 M0 2 L-6 -4 M0 0 L6 -6" stroke="#2F8F5B" strokeWidth="2.6" strokeLinecap="round" />
              </g>
            ))}
            <circle cx="132" cy="18" r="11" fill="#FFE08A" {...st} />
          </>
        );
      case 'bazaar':
        return (
          <>
            <rect x="0" y="62" width="160" height="28" fill={ground} />
            <rect x="14" y="46" width="48" height="28" fill="#F4E3C3" {...st} />
            <path d="M8 48 L38 30 L68 48 Z" fill={accent} {...st} />
            <rect x="22" y="58" width="32" height="10" rx="2" fill="#8B5E3C" {...st} />
            <circle cx="30" cy="56" r="4" fill="#E85D4A" {...st} />
            <circle cx="40" cy="56" r="4" fill="#F0A23B" {...st} />
            <circle cx="48" cy="56" r="4" fill="#4C9F70" {...st} />
            <rect x="88" y="48" width="54" height="26" fill="#F7E7C6" {...st} />
            <path d="M82 50 L115 32 L148 50 Z" fill="#4C9F70" {...st} />
            <rect x="96" y="60" width="38" height="9" rx="2" fill="#B9543E" {...st} />
            <path d="M100 60 q5 -7 10 0 q5 -7 10 0" fill="none" stroke="#6BB7FF" strokeWidth="2.4" />
          </>
        );
      case 'tea-stall':
        return (
          <>
            <rect x="0" y="64" width="160" height="26" fill={ground} />
            <rect x="34" y="40" width="92" height="34" fill="#F4E3C3" {...st} />
            <path d="M24 42 L80 18 L136 42 Z" fill={accent} {...st} />
            <rect x="46" y="56" width="68" height="8" rx="2" fill="#8B5E3C" {...st} />
            <rect x="56" y="64" width="8" height="14" fill="#7A4B32" {...st} />
            <rect x="98" y="64" width="8" height="14" fill="#7A4B32" {...st} />
            <path d="M72 52 q0 -10 10 -10 q10 0 10 10 l-2 6 h-16 Z" fill="#E0A32E" {...st} />
            <path d="M92 46 q8 0 6 6" fill="none" {...st} />
            <path d="M78 36 q-3 -5 1 -8 M84 36 q-3 -5 1 -8" fill="none" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" opacity="0.8" />
            <rect x="112" y="54" width="7" height="10" rx="1.5" fill="#FFFFFF" {...st} />
            <rect x="122" y="54" width="7" height="10" rx="1.5" fill="#FFFFFF" {...st} />
          </>
        );
      case 'school':
        return (
          <>
            <rect x="0" y="64" width="160" height="26" fill={ground} />
            <rect x="34" y="38" width="86" height="38" fill={accent} {...st} />
            <path d="M26 40 L77 20 L128 40 Z" fill="#E85D4A" {...st} />
            <rect x="46" y="48" width="26" height="18" rx="2" fill="#2F4B45" {...st} />
            <path d="M50 54 L68 54 M50 59 L62 59" stroke="#FFFFFF" strokeWidth="1.8" strokeLinecap="round" />
            <rect x="86" y="50" width="16" height="26" rx="2" fill="#7A4B32" {...st} />
            <path d="M140 26 L140 76" {...st} />
            <path d="M140 28 L156 33 L140 38 Z" fill="#4C9F70" {...st} />
            <Tree x={16} y={66} s={0.7} />
          </>
        );
      case 'mosque':
        return (
          <>
            <rect x="0" y="64" width="160" height="26" fill={ground} />
            <rect x="46" y="46" width="68" height="30" fill="#F4F7EF" {...st} />
            <path d="M46 46 Q80 14 114 46 Z" fill={accent} {...st} />
            <path d="M80 14 L80 6" {...st} />
            <circle cx="80" cy="5" r="3" fill="#FFD166" {...st} />
            <rect x="118" y="28" width="12" height="48" fill="#F4F7EF" {...st} />
            <path d="M118 28 Q124 16 130 28 Z" fill={accent} {...st} />
            <path d="M70 76 L70 58 Q80 48 90 58 L90 76 Z" fill="#4C9F70" {...st} />
            <rect x="54" y="54" width="10" height="14" rx="5" fill="#BFE8FF" {...st} />
            <rect x="96" y="54" width="10" height="14" rx="5" fill="#BFE8FF" {...st} />
          </>
        );
      case 'brick-road':
        return (
          <>
            <rect x="0" y="50" width="160" height="40" fill={ground} />
            <path d="M58 90 Q72 66 86 50 L104 50 Q94 68 86 90 Z" fill={accent} {...st} />
            <path d="M72 78 L92 78 M78 68 L96 68 M84 58 L99 58" stroke="#F4C7A8" strokeWidth="2" strokeLinecap="round" />
            <Tree x={30} y={66} s={0.95} />
            <Tree x={136} y={62} s={0.75} />
            <g transform="translate(118 74)">
              <circle cx="-8" cy="4" r="6" fill="none" {...st} />
              <circle cx="8" cy="4" r="6" fill="none" {...st} />
              <path d="M-8 4 L-2 -8 L10 -8 L8 4 Z" fill="#3B6FD4" {...st} />
            </g>
          </>
        );
      default:
        return (
          <>
            <rect x="0" y="62" width="160" height="28" fill={ground} />
            <Tree x={36} y={66} s={1.05} />
            <Tree x={82} y={68} s={0.8} color="#4C9F70" />
            <Tree x={126} y={66} s={0.95} color="#2F8F5B" />
            {[14, 58, 104, 146].map((x) => (
              <path key={x} d={`M${x} 88 L${x + 2} 58`} stroke="#4C9F70" strokeWidth="4" strokeLinecap="round" />
            ))}
            <path d="M0 86 Q40 78 80 84 Q120 90 160 82 L160 90 L0 90 Z" fill="#E8C98A" />
          </>
        );
    }
  };
  return (
    <svg className={`v-location ${className}`} viewBox="0 0 160 90" role="img" aria-label={`${loc.nameBn} village location`}>
      <rect x="0" y="0" width="160" height="90" rx="12" fill={sky} />
      <circle cx="132" cy="18" r="11" fill="#FFE08A" opacity="0.9" />
      <path d="M18 22 q6 -6 12 0 q6 -6 12 0" fill="none" stroke="#FFFFFF" strokeWidth="3" strokeLinecap="round" opacity="0.75" />
      {scene()}
      <rect x="0" y="0" width="160" height="90" rx="12" fill="none" stroke="rgba(42,31,45,0.25)" strokeWidth="2" />
    </svg>
  );
}

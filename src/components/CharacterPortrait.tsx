import type { CharacterDefinition } from '../game/types';

export function PentagramMark({ className = '', title }: { className?: string; title?: string }) {
  return (
    <svg className={className} viewBox="0 0 64 64" fill="none" aria-hidden={title ? undefined : true} role={title ? 'img' : undefined}>
      {title && <title>{title}</title>}
      <circle cx="32" cy="32" r="27" stroke="currentColor" strokeWidth="2.5" />
      <circle cx="32" cy="32" r="23" stroke="currentColor" strokeWidth="0.8" opacity=".55" />
      <path d="M32 8.5 46.8 50 9.7 23h44.6L17.2 50Z" stroke="currentColor" strokeWidth="2.4" strokeLinejoin="round" />
    </svg>
  );
}

export function CharacterPortrait({ character, className = '' }: { character: CharacterDefinition; className?: string }) {
  const { id, colors } = character;
  const isTV = id === 'vox' || character.archetype === 'tv';
  const isSkull = character.archetype === 'skeletal';
  const dark = '#190d18';
  const eyeColor = ['alastor', 'carmilla'].includes(id) ? '#f04450' : colors.glow;
  const wideGrin = ['alastor', 'angel', 'pentious', 'valentino'].includes(id);
  return (
    <svg className={`character-portrait ${className}`} viewBox="0 0 120 132" fill="none" aria-label={`${character.name} portrait`} role="img">
      <defs>
        <linearGradient id={`bg-${id}`} x1="0" y1="0" x2="1" y2="1">
          <stop stopColor={colors.secondary} />
          <stop offset="1" stopColor={colors.primary} />
        </linearGradient>
        <linearGradient id={`shine-${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop stopColor={colors.skin} />
          <stop offset="1" stopColor={colors.skin} stopOpacity=".82" />
        </linearGradient>
      </defs>
      <rect width="120" height="132" fill={`url(#bg-${id})`} />
      <path d="M-10 110 95-10h30L20 132Z" fill={colors.glow} opacity=".08" />
      <g opacity=".13" color={colors.glow} transform="translate(77 14) scale(.58)">
        <circle cx="32" cy="32" r="27" stroke="currentColor" strokeWidth="2" />
        <path d="M32 8.5 46.8 50 9.7 23h44.6L17.2 50Z" stroke="currentColor" strokeWidth="2" />
      </g>

      {(id === 'husk' || id === 'valentino' || id === 'lucifer') && (
        <path d="M20 106Q-2 65 17 47L39 93M100 106q22-41 3-59L81 93" fill={id === 'lucifer' ? '#f4d689' : colors.secondary} stroke={dark} strokeWidth="4" />
      )}
      {id === 'alastor' && (
        <g stroke={dark} strokeWidth="5" strokeLinecap="round">
          <path d="M38 38 27 13 17 5M27 14 13 19M28 18l12-9M82 38l11-25 10-8M93 14l14 5M92 18l-12-9" />
        </g>
      )}
      {character.archetype === 'demonic' && id === 'custom' && (
        <path d="M39 45Q19 28 28 10q1 20 20 22M81 45q20-17 11-35-1 20-20 22" fill={colors.accent} stroke={dark} strokeWidth="3" />
      )}

      <path d="M12 132 21 99Q37 86 60 86t39 13l9 33Z" fill={colors.primary} stroke={dark} strokeWidth="4" />
      <path d="m36 91 24 29 24-29-10-5H46Z" fill={colors.secondary} stroke={dark} strokeWidth="2.5" />
      <path d="m47 95 13 9 13-9-5 13H52Z" fill={colors.accent} stroke={dark} strokeWidth="2" />
      <path d="M51 77h18v18H51z" fill={colors.skin} stroke={dark} strokeWidth="3" />

      {id === 'carmilla' && <g fill={colors.hair} stroke={dark} strokeWidth="4"><path d="M34 46Q14 21 29 2q22 8 26 39Z" /><path d="M86 46Q106 21 91 2 69 10 65 41Z" /><path d="M29 20q12-9 23 3M91 20q-12-9-23 3" stroke={colors.primary} strokeWidth="5" /></g>}
      {id === 'zestial' && <path d="M8 132 4 63 27 35 42 88h36l15-53 23 28-4 69Z" fill="#101512" stroke={colors.glow} strokeWidth="3" />}
      {id === 'pentious' && <path d="M19 62Q13 24 60 20q47 4 41 42L83 91H37Z" fill={colors.secondary} stroke={dark} strokeWidth="4" />}
      {id === 'charlie' || id === 'vaggie' ? (
        <path d="M29 46Q25 16 60 16t31 30l6 54-22-9H45l-22 9Z" fill={colors.hair} stroke={dark} strokeWidth="4" />
      ) : null}
      {id === 'velvette' && (
        <g fill={colors.hair} stroke={dark} strokeWidth="4"><circle cx="30" cy="31" r="17" /><circle cx="90" cy="31" r="17" /></g>
      )}

      {isTV ? (
        <g>
          <path d="M45 27 36 9M75 27l9-18" stroke={dark} strokeWidth="3" />
          <circle cx="35" cy="8" r="3.5" fill={colors.glow} /><circle cx="85" cy="8" r="3.5" fill={colors.glow} />
          <rect x="27" y="25" width="66" height="56" rx="7" fill={dark} stroke="#0c0710" strokeWidth="4" />
          <rect x="33" y="31" width="54" height="43" rx="3" fill="#154957" stroke={colors.glow} strokeWidth="1.5" />
          <path d="m41 48 13-3M79 48l-13-3" stroke={colors.glow} strokeWidth="4" strokeLinecap="round" />
          <path d="M43 60q17 14 34-2" stroke={colors.glow} strokeWidth="3" strokeLinecap="round" />
          <path d="M34 37h52M34 68h52" stroke="#b9ffff" opacity=".18" />
        </g>
      ) : (
        <g>
          <path d="M34 44Q34 23 60 23t26 21l-3 30Q78 91 60 94 42 91 37 74Z" fill={isSkull ? '#e8e1d5' : `url(#shine-${id})`} stroke={dark} strokeWidth="3.5" />
          {!['rosie', 'pentious', 'husk', 'vox', 'carmilla', 'zestial'].includes(id) && character.archetype !== 'skeletal' && (
            <path d="M32 48Q26 19 59 18q32 0 29 31L75 33 63 45 57 31 43 47Z" fill={colors.hair} stroke={dark} strokeWidth="3.5" strokeLinejoin="round" />
          )}
          {id === 'husk' && <path d="m35 40-2-25 19 15M85 40l2-25-19 15" fill={colors.hair} stroke={dark} strokeWidth="4" />}
          {(id === 'angel' || character.archetype === 'arachnid') && <path d="M31 36 39 17l12 5 10-13 10 13 14-4 5 21Z" fill={colors.hair} stroke={dark} strokeWidth="3.5" />}
          {id === 'alastor' && <path d="m34 35-5-18 15 8M86 35l5-18-15 8" fill={colors.hair} stroke={dark} strokeWidth="3" />}

          {id !== 'vaggie' && (
            <ellipse cx="48" cy="56" rx={id === 'rosie' ? 5 : 6.5} ry={id === 'rosie' ? 8 : 9} fill={id === 'rosie' || isSkull ? dark : eyeColor} stroke={dark} strokeWidth="2" />
          )}
          <ellipse cx="72" cy="56" rx={id === 'rosie' ? 5 : 6.5} ry={id === 'rosie' ? 8 : 9} fill={id === 'rosie' || isSkull ? dark : eyeColor} stroke={dark} strokeWidth="2" />
          <path d="M48 51v10M72 51v10" stroke={dark} strokeWidth={id === 'alastor' ? 2.5 : 3.5} strokeLinecap="round" />
          {id === 'carmilla' && <g><path d="M34 49 48 40 60 48 72 40 87 49 79 67 60 59 41 67Z" fill="#766d78" opacity=".8" /><path d="M30 39h60" stroke={dark} strokeWidth="5" /><ellipse cx="48" cy="56" rx="8" ry="9" fill="#c92943" stroke={dark} strokeWidth="2" /><ellipse cx="72" cy="56" rx="8" ry="9" fill="#c92943" stroke={dark} strokeWidth="2" /><path d="M48 50v12M72 50v12" stroke="#fff5ed" strokeWidth="2.5" /></g>}
          {id === 'zestial' && <g fill={colors.glow} stroke={dark} strokeWidth="2"><ellipse cx="47" cy="45" rx="5" ry="4" /><ellipse cx="73" cy="45" rx="5" ry="4" /><circle cx="49" cy="45" r="1.5" fill="#d83745" /><circle cx="71" cy="45" r="1.5" fill="#d83745" /></g>}
          {id === 'vaggie' && (
            <g><ellipse cx="48" cy="56" rx="8" ry="9" fill={dark} /><path d="m43 50 10 12m0-12L43 62" stroke="#f35d9d" strokeWidth="2.5" /></g>
          )}
          {id === 'alastor' && <circle cx="72" cy="56" r="10" stroke="#ffb07c" strokeWidth="1.5" />}
          {id === 'valentino' && (
            <path d="M38 52c-5-8 8-12 11-4 3-8 16-4 11 4l-11 11ZM60 52c-5-8 8-12 11-4 3-8 16-4 11 4L71 63Z" fill="#df3f5b" fillOpacity=".7" stroke="#ff8a9d" strokeWidth="2" />
          )}
          {id === 'charlie' && <g fill="#ef9298" opacity=".75"><ellipse cx="42" cy="68" rx="6" ry="3.5" /><ellipse cx="78" cy="68" rx="6" ry="3.5" /></g>}
          <path d={wideGrin ? 'M43 72q17 13 34 0l-3 12H46Z' : 'M48 74q12 8 24 0l-3 8H51Z'} fill={dark} stroke={dark} strokeWidth="2" strokeLinejoin="round" />
          <path d={wideGrin ? 'm46 75 5 7 5-6 5 7 5-7 5 6 4-7' : 'm51 76 5 5 5-5 5 5 4-5'} stroke="#fff1db" strokeWidth="3" strokeLinejoin="round" />
        </g>
      )}

      {id === 'lucifer' && (
        <g><path d="M24 32h72" stroke={dark} strokeWidth="7" /><path d="M40 31 43 1h34l3 30Z" fill="#f4ecdc" stroke={dark} strokeWidth="3.5" /><path d="M42 20h36" stroke="#ae2d42" strokeWidth="7" /><circle cx="72" cy="14" r="5" fill="#d63c48" /></g>
      )}
      {id === 'rosie' && (
        <g><path d="M7 38h106" stroke={dark} strokeWidth="9" /><path d="M8 36h104" stroke="#e8dcc9" strokeWidth="6" /><path d="M35 35 42 9h36l7 26Z" fill="#e8dcc9" stroke={dark} strokeWidth="3" /><path d="M38 28h44" stroke={dark} strokeWidth="7" /><path d="m81 27 17-22" stroke={colors.accent} strokeWidth="5" /></g>
      )}
      {id === 'zestial' && <g><path d="M27 28h66" stroke={dark} strokeWidth="8" /><path d="M38 27 42-6h36l4 33Z" fill="#171a19" stroke={dark} strokeWidth="4" /><path d="m52-4 14 2-2 17-14-2Z" fill="#777b75" /><path d="m71 16 17-27" stroke={colors.glow} strokeWidth="6" /><path d="m73 15 15-22" stroke={colors.accent} strokeWidth="3" /><path d="M60 99v25m0-18-13-8m13 15 14-9m-14 3-15 8m15-1 15 7" stroke={colors.glow} strokeWidth="3" /></g>}
      {id === 'pentious' && (
        <g><path d="M31 25h58" stroke={dark} strokeWidth="7" /><path d="M42 24 45 4h30l3 20Z" fill={colors.secondary} stroke={dark} strokeWidth="3" /><path d="M44 16h32" stroke={colors.accent} strokeWidth="5" /></g>
      )}
      <path d="M6 121h26" stroke={colors.glow} strokeWidth="2" />
      <path d="M6 125h15" stroke={colors.glow} strokeWidth="1" opacity=".6" />
    </svg>
  );
}

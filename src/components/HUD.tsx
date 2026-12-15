import { useRef, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react';
import { Flame, Gauge, Gem, Map, Navigation, Shield, Swords, Wind, Zap } from 'lucide-react';
import type { Game } from '../game/Game';
import { getCharacter } from '../game/data/characters';
import { getComboRoute } from '../game/data/combos';
import { DISTRICTS } from '../game/data/districts';
import type { ActionName, GameSnapshot } from '../game/types';
import { CharacterPortrait, PentagramMark } from './CharacterPortrait';

interface HUDProps {
  game: Game;
  snapshot: GameSnapshot;
  dimmed?: boolean;
  bark: { text: string; characterId: GameSnapshot['characterId']; id: number } | null;
}

function AbilitySlot({ label, input, icon, cooldown = 0, maxCooldown = 1, active = false, ultimate = false, charge = 0, onTrigger }: {
  label: string; input: string; icon: React.ReactNode; cooldown?: number; maxCooldown?: number; active?: boolean; ultimate?: boolean; charge?: number; onTrigger?: () => void;
}) {
  const cooling = cooldown > 0.05;
  const ratio = Math.min(1, cooldown / Math.max(0.01, maxCooldown));
  const style = { '--cooldown': `${ratio * 360}deg`, '--charge': `${charge}%` } as CSSProperties;
  return (
    <button className={`ability-slot ${ultimate ? 'ultimate-slot' : ''} ${cooling ? 'cooling' : ''} ${active ? 'active' : ''} ${ultimate && charge >= 100 ? 'ready' : ''}`} style={style} onPointerDown={(event) => { if (event.pointerType !== 'mouse') onTrigger?.(); }} tabIndex={-1}>
      {ultimate && <div className="ultimate-charge" />}
      {cooling && <div className="cooldown-sweep" />}
      <kbd>{input}</kbd>
      <div className="ability-icon">{icon}</div>
      <span>{label}</span>
      {cooling && <strong className="cooldown-number">{cooldown.toFixed(cooldown < 1 ? 1 : 0)}</strong>}
      {ultimate && <small>{active ? 'UNBOUND' : charge >= 100 ? 'READY' : `${Math.floor(charge)}%`}</small>}
    </button>
  );
}

function Minimap({ snapshot }: { snapshot: GameSnapshot }) {
  const scale = 0.72;
  const district = DISTRICTS[snapshot.districtId];
  return (
    <div className="minimap-wrap">
      <div className="minimap-heading"><span><Navigation size={11} /> LOCAL GRID</span><b>N ↑</b></div>
      <svg className="minimap" viewBox="0 0 150 150">
        <defs><radialGradient id="map-fade"><stop offset="55%" stopColor="#25111f" /><stop offset="100%" stopColor="#100810" /></radialGradient></defs>
        <rect width="150" height="150" fill="url(#map-fade)" />
        <g className="mini-roads" transform={`translate(${75 - (snapshot.minimap.x - district.position[0]) * scale} ${75 - (snapshot.minimap.z - district.position[1]) * scale})`}>
          <path d="M-120 75H270M75-120V270" />
          <circle cx="75" cy="75" r="18" />
        </g>
        <circle cx="75" cy="75" r="55" className="minimap-ring" />
        {snapshot.minimap.blips.map((blip) => {
          const x = 75 + (blip.x - snapshot.minimap.x) * scale;
          const y = 75 + (blip.z - snapshot.minimap.z) * scale;
          if (x < 5 || x > 145 || y < 5 || y > 145) return null;
          if (blip.kind === 'tower') return <rect key={blip.id} x={x - 4} y={y - 4} width="8" height="8" transform={`rotate(45 ${x} ${y})`} className="blip-tower" />;
          return <circle key={blip.id} cx={x} cy={y} r={blip.kind === 'enemy' ? 3 : 2} className={`blip-${blip.kind}`} />;
        })}
        <g transform={`translate(75 75) rotate(${-snapshot.minimap.yaw * 180 / Math.PI})`} className="minimap-player"><path d="M0-8 5 6 0 3-5 6Z" /></g>
        <path d="M75 3v7M75 140v7M3 75h7M140 75h7" className="minimap-ticks" />
      </svg>
      <div className="minimap-coordinates">X {Math.round(snapshot.minimap.x).toString().padStart(3, '0')} <span>//</span> Z {Math.round(snapshot.minimap.z).toString().padStart(3, '0')}</div>
    </div>
  );
}

export function HUD({ game, snapshot, dimmed = false, bark }: HUDProps) {
  const save = game.store.data;
  const character = getCharacter(snapshot.characterId, save.custom);
  const comboRoute = getComboRoute(snapshot.characterId);
  const district = DISTRICTS[snapshot.districtId];
  const claimed = snapshot.claimed.includes(snapshot.districtId);
  const healthPercent = Math.max(0, snapshot.health / snapshot.maxHealth * 100);
  const objectiveProgress = Math.max(0, Math.min(100, snapshot.objective.current / Math.max(1, snapshot.objective.total) * 100));
  const barkCharacter = bark ? getCharacter(bark.characterId, save.custom) : null;

  return (
    <div className={`hud ${dimmed ? 'dimmed' : ''} ${snapshot.ultimateActive ? 'demon-active' : ''} ${healthPercent < 28 ? 'low-health' : ''}`}>
      <div className="hud-top-left">
        <div className="player-card">
          <div className="hud-portrait"><CharacterPortrait character={character} /><span>LV.{String(1 + snapshot.claimed.length * 3).padStart(2, '0')}</span></div>
          <div className="player-vitals">
            <small>{character.epithet}</small>
            <h3>{character.name}</h3>
            <div className="health-bar"><div style={{ width: `${healthPercent}%` }} /><span>{Math.ceil(snapshot.health)} <b>/</b> {snapshot.maxHealth}</span></div>
            <div className="turf-buffs">
              <span className={district.safe ? 'safe-buff' : ''}>{district.safe ? '✦ SANCTUARY' : claimed ? '◆ TURF SECURED' : '◇ HOSTILE AIRSPACE'}</span>
              {snapshot.claimed.filter((id) => id !== 'hotel').slice(0, 4).map((id) => <i key={id} title={DISTRICTS[id].buff}>{DISTRICTS[id].shortName.slice(0, 2).toUpperCase()}</i>)}
            </div>
          </div>
        </div>
        <div className="objective-card cut-panel">
          <div className="objective-top"><span>{snapshot.objective.chapter}</span>{snapshot.objective.distance !== undefined && <b>{snapshot.objective.distance}m</b>}</div>
          <h4>{snapshot.objective.title}</h4>
          <p>{snapshot.objective.detail}</p>
          {snapshot.objective.total > 1 && <div className="objective-progress"><i style={{ width: `${objectiveProgress}%` }} /></div>}
          <div className="objective-map-hint"><kbd>TAB</kbd> CITY MAP & SOUL CONTRACTS</div>
        </div>
      </div>

      <div className="district-banner" key={snapshot.districtId}>
        <small><i style={{ background: district.color }} />{district.eyebrow}<i style={{ background: district.color }} /></small>
        <h2>{district.name}</h2>
        <span className={district.safe ? 'safe' : claimed ? 'claimed' : ''}>{district.safe ? 'SAFE HUB' : claimed ? 'UNDER YOUR CONTRACT' : district.event ? 'EXTREME THREAT' : `THREAT LEVEL 0${district.level}`}</span>
      </div>

      {snapshot.extermination?.active && (
        <div className="extermination-timer"><small>HEAVEN RETREATS IN</small><strong>0:{Math.max(0, Math.ceil(snapshot.extermination.time)).toString().padStart(2, '0')}</strong><div>{[1, 2, 3, 4, 5, 6].map((wave) => <i key={wave} className={wave <= snapshot.extermination!.wave ? 'active' : ''} />)}</div><span>WAVE {snapshot.extermination.wave} // {snapshot.extermination.kills} DROPPED</span></div>
      )}

      <div className="hud-top-right">
        <div className="power-card">
          <PentagramMark />
          <div><small>OVERLORD RATING</small><strong>{snapshot.power.toString().padStart(3, '0')}<em> PWR</em></strong><span>{snapshot.rank}</span></div>
          <div className="soul-count"><Gem size={16} /><strong>{snapshot.souls}</strong><small>SOULS</small></div>
        </div>
        <Minimap snapshot={snapshot} />
      </div>

      {!dimmed && snapshot.waypoint && (
        <div className={`world-waypoint ${snapshot.waypoint.visible ? '' : 'edge'}`} style={{ left: `${snapshot.waypoint.x}%`, top: `${snapshot.waypoint.y}%` }}>
          <div className="waypoint-diamond"><i /></div><strong>{snapshot.waypoint.distance}m</strong>{!snapshot.waypoint.visible && <span>OBJECTIVE</span>}
        </div>
      )}
      {!dimmed && <div className="reticle"><i /><i /></div>}

      {bark && barkCharacter && !dimmed && (
        <div className="combat-bark" key={bark.id}><CharacterPortrait character={barkCharacter} /><div><strong>{barkCharacter.shortName}</strong><p>“{bark.text}”</p></div></div>
      )}

      <div className={`style-meter ${snapshot.combo > 0 ? 'in-combo' : ''}`}>
        <div className="style-copy"><small>STYLE RANK</small><strong data-rank={snapshot.style}>{snapshot.style}</strong><span>{snapshot.styleLabel}</span></div>
        <div className="combo-count"><strong>{snapshot.combo}</strong><span>HIT<br />COMBO</span></div>
        <div className="style-bar"><i style={{ width: `${snapshot.styleScore}%` }} /></div>
        <small className="best-combo">PERSONAL BEST // {snapshot.bestCombo} HITS</small>
      </div>

      {!dimmed && (
        <div className={`combat-readout ${snapshot.combat.comboStep >= 0 ? 'chaining' : ''}`}>
          <div className="move-readout">
            <small>{snapshot.combat.action.startsWith('light') ? 'CURRENT BEAT' : snapshot.combat.comboWindow ? 'COMBO ROUTE OPEN' : character.light.name}</small>
            <strong>{snapshot.combat.moveName}</strong>
            <div className="combo-pips" aria-label={`Combo step ${snapshot.combat.comboStep + 1} of 5`}>
              {comboRoute.moves.map((move, index) => <i key={move} title={`${index + 1}. ${move}`} className={index <= snapshot.combat.comboStep ? 'active' : index === 4 ? 'finisher' : ''} />)}
            </div>
          </div>
          {snapshot.combat.branchReady && <span className="branch-ready"><kbd>K</kbd> {comboRoute.branch.name}</span>}
          {snapshot.combat.companion && <div className="companion-readout" data-state={snapshot.combat.companion.state}>
            <span>SOUL CONTRACT // ×{snapshot.combat.companion.count} · {snapshot.combat.companion.attacks} ASSISTS</span>
            <strong>{snapshot.combat.companion.name}</strong>
            <small>{snapshot.combat.companion.status}</small>
            <div className="companion-cooldown"><i style={{ width: `${(1 - snapshot.combat.companion.cooldown / Math.max(0.01, snapshot.combat.companion.cooldownMax)) * 100}%` }} /></div>
          </div>}
        </div>
      )}

      <div className="ability-dock">
        <AbilitySlot input="Q" label={character.defense.name} icon={<Shield size={22} />} cooldown={snapshot.defenseCooldown} maxCooldown={snapshot.defenseCooldownMax} onTrigger={() => game.triggerAction('defense')} />
        <AbilitySlot input="J" label="5-HIT COMBO" icon={<Swords size={23} />} onTrigger={() => game.triggerAction('light')} />
        <AbilitySlot input="K" label="LAUNCHER" icon={<Flame size={22} />} onTrigger={() => game.triggerAction('heavy')} />
        <AbilitySlot input="E" label={character.skill.name} icon={<Zap size={25} />} cooldown={snapshot.skillCooldown} maxCooldown={snapshot.skillCooldownMax} active={snapshot.skillCooldown <= 0} onTrigger={() => game.triggerAction('skill')} />
        <AbilitySlot input="⇧" label="TRAVERSAL" icon={<Wind size={23} />} onTrigger={() => game.triggerAction('jump')} />
        <AbilitySlot input="R" label={character.ultimate.name} icon={<PentagramMark />} ultimate charge={snapshot.ultimate} active={snapshot.ultimateActive} onTrigger={() => game.triggerAction('ultimate')} />
      </div>

      {!dimmed && snapshot.interaction && (
        <div className="interaction-prompt" onPointerDown={(event) => { if (event.pointerType !== 'mouse') game.triggerAction('interact'); }}><kbd>F</kbd><div><strong>{snapshot.interaction.label}</strong>{snapshot.interaction.detail && <span>{snapshot.interaction.detail}</span>}</div></div>
      )}

      <div className="hud-controls"><span><kbd>SPACE</kbd> JUMP / GLIDE</span><span><kbd>SHIFT</kbd> {character.traversal.name}</span><span><kbd>RMB / DRAG</kbd> CAMERA & HEAVY</span><span><kbd>ESC</kbd> INTERMISSION <b>•</b> <kbd>M</kbd> AUDIO</span></div>
      <div className="capture-hint"><Gauge size={13} /> Click the viewport to capture camera <span>•</span> right-drag also orbits</div>
      <TouchControls game={game} interaction={Boolean(snapshot.interaction)} />
    </div>
  );
}

function TouchControls({ game, interaction }: { game: Game; interaction: boolean }) {
  const padRef = useRef<HTMLDivElement>(null);
  const move = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!padRef.current || !event.currentTarget.hasPointerCapture(event.pointerId)) return;
    const rect = padRef.current.getBoundingClientRect();
    const x = (event.clientX - (rect.left + rect.width / 2)) / (rect.width * 0.36);
    const y = (event.clientY - (rect.top + rect.height / 2)) / (rect.height * 0.36);
    const length = Math.max(1, Math.hypot(x, y));
    game.setVirtualMove(x / length, -y / length, length > 1.15);
    padRef.current.style.setProperty('--stick-x', `${Math.max(-34, Math.min(34, x * 32))}px`);
    padRef.current.style.setProperty('--stick-y', `${Math.max(-34, Math.min(34, y * 32))}px`);
  };
  const end = () => {
    game.setVirtualMove(0, 0);
    padRef.current?.style.setProperty('--stick-x', '0px');
    padRef.current?.style.setProperty('--stick-y', '0px');
  };
  const action = (name: ActionName) => (event: ReactPointerEvent<HTMLButtonElement>) => { event.preventDefault(); game.triggerAction(name); };
  return (
    <div className="touch-controls">
      <div ref={padRef} className="touch-stick" onPointerDown={(event) => { event.currentTarget.setPointerCapture(event.pointerId); move(event); }} onPointerMove={move} onPointerUp={end} onPointerCancel={end}><i /><span>MOVE</span></div>
      <div className="touch-actions"><button onPointerDown={action('light')}>J</button><button onPointerDown={action('heavy')}>K</button><button onPointerDown={action('skill')}>E</button><button onPointerDown={action('jump')}>↑</button>{interaction && <button className="touch-interact" onPointerDown={action('interact')}>F</button>}</div>
      <button className="touch-map" onClick={() => game.toggleMap()}><Map size={18} /></button>
    </div>
  );
}

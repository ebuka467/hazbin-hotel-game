import { useEffect, useState } from 'react';
import { ArrowRight, Check, Gem, LockKeyhole, MapPin, Navigation, Play, ScrollText, Shield, Skull, Sparkles, Swords, Trophy, X } from 'lucide-react';
import { UPGRADES, type Game } from '../game/Game';
import { CANON_ROSTER } from '../game/data/characters';
import { DISTRICTS, DISTRICT_LIST } from '../game/data/districts';
import type { DistrictId, GameSnapshot } from '../game/types';
import { CharacterPortrait, PentagramMark } from './CharacterPortrait';

const ROADS: [DistrictId, DistrictId][] = [
  ['hotel', 'downtown'], ['hotel', 'cannibal'], ['hotel', 'vee'], ['hotel', 'carmine'], ['carmine', 'border'], ['cannibal', 'border'], ['downtown', 'vee'], ['downtown', 'cannibal'],
];

export function MapScreen({ game, snapshot, tab, setTab, storeTick }: { game: Game; snapshot: GameSnapshot | null; tab: 'map' | 'contracts'; setTab: (tab: 'map' | 'contracts') => void; storeTick: number }) {
  void storeTick;
  const save = game.store.data;
  const [selected, setSelected] = useState<DistrictId>(snapshot?.districtId ?? 'hotel');
  useEffect(() => { if (snapshot && tab === 'map') setSelected(snapshot.districtId); }, [snapshot?.districtId, tab]);
  const district = DISTRICTS[selected];
  const claimed = save.claimed.includes(selected);
  const isCurrent = snapshot?.districtId === selected;
  const nextPower = save.power >= 800 ? 1000 : save.power >= 500 ? 800 : save.power >= 250 ? 500 : save.power >= 100 ? 250 : 100;

  return (
    <section className="screen map-screen">
      <header className="map-header">
        <div className="mini-brand"><PentagramMark /><span>PRIDE RING <b>//</b> CARTOGRAPHY</span></div>
        <div className="map-tabs"><button className={tab === 'map' ? 'active' : ''} onClick={() => setTab('map')}><MapPin size={16} /> DISTRICT MAP</button><button className={tab === 'contracts' ? 'active' : ''} onClick={() => setTab('contracts')}><ScrollText size={16} /> SOUL CONTRACTS <span>{save.claimed.length}/5</span></button></div>
        <button className="back-button" onClick={() => game.resume()}><X size={18} /> CLOSE <kbd>TAB</kbd></button>
      </header>

      {tab === 'map' ? (
        <div className="map-layout">
          <div className="city-map-panel">
            <div className="map-corner-label"><small>PENTAGRAM CITY MUNICIPAL SURVEY</small><strong>RING I // PRIDE</strong></div>
            <svg className="city-map" viewBox="-335 -295 670 585">
              <defs>
                <pattern id="survey-grid" width="25" height="25" patternUnits="userSpaceOnUse"><path d="M25 0H0V25" fill="none" stroke="#f3d9b0" strokeOpacity=".045" strokeWidth="1" /></pattern>
                <filter id="node-glow"><feGaussianBlur stdDeviation="5" result="blur" /><feMerge><feMergeNode in="blur" /><feMergeNode in="SourceGraphic" /></feMerge></filter>
              </defs>
              <rect x="-335" y="-295" width="670" height="585" fill="url(#survey-grid)" />
              <g className="survey-pentagram"><circle r="238" /><circle r="218" /><path d="M0-238 224 164-190-73H190L-224 164Z" /></g>
              <g className="map-roads">{ROADS.map(([a, b]) => <line key={`${a}-${b}`} x1={DISTRICTS[a].position[0]} y1={DISTRICTS[a].position[1]} x2={DISTRICTS[b].position[0]} y2={DISTRICTS[b].position[1]} />)}</g>
              {DISTRICT_LIST.map((item) => {
                const [x, y] = item.position;
                const isClaimed = save.claimed.includes(item.id);
                const current = snapshot?.districtId === item.id;
                return (
                  <g key={item.id} className={`map-node ${selected === item.id ? 'selected' : ''} ${isClaimed ? 'claimed' : ''} ${current ? 'current' : ''}`} transform={`translate(${x} ${y})`} role="button" tabIndex={0} onClick={() => setSelected(item.id)} onKeyDown={(event) => { if (event.key === 'Enter') setSelected(item.id); }}>
                    {current && <circle r="43" className="current-pulse" />}
                    <circle r="31" className="node-outer" />
                    <circle r="24" className="node-inner" style={{ fill: isClaimed ? '#b98647' : item.secondary }} />
                    {item.safe ? <path d="M-11 10V-4L0-14 11-4V10ZM-5 10V1H5v9" className="node-icon" /> : item.event ? <path d="M0-14 12 10H-12ZM0-5v7m0 3v2" className="node-icon" /> : <path d="M0-15 5-5 16-4 8 4 10 15 0 9-10 15-8 4-16-4-5-5Z" className="node-icon" />}
                    {isClaimed && <g transform="translate(22 -22)" className="node-check"><circle r="9" /><path d="m-4 0 3 3 5-6" /></g>}
                    <text y="49" textAnchor="middle" className="node-title">{item.shortName.toUpperCase()}</text>
                    <text y="63" textAnchor="middle" className="node-subtitle">{item.safe ? 'SAFE HUB' : isClaimed ? 'CONTRACT SIGNED' : item.event ? 'EXTERMINATION' : `THREAT 0${item.level}`}</text>
                  </g>
                );
              })}
              {snapshot && <g className="map-player" transform={`translate(${Math.max(-320, Math.min(320, snapshot.playerPosition.x))} ${Math.max(-280, Math.min(275, snapshot.playerPosition.z))})`}><circle r="8" /><path d="M0-13 6 2 0-1-6 2Z" transform={`rotate(${-snapshot.minimap.yaw * 180 / Math.PI})`} /></g>}
            </svg>
            <div className="map-legend"><span><i className="legend-player" /> YOU</span><span><i className="legend-hostile" /> CONTESTED</span><span><i className="legend-claimed" /> CLAIMED</span><span><i className="legend-road" /> SEAMLESS ROAD</span></div>
          </div>

          <aside className="district-detail cut-panel" style={{ '--district-color': district.color } as React.CSSProperties}>
            <div className="district-detail-number">{String(DISTRICT_LIST.findIndex((item) => item.id === selected) + 1).padStart(2, '0')}</div>
            <small>{district.eyebrow}</small>
            <h2>{district.name}</h2>
            <div className={`district-status-badge ${claimed || district.safe ? 'claimed' : ''}`}>{district.safe ? <Shield size={14} /> : claimed ? <Check size={14} /> : district.event ? <Skull size={14} /> : <Swords size={14} />}{district.safe ? 'SAFE HUB' : claimed ? 'UNDER CONTRACT' : district.event ? 'SURVIVAL EVENT' : 'RIVAL TURF'}</div>
            <p className="district-description">{district.description}</p>
            <div className="district-buff"><Sparkles size={18} /><div><small>TURF PASSIVE</small><strong>{district.buff}</strong></div></div>
            {!district.safe && <div className="district-contract-info"><div><small>{district.event ? 'EVENT OBJECTIVE' : 'RELAY TARGET'}</small><strong>{district.event ? 'Survive 60 seconds' : district.towerName}</strong></div><div><small>{district.event ? 'COMMANDER' : 'LIEUTENANT'}</small><strong>{district.lieutenant}</strong></div></div>}
            <div className="district-rewards"><span><Gem size={15} /> {district.reward.souls} SOULS</span><span><PentagramMark /> {district.reward.power} POWER</span></div>
            {district.unlocks.length > 0 && <div className="district-unlocks"><small>CONTRACT UNLOCK</small>{district.unlocks.map((id) => { const character = CANON_ROSTER.find((item) => item.id === id)!; return <div key={id}><CharacterPortrait character={character} /><span><strong>{character.name}</strong><small>{save.unlocked.includes(id) ? 'UNLOCKED' : 'PLAYABLE REWARD'}</small></span>{save.unlocked.includes(id) && <Check size={16} />}</div>; })}</div>}
            <button className="button button-primary travel-button" disabled={isCurrent} onClick={() => game.fastTravel(selected)}><Navigation size={17} />{isCurrent ? 'YOU ARE HERE' : selected === 'hotel' ? 'RETURN TO HAZBIN HOTEL' : 'TAKE THE 666 TAXI'}<ArrowRight size={17} /></button>
            <p className="taxi-note">Complimentary and legally dubious. Every district can also be reached seamlessly by road.</p>
          </aside>
        </div>
      ) : (
        <div className="contracts-layout">
          <section className="overlord-progress-panel cut-panel">
            <div className="panel-label"><span>ASCENSION TRACK</span><Trophy size={16} /></div>
            <div className="rank-seal"><PentagramMark /><span>{save.power}</span><small>POWER</small></div>
            <h2>{game.store.rank}</h2>
            <p>{save.power >= 800 ? 'Hell knows your name. Unfortunately, so does Heaven.' : `Next rating at ${nextPower} Power. Seize districts and sign their contracts.`}</p>
            <div className="rank-progress"><i style={{ width: `${Math.min(100, save.power / nextPower * 100)}%` }} /></div>
            <div className="run-stats"><div><strong>{save.claimed.length}/5</strong><span>DISTRICTS</span></div><div><strong>{save.souls}</strong><span>SOULS</span></div><div><strong>{save.bestCombo}</strong><span>BEST COMBO</span></div></div>
            <div className="contract-list"><small>STORY & TURF CONTRACTS</small>{DISTRICT_LIST.filter((item) => !item.safe).map((item, index) => <button key={item.id} className={save.claimed.includes(item.id) ? 'complete' : ''} onClick={() => { setSelected(item.id); setTab('map'); }}><span>{save.claimed.includes(item.id) ? <Check size={15} /> : String(index + 1).padStart(2, '0')}</span><div><strong>{item.shortName}</strong><small>{save.claimed.includes(item.id) ? 'SIGNED & SEALED' : `+${item.reward.power} PWR • +${item.reward.souls} SOULS`}</small></div><ArrowRight size={15} /></button>)}</div>
          </section>

          <section className="upgrades-panel cut-panel">
            <div className="panel-label"><span>PERMANENT CLAUSES</span><small><Gem size={13} /> {save.souls} AVAILABLE</small></div>
            <h2>SOUL UPGRADES</h2><p className="panel-intro">Invest once. Every playable contract benefits.</p>
            <div className="upgrade-list">{UPGRADES.map((upgrade) => {
              const rank = save.upgrades[upgrade.id];
              const maxed = rank >= 3;
              const cost = maxed ? 0 : upgrade.costs[rank];
              return <div className="upgrade-card" key={upgrade.id}><div className="upgrade-card-top"><span>{upgrade.id === 'vitality' ? <Shield size={20} /> : upgrade.id === 'ferocity' ? <Swords size={20} /> : <Sparkles size={20} />}</span><div className="upgrade-pips">{[0, 1, 2].map((pip) => <i key={pip} className={pip < rank ? 'filled' : ''} />)}</div></div><h3>{upgrade.name}</h3><p>{upgrade.description}</p><button disabled={maxed} className={save.souls < cost ? 'unaffordable' : ''} onClick={() => game.purchaseUpgrade(upgrade.id)}>{maxed ? 'MAXIMUM RANK' : <><Gem size={14} /> {cost} SOULS <span>UPGRADE</span></>}</button></div>;
            })}</div>
            <div className="no-microtransactions"><Check size={15} /><span><strong>100% FREE. NO MICROTRANSACTIONS.</strong>Souls are earned through combat and contracts only.</span></div>
          </section>

          <section className="roster-feats-panel cut-panel">
            <div className="panel-label"><span>ROSTER CONTRACTS</span><small>{save.unlocked.filter((id) => id !== 'custom').length} / 11 SIGNED</small></div>
            <h2>HEADLINER UNLOCKS</h2>
            <div className="feat-list">{CANON_ROSTER.map((character) => {
              const unlocked = save.unlocked.includes(character.id);
              let progress = character.unlockHint;
              if (character.id === 'angel') progress = `${Math.min(8, save.bestCombo)} / 8 hit combo`;
              if (character.id === 'velvette') progress = `${Math.min(300, save.power)} / 300 Power`;
              if (character.id === 'valentino') progress = `${Math.min(8, save.killsByDistrict.vee ?? 0)} / 8 Vee enforcers`;
              return <div className={unlocked ? 'unlocked' : ''} key={character.id}><CharacterPortrait character={character} /><span><strong>{character.name}</strong><small>{unlocked ? character.epithet : progress}</small></span>{unlocked ? <Check size={15} /> : <LockKeyhole size={14} />}</div>;
            })}</div>
            <button className="button button-ghost" onClick={() => game.openRoster()}><Play size={15} /> OPEN CHARACTER ROSTER</button>
          </section>
        </div>
      )}
      <footer className="map-footer"><span>PRIDE RING MUNICIPAL AUTHORITY ACCEPTS NO LIABILITY FOR LOST LIMBS, SOULS, OR LUGGAGE.</span><b>BUILD 0.1 // ALL DISTRICTS STREAMED LOCALLY</b></footer>
    </section>
  );
}

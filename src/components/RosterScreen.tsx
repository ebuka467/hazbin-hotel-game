import { useState } from 'react';
import { ArrowLeft, Check, Flame, LockKeyhole, Play, Shield, Sparkles, Swords, Wind, Zap } from 'lucide-react';
import type { Game } from '../game/Game';
import { CANON_ROSTER, createCustomDefinition, getCharacter } from '../game/data/characters';
import { getComboRoute } from '../game/data/combos';
import type { CharacterId, MoveSpec } from '../game/types';
import { CharacterPortrait, PentagramMark } from './CharacterPortrait';

const roleIcons = [Swords, Zap, Shield, Wind, Flame];

export function RosterScreen({ game, storeTick }: { game: Game; storeTick: number }) {
  void storeTick;
  const save = game.store.data;
  const [selected, setSelected] = useState<CharacterId>(save.selected);
  const custom = createCustomDefinition(save.custom);
  const roster = [...CANON_ROSTER, custom];
  const character = getCharacter(selected, save.custom);
  const comboRoute = getComboRoute(selected);
  const unlocked = save.unlocked.includes(selected);
  const moves: MoveSpec[] = [character.light, character.heavy, character.skill, character.defense, character.traversal, character.ultimate];

  const select = (id: CharacterId) => {
    setSelected(id);
    game.previewCharacter(id);
  };

  return (
    <section className="screen roster-screen">
      <header className="overlay-header">
        <button className="back-button" onClick={() => game.closeOverlay()}><ArrowLeft size={18} /> BACK</button>
        <div className="overlay-title"><small>SOUL CONTRACT DIRECTORY</small><h2>CHOOSE YOUR HEADLINER</h2></div>
        <div className="roster-progress"><span>{save.unlocked.filter((id) => id !== 'custom').length}<small>/ {CANON_ROSTER.length}</small></span><p>CANON ROSTER<br />UNLOCKED</p></div>
      </header>

      <div className="roster-grid-panel cut-panel">
        <div className="panel-label"><span>PLAYABLE SINNERS</span><small>100% GAMEPLAY UNLOCKS</small></div>
        <div className="roster-grid">
          {roster.map((item, index) => {
            const isUnlocked = save.unlocked.includes(item.id);
            return (
              <button
                key={item.id}
                className={`roster-card ${selected === item.id ? 'selected' : ''} ${!isUnlocked ? 'locked' : ''} ${item.id === 'custom' ? 'custom-card' : ''}`}
                onClick={() => select(item.id)}
              >
                <CharacterPortrait character={item} />
                <span className="roster-card-copy"><small>{String(index + 1).padStart(2, '0')}</small><strong>{item.shortName}</strong><em>{item.id === 'custom' ? 'CUSTOM' : item.role.split('//')[0]}</em></span>
                {!isUnlocked ? <LockKeyhole className="roster-lock" size={14} /> : save.selected === item.id ? <Check className="roster-check" size={14} /> : null}
              </button>
            );
          })}
        </div>
        <p className="roster-hint">Select any contract to preview its rig and kit. Locked fighters can still be inspected.</p>
      </div>

      <div className="preview-caption"><span style={{ background: character.colors.glow }} /><small>LIVE 3D RIG PREVIEW</small><strong>{character.epithet}</strong></div>

      <aside className="kit-panel cut-panel">
        <div className="kit-scroll">
        <div className="kit-heading"><small>{character.role}</small><h2>{character.name}</h2><p>“{character.quote}”</p></div>
        <div className="stat-row">
          {([['POWER', character.stats.power], ['SPEED', character.stats.speed], ['RANGE', character.stats.range]] as const).map(([label, value]) => (
            <div className="stat" key={label}><span>{label}</span><div>{[1, 2, 3, 4, 5].map((pip) => <i key={pip} className={pip <= value ? 'filled' : ''} />)}</div></div>
          ))}
          <div className="difficulty"><span>DIFFICULTY</span><strong>{'◆'.repeat(character.stats.difficulty)}<em>{'◆'.repeat(3 - character.stats.difficulty)}</em></strong></div>
        </div>
        <p className="kit-bio">{character.bio}</p>
        <div className="kit-list">
          {moves.map((move, index) => {
            const Icon = index === 5 ? PentagramMark : roleIcons[index];
            return (
              <div className={`kit-move ${index === 5 ? 'ultimate-move' : ''}`} key={move.name}>
                <div className="move-icon"><Icon size={18} /></div>
                <div><span><strong>{move.name}</strong><kbd>{move.input}</kbd></span><p>{move.description}</p></div>
              </div>
            );
          })}
        </div>
        <div className="combo-route-card">
          <small>FIVE-BEAT ROUTE // {comboRoute.branch.input}</small>
          <ol>{comboRoute.moves.map((move, index) => <li key={move}><kbd>{index + 1}</kbd><span>{move}</span></li>)}</ol>
          <p><strong>{comboRoute.branch.name}:</strong> {comboRoute.branch.description}</p>
          <p>{comboRoute.finisher}</p>
        </div>
        {character.companion && <div className="companion-card"><Swords size={16} /><div><small>COMPANION CONTRACT // ×{character.companion.count}</small><strong>{character.companion.name}</strong><p>{character.companion.description}</p></div></div>}
        <div className="passive-card"><Sparkles size={16} /><div><small>PASSIVE // {character.passive.name}</small><p>{character.passive.description}</p></div></div>
        {!unlocked && <div className="unlock-requirement"><LockKeyhole size={16} /><div><small>CONTRACT LOCKED</small><strong>{character.unlockHint}</strong></div></div>}
        </div>
        <div className="kit-actions">
          <button className="button button-ghost demon-preview" onClick={() => game.togglePreviewDemon()}><Flame size={16} /> PREVIEW FULL DEMON</button>
          <button className="button button-primary" disabled={!unlocked} onClick={() => game.startGame(selected)}>{unlocked ? <Play size={17} fill="currentColor" /> : <LockKeyhole size={17} />}{unlocked ? 'DEPLOY TO PRIDE RING' : 'LOCKED'}</button>
        </div>
      </aside>
    </section>
  );
}

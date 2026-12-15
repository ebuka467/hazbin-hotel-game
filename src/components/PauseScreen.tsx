import { useState } from 'react';
import { ArrowLeft, Check, Home, Map, Play, RotateCcw, Settings2, Sparkles, UsersRound, Volume2, X } from 'lucide-react';
import type { Game } from '../game/Game';
import { DISTRICT_LIST } from '../game/data/districts';
import type { GameSettings } from '../game/types';
import { PentagramMark } from './CharacterPortrait';

function SettingToggle({ label, detail, checked, onChange }: { label: string; detail: string; checked: boolean; onChange: (checked: boolean) => void }) {
  return <button className="setting-toggle" onClick={() => onChange(!checked)}><span><strong>{label}</strong><small>{detail}</small></span><i className={checked ? 'on' : ''}><b /></i></button>;
}

export function PauseScreen({ game, storeTick }: { game: Game; storeTick: number }) {
  void storeTick;
  const save = game.store.data;
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const set = (patch: Partial<GameSettings>) => game.updateSettings(patch);

  return (
    <section className="screen pause-screen">
      <div className="pause-left">
        <div className="pause-kicker"><i /> BROADCAST PAUSED</div>
        <h1>INTERMISSION</h1>
        <p>Hell can wait a minute. Probably.</p>
        <div className="pause-run-summary"><div><small>CURRENT RATING</small><strong>{game.store.rank}</strong></div><div><span><b>{save.power}</b> POWER</span><span><b>{save.souls}</b> SOULS</span><span><b>{save.claimed.length}/5</b> TURF</span></div></div>
        <nav className="pause-nav">
          <button className="button button-primary" onClick={() => game.resume()}><Play size={18} fill="currentColor" /> RESUME BROADCAST <kbd>ESC</kbd></button>
          <button className="button button-ghost" onClick={() => game.openRoster()}><UsersRound size={18} /> CHANGE HEADLINER <span>{save.unlocked.length - 1}/11</span></button>
          <button className="button button-ghost" onClick={() => game.openContracts()}><Map size={18} /> MAP & SOUL CONTRACTS <span>TAB</span></button>
          <button className={`button button-ghost ${settingsOpen ? 'active' : ''}`} onClick={() => setSettingsOpen(!settingsOpen)}><Settings2 size={18} /> DIRECTION & SETTINGS <span>{settingsOpen ? <X size={16} /> : '›'}</span></button>
          <button className="button button-text" onClick={() => game.showTitle()}><Home size={16} /> RETURN TO TITLE</button>
        </nav>
        <small className="pause-legal">UNOFFICIAL NON-COMMERCIAL FAN PROJECT // PROGRESS SAVES LOCALLY</small>
      </div>

      <aside className="pause-right cut-panel">
        {settingsOpen ? (
          <div className="settings-panel">
            <div className="panel-label"><span>DIRECTION & SETTINGS</span><Settings2 size={16} /></div>
            <h2>TUNE YOUR BROADCAST</h2>
            <SettingToggle label="Sound Effects" detail="Combat, UI and synthesized stingers" checked={save.settings.audio} onChange={(audio) => set({ audio })} />
            <SettingToggle label="Dark Cabaret Score" detail="Procedural 124 BPM swing-noir loop" checked={save.settings.music} onChange={(music) => set({ music })} />
            <SettingToggle label="Neon Bloom" detail="HDR emissive signage and VFX glow" checked={save.settings.bloom} onChange={(bloom) => set({ bloom })} />
            <SettingToggle label="Inverted-Hull Ink" detail="Selective 2 px character silhouettes" checked={save.settings.outlines} onChange={(outlines) => set({ outlines })} />
            <SettingToggle label="Impact Camera" detail="Hit-stop camera impulses and heavy shake" checked={save.settings.shake} onChange={(shake) => set({ shake })} />
            <div className="quality-setting"><span><strong>Render Direction</strong><small>Cinema uses 4× MSAA target and higher pixel density</small></span><div className="segmented-control"><button className={save.settings.quality === 'performance' ? 'active' : ''} onClick={() => set({ quality: 'performance' })}>PERFORMANCE</button><button className={save.settings.quality === 'cinema' ? 'active' : ''} onClick={() => set({ quality: 'cinema' })}>CINEMA</button></div></div>
            <label className="sensitivity-setting"><span><strong>Camera Sensitivity</strong><b>{Math.round(save.settings.sensitivity * 100)}%</b></span><input type="range" min="0.2" max="1.5" step="0.05" value={save.settings.sensitivity} onChange={(event) => set({ sensitivity: Number(event.target.value) })} /></label>
            <div className="reset-zone">{confirmReset ? <><p>Erase all souls, turf, upgrades, and unlocks?</p><div><button onClick={() => setConfirmReset(false)}>CANCEL</button><button className="danger" onClick={() => game.resetSave()}>YES, BURN THE CONTRACT</button></div></> : <button onClick={() => setConfirmReset(true)}><RotateCcw size={14} /> RESET LOCAL SAVE</button>}</div>
          </div>
        ) : (
          <>
            <div className="panel-label"><span>DIRECTOR’S NOTES</span><Volume2 size={16} /></div>
            <h2>STAY IN THE SPOTLIGHT</h2>
            <div className="controls-grid">
              <div><kbd>W A S D</kbd><span>Camera-relative movement</span></div><div><kbd>MOUSE</kbd><span>Orbit camera / soft lock</span></div>
              <div><kbd>J / LMB</kbd><span>Buffered 4-hit light combo</span></div><div><kbd>K / RMB</kbd><span>Heavy launcher & juggle</span></div>
              <div><kbd>E</kbd><span>Signature area / ranged skill</span></div><div><kbd>Q</kbd><span>Counter, parry, or evasive step</span></div>
              <div><kbd>SHIFT</kbd><span>Character traversal mode</span></div><div><kbd>SPACE</kbd><span>Buffered jump / hold to glide</span></div>
              <div><kbd>R</kbd><span>Full Demon at 100% charge</span></div><div><kbd>F</kbd><span>Talk, claim, or start event</span></div>
            </div>
            <div className="director-tip"><Sparkles size={18} /><p><strong>PERFECT TIMING:</strong> Tap <kbd>Q</kbd> as an enemy’s red telegraph finishes. A perfect counter restores health, builds Ultimate, and keeps your style alive.</p></div>
            <div className="pause-turf-list"><small>TERRITORY CLAUSES</small>{DISTRICT_LIST.map((district) => { const active = district.safe || save.claimed.includes(district.id); return <div key={district.id} className={active ? 'active' : ''}><i style={{ background: district.color }} /><span><strong>{district.shortName}</strong><small>{active ? district.buff : `Unclaimed • Threat 0${district.level}`}</small></span>{active ? <Check size={15} /> : <PentagramMark />}</div>; })}</div>
          </>
        )}
      </aside>
      <button className="pause-back-mobile" onClick={() => game.resume()}><ArrowLeft size={18} /> RESUME</button>
    </section>
  );
}

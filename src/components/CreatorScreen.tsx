import { useEffect, useState, type ComponentType } from 'react';
import { ArrowLeft, Bird, Bug, Dices, Flame, PawPrint, Skull, Sparkles, Tv } from 'lucide-react';
import type { Game } from '../game/Game';
import { createCustomDefinition } from '../game/data/characters';
import type { Archetype, CustomCharacterConfig } from '../game/types';
import { PentagramMark } from './CharacterPortrait';

const ARCHETYPES: { id: Archetype; name: string; detail: string; icon: ComponentType<{ size?: number }> }[] = [
  { id: 'demonic', name: 'Demonic', detail: 'Hellfire & contract bursts', icon: Flame },
  { id: 'animalistic', name: 'Animalistic', detail: 'Fangs, ears & predator pull', icon: PawPrint },
  { id: 'avian', name: 'Avian', detail: 'Razor feathers & plumage', icon: Bird },
  { id: 'tv', name: 'TV-Head', detail: 'Dead channels & chain static', icon: Tv },
  { id: 'arachnid', name: 'Arachnid', detail: 'Extra arms & venom webs', icon: Bug },
  { id: 'skeletal', name: 'Skeletal', detail: 'Bone plating & marrow beam', icon: Skull },
];

const PALETTES = [
  ['#76223d', '#17121d', '#e5c9c2', '#d9c7b8', '#ff496c'],
  ['#176578', '#111b28', '#cab3ce', '#202339', '#4cecff'],
  ['#8c5c2f', '#2c1820', '#e6d5c3', '#eee0bd', '#ffd071'],
  ['#673680', '#1d1528', '#b4c2b6', '#dbd3e8', '#d588ff'],
  ['#8b3137', '#242a2b', '#9eb4ae', '#29272c', '#9effb3'],
];
const FIRST_NAMES = ['Vesper', 'Rook', 'Lux', 'Morrow', 'Nyx', 'Velour', 'Hex', 'Sable', 'Riot', 'Nocturne'];
const LAST_NAMES = ['Vale', 'Vicious', 'Blackwell', 'Hexx', 'DeVille', 'Grimm', 'Marquee', 'Cross', 'Nightshade'];

function ChoiceRow<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { id: T; label: string }[]; onChange: (value: T) => void }) {
  return (
    <div className="creator-choice-row"><span>{label}</span><div className="segmented-control">{options.map((option) => <button key={option.id} className={value === option.id ? 'active' : ''} onClick={() => onChange(option.id)}>{option.label}</button>)}</div></div>
  );
}

function ColorField({ label, value, onChange }: { label: string; value: string; onChange: (color: string) => void }) {
  return <label className="color-field"><input type="color" value={value} onChange={(event) => onChange(event.target.value)} /><span style={{ background: value }} /><small>{label}</small><b>{value.toUpperCase()}</b></label>;
}

export function CreatorScreen({ game }: { game: Game }) {
  const [draft, setDraft] = useState<CustomCharacterConfig>(() => structuredClone(game.store.data.custom));
  const [demonPreview, setDemonPreview] = useState(false);
  const definition = createCustomDefinition(draft);

  useEffect(() => {
    const timer = window.setTimeout(() => game.updateCustom(draft), 70);
    return () => window.clearTimeout(timer);
  }, [draft, game]);

  const patch = <K extends keyof CustomCharacterConfig>(key: K, value: CustomCharacterConfig[K]) => setDraft((current) => ({ ...current, [key]: value }));
  const randomize = () => {
    const palette = PALETTES[Math.floor(Math.random() * PALETTES.length)];
    const archetype = ARCHETYPES[Math.floor(Math.random() * ARCHETYPES.length)].id;
    setDraft({
      ...draft,
      name: `${FIRST_NAMES[Math.floor(Math.random() * FIRST_NAMES.length)]} ${LAST_NAMES[Math.floor(Math.random() * LAST_NAMES.length)]}`,
      archetype,
      primary: palette[0], secondary: palette[1], skin: palette[2], hair: palette[3], glow: palette[4],
      horns: (['none', 'curved', 'antlers', 'spikes'] as const)[Math.floor(Math.random() * 4)],
      wings: (['none', 'bat', 'feathered', 'moth'] as const)[Math.floor(Math.random() * 4)],
      tail: (['none', 'spade', 'serpent'] as const)[Math.floor(Math.random() * 3)],
      suit: (['modern', 'victorian', 'showman'] as const)[Math.floor(Math.random() * 3)],
    });
  };

  return (
    <section className="screen creator-screen">
      <header className="overlay-header">
        <button className="back-button" onClick={() => game.closeOverlay()}><ArrowLeft size={18} /> BACK</button>
        <div className="overlay-title"><small>MODULAR OVERLORD ARCHITECTURE</small><h2>MAKE YOUR DAMNATION PERSONAL</h2></div>
        <div className="contract-stamp"><PentagramMark /><span>FORM 666-B<br /><b>NO REFUNDS</b></span></div>
      </header>

      <div className="creator-identity cut-panel">
        <div className="step-label"><span>01</span> IDENTITY & ARCHETYPE</div>
        <label className="sinner-name"><small>CONTRACT NAME</small><input value={draft.name} maxLength={22} onChange={(event) => patch('name', event.target.value)} placeholder="Name your sinner" /></label>
        <div className="archetype-grid">
          {ARCHETYPES.map((archetype) => {
            const Icon = archetype.icon;
            return <button key={archetype.id} className={draft.archetype === archetype.id ? 'active' : ''} onClick={() => patch('archetype', archetype.id)}><Icon size={22} /><strong>{archetype.name}</strong><small>{archetype.detail}</small></button>;
          })}
        </div>
        <button className="button button-ghost randomize-button" onClick={randomize}><Dices size={17} /> ROLL A WORSE DECISION</button>
        <div className="creator-note"><Sparkles size={15} /><p>Every module feeds the playable combat rig, outline mask, VFX palette, and Full Demon layer.</p></div>
      </div>

      <div className="preview-caption creator-preview-caption"><span style={{ background: draft.glow }} /><small>LIVE MODULAR PREVIEW</small><strong>{definition.epithet}</strong></div>

      <aside className="creator-options cut-panel">
        <div className="creator-options-scroll">
        <div className="step-label"><span>02</span> ANATOMY & TAILORING</div>
        <ChoiceRow label="HORNS" value={draft.horns} onChange={(value) => patch('horns', value)} options={[{ id: 'none', label: 'None' }, { id: 'curved', label: 'Curved' }, { id: 'antlers', label: 'Antlers' }, { id: 'spikes', label: 'Spikes' }]} />
        <ChoiceRow label="WINGS" value={draft.wings} onChange={(value) => patch('wings', value)} options={[{ id: 'none', label: 'None' }, { id: 'bat', label: 'Bat' }, { id: 'feathered', label: 'Seraph' }, { id: 'moth', label: 'Moth' }]} />
        <ChoiceRow label="TAIL" value={draft.tail} onChange={(value) => patch('tail', value)} options={[{ id: 'none', label: 'None' }, { id: 'spade', label: 'Spade' }, { id: 'serpent', label: 'Serpent' }]} />
        <ChoiceRow label="SUIT CUT" value={draft.suit} onChange={(value) => patch('suit', value)} options={[{ id: 'modern', label: 'Modern' }, { id: 'victorian', label: 'Victorian' }, { id: 'showman', label: 'Showman' }]} />
        <ChoiceRow label="GRIN" value={draft.face} onChange={(value) => patch('face', value)} options={[{ id: 'grin', label: 'Sharp' }, { id: 'fangs', label: 'Fangs' }, { id: 'skull', label: 'Skeletal' }]} />

        <div className="step-label palette-step"><span>03</span> CONTRACT PALETTE</div>
        <div className="palette-presets">{PALETTES.map((palette, index) => <button key={index} onClick={() => setDraft({ ...draft, primary: palette[0], secondary: palette[1], skin: palette[2], hair: palette[3], glow: palette[4] })} aria-label={`Palette ${index + 1}`}>{palette.map((color) => <i key={color} style={{ background: color }} />)}</button>)}</div>
        <div className="color-grid">
          <ColorField label="SUIT" value={draft.primary} onChange={(value) => patch('primary', value)} />
          <ColorField label="TRIM" value={draft.secondary} onChange={(value) => patch('secondary', value)} />
          <ColorField label="SKIN" value={draft.skin} onChange={(value) => patch('skin', value)} />
          <ColorField label="HAIR" value={draft.hair} onChange={(value) => patch('hair', value)} />
          <ColorField label="AURA / VFX" value={draft.glow} onChange={(value) => patch('glow', value)} />
        </div>
        <div className="custom-skill-card" style={{ borderColor: draft.glow }}><ZapMark color={draft.glow} /><div><small>ARCHETYPE SIGNATURE // E</small><strong>{definition.skill.name}</strong><p>{definition.skill.description}</p></div></div>
        </div>
        <div className="creator-deploy-row">
          <button className="button button-ghost" onClick={() => { game.togglePreviewDemon(); setDemonPreview(!demonPreview); }}><Flame size={16} /> {demonPreview ? 'BASE FORM' : 'FULL DEMON'}</button>
          <button className="button button-primary" disabled={!draft.name.trim()} onClick={() => { game.updateCustom(draft); game.startGame('custom'); }}><PentagramMark /> SIGN & DEPLOY</button>
        </div>
      </aside>
    </section>
  );
}

function ZapMark({ color }: { color: string }) {
  return <svg viewBox="0 0 32 32" className="zap-mark" style={{ color }}><path d="M18 2 6 18h9l-1 12 12-17h-9Z" fill="currentColor" stroke="#190d18" strokeWidth="1.5" /></svg>;
}

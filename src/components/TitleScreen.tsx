import { Play, Radio, Sparkles, UsersRound, Volume2, VolumeX } from 'lucide-react';
import type { Game } from '../game/Game';
import { getCharacter } from '../game/data/characters';
import { CharacterPortrait, PentagramMark } from './CharacterPortrait';

export function TitleScreen({ game, storeTick }: { game: Game; storeTick: number }) {
  void storeTick;
  const save = game.store.data;
  const character = getCharacter(save.selected, save.custom);
  const hasProgress = save.briefingComplete || save.claimed.length > 0;
  const headline = save.claimed.length > 0
    ? `${save.claimed.length} DISTRICT${save.claimed.length > 1 ? 'S' : ''} SEIZED — VEES DENY EVERYTHING`
    : 'HOTEL RESIDENTS PLAN “REHABILITATION.” HELL PLACES BETS.';

  return (
    <section className="screen title-screen">
      <header className="title-topbar">
        <div className="mini-brand"><PentagramMark /><span>HAZBIN <b>//</b> ASCENSION</span></div>
        <div className="broadcast-status"><i /> LIVE FROM THE PRIDE RING <span>07:66 PM</span></div>
        <div className="topbar-actions">
          <span className="build-tag">VERTICAL SLICE // V0.1</span>
          <button className="icon-button" onClick={() => game.updateSettings({ audio: !save.settings.audio })} aria-label="Toggle audio">
            {save.settings.audio ? <Volume2 size={17} /> : <VolumeX size={17} />}
          </button>
        </div>
      </header>

      <div className="title-copy">
        <div className="fan-kicker"><span>AN UNOFFICIAL FAN-MADE ACTION RPG</span></div>
        <h1 className="game-logo" aria-label="Hazbin Ascension">
          <span className="logo-hazbin">HAZBIN</span>
          <span className="logo-ascension">ASCENSION</span>
        </h1>
        <div className="logo-subline"><i /> ASCENSION TO OVERLORD <i /></div>
        <p className="title-description">Hell has a vacancy. Break the broadcasts, sign the blocks, and build an Overlord worth tuning in for.</p>

        <div className="title-actions">
          <button className="button button-primary button-enter" onClick={() => game.startGame()}>
            <span className="button-icon"><Play size={20} fill="currentColor" /></span>
            <span><small>{hasProgress ? 'CONTINUE YOUR CONTRACT' : 'YOUR SOUL. YOUR STORY.'}</small>{hasProgress ? 'RETURN TO THE PRIDE RING' : 'ENTER THE PRIDE RING'}</span>
            <span className="button-arrow">→</span>
          </button>
          <div className="title-secondary-actions">
            <button className="button button-ghost" onClick={() => game.openRoster()}><UsersRound size={18} /><span>CHARACTER ROSTER<small>{save.unlocked.filter((id) => id !== 'custom').length} / 11 UNLOCKED</small></span></button>
            <button className="button button-ghost" onClick={() => game.openCreator()}><Sparkles size={18} /><span>SINNER CREATOR<small>BUILD AN OVERLORD</small></span></button>
          </div>
        </div>

        <div className="current-contract">
          <CharacterPortrait character={character} />
          <div><small>CURRENT CONTRACT</small><strong>{character.name}</strong><span>{save.power} POWER <b>•</b> {save.souls} SOULS <b>•</b> {save.claimed.length}/5 TURF</span></div>
          <PentagramMark />
        </div>
      </div>

      <aside className="news-card">
        <div className="news-header"><span><Radio size={14} /> 666 NEWS</span><b>LIVE</b></div>
        <div className="news-visual">
          <PentagramMark />
          <div className="news-anchor"><span /><i /><b /></div>
          <div className="news-scanlines" />
          <span className="news-caption">EXCLUSIVE: REDEMPTION OR RATINGS?</span>
        </div>
        <div className="news-body"><small>TONIGHT’S TOP STORY</small><h2>{headline}</h2><p>“It’s great television,” said one local demon before bursting into flames.</p></div>
        <div className="slice-stats"><div><strong>06</strong><span>DISTRICTS</span></div><div><strong>11</strong><span>CANON KITS</span></div><div><strong>∞</strong><span>BAD IDEAS</span></div></div>
      </aside>

      <footer className="title-footer">
        <div className="quick-controls"><span><kbd>WASD</kbd> MOVE</span><span><kbd>J / LMB</kbd> COMBO</span><span><kbd>SPACE</kbd> JUMP</span><span><kbd>TAB</kbd> MAP</span></div>
        <p>Free, non-commercial fan project. Hazbin Hotel © Vivienne Medrano / SpindleHorse. Not affiliated.</p>
      </footer>
      <div className="news-ticker"><div><span>BREAKING</span> EXTERMINATION PREPARATIONS UNDERWAY <b>◆</b> CANNIBAL TOWN POTLUCK “TO DIE FOR,” SAYS SURVIVOR <b>◆</b> VOXTEK RECALLS EXPLODING TOASTERS <b>◆</b> RADIO DEMON DENIES BEING “A LITTLE OLD-TIMEY” <b>◆</b> {headline}</div></div>
    </section>
  );
}

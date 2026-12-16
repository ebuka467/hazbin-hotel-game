import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { ChevronRight, Home, Radio, RotateCcw, Skull, Sparkles } from 'lucide-react';
import { getCharacter } from '../game/data/characters';
import type { CustomCharacterConfig, DialogueMessage, ToastMessage } from '../game/types';
import { CharacterPortrait, PentagramMark } from './CharacterPortrait';

export function DialogueOverlay({ messages, custom, onClose, onLineChange }: { messages: DialogueMessage[]; custom: CustomCharacterConfig; onClose: () => void; onLineChange?: (index: number) => void }) {
  const [index, setIndex] = useState(0);
  const [visibleText, setVisibleText] = useState('');
  const message = messages[Math.min(index, messages.length - 1)];
  const character = getCharacter(message.characterId ?? 'charlie', custom);
  const revealed = visibleText.length >= message.text.length;

  useLayoutEffect(() => {
    setVisibleText('');
    let cursor = 0;
    const timer = window.setInterval(() => {
      cursor += 2;
      setVisibleText(message.text.slice(0, cursor));
      if (cursor >= message.text.length) window.clearInterval(timer);
    }, 18);
    return () => window.clearInterval(timer);
  }, [index, message.text]);

  useEffect(() => { onLineChange?.(index); }, [index, messages, onLineChange]);

  const advance = useCallback(() => {
    if (!revealed) { setVisibleText(message.text); return; }
    if (index < messages.length - 1) setIndex(index + 1);
    else onClose();
  }, [revealed, message.text, index, messages.length, onClose]);

  const advanceRef = useRef(advance);
  useLayoutEffect(() => { advanceRef.current = advance; }, [advance]);
  useLayoutEffect(() => {
    const listener = (event: KeyboardEvent) => {
      if ((event.code === 'Enter' || event.code === 'Space') && !event.repeat) { event.preventDefault(); advanceRef.current(); }
    };
    window.addEventListener('keydown', listener);
    return () => window.removeEventListener('keydown', listener);
  }, []);

  return (
    <div className="dialogue-layer">
      <button className={`dialogue-box ${message.radio ? 'radio-dialogue' : ''}`} onClick={advance}>
        <div className="dialogue-portrait"><CharacterPortrait character={character} /><span>{message.radio ? 'ON AIR' : 'LIVE'}</span></div>
        <div className="dialogue-content">
          <div className="dialogue-speaker"><strong>{message.speaker}</strong>{message.radio ? <span><Radio size={13} /> 1930s WIRELESS FILTER <i /><i /><i /><i /><i /></span> : <span>{character.epithet}</span>}</div>
          <p>{visibleText}<i className={revealed ? 'hidden' : ''}>▋</i></p>
          <div className="dialogue-footer"><div>{messages.map((_, i) => <i key={i} className={i <= index ? 'active' : ''} />)}</div><span>{revealed ? (index === messages.length - 1 ? 'END TRANSMISSION' : 'CONTINUE') : 'SKIP TYPEWRITER'} <kbd>ENTER</kbd><ChevronRight size={15} /></span></div>
        </div>
      </button>
    </div>
  );
}

export function ToastStack({ toasts }: { toasts: ToastMessage[] }) {
  return (
    <div className="toast-stack" aria-live="polite">
      {toasts.map((toast) => (
        <div className={`game-toast toast-${toast.tone ?? 'gold'}`} key={toast.id} style={{ '--toast-duration': toast.eyebrow.includes('CHARACTER') ? '6.5s' : '4.8s' } as CSSProperties}>
          <div className="toast-emblem">{toast.eyebrow.includes('CHARACTER') ? <Sparkles size={23} /> : toast.tone === 'crimson' ? <Skull size={23} /> : <PentagramMark />}</div>
          <div><small>{toast.eyebrow}</small><strong>{toast.title}</strong><p>{toast.detail}</p></div>
          <i className="toast-timer" />
        </div>
      ))}
    </div>
  );
}

export function DeathScreen({ onRespawn, onTitle }: { onRespawn: () => void; onTitle: () => void }) {
  return (
    <div className="death-layer">
      <div className="death-card cut-panel">
        <PentagramMark />
        <small>CHANNEL 666 // TECHNICAL DIFFICULTIES</small>
        <h1>CONTRACT<br /><span>TERMINATED</span></h1>
        <p>You got evicted from your body. Dramatic. Your signed turf, souls, and unlocks are still intact.</p>
        <div><button className="button button-primary" onClick={onRespawn}><RotateCcw size={18} /> RESPAWN AT THE HOTEL</button><button className="button button-ghost" onClick={onTitle}><Home size={17} /> RETURN TO TITLE</button></div>
      </div>
    </div>
  );
}

export function BootScreen() {
  return <div className="boot-screen"><PentagramMark /><strong>TUNING INTO CHANNEL 666</strong><span>STREAMING THE PRIDE RING…</span><div><i /></div></div>;
}

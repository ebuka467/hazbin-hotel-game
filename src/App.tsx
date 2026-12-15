import { useCallback, useEffect, useRef, useState } from 'react';
import { Game } from './game/Game';
import type { CharacterId, DialogueMessage, GameSnapshot, GameView, ToastMessage } from './game/types';
import { TitleScreen } from './components/TitleScreen';
import { RosterScreen } from './components/RosterScreen';
import { CreatorScreen } from './components/CreatorScreen';
import { HUD } from './components/HUD';
import { MapScreen } from './components/MapScreen';
import { PauseScreen } from './components/PauseScreen';
import { BootScreen, DeathScreen, DialogueOverlay, ToastStack } from './components/Overlays';

export default function App() {
  const viewportRef = useRef<HTMLDivElement>(null);
  const timersRef = useRef<number[]>([]);
  const barkIdRef = useRef(0);
  const [game, setGame] = useState<Game | null>(null);
  const [view, setView] = useState<GameView>('title');
  const [snapshot, setSnapshot] = useState<GameSnapshot | null>(null);
  const [dialogue, setDialogue] = useState<DialogueMessage[] | null>(null);
  const [dialogueKey, setDialogueKey] = useState(0);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [bark, setBark] = useState<{ text: string; characterId: CharacterId; id: number } | null>(null);
  const [storeTick, setStoreTick] = useState(0);
  const [mapTab, setMapTab] = useState<'map' | 'contracts'>('map');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!viewportRef.current) return;
    let instance: Game | null = null;
    try {
      instance = new Game(viewportRef.current, {
        onSnapshot: setSnapshot,
        onViewChange: (nextView) => {
          setView(nextView);
          if (nextView === 'title') { setToasts([]); setBark(null); setSnapshot(null); }
        },
        onDialogue: (messages) => {
          setDialogue(messages);
          if (messages) setDialogueKey((key) => key + 1);
        },
        onToast: (toast) => {
          setToasts((current) => [...current.slice(-2), toast]);
          const timer = window.setTimeout(() => setToasts((current) => current.filter((item) => item.id !== toast.id)), toast.eyebrow.includes('CHARACTER') ? 6500 : 4800);
          timersRef.current.push(timer);
        },
        onBark: (text, characterId) => {
          const id = ++barkIdRef.current;
          setBark({ text, characterId, id });
          const timer = window.setTimeout(() => setBark((current) => current?.id === id ? null : current), 2700);
          timersRef.current.push(timer);
        },
        onStoreChange: () => setStoreTick((tick) => tick + 1),
        onContractsOpen: () => setMapTab('contracts'),
      });
      setGame(instance);
    } catch (caught) {
      console.error(caught);
      setError(caught instanceof Error ? caught.message : 'WebGL2 initialization failed.');
    }
    return () => {
      instance?.dispose();
      timersRef.current.forEach((timer) => window.clearTimeout(timer));
    };
  }, []);

  const closeDialogue = useCallback(() => { game?.closeDialogue(); }, [game]);
  const focusDialogueLine = useCallback((index: number) => { game?.setDialogueLine(index); }, [game]);

  const inRun = view === 'playing' || view === 'paused' || view === 'map';
  return (
    <main className={`game-shell view-${view} ${snapshot?.ultimateActive ? 'is-demon' : ''}`}>
      <div ref={viewportRef} className="game-viewport" />
      {!game && !error && <BootScreen />}
      {error && <div className="boot-screen"><strong>THE SIGNAL DROPPED</strong><span>{error}</span><p>This vertical slice requires a browser with WebGL2 enabled.</p></div>}
      {game && (
        <div className="ui-layer">
          {view === 'title' && <TitleScreen game={game} storeTick={storeTick} />}
          {view === 'roster' && <RosterScreen game={game} storeTick={storeTick} />}
          {view === 'creator' && <CreatorScreen game={game} />}
          {inRun && snapshot && <HUD game={game} snapshot={snapshot} dimmed={view !== 'playing' || Boolean(dialogue)} bark={bark} />}
          {view === 'paused' && <PauseScreen game={game} storeTick={storeTick} />}
          {view === 'map' && <MapScreen game={game} snapshot={snapshot} tab={mapTab} setTab={setMapTab} storeTick={storeTick} />}
          {dialogue && <DialogueOverlay key={dialogueKey} messages={dialogue} custom={game.store.data.custom} onClose={closeDialogue} onLineChange={focusDialogueLine} />}
          <ToastStack toasts={toasts} />
          {view === 'playing' && snapshot?.dead && !dialogue && <DeathScreen onRespawn={() => game.respawn()} onTitle={() => game.showTitle()} />}
        </div>
      )}
      {snapshot && snapshot.hitStatic > 0.04 && view === 'playing' && <div className="static-overlay" style={{ opacity: Math.min(0.32, snapshot.hitStatic * 0.2) }} />}
      <div className="film-grain" />
    </main>
  );
}

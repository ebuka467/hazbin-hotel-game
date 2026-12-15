import { DEFAULT_CUSTOM } from '../data/characters';
import { DISTRICTS } from '../data/districts';
import type { CharacterId, DistrictId, GameSettings, SaveData, UpgradeState } from '../types';

const STORAGE_KEY = 'hazbin-ascension-save-v1';

function freshSave(): SaveData {
  return {
    version: 1,
    selected: 'charlie',
    unlocked: ['charlie', 'custom'],
    souls: 0,
    power: 0,
    claimed: [],
    briefingComplete: false,
    exterminationSurvived: false,
    killsByDistrict: {},
    bestCombo: 0,
    upgrades: { vitality: 0, ferocity: 0, flow: 0 },
    custom: structuredClone(DEFAULT_CUSTOM),
    settings: {
      audio: true,
      music: true,
      bloom: true,
      outlines: true,
      shake: true,
      quality: 'cinema',
      sensitivity: 0.75,
    },
  };
}

export class ProgressionStore {
  data: SaveData;
  private listeners = new Set<() => void>();

  constructor() {
    this.data = this.load();
    // Content milestones are derived as well as event-driven: existing saves
    // immediately receive newly added Overlords their progress already earned.
    if (this.reconcileMilestoneUnlocks().length > 0) this.commit();
  }

  private reconcileMilestoneUnlocks(): CharacterId[] {
    const unlocked: CharacterId[] = [];
    const grant = (id: CharacterId) => {
      if (this.data.unlocked.includes(id)) return;
      this.data.unlocked.push(id);
      unlocked.push(id);
    };
    if (this.data.briefingComplete) grant('vaggie');
    for (const claimed of this.data.claimed) for (const id of DISTRICTS[claimed]?.unlocks ?? []) grant(id);
    if (this.data.claimed.length >= 1) grant('husk');
    if (this.data.power >= 300) grant('velvette');
    if (this.data.power >= 600) grant('zestial');
    if (this.data.bestCombo >= 8) grant('angel');
    if ((this.data.killsByDistrict.vee ?? 0) >= 8) grant('valentino');
    return unlocked;
  }

  private load(): SaveData {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return freshSave();
      const parsed = JSON.parse(raw) as Partial<SaveData>;
      if (parsed.version !== 1) return freshSave();
      const base = freshSave();
      return {
        ...base,
        ...parsed,
        unlocked: Array.from(new Set([...base.unlocked, ...(parsed.unlocked ?? [])])),
        claimed: parsed.claimed ?? [],
        killsByDistrict: parsed.killsByDistrict ?? {},
        upgrades: { ...base.upgrades, ...parsed.upgrades },
        custom: { ...base.custom, ...parsed.custom },
        settings: { ...base.settings, ...parsed.settings },
      };
    } catch {
      return freshSave();
    }
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  commit(): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.data));
    } catch {
      // Storage can be disabled in private browsing; the in-memory run still works.
    }
    this.listeners.forEach((listener) => listener());
  }

  unlock(id: CharacterId): boolean {
    if (this.data.unlocked.includes(id)) return false;
    this.data.unlocked.push(id);
    this.commit();
    return true;
  }

  completeBriefing(): boolean {
    if (this.data.briefingComplete) return false;
    this.data.briefingComplete = true;
    this.data.souls += 50;
    this.unlock('vaggie');
    this.commit();
    return true;
  }

  recordKill(district: DistrictId, souls: number): CharacterId[] {
    const unlocked: CharacterId[] = [];
    const multiplier = this.data.claimed.includes('downtown') ? 1.2 : 1;
    this.data.souls += Math.round(souls * multiplier);
    this.data.killsByDistrict[district] = (this.data.killsByDistrict[district] ?? 0) + 1;
    if (district === 'vee' && (this.data.killsByDistrict.vee ?? 0) >= 8 && this.unlock('valentino')) {
      unlocked.push('valentino');
    }
    this.commit();
    return unlocked;
  }

  recordCombo(combo: number): CharacterId[] {
    const unlocked: CharacterId[] = [];
    this.data.bestCombo = Math.max(this.data.bestCombo, combo);
    if (combo >= 8 && this.unlock('angel')) unlocked.push('angel');
    this.commit();
    return unlocked;
  }

  districtPowerReward(id: DistrictId): number {
    const base = DISTRICTS[id].reward.power;
    // Custom passive: Self-Ownership (+10% Power from newly signed contracts).
    return this.data.selected === 'custom' ? Math.round(base * 1.1) : base;
  }

  claimDistrict(id: DistrictId): CharacterId[] {
    if (this.data.claimed.includes(id)) return [];
    const district = DISTRICTS[id];
    const unlocked: CharacterId[] = [];
    this.data.claimed.push(id);
    this.data.souls += district.reward.souls;
    this.data.power += this.districtPowerReward(id);
    if (id === 'border') this.data.exterminationSurvived = true;
    unlocked.push(...this.reconcileMilestoneUnlocks());
    this.commit();
    return unlocked;
  }

  updateSettings(settings: Partial<GameSettings>): void {
    this.data.settings = { ...this.data.settings, ...settings };
    this.commit();
  }

  purchaseUpgrade(key: keyof UpgradeState, cost: number): boolean {
    if (this.data.souls < cost || this.data.upgrades[key] >= 3) return false;
    this.data.souls -= cost;
    this.data.upgrades[key] += 1;
    this.commit();
    return true;
  }

  reset(): void {
    const settings = this.data.settings;
    this.data = freshSave();
    this.data.settings = settings;
    this.commit();
  }

  get rank(): string {
    const power = this.data.power;
    if (power >= 800) return 'PRIDE RING ICON';
    if (power >= 500) return 'ARCHITECT OF HELL';
    if (power >= 250) return 'OVERLORD';
    if (power >= 100) return 'KINGPIN';
    return 'ASPIRING SINNER';
  }
}

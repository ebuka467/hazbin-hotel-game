export type SoundName = 'ui' | 'swing' | 'heavy' | 'impact' | 'parry' | 'skill' | 'static' | 'soul' | 'ultimate' | 'tower' | 'hurt' | 'claim';

export class AudioManager {
  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private musicTimer: number | null = null;
  private beat = 0;
  private enabled = true;
  private musicEnabled = true;

  configure(audio: boolean, music: boolean): void {
    this.enabled = audio;
    this.musicEnabled = music;
    if (this.master && this.context) {
      this.master.gain.setTargetAtTime(audio ? 0.55 : 0, this.context.currentTime, 0.03);
    }
  }

  unlock(): void {
    if (!this.context) {
      this.context = new AudioContext();
      this.master = this.context.createGain();
      this.musicBus = this.context.createGain();
      this.sfxBus = this.context.createGain();
      this.master.gain.value = this.enabled ? 0.55 : 0;
      this.musicBus.gain.value = 0.15;
      this.sfxBus.gain.value = 0.7;
      this.musicBus.connect(this.master);
      this.sfxBus.connect(this.master);
      this.master.connect(this.context.destination);
      this.noise = this.createNoiseBuffer();
      this.startMusic();
    }
    if (this.context.state === 'suspended') void this.context.resume();
  }

  private createNoiseBuffer(): AudioBuffer {
    const context = this.context!;
    const buffer = context.createBuffer(1, context.sampleRate, context.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
    return buffer;
  }

  private tone(frequency: number, duration: number, volume: number, type: OscillatorType, destination: AudioNode, slide = 1, delay = 0): void {
    if (!this.context) return;
    const now = this.context.currentTime + delay;
    const oscillator = this.context.createOscillator();
    const gain = this.context.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, now);
    oscillator.frequency.exponentialRampToValueAtTime(Math.max(20, frequency * slide), now + duration);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(volume, now + Math.min(0.012, duration * 0.15));
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    oscillator.connect(gain);
    gain.connect(destination);
    oscillator.start(now);
    oscillator.stop(now + duration + 0.02);
  }

  private burst(duration: number, volume: number, cutoff: number, delay = 0): void {
    if (!this.context || !this.noise || !this.sfxBus) return;
    const now = this.context.currentTime + delay;
    const source = this.context.createBufferSource();
    const filter = this.context.createBiquadFilter();
    const gain = this.context.createGain();
    source.buffer = this.noise;
    filter.type = 'bandpass';
    filter.frequency.value = cutoff;
    filter.Q.value = 0.7;
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxBus);
    source.start(now, Math.random() * 0.5, duration);
  }

  play(name: SoundName, pitch = 1): void {
    if (!this.enabled) return;
    this.unlock();
    if (!this.context || !this.sfxBus) return;
    const bus = this.sfxBus;
    switch (name) {
      case 'ui':
        this.tone(620 * pitch, 0.07, 0.075, 'triangle', bus, 1.4);
        break;
      case 'swing':
        this.burst(0.12, 0.12, 1300 * pitch);
        this.tone(240 * pitch, 0.1, 0.045, 'sine', bus, 0.45);
        break;
      case 'heavy':
        this.burst(0.2, 0.2, 650);
        this.tone(150, 0.24, 0.16, 'sawtooth', bus, 0.35);
        break;
      case 'impact':
        this.burst(0.085, 0.16, 420 * pitch);
        this.tone(95 * pitch, 0.13, 0.17, 'sine', bus, 0.5);
        break;
      case 'parry':
        this.tone(880, 0.35, 0.14, 'triangle', bus, 1.8);
        this.tone(1320, 0.25, 0.08, 'sine', bus, 0.8, 0.025);
        break;
      case 'skill':
        this.tone(210 * pitch, 0.42, 0.12, 'sawtooth', bus, 3.2);
        this.burst(0.3, 0.11, 2100 * pitch);
        break;
      case 'static':
        this.burst(0.24, 0.18, 3300);
        this.burst(0.14, 0.12, 720, 0.04);
        break;
      case 'soul':
        this.tone(740 * pitch, 0.18, 0.065, 'sine', bus, 1.5);
        break;
      case 'ultimate':
        this.tone(72, 1.1, 0.22, 'sawtooth', bus, 5.5);
        this.burst(0.9, 0.18, 1200, 0.18);
        break;
      case 'tower':
      case 'claim':
        [220, 277.18, 329.63, 440].forEach((note, index) => this.tone(note, 0.55, 0.1, 'triangle', bus, 1.01, index * 0.09));
        this.burst(0.6, 0.16, 500);
        break;
      case 'hurt':
        this.tone(120, 0.25, 0.18, 'square', bus, 0.5);
        break;
    }
  }

  private startMusic(): void {
    if (this.musicTimer !== null) return;
    // 124 BPM dark-cabaret ostinato. All oscillators are short-lived and scheduled
    // against the audio clock, so frame-rate spikes never change the tempo.
    this.musicTimer = window.setInterval(() => {
      if (!this.context || !this.musicBus || !this.enabled || !this.musicEnabled || this.context.state !== 'running') return;
      const bass = [73.42, 73.42, 87.31, 65.41, 73.42, 98, 87.31, 65.41];
      const note = bass[this.beat % bass.length];
      this.tone(note, 0.21, 0.12, 'triangle', this.musicBus, 0.98);
      if (this.beat % 2 === 0) {
        const chord = this.beat % 8 < 4 ? [146.83, 174.61, 220] : [130.81, 164.81, 196];
        chord.forEach((frequency) => this.tone(frequency, 0.16, 0.024, 'sawtooth', this.musicBus!, 0.99));
      }
      if (this.noise) {
        const source = this.context.createBufferSource();
        const highpass = this.context.createBiquadFilter();
        const gain = this.context.createGain();
        source.buffer = this.noise;
        highpass.type = 'highpass';
        highpass.frequency.value = 5200;
        gain.gain.setValueAtTime(this.beat % 2 ? 0.025 : 0.045, this.context.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.0001, this.context.currentTime + 0.045);
        source.connect(highpass);
        highpass.connect(gain);
        gain.connect(this.musicBus);
        source.start(this.context.currentTime, Math.random() * 0.8, 0.05);
      }
      this.beat += 1;
    }, 242);
  }

  dispose(): void {
    if (this.musicTimer !== null) window.clearInterval(this.musicTimer);
    void this.context?.close();
  }
}

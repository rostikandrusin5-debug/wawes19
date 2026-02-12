import { Injectable, signal, computed, effect } from '@angular/core';

export type Season = 'winter' | 'spring' | 'summer' | 'autumn';
export type Weather = 'clear' | 'snow' | 'rain' | 'thunder' | 'leaves' | 'fog';
export type Mode = 'track' | 'beat';
export type InteractionMode = 'wind' | 'mouse';

export interface ScoreRecord {
  id: string;
  artist: string;
  title: string;
  score: number;
  maxScore: number;
  percentage: number;
  icon: string; 
  mode: Mode;
  date: number;
}

@Injectable({
  providedIn: 'root'
})
export class DataService {
  // Settings
  season = signal<Season>('winter');
  weather = signal<Weather>('thunder');
  interactionMode = signal<InteractionMode>('wind');
  
  // Customization
  avatarUrl = signal<string | null>(null);
  backgroundUrl = signal<string | null>(null);
  
  // Auto Weather (Time based)
  autoWeather = signal<boolean>(false);

  // Data
  sessionTop = signal<ScoreRecord[]>([]);
  allTimeTop = signal<ScoreRecord[]>([]);

  constructor() {
    this.loadSettings();
    this.loadHistory();
    this.initAutoWeather();

    // Auto-save settings
    effect(() => {
      try {
        const settings = {
          season: this.season(),
          weather: this.weather(),
          interactionMode: this.interactionMode(),
          avatarUrl: this.avatarUrl(),
          backgroundUrl: this.backgroundUrl(),
          autoWeather: this.autoWeather()
        };
        localStorage.setItem('wawes19-settings', JSON.stringify(settings));
      } catch (e) {
        console.warn('Storage quota exceeded or error saving settings', e);
      }
    });

    // Auto-save All Time history
    effect(() => {
      localStorage.setItem('wawes19-top-alltime', JSON.stringify(this.allTimeTop()));
    });

    // Auto-save Session history (DB)
    effect(() => {
      localStorage.setItem('wawes19-top-session', JSON.stringify(this.sessionTop()));
    });
  }

  private initAutoWeather() {
     // Check every minute
     setInterval(() => {
        if (this.autoWeather()) {
            this.syncWeatherWithTime();
        }
     }, 60000);
     
     // Initial check
     effect(() => {
        if (this.autoWeather()) {
            this.syncWeatherWithTime();
        }
     });
  }

  private syncWeatherWithTime() {
     const month = new Date().getMonth(); // 0-11
     
     // Set Season based on Month
     let s: Season = 'winter';
     if (month >= 2 && month <= 4) s = 'spring';
     else if (month >= 5 && month <= 7) s = 'summer';
     else if (month >= 8 && month <= 10) s = 'autumn';
     
     if (this.season() !== s) this.season.set(s);

     // Set Weather based on Season
     // Winter -> Snow
     // Autumn -> Rain
     // Spring/Summer -> Clear (Sun/Moon handled by overlay time check)
     let w: Weather = 'clear';
     if (s === 'winter') w = 'snow';
     else if (s === 'autumn') w = 'rain'; 
     
     if (this.weather() !== w) this.weather.set(w);
  }

  private loadSettings() {
    const saved = localStorage.getItem('wawes19-settings');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (parsed.season) this.season.set(parsed.season);
        if (parsed.weather) this.weather.set(parsed.weather);
        if (parsed.interactionMode) this.interactionMode.set(parsed.interactionMode);
        if (parsed.avatarUrl) this.avatarUrl.set(parsed.avatarUrl);
        if (parsed.backgroundUrl) this.backgroundUrl.set(parsed.backgroundUrl);
        if (parsed.autoWeather !== undefined) this.autoWeather.set(parsed.autoWeather);
      } catch (e) { console.error('Error loading settings', e); }
    }
  }

  private loadHistory() {
    // Load Global
    const savedGlobal = localStorage.getItem('wawes19-top-alltime');
    if (savedGlobal) {
      try {
        const parsed = JSON.parse(savedGlobal);
        if (Array.isArray(parsed)) this.allTimeTop.set(parsed);
      } catch (e) { console.error('Error loading global history', e); }
    }

    // Load Session
    const savedSession = localStorage.getItem('wawes19-top-session');
    if (savedSession) {
      try {
        const parsed = JSON.parse(savedSession);
        if (Array.isArray(parsed)) this.sessionTop.set(parsed);
      } catch (e) { console.error('Error loading session history', e); }
    }
  }

  addRecord(record: ScoreRecord) {
    this.sessionTop.update(prev => [record, ...prev].sort((a, b) => b.percentage - a.percentage));
    this.allTimeTop.update(prev => {
      const newList = [record, ...prev].sort((a, b) => b.percentage - a.percentage);
      return newList.slice(0, 50); 
    });
  }

  clearSession() {
    this.sessionTop.set([]);
  }

  // --- THEME UTILS ---

  getSeasonBackgroundClass() {
    const s = this.season();
    switch (s) {
      case 'winter': return 'bg-gradient-to-br from-[#020617] via-[#1e293b] to-[#0f172a]'; 
      case 'spring': return 'bg-gradient-to-br from-[#022c22] via-[#064e3b] to-[#065f46]'; 
      case 'summer': return 'bg-gradient-to-br from-[#4c0519] via-[#9f1239] to-[#881337]'; 
      case 'autumn': return 'bg-gradient-to-br from-[#451a03] via-[#7c2d12] to-[#78350f]'; 
      default: return 'bg-slate-900';
    }
  }

  getAccentColorClass() {
     const s = this.season();
     switch (s) {
       case 'winter': return 'text-cyan-400 drop-shadow-[0_0_15px_rgba(34,211,238,0.6)]';
       case 'spring': return 'text-emerald-400 drop-shadow-[0_0_15px_rgba(52,211,153,0.6)]';
       case 'summer': return 'text-rose-400 drop-shadow-[0_0_15px_rgba(251,113,133,0.6)]';
       case 'autumn': return 'text-amber-400 drop-shadow-[0_0_15px_rgba(251,191,36,0.6)]';
       default: return 'text-blue-400';
     }
  }
}
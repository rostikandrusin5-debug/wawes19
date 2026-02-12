import { Component, signal, computed, inject, HostListener, ElementRef } from '@angular/core';
import { CommonModule, DecimalPipe, DatePipe } from '@angular/common';
import { DataService, Mode, Season, Weather, ScoreRecord } from './services/data.service';
import { WeatherOverlayComponent } from './components/weather-overlay.component';

interface Criterion {
  key: string;
  label: string;
}

interface ArtistGroup {
  artist: string;
  bestScore: number;
  lastTrack: string;
  count: number;
  icon: string;
  tracks: ScoreRecord[];
}

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [CommonModule, WeatherOverlayComponent, DecimalPipe, DatePipe],
  templateUrl: './app.component.html',
})
export class AppComponent {
  dataService = inject(DataService);
  elementRef = inject(ElementRef);
  
  isSettingsOpen = signal(false);
  activeTab = signal<'session' | 'global'>('session');
  
  mode = signal<Mode>('track');
  artist = signal('');
  title = signal('');
  
  // Scoring Criteria (Russian)
  trackCriteria: Criterion[] = [
    { key: 'text', label: 'Текст' },
    { key: 'flow', label: 'Флоу / Речитатив' },
    { key: 'charisma', label: 'Харизма' },
    { key: 'rhythm', label: 'Ритмика / Структура' },
    { key: 'beat', label: 'Бит' },
    { key: 'vibe', label: 'Вайб' },
  ];
  
  beatCriteria: Criterion[] = [
    { key: 'beat', label: 'Бит' },
    { key: 'rhythm', label: 'Ритмика' },
    { key: 'vibe', label: 'Вайб' },
  ];

  currentCriteria = computed(() => this.mode() === 'track' ? this.trackCriteria : this.beatCriteria);
  criteriaValues = signal<Record<string, number>>({});

  // Artist Folder (Dossier) Logic
  selectedArtist = signal<string | null>(null);
  
  // Grouping Logic for Leaderboard
  groupedList = computed<ArtistGroup[]>(() => {
    const source = this.activeTab() === 'session' ? this.dataService.sessionTop() : this.dataService.allTimeTop();
    const map = new Map<string, ScoreRecord[]>();

    // 1. Group by Artist Name (normalize whitespace/case)
    source.forEach(r => {
      const key = r.artist.trim(); 
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(r);
    });

    const groups: ArtistGroup[] = [];
    map.forEach((tracks, artistName) => {
      // Sort tracks by score descending to find the best one
      tracks.sort((a, b) => b.score - a.score);
      const best = tracks[0];

      groups.push({
        artist: artistName,
        bestScore: best.score,
        lastTrack: best.title, // Display title of the best track
        count: tracks.length,
        icon: best.icon,
        tracks: tracks
      });
    });

    // 2. Sort groups by their best score
    return groups.sort((a, b) => b.bestScore - a.bestScore);
  });
  
  selectedArtistRecords = computed(() => {
    const artist = this.selectedArtist();
    if (!artist) return [];
    
    // Find the group from the current list logic to stay consistent
    // Or just filter from source again. Filtering from source is safer.
    const source = this.activeTab() === 'session' ? this.dataService.sessionTop() : this.dataService.allTimeTop();
    return source.filter(r => r.artist === artist).sort((a,b) => b.date - a.date); // Sort by date in folder
  });

  selectedArtistStats = computed(() => {
    const records = this.selectedArtistRecords();
    if (records.length === 0) return { avg: 0, count: 0, best: 0, bestTrack: '-' };
    
    const total = records.reduce((acc, r) => acc + r.score, 0);
    const max = Math.max(...records.map(r => r.score));
    const bestRecord = records.find(r => r.score === max);

    return {
      avg: total / records.length,
      count: records.length,
      best: max,
      bestTrack: bestRecord ? bestRecord.title : '-'
    };
  });

  constructor() {
    this.resetValues();
  }
  
  // MOUSE FOLLOW LOGIC FOR LIQUID CARDS
  @HostListener('document:mousemove', ['$event'])
  onMouseMove(e: MouseEvent) {
    // We only want to update cards currently in the DOM
    const cards = document.querySelectorAll('.liquid-card');
    
    cards.forEach((card) => {
      const rect = (card as HTMLElement).getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      
      (card as HTMLElement).style.setProperty('--mouse-x', `${x}px`);
      (card as HTMLElement).style.setProperty('--mouse-y', `${y}px`);
    });
  }

  resetValues() {
    const initial: Record<string, number> = {};
    const allKeys = new Set([...this.trackCriteria, ...this.beatCriteria].map(c => c.key));
    allKeys.forEach(k => initial[k] = 0);
    this.criteriaValues.set(initial);
  }

  updateScore(key: string, event: Event) {
    const val = parseInt((event.target as HTMLInputElement).value, 10);
    this.criteriaValues.update(v => ({ ...v, [key]: val }));
  }

  updateArtist(event: Event) {
    this.artist.set((event.target as HTMLInputElement).value);
  }

  updateTitle(event: Event) {
    this.title.set((event.target as HTMLInputElement).value);
  }

  setMode(m: Mode) {
    this.mode.set(m);
    this.resetValues();
  }

  openArtistProfile(artist: string) {
    this.selectedArtist.set(artist);
  }

  closeArtistProfile() {
    this.selectedArtist.set(null);
  }

  // Computed Scores
  totalScore = computed(() => {
    const values = this.criteriaValues();
    const criteria = this.currentCriteria();
    return criteria.reduce((sum, c) => sum + (values[c.key] || 0), 0);
  });

  maxScore = computed(() => this.currentCriteria().length * 13);
  
  percentage = computed(() => {
    const max = this.maxScore();
    if (max === 0) return 0;
    return (this.totalScore() / max) * 100;
  });

  // Updated Icons - Expressive Rating Faces
  getScoreIcon(): string {
    const p = this.percentage();
    if (p < 20) return 'fa-solid fa-face-dizzy';       // 0-20: Terrible (Dizzy)
    if (p < 40) return 'fa-solid fa-face-frown-open';  // 20-40: Bad (Frown)
    if (p < 60) return 'fa-solid fa-face-meh';         // 40-60: Mid (Meh)
    if (p < 80) return 'fa-solid fa-fire';             // 60-80: Fire (Hot)
    return 'fa-solid fa-crown';                        // 80+: King (Crown)
  }

  getScoreIconColor(): string {
    const p = this.percentage();
    if (p < 20) return 'text-red-500 shadow-[0_0_15px_#ef4444]';
    if (p < 40) return 'text-orange-400 shadow-[0_0_15px_#fb923c]';
    if (p < 60) return 'text-gray-300 shadow-[0_0_15px_#d1d5db]';
    if (p < 80) return 'text-yellow-400 shadow-[0_0_15px_#facc15]';
    return 'text-cyan-400 shadow-[0_0_20px_#22d3ee]'; 
  }

  // File Upload Logic
  onFileSelected(event: Event, type: 'avatar' | 'background') {
    const input = event.target as HTMLInputElement;
    if (input.files && input.files[0]) {
      const reader = new FileReader();
      reader.onload = (e) => {
        const result = e.target?.result as string;
        if (type === 'avatar') {
          this.dataService.avatarUrl.set(result);
        } else {
          this.dataService.backgroundUrl.set(result);
        }
      };
      reader.readAsDataURL(input.files[0]);
    }
  }

  toggleAutoWeather() {
    this.dataService.autoWeather.update(v => !v);
  }

  // Actions
  reset() {
    this.artist.set('');
    this.title.set('');
    this.resetValues();
  }

  addToTop() {
    if (!this.artist() || !this.title()) return;

    this.dataService.addRecord({
      id: Date.now().toString(),
      artist: this.artist(),
      title: this.title(),
      score: this.totalScore(),
      maxScore: this.maxScore(),
      percentage: this.percentage(),
      icon: this.getScoreIcon(),
      mode: this.mode(),
      date: Date.now()
    });
  }

  // Translations & Icons
  seasons: Season[] = ['winter', 'spring', 'summer', 'autumn'];
  weathers: Weather[] = ['clear', 'snow', 'rain', 'thunder', 'leaves', 'fog'];

  getSeasonName(s: Season) {
    switch(s) {
      case 'winter': return 'Зима';
      case 'spring': return 'Весна';
      case 'summer': return 'Лето';
      case 'autumn': return 'Осень';
    }
  }

  getWeatherName(w: Weather) {
    switch(w) {
      case 'clear': return 'Ясно';
      case 'snow': return 'Снег';
      case 'rain': return 'Дождь';
      case 'thunder': return 'Гроза';
      case 'leaves': return 'Листопад';
      case 'fog': return 'Туман';
    }
  }

  getWeatherIcon(w: Weather) {
    switch (w) {
      case 'clear': return 'fa-solid fa-sun';
      case 'snow': return 'fa-solid fa-snowflake';
      case 'rain': return 'fa-solid fa-cloud-rain';
      case 'thunder': return 'fa-solid fa-bolt';
      case 'leaves': return 'fa-solid fa-leaf';
      case 'fog': return 'fa-solid fa-smog';
      default: return '';
    }
  }
}
import { Component, ElementRef, ViewChild, Input, OnDestroy, AfterViewInit, effect, signal } from '@angular/core';

interface Particle {
  x: number;
  y: number;
  z: number; // Depth (0.5 to 1.5)
  vx: number;
  vy: number;
  size: number;
  opacity: number;
  type: 'snow' | 'rain' | 'splash' | 'leaf' | 'fog' | 'click-spark' | 'star';
  color?: string;
  rotation?: number;
  rotationSpeed?: number;
  life?: number; // For temporary particles
  
  // Advanced Physics
  gravity: number; // Downward acceleration
  drag: number;    // Velocity retention (0-1)
  bounce: number;  // Restitution factor (0-1)
  
  // Turbulence
  swayOffset?: number;
  swayFreq?: number;
  swayAmp?: number;
}

interface LightningBolt {
  path: {x: number, y: number}[];
  branches: {path: {x: number, y: number}[], drawIndex: number}[];
  life: number; 
  drawIndex: number; 
  opacity: number;
  width: number;
  color: string;
}

@Component({
  selector: 'app-weather-overlay',
  standalone: true,
  template: `
    <canvas #weatherCanvas class="fixed top-0 left-0 w-full h-full pointer-events-none z-50 mix-blend-screen"></canvas>
  `,
  host: {
    '(window:mousemove)': 'onMouseMove($event)',
    '(window:click)': 'onClick($event)'
  }
})
export class WeatherOverlayComponent implements AfterViewInit, OnDestroy {
  @ViewChild('weatherCanvas') canvasRef!: ElementRef<HTMLCanvasElement>;
  
  weather = signal<string>('clear');
  @Input({alias: 'weather'}) set _weather(val: string) {
    this.weather.set(val);
  }

  mode = signal<'wind' | 'mouse'>('wind');
  @Input({alias: 'mode'}) set _mode(val: 'wind' | 'mouse') {
    this.mode.set(val);
  }

  private ctx: CanvasRenderingContext2D | null = null;
  private particles: Particle[] = [];
  private bolts: LightningBolt[] = [];
  private animationFrameId: number = 0;
  private width: number = 0;
  private height: number = 0;
  
  // Physics
  private windSpeed: number = 0;
  private windTarget: number = 0;
  private mouseX: number = 0;
  private mouseY: number = 0;
  
  // Timers
  private thunderTimer: number = 0;
  private nextThunderTime: number = 100;
  private flashOpacity: number = 0;
  private frameCount: number = 0;

  constructor() {
    effect(() => {
      const w = this.weather();
      this.resetSystem();
    });
  }

  onMouseMove(e: MouseEvent) {
    this.mouseX = e.clientX;
    this.mouseY = e.clientY;
  }

  onClick(e: MouseEvent) {
    this.createClickExplosion(e.clientX, e.clientY);
  }

  createClickExplosion(x: number, y: number) {
    // Reduced particle count to 12
    // Static colors: Gold (#fbbf24) and White (#ffffff)
    for (let i = 0; i < 12; i++) {
        const angle = Math.random() * Math.PI * 2;
        const speed = (Math.random() * 5 + 2);
        this.particles.push({
            x, y,
            z: Math.random() * 0.5 + 0.8,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            size: Math.random() * 3 + 1,
            opacity: 1,
            type: 'click-spark',
            color: Math.random() > 0.5 ? '#fbbf24' : '#ffffff', 
            life: 50 + Math.random() * 20,
            
            // Physics
            gravity: 0.15, 
            drag: 0.92, 
            bounce: 0.6 
        });
    }
  }

  ngAfterViewInit() {
    const canvas = this.canvasRef.nativeElement;
    this.ctx = canvas.getContext('2d');
    this.resize();
    window.addEventListener('resize', this.resize.bind(this));
    this.loop();
  }

  ngOnDestroy() {
    window.removeEventListener('resize', this.resize.bind(this));
    cancelAnimationFrame(this.animationFrameId);
  }

  resize() {
    if (!this.canvasRef) return;
    const canvas = this.canvasRef.nativeElement;
    this.width = window.innerWidth;
    this.height = window.innerHeight;
    canvas.width = this.width;
    canvas.height = this.height;
  }

  resetSystem() {
    this.particles = [];
    this.bolts = [];
    this.flashOpacity = 0;
    
    const w = this.weather();
    
    // Always spawn stars if clear and night
    if (w === 'clear' && this.isNight()) {
        for(let i=0; i<150; i++) {
           this.spawnParticle('star', true);
        }
    }
    
    // Pre-simulate precipitation
    if (w !== 'clear') {
        const count = w === 'fog' ? 20 : (w === 'rain' || w === 'thunder' ? 400 : (w === 'leaves' ? 60 : 200));
        for(let i=0; i<count; i++) {
            this.spawnParticle(w, true);
        }
    }
  }

  spawnParticle(type: string, randomY = false) {
    const x = Math.random() * this.width;
    let y = randomY ? Math.random() * this.height : -50;
    const z = Math.random() * 1 + 0.5; // Depth
    
    // Default Physics
    let gravity = 0;
    let drag = 1;
    let bounce = 0;
    let vx = 0;
    let vy = 0;
    let size = 0;
    let opacity = 1;
    let extraProps: any = {};

    if (type === 'snow') {
      vx = (Math.random() - 0.5) * 1.0 * z;
      vy = (Math.random() * 2 + 1) * z;
      size = (Math.random() * 3 + 1) * z;
      opacity = (Math.random() * 0.4 + 0.2) * (z > 1 ? 1 : 0.5);
      
      gravity = 0.02 * z; // Very light gravity
      drag = 0.99; // Air resistance
      extraProps = {
         swayOffset: Math.random() * 100,
         swayFreq: Math.random() * 0.02 + 0.01,
         swayAmp: Math.random() * 1.5 * z
      };
    } else if (type === 'rain' || type === 'thunder') {
       vx = (Math.random() - 0.5) * 0.2 * z;
       vy = (Math.random() * 20 + 15) * z; // Initial high velocity
       size = (Math.random() * 30 + 10) * z;
       opacity = (Math.random() * 0.2 + 0.1);
       
       gravity = 0.8 * z; // Strong gravity
       drag = 1; // Little air resistance for rain streaks
       type = 'rain'; // Normalizing type
    } else if (type === 'leaves') {
      // Expanded Fall Palette
      const colors = ['#f59e0b', '#ea580c', '#d97706', '#ca8a04', '#b45309', '#a16207', '#7c2d12']; 
      extraProps = {
        color: colors[Math.floor(Math.random() * colors.length)],
        rotation: Math.random() * 360,
        rotationSpeed: (Math.random() - 0.5) * 4, // Slower rotation
        swayOffset: Math.random() * Math.PI * 2,
        swayFreq: Math.random() * 0.04 + 0.02,
        swayAmp: Math.random() * 0.5 + 0.2
      };
      size = (Math.random() * 6 + 6) * z; // Larger for detail
      opacity = 0.95;
      
      vx = (Math.random() - 0.5) * 2 * z;
      vy = (Math.random() * 1.5 + 1) * z;
      
      gravity = 0.03 * z;
      drag = 0.96; // Good air resistance for leaves
      bounce = 0.4;
      
      // CRITICAL FIX: Normalize type to 'leaf' so physics engine catches it
      type = 'leaf'; 
    } else if (type === 'fog') {
       y = randomY ? Math.random() * this.height : this.height + 100;
       size = Math.random() * 300 + 100;
       opacity = Math.random() * 0.1 + 0.05;
       vx = (Math.random() - 0.5) * 0.5;
       vy = (Math.random() * -0.2) - 0.1;
       
       gravity = -0.01; // Negative gravity (rises)
       drag = 0.98;
    } else if (type === 'star') {
       opacity = Math.random();
       size = Math.random() * 2 + 0.5;
    }

    this.particles.push({
      x, y, z, vx, vy, size, opacity, type: type as any,
      gravity, drag, bounce, ...extraProps
    });
  }

  isNight(): boolean {
      const hour = new Date().getHours();
      return hour < 6 || hour > 18;
  }

  createLightning() {
    const startX = Math.random() * this.width;
    const mainPath = this.generateBoltPath(startX, 0, this.height);
    
    const branches = [];
    for (let i = 0; i < mainPath.length; i++) {
        if (Math.random() < 0.2 && i < mainPath.length - 10) {
            const p = mainPath[i];
            const branchPath = this.generateBoltPath(p.x, p.y, Math.random() * 200 + 100);
            branches.push({ path: branchPath, drawIndex: 0 });
        }
    }

    this.bolts.push({ 
        path: mainPath, 
        branches,
        life: 45,
        drawIndex: 0,
        opacity: 1,
        width: Math.random() * 3 + 2,
        color: Math.random() > 0.5 ? '#a5f3fc' : '#e0e7ff' // Cyan or Indigo tint
    });
    
    this.flashOpacity = 0.5; 
  }

  generateBoltPath(startX: number, startY: number, maxLen: number): {x: number, y: number}[] {
      const path = [{x: startX, y: startY}];
      let cx = startX;
      let cy = startY;
      let len = 0;
      
      while (len < maxLen && cy < this.height) {
          const segLen = Math.random() * 20 + 10;
          const angle = (Math.PI / 2) + (Math.random() - 0.5) * 1.0; 
          
          cx += Math.cos(angle) * segLen;
          cy += Math.sin(angle) * segLen;
          path.push({x: cx, y: cy});
          len += segLen;
      }
      return path;
  }

  updatePhysics() {
    this.frameCount++;
    const w = this.weather();
    const mode = this.mode();

    // Wind Logic
    if (mode === 'wind') {
      this.windTarget += (Math.random() - 0.5) * 0.2;
      if (this.windTarget > 4) this.windTarget = 4;
      if (this.windTarget < -4) this.windTarget = -4;
      this.windSpeed += (this.windTarget - this.windSpeed) * 0.05;
    }

    // Spawn Logic
    if (w !== 'clear') {
        let spawnRate = 0.5;
        if (w === 'rain' || w === 'thunder') spawnRate = 5; 
        if (w === 'fog') spawnRate = 0.1; 
        if (w === 'leaves') spawnRate = 0.8; // Specific rate for leaves
        
        // Handle fractional spawn rates
        const count = Math.floor(spawnRate);
        const chance = spawnRate - count;
        
        for(let i=0; i<count; i++) {
             this.spawnParticle(w);
        }
        if (Math.random() < chance) {
             this.spawnParticle(w);
        }
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];

      // --- 1. Forces ---
      
      // Gravity
      if (p.type !== 'star') {
          p.vy += p.gravity;
      }

      // Wind (Force)
      // Wind affects lighter particles more
      if (p.type === 'snow' || p.type === 'leaf' || p.type === 'fog') {
          // Calculate wind force. Heavier particles (larger Z) might be affected differently
          // Drag logic: p.vx tries to match windSpeed
          const targetVx = this.windSpeed * (p.type === 'fog' ? 0.5 : 1);
          p.vx += (targetVx - p.vx) * 0.02; // Gradual influence
      }

      // Mouse Interaction (Force Field)
      if (mode === 'mouse') {
         const dx = this.mouseX - p.x;
         const dy = this.mouseY - p.y;
         const dist = Math.sqrt(dx*dx + dy*dy);
         const threshold = p.type === 'fog' ? 400 : 250;
         
         if (dist < threshold && dist > 5) {
             const force = (threshold - dist) / threshold; 
             // Repel fog, attract others (or repel others if you prefer)
             // Let's make it interactive: Particles flow AROUND cursor essentially
             const dirX = dx / dist;
             const dirY = dy / dist;
             
             // Mouse Repulsion
             const power = 0.5 * p.z;
             p.vx -= dirX * force * power;
             p.vy -= dirY * force * power;
         }
      }

      // Turbulence (Sine Wave Sway)
      if (p.swayFreq && p.swayAmp) {
          p.vx += Math.cos(this.frameCount * p.swayFreq + p.swayOffset!) * 0.05 * p.swayAmp;
      }

      // --- 2. Update Position ---
      p.x += p.vx;
      p.y += p.vy;

      // --- 3. Friction / Drag ---
      p.vx *= p.drag;
      p.vy *= p.drag;

      // --- 4. Specialized Logic ---

      if (p.type === 'leaf') {
        p.rotation! += p.rotationSpeed!;
        // Tumbling effect aerodynamics
        // Adds a bit of side-to-side motion based on how it's tumbling
        p.vx += Math.sin(p.rotation! * 0.05) * 0.03; 
      }
      
      if (p.type === 'star') {
        // Twinkle
        p.opacity += (Math.random() - 0.5) * 0.05;
        p.opacity = Math.max(0.2, Math.min(1, p.opacity));
      }
      
      if (p.type === 'click-spark') {
         p.life!--;
         // Smoother exponential fade out
         p.opacity *= 0.94; 
         p.size *= 0.96; // Shrink
      }

      if (p.type === 'splash') {
          p.opacity -= 0.03;
      }

      // --- 5. Collision & Boundaries ---

      // Rain Splashes on Ground
      if (p.type === 'rain' && p.y > this.height) {
         const splashCount = Math.floor(Math.random() * 3) + 3; 
         for(let s=0; s < splashCount; s++) {
            this.particles.push({
                x: p.x, 
                y: this.height,
                z: p.z,
                vx: (Math.random() - 0.5) * 4, 
                vy: -(Math.random() * 5 + 3), 
                size: (Math.random() * 1.5 + 0.5) * p.z,
                opacity: 0.6,
                type: 'splash',
                color: 'rgba(220, 240, 255, 0.9)',
                gravity: 0.5, drag: 0.95, bounce: 0, life: 30
            });
         }
         this.particles.splice(i, 1);
         continue;
      }

      // Bouncing Logic (Floor)
      if (p.y + (p.size/2) > this.height) {
          if (p.bounce > 0) {
              p.y = this.height - (p.size/2); // Reset position
              p.vy *= -p.bounce; // Reverse velocity with energy loss
              p.vx *= 0.8; // Floor friction
              
              // If bouncing very little, stop (slide)
              if (Math.abs(p.vy) < 1) p.vy = 0;
          }
      }

      // Removal Conditions
      if (p.type === 'click-spark' && (p.life! <= 0 || p.size < 0.1 || p.opacity < 0.01)) {
           this.particles.splice(i, 1);
           continue;
      }
      
      if (p.type === 'splash' && p.opacity <= 0) {
           this.particles.splice(i, 1);
           continue;
      }

      // Standard bounds
      if (p.type !== 'star' && p.type !== 'click-spark' && p.type !== 'splash') {
          const margin = p.type === 'fog' ? 400 : 100;
          // Recycle or remove
          if (p.y > this.height + margin || p.y < -margin || p.x > this.width + margin || p.x < -margin || p.opacity <= 0) {
            this.particles.splice(i, 1);
          }
      }
    }
  }

  drawSunOrMoon() {
      if (!this.ctx) return;
      
      const isNight = this.isNight();
      const time = Date.now() * 0.001; // Time for animation
      
      if (isNight) {
          // MOON (Animated Craters)
          const mx = this.width * 0.85; // Top Right
          const my = this.height * 0.15;
          const size = 50;
          
          this.ctx.shadowBlur = 20;
          this.ctx.shadowColor = 'rgba(253, 230, 138, 0.5)';
          
          this.ctx.fillStyle = '#fef3c7'; // Pale yellow
          this.ctx.beginPath();
          this.ctx.arc(mx, my, size, 0, Math.PI * 2);
          this.ctx.fill();
          
          this.ctx.shadowBlur = 0;

          // Craters
          this.ctx.fillStyle = '#fde68a';
          
          // Crater 1
          this.ctx.beginPath();
          this.ctx.arc(mx - 15, my + 10, 8, 0, Math.PI*2);
          this.ctx.fill();

          // Crater 2
          this.ctx.beginPath();
          this.ctx.arc(mx + 10, my - 15, 6, 0, Math.PI*2);
          this.ctx.fill();
          
          // Crater 3 (Small)
          this.ctx.beginPath();
          this.ctx.arc(mx + 5, my + 20, 4, 0, Math.PI*2);
          this.ctx.fill();

      } else {
          // SUN (Animated Rays)
          const sx = this.width * 0.85; // Top Right
          const sy = this.height * 0.15;
          const size = 40;
          
          // Rotating Rays
          this.ctx.save();
          this.ctx.translate(sx, sy);
          this.ctx.rotate(time * 0.5); // Animation Rotation
          
          this.ctx.shadowBlur = 30;
          this.ctx.shadowColor = '#fbbf24';
          
          this.ctx.strokeStyle = '#fbbf24'; // Amber-400
          this.ctx.lineWidth = 6;
          this.ctx.lineCap = 'round';
          
          const numRays = 12;
          const rayLen = 22;
          const rayStart = size + 10;
          
          for(let i=0; i<numRays; i++) {
             const angle = (Math.PI * 2 / numRays) * i;
             this.ctx.beginPath();
             this.ctx.moveTo(Math.cos(angle) * rayStart, Math.sin(angle) * rayStart);
             this.ctx.lineTo(Math.cos(angle) * (rayStart + rayLen), Math.sin(angle) * (rayStart + rayLen));
             this.ctx.stroke();
          }
          this.ctx.restore();

          // Core Circle
          this.ctx.shadowBlur = 40;
          this.ctx.shadowColor = '#f59e0b';
          this.ctx.fillStyle = '#f59e0b'; // Amber-500
          this.ctx.beginPath();
          this.ctx.arc(sx, sy, size, 0, Math.PI * 2);
          this.ctx.fill();
          
          // Inner Highlight
          this.ctx.shadowBlur = 0;
          this.ctx.fillStyle = '#fbbf24'; // Amber-400
          this.ctx.beginPath();
          this.ctx.arc(sx, sy, size * 0.8, 0, Math.PI * 2);
          this.ctx.fill();
      }
  }

  loop() {
    if (!this.ctx) return;
    
    this.animationFrameId = requestAnimationFrame(this.loop.bind(this));
    this.updatePhysics();
    
    this.ctx.clearRect(0, 0, this.width, this.height);
    
    // Draw Sun/Moon if Clear or Foggy (faintly)
    if (this.weather() === 'clear' || this.weather() === 'fog') {
        this.ctx.globalAlpha = this.weather() === 'fog' ? 0.3 : 1;
        this.drawSunOrMoon();
        this.ctx.globalAlpha = 1;
    }
    
    // Flash
    if (this.flashOpacity > 0) {
        this.ctx.fillStyle = `rgba(255, 255, 255, ${this.flashOpacity})`;
        this.ctx.fillRect(0, 0, this.width, this.height);
        this.flashOpacity -= 0.05;
    }

    // Thunder Generation
    if (this.weather() === 'thunder') {
       this.thunderTimer++;
       if (this.thunderTimer >= this.nextThunderTime) {
           this.createLightning();
           this.thunderTimer = 0;
           this.nextThunderTime = Math.random() * 200 + 50; 
       }
    }

    // Draw Bolts
    this.ctx.lineCap = 'round';
    this.ctx.lineJoin = 'round';
    
    for (let i = this.bolts.length - 1; i >= 0; i--) {
        const bolt = this.bolts[i];
        
        // Glow effect
        this.ctx.shadowBlur = 15;
        this.ctx.shadowColor = bolt.color;
        this.ctx.strokeStyle = '#ffffff';
        this.ctx.lineWidth = bolt.width;
        
        // Draw Main
        if (bolt.path.length > 1) {
            this.ctx.beginPath();
            this.ctx.moveTo(bolt.path[0].x, bolt.path[0].y);
            const limit = Math.min(bolt.drawIndex, bolt.path.length);
            for(let j=1; j < limit; j++) {
                this.ctx.lineTo(bolt.path[j].x, bolt.path[j].y);
            }
            this.ctx.globalAlpha = bolt.opacity;
            this.ctx.stroke();
        }
        
        // Draw Branches
        for(let b of bolt.branches) {
             if (bolt.drawIndex > 5) { 
                 b.drawIndex += 3; 
                 if (b.path.length > 1) {
                    this.ctx.beginPath();
                    this.ctx.lineWidth = bolt.width * 0.4;
                    this.ctx.moveTo(b.path[0].x, b.path[0].y);
                    const bLimit = Math.min(b.drawIndex, b.path.length);
                    for(let k=1; k < bLimit; k++) {
                        this.ctx.lineTo(b.path[k].x, b.path[k].y);
                    }
                    this.ctx.stroke();
                 }
             }
        }
        
        bolt.drawIndex += 4; 
        
        if (bolt.drawIndex > bolt.path.length + 30) {
            bolt.life--;
            bolt.opacity = bolt.life / 45;
            if (bolt.life <= 0) this.bolts.splice(i, 1);
        }
        this.ctx.globalAlpha = 1;
    }
    this.ctx.shadowBlur = 0;

    // Draw Particles
    for (const p of this.particles) {
        if (p.type === 'snow') {
            this.ctx.fillStyle = `rgba(255, 255, 255, ${p.opacity})`;
            this.ctx.beginPath();
            this.ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
            this.ctx.fill();
        } else if (p.type === 'rain') {
            const grad = this.ctx.createLinearGradient(p.x, p.y, p.x + p.vx*2, p.y + p.size);
            grad.addColorStop(0, `rgba(170, 200, 230, 0)`); 
            grad.addColorStop(1, `rgba(180, 210, 240, ${p.opacity})`);
            
            this.ctx.strokeStyle = grad;
            this.ctx.lineWidth = p.z * 1.5;
            this.ctx.beginPath();
            this.ctx.moveTo(p.x, p.y);
            this.ctx.lineTo(p.x + p.vx * 2, p.y + p.size); 
            this.ctx.stroke();
        } else if (p.type === 'leaf') {
            this.ctx.save();
            this.ctx.translate(p.x, p.y);
            this.ctx.rotate(p.rotation! * Math.PI / 180);
            this.ctx.fillStyle = p.color!;
            
            // Draw a proper Leaf shape with Bezier curves
            this.ctx.beginPath();
            // Scale one dimension based on cosine of rotation to simulate 3D spinning/flipping
            const flip = Math.cos(p.rotation! * 0.02);
            this.ctx.scale(1, flip);

            // Shape
            this.ctx.moveTo(0, -p.size); // Tip
            this.ctx.quadraticCurveTo(p.size / 2, 0, 0, p.size); // Right side
            this.ctx.quadraticCurveTo(-p.size / 2, 0, 0, -p.size); // Left side
            this.ctx.fill();
            
            // Stem
            this.ctx.strokeStyle = 'rgba(0,0,0,0.2)';
            this.ctx.lineWidth = 1;
            this.ctx.beginPath();
            this.ctx.moveTo(0, -p.size);
            this.ctx.lineTo(0, p.size * 0.7);
            this.ctx.stroke();

            this.ctx.restore();
        } else if (p.type === 'fog') {
            const grad = this.ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.size);
            grad.addColorStop(0, `rgba(200, 210, 220, ${p.opacity})`);
            grad.addColorStop(1, `rgba(200, 210, 220, 0)`);
            this.ctx.fillStyle = grad;
            this.ctx.beginPath();
            this.ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
            this.ctx.fill();
        } else if (p.type === 'splash') {
            this.ctx.fillStyle = p.color || `rgba(180, 210, 240, ${p.opacity})`;
            this.ctx.beginPath();
            this.ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
            this.ctx.fill();
        } else if (p.type === 'click-spark') {
            this.ctx.fillStyle = p.color || `rgba(255, 255, 255, ${p.opacity})`;
            this.ctx.globalAlpha = p.opacity; 
            this.ctx.shadowBlur = 10;
            this.ctx.shadowColor = p.color || 'white';
            this.ctx.beginPath();
            this.ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
            this.ctx.fill();
            this.ctx.shadowBlur = 0;
            this.ctx.globalAlpha = 1;
        } else if (p.type === 'star') {
            this.ctx.fillStyle = `rgba(255, 255, 255, ${p.opacity})`;
            this.ctx.beginPath();
            this.ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
            this.ctx.fill();
        }
    }
  }
}
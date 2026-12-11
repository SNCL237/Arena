import { type Renderer, type Scene, ScrollView, SpriteAnimator, drawPanel } from '../../engine';
import type { Shared } from '../ctx';
import { CFG, LOOKS } from '../config';
import { BRAND, type HelpHit, OptionTabs, THEME, UI_FONT, diamond, drawHelp, drawOptionsFrame, helpClicked, readUi } from '../ui';

interface Section {
  title: string;
  lines: string[];
  icon: (ctx: CanvasRenderingContext2D, x: number, y: number, t: number) => void;
}

const PANEL = { x: 460, y: 250, w: 1100, h: 700 };
const LINE = 40;

/**
 * Règles du jeu : uniquement ce qui existe dans la version actuelle. Tous les chiffres
 * viennent de config.ts et les touches des réglages actuels : rien n'est écrit en dur.
 */
export class RulesScene implements Scene {
  private scroll = new ScrollView({ x: PANEL.x + 30, y: PANEL.y + 24, w: PANEL.w - 90, h: PANEL.h - 48 });
  private tabs = new OptionTabs('rules');
  private help: HelpHit[] = [];
  private heroes: SpriteAnimator[];
  private time = 0;

  constructor(private s: Shared) {
    this.heroes = s.sheets.map((sh) => new SpriteAnimator(sh));
  }

  enter(): void {
    this.scroll.offset = 0;
    this.scroll.scrollBy(-1e9);
    this.heroes[0]!.play('run_right', true);
    this.heroes[1]!.play('shoot_left', true);
  }

  private sections(): Section[] {
    const { input } = this.s;
    const k = (c: string): string => input.keyLabel(c);
    const keys = (p: number): string => {
      const b = input.getBindings(p);
      return `${LOOKS[p]!.name} : bouger ${k(b.up)} ${k(b.left)} ${k(b.down)} ${k(b.right)} · tirer ${k(b.fire)} · super ${k(b.super)}`;
    };
    const pad = (): string => {
      const b = input.getPadBindings(0);
      const l = (c: string): string => input.padLabel(0, c);
      return `Manettes PS4 et Xbox : bouger avec le stick gauche ou la croix · tirer ${l(b.fire)} · super ${l(b.super)}`;
    };
    const hitsForSuper = Math.ceil(CFG.super.max / CFG.super.perHit);
    const shotsToKill = Math.ceil(CFG.player.hp / CFG.weapon.damage);
    return [
      {
        title: 'Le duel',
        lines: ['Deux joueurs s’affrontent sur le même clavier, chacun avec son Commando.', 'Le bleu commence en haut à gauche, l’orange en bas à droite.'],
        icon: (ctx, x, y) => {
          this.heroes[0]!.draw(ctx, x - 26, y + 6, 1.15);
          this.heroes[1]!.draw(ctx, x + 30, y + 6, 1.15);
        },
      },
      {
        title: 'Gagner la partie',
        lines: [
          `Le premier à remporter ${CFG.match.roundsToWin} manches gagne la partie.`,
          `Une manche dure ${CFG.match.roundTime} secondes. À la fin du temps, celui qui a le plus de vie gagne la manche.`,
        ],
        icon: (ctx, x, y, t) => {
          for (let i = 0; i < CFG.match.roundsToWin; i++) {
            diamond(ctx, x - 30 + i * 30, y, 12, i < 2 ? BRAND.yellow : null, BRAND.yellow, 2);
          }
          ctx.fillStyle = `rgba(255,255,255,${0.5 + 0.3 * Math.sin(t * 3)})`;
          ctx.font = `900 24px ${THEME.font}`;
          ctx.textAlign = 'center';
          ctx.fillText(String(CFG.match.roundTime), x, y + 52);
        },
      },
      {
        title: 'Vie et dégâts',
        lines: [
          `Chaque joueur a ${CFG.player.hp} points de vie. Une balle enlève ${CFG.weapon.damage} points : ${shotsToKill} tirs suffisent.`,
          'Le joueur touché est repoussé un peu en arrière.',
        ],
        icon: (ctx, x, y) => {
          ctx.fillStyle = 'rgba(255,255,255,0.12)';
          ctx.fillRect(x - 50, y - 10, 100, 20);
          ctx.fillStyle = LOOKS[0]!.color;
          ctx.fillRect(x - 50, y - 10, 75, 20);
          ctx.fillStyle = '#ff3b4a';
          ctx.font = `900 26px ${THEME.font}`;
          ctx.textAlign = 'center';
          ctx.fillText(`-${CFG.weapon.damage}`, x, y + 48);
        },
      },
      {
        title: 'Munitions',
        lines: [`Vous avez ${CFG.weapon.maxAmmo} munitions. Elles se rechargent toutes seules, une à une (environ ${CFG.weapon.reloadTime.toFixed(1)} s chacune).`],
        icon: (ctx, x, y, t) => {
          for (let i = 0; i < CFG.weapon.maxAmmo; i++) {
            const full = i < 2 || Math.sin(t * 2) > 0;
            ctx.fillStyle = full ? '#9fd2ff' : 'rgba(255,255,255,0.15)';
            ctx.beginPath();
            ctx.roundRect(x - 44 + i * 32, y - 22, 24, 44, 6);
            ctx.fill();
          }
        },
      },
      {
        title: 'Tirer',
        lines: [
          'Le tir part dans la direction où vous allez (8 directions), même en courant.',
          'Les balles rebondissent une fois sur les murs. Attention : une balle qui a rebondi peut vous toucher vous-même.',
          'Deux balles adverses qui se croisent s’annulent : tirer peut aussi servir à se défendre.',
        ],
        icon: (ctx, x, y, t) => {
          const u = (t * 0.8) % 1;
          ctx.strokeStyle = 'rgba(159,210,255,0.6)';
          ctx.setLineDash([6, 6]);
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.moveTo(x - 50, y + 30);
          ctx.lineTo(x + 10, y - 30);
          ctx.lineTo(x + 50, y + 10);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.fillStyle = '#5b6488';
          ctx.fillRect(x - 10, y - 44, 44, 12);
          const px = u < 0.6 ? x - 50 + (u / 0.6) * 60 : x + 10 + ((u - 0.6) / 0.4) * 40;
          const py = u < 0.6 ? y + 30 - (u / 0.6) * 60 : y - 30 + ((u - 0.6) / 0.4) * 40;
          ctx.fillStyle = '#ffffff';
          ctx.shadowColor = LOOKS[0]!.color;
          ctx.shadowBlur = 12;
          ctx.beginPath();
          ctx.arc(px, py, 7, 0, Math.PI * 2);
          ctx.fill();
          ctx.shadowBlur = 0;
        },
      },
      {
        title: 'Le super',
        lines: [
          `Après ${hitsForSuper} tirs réussis, votre super est prêt (encadré lumineux autour de vous).`,
          `Il lance une rafale de ${CFG.super.bullets} balles en éventail (${CFG.super.damage} points chacune). Être touché le remplit aussi un peu.`,
        ],
        icon: (ctx, x, y) => {
          ctx.lineCap = 'round';
          for (let i = 0; i < CFG.super.bullets; i++) {
            const a = -Math.PI / 2 + (i - (CFG.super.bullets - 1) / 2) * 0.32;
            ctx.strokeStyle = i % 2 ? THEME.accent2 : '#ffd29a';
            ctx.lineWidth = 6;
            ctx.beginPath();
            ctx.moveTo(x + Math.cos(a) * 14, y + 30 + Math.sin(a) * 14);
            ctx.lineTo(x + Math.cos(a) * 62, y + 30 + Math.sin(a) * 62);
            ctx.stroke();
          }
        },
      },
      {
        title: 'Les abris',
        lines: ['Les caisses et les fûts empilés arrêtent les joueurs et les balles : cachez-vous derrière.', 'Les flaques vertes et les chaînes ne sont que du décor.'],
        icon: (ctx, x, y) => {
          ctx.fillStyle = '#b08a55';
          ctx.strokeStyle = '#5a4126';
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.rect(x - 34, y - 34, 68, 68);
          ctx.fill();
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(x - 34, y - 34);
          ctx.lineTo(x + 34, y + 34);
          ctx.moveTo(x + 34, y - 34);
          ctx.lineTo(x - 34, y + 34);
          ctx.stroke();
        },
      },
      {
        title: 'Le portail rouge',
        lines: [
          `Au centre de l’arène, le portail brûle : il enlève ${CFG.portal.damage} points de vie en y entrant,`,
          `puis ${CFG.portal.damage} à chaque seconde passée dedans. Les balles le traversent.`,
        ],
        icon: (ctx, x, y, t) => {
          const p = 0.6 + 0.4 * Math.sin(t * 3);
          const g = ctx.createRadialGradient(x, y, 6, x, y, 52);
          g.addColorStop(0, `rgba(255,80,40,${0.5 * p})`);
          g.addColorStop(0.7, `rgba(255,40,60,${0.8 * p})`);
          g.addColorStop(1, 'rgba(255,40,60,0)');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(x, y, 52, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#ffb0a0';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(x, y, 36, 0, Math.PI * 2);
          ctx.stroke();
        },
      },
      {
        title: 'Les touches',
        lines: [keys(0), keys(1), pad(), 'Échap, P ou Options / Menu : pause. M : couper le son. Modifiables dans Options › Commandes.'],
        icon: (ctx, x, y) => {
          const key = (kx: number, ky: number, l: string): void => {
            ctx.fillStyle = '#262c40';
            ctx.beginPath();
            ctx.roundRect(kx - 18, ky - 18, 36, 36, 7);
            ctx.fill();
            ctx.fillStyle = '#fff';
            ctx.font = `800 18px ${THEME.font}`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(l, kx, ky + 1);
            ctx.textBaseline = 'alphabetic';
          };
          key(x, y - 22, '↑');
          key(x - 40, y + 20, '←');
          key(x, y + 20, '↓');
          key(x + 40, y + 20, '→');
        },
      },
    ];
  }

  update(dt: number): void {
    this.time += dt;
    for (const h of this.heroes) h.update(dt);
    const { audio, nav } = this.s;
    if (nav.busy) return;
    const ui = readUi(this.s.input);
    if (ui.back || helpClicked(this.help, ui.pointer) === 'back') {
      audio.play('back');
      nav.go('menu', { from: 'options' });
      return;
    }
    const tab = this.tabs.update(this.s.input);
    if (tab) {
      audio.play('menu');
      nav.swap(tab);
      return;
    }
    this.scroll.update(dt, ui);
  }

  render(r: Renderer): void {
    drawOptionsFrame(r, this.time, this.tabs, this.s.input);
    drawPanel(r, PANEL, THEME);
    const secs = this.sections();
    this.scroll.draw(
      r,
      (ctx) => {
        let y = 16;
        const textX = 150;
        const maxW = this.scroll.rect.w - textX - 30;
        const body = `600 26px ${UI_FONT}`;
        secs.forEach((s, i) => {
          // Retour à la ligne automatique : aucune phrase ne déborde du panneau.
          ctx.font = body;
          const lines = s.lines.flatMap((l) => wrap(ctx, l, maxW));
          const h = 56 + lines.length * LINE;
          if (i > 0) {
            ctx.fillStyle = 'rgba(255,255,255,0.07)';
            ctx.fillRect(textX, y - 20, this.scroll.rect.w - textX - 30, 2);
          }
          ctx.save();
          s.icon(ctx, 64, y + h / 2 - 8, this.time);
          ctx.restore();
          ctx.textAlign = 'left';
          ctx.fillStyle = BRAND.yellow;
          ctx.font = `900 30px ${UI_FONT}`;
          ctx.letterSpacing = '2px';
          ctx.fillText(s.title.toUpperCase(), textX, y + 30);
          ctx.letterSpacing = '0px';
          ctx.fillStyle = THEME.text;
          ctx.font = body;
          lines.forEach((l, j) => ctx.fillText(l, textX, y + 76 + j * LINE));
          y += h + 40;
        });
        this.scroll.contentHeight = y;
      },
      THEME,
    );
    this.help = drawHelp(
      r,
      1018,
      [
        { keys: ['↑', '↓'], text: 'Défiler' },
        { keys: ['Échap'], text: 'Retour', id: 'back' },
      ],
      { right: r.width - 96 },
      this.s.input.pointer,
    );
  }
}

/** Coupe un texte en lignes qui tiennent dans `maxW` (police déjà réglée sur le contexte). */
function wrap(ctx: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const words = text.split(' ');
  const out: string[] = [];
  let cur = '';
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (ctx.measureText(next).width > maxW && cur) {
      out.push(cur);
      cur = w;
    } else cur = next;
  }
  if (cur) out.push(cur);
  return out;
}

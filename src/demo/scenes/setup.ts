import { type ButtonState, type Rect, type Renderer, type Scene, SpriteAnimator, drawPanel, inRect } from '../../engine';
import type { Action, Shared } from '../ctx';
import { BOTS, BOT_LEVELS, type BotLevel, CFG, COMMANDOS, COMMANDO_ORDER, type CommandoColor, SLOT_SHAPES } from '../config';
import { type GameMode, type MatchSetup, PLAYER_COUNTS, type Slot, buildRoster, humansIn } from '../roster';
import {
  BRAND,
  type HelpHit,
  RowList,
  THEME,
  choiceWidth,
  diamond,
  drawArenaButton,
  drawArenaChoice,
  drawHelp,
  drawKey,
  drawOrnament,
  drawPrimaryButton,
  drawRowFocus,
  drawScreenFrame,
  drawShape,
  helpClicked,
  keyWidth,
  label,
  readUi,
  wrapText,
} from '../ui';

const PANEL: Rect = { x: 96, y: 250, w: 800, h: 640 };
const ROW_X = PANEL.x + 24;
const ROW_W = PANEL.w - 48;
const ROW_RIGHT = ROW_X + ROW_W - 24;
const SLOT = { x: 940, y: 250, w: 230, h: 560, gap: 21 };
const BACK_BTN: Rect = { x: 940, y: 866, w: 300, h: 84 };
const COMBAT_BTN: Rect = { x: 1283, y: 852, w: 640, h: 112 };
const SWATCH = { rad: 20, step: 62 };
const MOVE_KEYS: readonly Action[] = ['up', 'left', 'down', 'right'];
const SMALL_KEY = { h: 30, size: 16, minW: 30, pad: 16 };

type RowId = 'players' | 'color' | 'level';

/**
 * Préparation d'une partie (un seul écran par mode) : nombre de joueurs, couleur (SOLO),
 * niveau des bots, aperçu des 4 places, puis COMBAT. Les choix sont gardés pour la fois suivante.
 */
export class SetupScene implements Scene {
  private mode: GameMode = 'solo';
  private players = 2;
  private color: CommandoColor = 'bleu';
  private level: BotLevel = 'moyen';
  private list: RowList = new RowList([], []);
  private help: HelpHit[] = [];
  private time = 0;
  private loading = false;
  private message = '';
  /** Zones cliquables dessinées au dernier affichage (pastilles, couleurs). */
  private hits: { players: Rect[]; level: Rect[]; colors: Rect[] } = { players: [], level: [], colors: [] };
  /** Aperçu animé de chaque place (recréé quand la couleur change). */
  private previews: ({ color: CommandoColor; anim: SpriteAnimator } | null)[] = [null, null, null, null];

  constructor(private s: Shared) {}

  /** `mode` : SOLO ou MULTIJOUEUR ; les derniers choix de ce mode sont repris. */
  enter(data?: unknown): void {
    const d = data as { mode?: GameMode } | undefined;
    if (d?.mode) this.mode = d.mode;
    const setup = this.s.prefs.setup(this.mode);
    this.players = setup.players;
    this.color = setup.color;
    this.level = setup.level;
    this.loading = false;
    this.message = '';
    this.buildList();
    this.list.select('combat');
  }

  private get solo(): boolean {
    return this.mode === 'solo';
  }

  private get bots(): number {
    return this.players - humansIn(this.mode);
  }

  private setup(): MatchSetup {
    return { mode: this.mode, players: this.players, color: this.color, level: this.level };
  }

  private rows(): { id: RowId; rect: Rect }[] {
    const out: { id: RowId; rect: Rect }[] = [{ id: 'players', rect: { x: ROW_X, y: 352, w: ROW_W, h: 76 } }];
    if (this.solo) out.push({ id: 'color', rect: { x: ROW_X, y: 440, w: ROW_W, h: 76 } });
    out.push({ id: 'level', rect: { x: ROW_X, y: this.solo ? 528 : 440, w: ROW_W, h: 132 } });
    return out;
  }

  private buildList(): void {
    const rows = this.rows();
    const render = (id: RowId) => (r: Renderer, rect: Rect, st: ButtonState) => this.drawRow(r, id, rect, st);
    this.list = new RowList(
      [
        ...rows.map((row) => ({ id: row.id, label: row.id, render: render(row.id) })),
        { id: 'back', label: 'RETOUR', render: (r: Renderer, rect: Rect, st: ButtonState) => drawArenaButton(r, rect, 'RETOUR', st) },
        {
          id: 'combat',
          label: 'COMBAT',
          render: (r: Renderer, rect: Rect, st: ButtonState) => drawPrimaryButton(r, rect, this.loading ? 'CHARGEMENT…' : 'COMBAT', st, this.time),
        },
      ],
      [...rows.map((row) => row.rect), BACK_BTN, COMBAT_BTN],
    );
    this.syncDisabled();
  }

  /** Le niveau des bots est désactivé quand il n'y a aucun bot. */
  private syncDisabled(): void {
    const lv = this.list.items.find((it) => it.id === 'level');
    if (lv) lv.disabled = this.bots === 0;
    if (this.list.selected?.disabled) this.list.select('players');
  }

  // ───────── Réglages ─────────

  private setPlayers(n: number): void {
    const v = Math.max(CFG.match.minPlayers, Math.min(CFG.match.maxPlayers, n));
    if (v === this.players) return;
    this.players = v;
    this.syncDisabled();
    this.s.audio.play('menu');
  }

  private setColor(c: CommandoColor): void {
    if (c === this.color) return;
    this.color = c;
    this.s.audio.play('menu');
  }

  private setLevel(l: BotLevel): void {
    if (l === this.level || this.bots === 0) return;
    this.level = l;
    this.s.audio.play('menu');
  }

  /** ← → sur une ligne (sans boucler) ; `wrap` : Entrée fait défiler les valeurs en boucle. */
  private adjust(id: RowId, delta: number, wrap: boolean): void {
    const step = <T>(list: readonly T[], cur: T): T => {
      const i = list.indexOf(cur);
      const n = list.length;
      return list[wrap ? (i + delta + n) % n : Math.max(0, Math.min(n - 1, i + delta))]!;
    };
    if (id === 'players') this.setPlayers(step(PLAYER_COUNTS, this.players));
    else if (id === 'color') this.setColor(step(COMMANDO_ORDER, this.color));
    else this.setLevel(step(BOT_LEVELS, this.level));
  }

  private launch(): void {
    if (this.loading) return;
    const setup = this.setup();
    this.s.prefs.remember(setup);
    this.s.audio.play('confirm');
    this.loading = true;
    this.message = '';
    // Seules les planches des Commandos de la partie sont chargées.
    const colors = buildRoster(setup).map((sl) => sl.look.sprite);
    this.s.sprites.loadAll(colors).then(
      () => {
        this.loading = false;
        this.s.nav.go('play', { setup });
      },
      () => {
        this.loading = false;
        this.message = 'Chargement des personnages impossible : vérifiez votre connexion.';
        this.s.audio.play('error');
      },
    );
  }

  private goBack(): void {
    this.s.prefs.remember(this.setup());
    this.s.audio.play('back');
    this.s.nav.go('mode', { from: this.mode });
  }

  update(dt: number): void {
    this.time += dt;
    for (const p of this.previews) p?.anim.update(dt);
    const { nav, input, audio } = this.s;
    if (nav.busy || this.loading) return;
    const ui = readUi(input);
    if (ui.back || helpClicked(this.help, ui.pointer) === 'back') {
      this.goBack();
      return;
    }

    // Clavier : ↑ ↓ entre les lignes et COMBAT, ← → règle la ligne (ou passe de COMBAT à RETOUR).
    const id = this.list.selected?.id;
    const order = this.list.items.filter((it) => !it.disabled && it.id !== 'back').map((it) => it.id);
    const before = this.list.index;
    if (ui.up || ui.down) {
      if (id === 'back') this.list.select(ui.up ? order[order.length - 2]! : order[0]!);
      else {
        const i = order.indexOf(id ?? 'combat');
        this.list.select(order[(i + (ui.up ? -1 : 1) + order.length) % order.length]!);
      }
    }
    if (ui.left || ui.right) {
      if (id === 'combat' && ui.left) this.list.select('back');
      else if (id === 'back' && ui.right) this.list.select('combat');
      else if (id === 'players' || id === 'color' || id === 'level') this.adjust(id, ui.left ? -1 : 1, false);
    }
    const res = this.list.update(dt, { ...ui, up: false, down: false, left: false, right: false });
    if (this.list.index !== before || res.moved) audio.play('menu');

    // Souris : clic sur une place libre = l'ajouter ; clic sur une place occupée au-delà des humains = la retirer.
    const p = ui.pointer;
    if (p.clicked) {
      for (let i = 0; i < CFG.match.maxPlayers; i++) {
        if (inRect(this.slotRect(i), p.x, p.y) && i >= humansIn(this.mode)) this.setPlayers(i < this.players ? i : i + 1);
      }
    }

    const act = res.activated;
    if (act === 'combat') this.launch();
    else if (act === 'back') this.goBack();
    else if (act === 'players' || act === 'color' || act === 'level') {
      if (res.click) this.clickRow(act, res.click.x, res.click.y);
      else this.adjust(act, 1, true);
    }
  }

  private clickRow(id: RowId, x: number, y: number): void {
    const hit = (rects: Rect[]): number => rects.findIndex((rc) => inRect(rc, x, y));
    if (id === 'players') {
      const i = hit(this.hits.players);
      if (i >= 0) this.setPlayers(PLAYER_COUNTS[i]!);
    } else if (id === 'color') {
      const i = hit(this.hits.colors);
      if (i >= 0) this.setColor(COMMANDO_ORDER[i]!);
    } else {
      const i = hit(this.hits.level);
      if (i >= 0) this.setLevel(BOT_LEVELS[i]!);
    }
  }

  private slotRect(i: number): Rect {
    return { x: SLOT.x + i * (SLOT.w + SLOT.gap), y: SLOT.y, w: SLOT.w, h: SLOT.h };
  }

  // ───────── Affichage ─────────

  render(r: Renderer): void {
    drawScreenFrame(r, this.time, this.solo ? 'SOLO' : 'MULTIJOUEUR');
    label(r, 'PRÉPARATION DE LA PARTIE', r.width - 96, 140, { size: 26, weight: 900, color: BRAND.yellow, spacing: 6, align: 'right' });

    drawPanel(r, PANEL, THEME);
    drawOrnament(r, PANEL.x + PANEL.w / 2, PANEL.y + 56, 'PARTIE', 26, 150);
    this.list.draw(r, THEME, this.time);
    this.drawSummary(r);

    const roster = buildRoster(this.setup());
    for (let i = 0; i < CFG.match.maxPlayers; i++) this.drawSlot(r, i, roster[i] ?? null);

    const note = this.message || 'Vos choix sont gardés pour la prochaine partie';
    diamond(r.ctx, 80, 1040, 7, this.message ? THEME.danger : BRAND.yellow);
    label(r, note, 100, 1048, { size: 22, weight: 700, color: this.message ? THEME.danger : THEME.dim });
    this.help = drawHelp(
      r,
      1018,
      [
        { keys: ['↑', '↓'], text: 'Choisir' },
        { keys: ['←', '→'], text: 'Régler' },
        { keys: ['Entrée'], text: 'Valider' },
        { keys: ['Échap'], text: 'Retour', id: 'back' },
      ],
      { right: r.width - 96 },
      this.s.input.pointer,
    );
  }

  private drawRow(r: Renderer, id: RowId, rect: Rect, st: ButtonState): void {
    const sel = st.selected && !st.disabled;
    if (sel) drawRowFocus(r, rect);
    const pointer = this.s.input.pointer;
    const txt = (text: string, y: number): void =>
      label(r, text, rect.x + 60, y, { size: 30, weight: 800, color: st.disabled ? BRAND.disabled : sel ? BRAND.yellow : THEME.text });
    const cy = rect.y + rect.h / 2;
    if (id === 'players') {
      txt('Nombre de joueurs', cy + 11);
      const opts = PLAYER_COUNTS.map(String);
      this.hits.players = drawArenaChoice(r, ROW_RIGHT - choiceWidth(r, opts), cy, opts, PLAYER_COUNTS.indexOf(this.players), sel, false, pointer);
    } else if (id === 'color') {
      txt('Votre couleur', cy + 11);
      this.hits.colors = this.drawSwatches(r, cy, sel);
    } else {
      txt(this.bots === 0 ? 'Niveau des bots (aucun bot)' : 'Niveau des bots', rect.y + 44);
      const opts = BOT_LEVELS.map((l) => BOTS[l].label);
      this.hits.level = drawArenaChoice(r, rect.x + 60, rect.y + 96, opts, BOT_LEVELS.indexOf(this.level), sel, !!st.disabled, pointer);
    }
  }

  /** Les 5 couleurs en losanges ; la couleur choisie est cerclée de jaune. */
  private drawSwatches(r: Renderer, cy: number, focus: boolean): Rect[] {
    const { ctx } = r;
    const rects: Rect[] = [];
    const x0 = ROW_RIGHT - SWATCH.rad - (COMMANDO_ORDER.length - 1) * SWATCH.step;
    COMMANDO_ORDER.forEach((c, i) => {
      const x = x0 + i * SWATCH.step;
      const on = c === this.color;
      const look = COMMANDOS[c];
      rects.push({ x: x - SWATCH.step / 2, y: cy - 30, w: SWATCH.step, h: 60 });
      ctx.save();
      if (on) diamond(ctx, x, cy, SWATCH.rad + 9, null, focus ? BRAND.yellow : THEME.text, 3);
      diamond(ctx, x, cy + 3, SWATCH.rad, look.dark);
      diamond(ctx, x, cy, SWATCH.rad, look.color, 'rgba(0,0,0,0.4)', 2);
      ctx.restore();
    });
    return rects;
  }

  /** Sous les réglages : composition de la partie et phrase du niveau choisi. */
  private drawSummary(r: Renderer): void {
    const { ctx } = r;
    const y0 = this.solo ? 704 : 616;
    const n = this.bots;
    const who = this.solo ? 'Vous' : 'Joueur 1 et joueur 2';
    const comp = n === 0 ? `${who}, sans bot.` : `${who} contre ${n} bot${n > 1 ? 's' : ''}.`;
    label(r, `PARTIE : ${comp.toUpperCase()}`, ROW_X + 24, y0, { size: 22, weight: 900, color: BRAND.yellow, spacing: 2 });
    const text = n === 0 ? 'Ajoutez des bots avec le nombre de joueurs pour régler leur niveau.' : BOTS[this.level].description;
    ctx.font = `700 24px ${THEME.font}`;
    wrapText(ctx, text, ROW_W - 48).forEach((line, i) =>
      label(r, line, ROW_X + 24, y0 + 40 + i * 32, { size: 24, weight: 700, color: n === 0 ? THEME.dim : THEME.text }),
    );
    if (!this.solo) {
      label(r, 'Joueur 1 bleu, joueur 2 orange ; les bots prennent les couleurs restantes.', ROW_X + 24, PANEL.y + PANEL.h - 30, {
        size: 20,
        weight: 700,
        color: THEME.dim,
      });
    }
  }

  private drawSlot(r: Renderer, i: number, slot: Slot | null): void {
    const { ctx } = r;
    const rect = this.slotRect(i);
    const cx = rect.x + rect.w / 2;
    const hover = inRect(rect, this.s.input.pointer.x, this.s.input.pointer.y) && i >= humansIn(this.mode);

    if (!slot) {
      // Place inutilisée : visiblement désactivée.
      ctx.save();
      ctx.globalAlpha = 0.55;
      drawPanel(r, rect, THEME);
      ctx.restore();
      ctx.save();
      ctx.setLineDash([10, 8]);
      ctx.strokeStyle = hover ? THEME.dim : BRAND.disabled;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(rect.x + 10, rect.y + 10, rect.w - 20, rect.h - 20, 16);
      ctx.stroke();
      ctx.restore();
      drawShape(ctx, SLOT_SHAPES[i]!, cx, rect.y + 64, 10, 'rgba(0,0,0,0)', BRAND.disabled, 2.5);
      label(r, `PLACE ${i + 1}`, cx, rect.y + 120, { size: 24, weight: 900, align: 'center', color: BRAND.disabled, spacing: 2 });
      label(r, 'LIBRE', cx, rect.y + rect.h / 2 + 10, { size: 30, weight: 900, align: 'center', color: BRAND.disabled, spacing: 4 });
      label(r, hover ? 'Cliquer pour ajouter un bot' : '—', cx, rect.y + rect.h / 2 + 52, { size: 18, weight: 700, align: 'center', color: THEME.dim });
      return;
    }

    const look = slot.look;
    drawPanel(r, rect, THEME);
    ctx.fillStyle = look.color;
    ctx.fillRect(rect.x + 30, rect.y, rect.w - 60, 4);

    // Nom et repère de forme.
    const name = look.name.toUpperCase();
    ctx.font = `900 24px ${THEME.font}`;
    const nw = ctx.measureText(name).width;
    drawShape(ctx, look.head, cx - nw / 2 - 16, rect.y + 46, 8, look.color, 'rgba(0,0,0,0.6)');
    label(r, name, cx + 10, rect.y + 55, { size: 24, weight: 900, align: 'center', color: look.color });

    // Rôle.
    const role = slot.kind === 'human' ? 'HUMAIN' : 'BOT';
    ctx.font = `900 18px ${THEME.font}`;
    const rw = ctx.measureText(role).width + 28;
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(cx - rw / 2, rect.y + 72, rw, 32, 16);
    if (slot.kind === 'human') {
      ctx.fillStyle = look.color;
      ctx.fill();
    } else {
      ctx.fillStyle = 'rgba(255,255,255,0.1)';
      ctx.fill();
      ctx.strokeStyle = THEME.panelBorder;
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    ctx.restore();
    label(r, role, cx, rect.y + 94, { size: 18, weight: 900, align: 'center', color: slot.kind === 'human' ? '#ffffff' : THEME.text, spacing: 1 });

    // Commando animé, à sa couleur (planche chargée à la demande).
    const sy = rect.y + 212;
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath();
    ctx.ellipse(cx, sy + 74, 50, 12, 0, 0, Math.PI * 2);
    ctx.fill();
    const anim = this.preview(i, look.sprite, slot.kind);
    if (anim) {
      ctx.save();
      ctx.imageSmoothingQuality = 'high';
      anim.draw(ctx, cx, sy, 2.5);
      ctx.restore();
    } else label(r, '…', cx, sy + 10, { size: 40, weight: 900, align: 'center', color: THEME.dim });
    label(r, `COMMANDO ${COMMANDOS[look.sprite].label}`, cx, rect.y + 330, { size: 16, weight: 900, align: 'center', color: THEME.dim, spacing: 2 });

    // Touches (humain) ou niveau (bot).
    ctx.fillStyle = THEME.panelBorder;
    ctx.fillRect(rect.x + 24, rect.y + 348, rect.w - 48, 2);
    if (slot.kind === 'human') {
      label(r, 'bouger · tirer · super', cx, rect.y + 374, { size: 16, weight: 700, align: 'center', color: THEME.dim });
      let y = rect.y + 386;
      slot.keys.forEach((set, k) => {
        if (k > 0) {
          label(r, 'ou', cx, y + 13, { size: 16, weight: 800, align: 'center', color: THEME.dim });
          y += 20;
        }
        this.drawKeyRow(r, cx, y, set, MOVE_KEYS, look);
        this.drawKeyRow(r, cx, y + 34, set, ['fire', 'super'], look);
        y += 68;
      });
    } else {
      label(r, 'NIVEAU', cx, rect.y + 396, { size: 18, weight: 900, align: 'center', color: THEME.dim, spacing: 2 });
      label(r, BOTS[slot.level!].label, cx, rect.y + 438, { size: 32, weight: 900, align: 'center', color: BRAND.yellow });
      label(r, 'contrôlé par l’ordinateur', cx, rect.y + 476, { size: 17, weight: 700, align: 'center', color: THEME.dim });
    }
  }

  /** Une ligne de badges de touche, centrée, aux couleurs du joueur (comme l'écran Commandes). */
  private drawKeyRow(r: Renderer, cx: number, y: number, set: number, actions: readonly Action[], look: { color: string; dark: string }): void {
    const { input } = this.s;
    const keys = actions.map((a) => input.keyLabel(input.getBindings(set)[a]));
    const widths = keys.map((k) => keyWidth(r, k, SMALL_KEY));
    let x = cx - (widths.reduce((a, b) => a + b, 0) + 5 * (keys.length - 1)) / 2;
    keys.forEach((k, i) => {
      drawKey(r, x, y, k, { ...SMALL_KEY, fill: look.color, text: '#ffffff', shadow: look.dark });
      x += widths[i]! + 5;
    });
  }

  private preview(i: number, color: CommandoColor, kind: Slot['kind']): SpriteAnimator | null {
    const cur = this.previews[i];
    if (cur && cur.color === color) return cur.anim;
    const sheet = this.s.sprites.get(color);
    if (!sheet) return null;
    const anim = new SpriteAnimator(sheet);
    anim.play(kind === 'human' ? 'idle_down' : 'aim_down', true);
    // Décalage d'une place à l'autre : les aperçus ne bougent pas tous en même temps.
    anim.update(i * 0.13);
    this.previews[i] = { color, anim };
    return anim;
  }
}


import { describe, expect, it } from 'vitest';
import { Rng } from '../src/engine';
import { buildArena } from '../src/demo/arena';
import { BotController } from '../src/demo/bot';
import { BOTS, type BotLevel } from '../src/demo/config';
import { Match, playRound } from '../src/demo/match';

/**
 * Équilibrage sans affichage : des bots de niveaux différents s'affrontent en duel sur beaucoup
 * de manches, avec un hasard reproductible (même graine = mêmes résultats).
 * Les places sont échangées une manche sur deux : aucune trappe n'avantage un niveau.
 * Nombre de manches : variable d'environnement BALANCE_ROUNDS (200 par défaut).
 */
const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {};
const ROUNDS = Number(env['BALANCE_ROUNDS'] ?? 200);
const map = buildArena();

export interface Duel {
  wins: number;
  losses: number;
  draws: number;
  rate: number;
  seconds: number;
  aiMs: number;
}

export function duel(strong: BotLevel, weak: BotLevel, rounds: number, seed: number): Duel {
  const rng = new Rng(seed);
  let wins = 0;
  let losses = 0;
  let draws = 0;
  let seconds = 0;
  let ai = 0;
  for (let r = 0; r < rounds; r++) {
    const strongFirst = r % 2 === 0;
    const a = new BotController(strongFirst ? strong : weak, rng.fork(), 0);
    const b = new BotController(strongFirst ? weak : strong, rng.fork(), 1);
    const m = new Match(map, [a, b]);
    const o = playRound(m);
    seconds += m.time;
    ai += m.aiMs;
    const strongIdx = strongFirst ? 0 : 1;
    if (o === -1) draws++;
    else if (o === strongIdx) wins++;
    else losses++;
  }
  return { wins, losses, draws, rate: wins / rounds, seconds: seconds / rounds, aiMs: ai / rounds };
}

const show = (a: BotLevel, b: BotLevel, d: Duel): string =>
  `${BOTS[a].label} contre ${BOTS[b].label} : ${d.wins} victoires, ${d.losses} défaites, ${d.draws} nulles sur ${d.wins + d.losses + d.draws} manches` +
  ` → ${(d.rate * 100).toFixed(1)} % (manche moyenne ${d.seconds.toFixed(1)} s)`;

describe('équilibrage des bots (sans affichage)', () => {
  it(
    'EXTRÊME bat FACILE plus de 85 % du temps',
    () => {
      const d = duel('extreme', 'facile', ROUNDS, 1234);
      console.log(show('extreme', 'facile', d));
      expect(d.rate).toBeGreaterThan(0.85);
    },
    600_000,
  );
  it(
    'DIFFICILE bat MOYEN plus de 65 % du temps',
    () => {
      const d = duel('difficile', 'moyen', ROUNDS, 5678);
      console.log(show('difficile', 'moyen', d));
      expect(d.rate).toBeGreaterThan(0.65);
    },
    600_000,
  );
  it(
    'chaque niveau bat le précédent',
    () => {
      const pairs: [BotLevel, BotLevel][] = [
        ['moyen', 'facile'],
        ['extreme', 'difficile'],
      ];
      for (const [a, b] of pairs) {
        const d = duel(a, b, Math.max(40, Math.round(ROUNDS / 2)), 91);
        console.log(show(a, b, d));
        expect(d.wins).toBeGreaterThan(d.losses);
      }
    },
    600_000,
  );
});

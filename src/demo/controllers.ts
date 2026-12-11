import type { Input } from '../engine';
import type { Action } from './ctx';
import type { Controller, Intent } from './match';

/**
 * Joueur humain au clavier. `sets` : les dispositions de touches qu'il peut utiliser.
 * En SOLO, celles du joueur 1 ET du joueur 2 : on joue indifféremment avec les unes ou les autres.
 */
export class HumanController implements Controller {
  readonly kind = 'human';
  private intent: Intent = { dx: 0, dy: 0, fire: false, superAttack: false };

  constructor(
    private input: Input<Action>,
    readonly sets: readonly number[],
  ) {}

  think(): Intent {
    const { input } = this;
    let dx = 0;
    let dy = 0;
    let fire = false;
    let sup = false;
    for (const s of this.sets) {
      dx += input.axis(s, 'left', 'right');
      dy += input.axis(s, 'up', 'down');
      fire ||= input.pressed(s, 'fire');
      sup ||= input.pressed(s, 'super');
    }
    const it = this.intent;
    it.dx = Math.sign(dx);
    it.dy = Math.sign(dy);
    it.fire = fire;
    it.superAttack = sup;
    return it;
  }
}

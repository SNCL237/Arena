import { describe, expect, it } from 'vitest';
import { GamepadReader, Input, activeCodes, padFamily, padLabel } from '../src/engine';

/** Fausse manette « standard » : 17 boutons, 4 axes. */
function fakePad(index: number, id: string) {
  return {
    index,
    id,
    connected: true,
    mapping: 'standard',
    buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })),
    axes: [0, 0, 0, 0],
    timestamp: 0,
  };
}

function setup(ids = ['Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 09cc)', 'Xbox 360 Controller (XInput STANDARD GAMEPAD)']) {
  const pads = ids.map((id, i) => fakePad(i, id));
  const reader = new GamepadReader(() => pads as unknown as Gamepad[]);
  const target = { addEventListener: () => undefined } as unknown as Window;
  const input = new Input<'up' | 'down' | 'fire' | 'super'>(
    ['up', 'down', 'fire', 'super'],
    [
      { up: 'KeyW', down: 'KeyS', fire: 'KeyF', super: 'KeyG' },
      { up: 'ArrowUp', down: 'ArrowDown', fire: 'Enter', super: 'ShiftRight' },
    ],
    target,
    {
      defaults: [
        { up: 'A1-', down: 'A1+', fire: 'B7', super: 'B5' },
        { up: 'A1-', down: 'A1+', fire: 'B7', super: 'B5' },
      ],
      alternates: { up: ['B12'], down: ['B13'] },
      reader,
    },
  );
  const tick = (): void => {
    input.endTick();
    input.poll();
  };
  return { pads, input, tick };
}

describe('manettes : reconnaissance et noms', () => {
  it('reconnaît une manette PS4 et une manette Xbox', () => {
    expect(padFamily('Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 09cc)')).toBe('playstation');
    expect(padFamily('DUALSHOCK 4 Wireless Controller')).toBe('playstation');
    expect(padFamily('Xbox 360 Controller (XInput STANDARD GAMEPAD)')).toBe('xbox');
    expect(padFamily('045e-02ea-Controller')).toBe('xbox');
    expect(padFamily('Manette inconnue')).toBe('generic');
  });

  it('nomme les boutons selon la manette', () => {
    expect(padLabel('B0', 'playstation')).toBe('×');
    expect(padLabel('B0', 'xbox')).toBe('A');
    expect(padLabel('B7', 'playstation')).toBe('R2');
    expect(padLabel('B7', 'xbox')).toBe('RT');
    expect(padLabel('A1-', 'xbox')).toBe('Stick G ↑');
  });

  it('lit les gâchettes analogiques et les sticks avec un seuil', () => {
    const btn = (value: number) => ({ pressed: false, value });
    const codes = activeCodes([btn(0), btn(0), btn(0), btn(0), btn(0), btn(0), btn(0.2), btn(0.6)], [0.1, -0.8, 0.9, 0]);
    expect([...codes].sort()).toEqual(['A1-', 'A2+', 'B7']);
  });
});

describe('manettes : actions des joueurs', () => {
  it('chaque joueur lit sa propre manette, avec appui et maintien', () => {
    const { pads, input, tick } = setup();
    pads[1]!.buttons[7]!.value = 1;
    tick();
    expect(input.pressed(1, 'fire')).toBe(true);
    expect(input.isDown(0, 'fire')).toBe(false);
    tick();
    expect(input.pressed(1, 'fire')).toBe(false);
    expect(input.isDown(1, 'fire')).toBe(true);
  });

  it('le stick et la croix déplacent tous les deux', () => {
    const { pads, input, tick } = setup();
    pads[0]!.axes[1] = -1;
    tick();
    expect(input.isDown(0, 'up')).toBe(true);
    pads[0]!.axes[1] = 0;
    pads[0]!.buttons[13]!.pressed = true;
    tick();
    expect(input.isDown(0, 'down')).toBe(true);
  });

  it('sans manette choisie, le joueur ne lit aucune manette', () => {
    const { pads, input, tick } = setup();
    input.cyclePadSlot(0); // 0 → 1
    input.cyclePadSlot(0); // 1 → aucune
    expect(input.padSlot(0)).toBe(-1);
    pads[0]!.buttons[7]!.value = 1;
    tick();
    expect(input.isDown(0, 'fire')).toBe(false);
  });
});

describe('manettes : réglages', () => {
  it('réaffecte un bouton, refuse les boutons des menus et les doublons', () => {
    const { pads, input, tick } = setup();
    expect(input.rebindPad(0, 'fire', 'B9').ok).toBe(false);
    expect(input.rebindPad(0, 'fire', 'B5').ok).toBe(false);
    expect(input.rebindPad(0, 'fire', 'B0').ok).toBe(true);
    pads[0]!.buttons[0]!.pressed = true;
    tick();
    expect(input.pressed(0, 'fire')).toBe(true);
    input.resetPadBindings();
    expect(input.getPadBindings(0).fire).toBe('B7');
  });

  it('capture le prochain bouton enfoncé sur la manette du joueur', () => {
    const { pads, input, tick } = setup();
    let got: string | null = 'rien';
    input.captureNextPad(1, (c) => (got = c));
    pads[0]!.buttons[3]!.pressed = true; // autre manette : ignoré
    tick();
    expect(got).toBe('rien');
    pads[1]!.buttons[2]!.pressed = true;
    tick();
    expect(got).toBe('B2');
    expect(input.capturing).toBe(false);
  });

  it('navigue dans les menus avec répétition quand la direction reste enfoncée', () => {
    const { pads, input, tick } = setup();
    pads[0]!.buttons[13]!.pressed = true;
    tick();
    expect(input.padMenu().down).toBe(true);
    let repeats = 0;
    for (let i = 0; i < 40; i++) {
      tick();
      if (input.padMenu().down) repeats++;
    }
    expect(repeats).toBeGreaterThan(0);
    expect(repeats).toBeLessThan(10);
    pads[0]!.buttons[13]!.pressed = false;
    pads[1]!.buttons[0]!.pressed = true;
    tick();
    expect(input.padMenu().confirm).toBe(true);
    expect(input.padMenu().down).toBe(false);
  });
});

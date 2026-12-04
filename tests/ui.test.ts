import { describe, expect, it } from 'vitest';
import { ButtonList, type UiInput, firstEnabled, nextIndex, stepValue, valueAt } from '../src/engine/ui';
import { DEFAULT_SETTINGS, SettingsStore, parseSettings } from '../src/demo/settings';

const idle = (over: Partial<UiInput> = {}): UiInput => ({
  up: false,
  down: false,
  left: false,
  right: false,
  confirm: false,
  back: false,
  pointer: { x: -1, y: -1, moved: false, clicked: false, wheel: 0 },
  ...over,
});

describe('navigation dans une liste', () => {
  it('boucle en bas et en haut', () => {
    const d = [false, false, false];
    expect(nextIndex(d, 2, 1)).toBe(0);
    expect(nextIndex(d, 0, -1)).toBe(2);
  });
  it('saute les éléments désactivés', () => {
    const d = [false, true, true, false];
    expect(nextIndex(d, 0, 1)).toBe(3);
    expect(nextIndex(d, 3, -1)).toBe(0);
    expect(firstEnabled([true, false])).toBe(1);
  });
  it("reste en place s'il n'y a qu'un élément actif, et gère une liste vide", () => {
    expect(nextIndex([true, false, true], 1, 1)).toBe(1);
    expect(nextIndex([], 0, 1)).toBe(-1);
  });
  it('ButtonList : clavier, validation, souris', () => {
    const list = new ButtonList(
      [
        { id: 'a', label: 'A' },
        { id: 'b', label: 'B', disabled: true },
        { id: 'c', label: 'C' },
      ],
      { cx: 500, y: 100, w: 200, h: 50, gap: 10 },
    );
    expect(list.selected?.id).toBe('a');
    let res = list.update(0.016, idle({ down: true }));
    expect(list.selected?.id).toBe('c');
    expect(res.moved).toBe(true);
    res = list.update(0.016, idle({ confirm: true }));
    expect(res.activated).toBe('c');
    // Clic sur le premier bouton (x 400–600, y 100–150)
    res = list.update(0.016, idle({ pointer: { x: 450, y: 120, moved: true, clicked: true, wheel: 0 } }));
    expect(list.selected?.id).toBe('a');
    expect(res.activated).toBe('a');
    // Un clic sur un bouton désactivé ne fait rien
    res = list.update(0.016, idle({ pointer: { x: 450, y: 180, moved: true, clicked: true, wheel: 0 } }));
    expect(res.activated).toBeNull();
  });
  it('ButtonList en ligne : gauche / droite', () => {
    const list = new ButtonList(
      [
        { id: 'yes', label: 'Oui' },
        { id: 'no', label: 'Non' },
      ],
      { cx: 500, y: 100, w: 200, h: 50, gap: 10, direction: 'row' },
    );
    list.update(0.016, idle({ right: true }));
    expect(list.selected?.id).toBe('no');
    list.update(0.016, idle({ down: true }));
    expect(list.selected?.id).toBe('no');
  });
});

describe('curseur de volume', () => {
  it('avance par pas de 0,1 sans erreur d’arrondi', () => {
    expect(stepValue(0.7, 1, 0, 1, 0.1)).toBe(0.8);
    expect(stepValue(0.2, 1, 0, 1, 0.1)).toBe(0.3);
    expect(stepValue(0.1, -1, 0, 1, 0.1)).toBe(0);
  });
  it('reste dans les bornes', () => {
    expect(stepValue(1, 1, 0, 1, 0.1)).toBe(1);
    expect(stepValue(0, -1, 0, 1, 0.1)).toBe(0);
  });
  it('valeur au clic sur la piste', () => {
    const track = { x: 100, y: 0, w: 200, h: 10 };
    expect(valueAt(100, track, 0, 1, 0.1)).toBe(0);
    expect(valueAt(300, track, 0, 1, 0.1)).toBe(1);
    expect(valueAt(205, track, 0, 1, 0.1)).toBe(0.5);
    expect(valueAt(9999, track, 0, 1, 0.1)).toBe(1);
  });
});

describe('réglages sauvegardés', () => {
  it('valeurs par défaut sans sauvegarde', () => {
    expect(parseSettings(null)).toEqual(DEFAULT_SETTINGS);
  });
  it('relit une sauvegarde valide', () => {
    expect(parseSettings('{"volume":0.3,"muted":true,"fullscreen":true}')).toEqual({ volume: 0.3, muted: true, fullscreen: true });
  });
  it('ignore les données corrompues ou invalides', () => {
    expect(parseSettings('{pas du json')).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings('42')).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings('null')).toEqual(DEFAULT_SETTINGS);
    const p = parseSettings('{"volume":"fort","muted":"oui","fullscreen":1}');
    expect(p).toEqual(DEFAULT_SETTINGS);
  });
  it('borne et arrondit le volume', () => {
    expect(parseSettings('{"volume":5}').volume).toBe(1);
    expect(parseSettings('{"volume":-2}').volume).toBe(0);
    expect(parseSettings('{"volume":0.33}').volume).toBe(0.3);
  });
  it('enregistre et recharge, même si le stockage échoue', () => {
    const mem = new Map<string, string>();
    const storage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) };
    const a = new SettingsStore(storage);
    a.set('volume', 0.4);
    a.set('muted', true);
    expect(new SettingsStore(storage).data).toEqual({ volume: 0.4, muted: true, fullscreen: false });
    const broken = {
      getItem: () => {
        throw new Error('refusé');
      },
      setItem: () => {
        throw new Error('plein');
      },
    };
    const b = new SettingsStore(broken);
    expect(b.data).toEqual(DEFAULT_SETTINGS);
    expect(() => b.set('volume', 0.5)).not.toThrow();
  });
});

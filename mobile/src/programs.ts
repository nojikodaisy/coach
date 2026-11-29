import type { Kind } from '../modules/coach-session';

/* Un programme = un nom, le lundi de la semaine 1, un objectif facultatif,
   et une liste de semaines. Chaque semaine propose 1 ou 2 séances.
   Pour en ajouter un autre : un nouvel objet dans PROGRAMS.
   (Même plan que la version web, index.html à la racine du dépôt.) */

export type Block = [Kind, number];                 // [type, secondes]
export type Session = { name: string; info?: string; blocks: Block[] };
export type Program = {
  id: string;
  name: string;
  start: Date;
  goal?: { date: Date; label: string };
  weeks: Session[][];
};

// Aides pour écrire les séances
const R = (run: number, walk: number, n: number): Block[] => {   // fractionné : run min / walk min × n
  const b: Block[] = [];
  for (let i = 0; i < n; i++) { b.push(['run', run * 60]); if (i < n - 1) b.push(['walk', walk * 60]); }
  return b;
};
const C = (min: number): Block[] => [['run', min * 60]];         // course continue
const S = (name: string, blocks: Block[], info?: string): Session =>
  ({ name, info, blocks: [['warm', 300], ...blocks, ['cool', 300]] });
const short = (min: number) => S('Séance de ' + min + ' min', C(min));
const long = (km: number, min: number) =>
  S('Sortie longue ' + km + ' km', C(min), 'Environ ' + min + ' min à allure douce, cours jusqu\'à ' + km + ' km');

export const PROGRAMS: Program[] = [{
  id: '10k',
  name: 'Premier 10 km',
  start: new Date(2026, 10, 30),             // lundi 30 nov 2026
  goal: { date: new Date(2027, 4, 23), label: '23 mai' },
  weeks: [
    [S('2 min / 1 min × 8', R(2, 1, 8))],
    [S('3 min / 1 min × 6', R(3, 1, 6))],
    [S('4 min / 1 min × 5', R(4, 1, 5))],
    [S('5 min / 1 min × 4', R(5, 1, 4))],
    [S('5 min / 1 min × 5', R(5, 1, 5))],
    [S('8 min / 1 min × 3', R(8, 1, 3))],
    [S('10 min / 1 min × 3', R(10, 1, 3))],
    [S('12 min / 1 min × 2 + 5 min', [...R(12, 1, 2), ['walk', 60], ['run', 300]])],
    [S('20 min sans t\'arrêter', C(20))],
    [short(22)],
    [short(25)],
    [short(25), short(28)],
    [short(30)],
    [short(30), short(33)],
    [S('Semaine légère, 25 min', C(25))],
    [S('35 min en continu', C(35))],
    [short(30), short(40)],
    [short(30), long(7, 53)],
    [short(30), long(7.5, 56)],
    [short(30), long(8, 60)],
    [S('Semaine légère, 30 min', C(30))],
    [short(30), long(9, 68)],
    [short(30), long(10, 75)],
    [short(30), long(7, 53)],
    [S('Séance légère, 20 min', C(20)), S('Jour J : 10 km', C(75), 'Environ 75 min, profite !')],
  ],
}];

export const LABEL: Record<Kind, string> = { run: 'Cours', walk: 'Marche', warm: 'Échauffement', cool: 'Retour au calme' };

export const mmss = (s: number) => {
  s = Math.max(0, Math.ceil(s));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = String(s % 60).padStart(2, '0');
  return h ? h + ':' + String(m).padStart(2, '0') + ':' + x : m + ':' + x;
};

export const total = (s: Session) => s.blocks.reduce((a, b) => a + b[1], 0);

/** → [index du bloc, secondes faites dans ce bloc] */
export function locate(s: Session, e: number): [number, number] {
  let c = 0;
  for (let i = 0; i < s.blocks.length; i++) {
    if (e < c + s.blocks[i][1]) return [i, e - c];
    c += s.blocks[i][1];
  }
  return [s.blocks.length, 0];
}

export const startOf = (s: Session, i: number) => s.blocks.slice(0, i).reduce((a, b) => a + b[1], 0);

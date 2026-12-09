/* Attract-Modus auf dem Startscreen: Demo-Karten wischen sich selbst (Messe-Blickfang) */
import { gsap } from 'gsap';
import type { CardData } from '../data/types.ts';
import { motion } from '../fx/motion.ts';

export class Attract {
  private readonly root: HTMLElement;
  private tl: gsap.core.Timeline | null = null;
  private readonly samples: CardData[];

  constructor(root: HTMLElement, cards: CardData[]) {
    this.root = root;
    const easy = cards.filter((c) => c.type === 'standard' && c.difficulty === 1 && c.text.length < 95);
    // abwechselnd Hilfe / Haftung
    const yes = easy.filter((c) => c.answer === 'hilfe');
    const no = easy.filter((c) => c.answer === 'haftung');
    this.samples = [];
    for (let i = 0; i < 4; i++) {
      const a = (i % 2 ? yes : no)[i % Math.max(1, (i % 2 ? yes : no).length)];
      if (a) this.samples.push(a);
    }
  }

  start(): void {
    this.stop();
    this.root.replaceChildren();
    if (!this.samples.length) return;
    const els = this.samples.map((c) => {
      const d = document.createElement('div');
      d.className = 'demo';
      if (c.image) {
        const im = document.createElement('img');
        im.className = 'demo-img';
        im.src = c.image;
        im.alt = '';
        d.append(im);
      }
      const tx = document.createElement('span');
      tx.textContent = c.text;
      const st = document.createElement('div');
      st.className = `stamp ${c.answer === 'hilfe' ? 'stamp-yes' : 'stamp-no'}`;
      st.textContent = c.answer === 'hilfe' ? 'HILFE' : 'HAFTUNG';
      d.append(tx, st);
      this.root.append(d);
      gsap.set(d, { opacity: 0, scale: 0.9, y: 10 });
      return { d, st, right: c.answer === 'hilfe' };
    });
    if (motion.reduced) {
      gsap.set(els[0].d, { opacity: 1, scale: 1, y: 0 });
      return;
    }
    const tl = gsap.timeline({ repeat: -1, repeatDelay: 0.3 });
    els.forEach(({ d, st, right }) => {
      const s = right ? 1 : -1;
      tl.set(d, { x: 0, rotation: 0, zIndex: 2 })
        .to(d, { opacity: 1, scale: 1, y: 0, duration: 0.35, ease: 'back.out(2)' })
        .to(d, { x: s * 40, rotation: s * 5, duration: 0.5, ease: 'sine.inOut' }, '+=0.9')
        .to(st, { opacity: 1, duration: 0.3 }, '<0.15')
        .to(d, { x: s * 46, rotation: s * 6, duration: 0.25, ease: 'sine.inOut' })
        .to(d, { x: s * 360, rotation: s * 28, opacity: 0, duration: 0.4, ease: 'power2.in' })
        .set(st, { opacity: 0 })
        .set(d, { x: 0, rotation: 0, y: 10, scale: 0.9 });
    });
    this.tl = tl;
  }

  stop(): void {
    this.tl?.kill();
    this.tl = null;
  }
}

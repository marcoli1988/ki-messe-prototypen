"""
Schneidet die Spiel-Grafiken aus den Rohbildern (art/src, erzeugt mit Gemini Nano Banana 3, Prompts liegen daneben).

  python art/build-art.py

  team-a-roh / team-b-roh  → public/img/team-<kürzel>.webp   (Avatar-Büsten, quadratisch, 192 px)
  hero-roh                 → public/img/hero.webp            (Startbild)
  news-roh                 → public/img/news-<ende>.webp     (Zeitungsbilder für den Endscreen)
"""
from pathlib import Path
from PIL import Image
import numpy as np

ROOT = Path(__file__).resolve().parent
SRC = ROOT / 'src'
OUT = ROOT.parent / 'public' / 'img'
TEAM = {
    'team-a': ['petra', 'felix', 'ben', 'lena', 'tom', 'sandra', 'jonas'],
    'team-b': ['tim', 'nina', 'carla', 'murat', 'berg', 'kai', 'aylin'],
}
NEWS = ['erfolg', 'bussgeld', 'stillstand']


def frames(im, min_w=30):
    """Spaltenbereiche mit Inhalt (getrennt durch durchsichtige Lücken)"""
    a = np.asarray(im)[:, :, 3]
    cols = (a > 40).sum(axis=0) > 0
    runs, start = [], None
    for x, v in enumerate(cols):
        if v and start is None:
            start = x
        if not v and start is not None:
            if x - start > min_w:
                runs.append((start, x))
            start = None
    if start is not None:
        runs.append((start, len(cols)))
    return runs


def build_team():
    for sheet, names in TEAM.items():
        im = Image.open(SRC / f'{sheet}-roh.webp').convert('RGBA')
        runs = frames(im)
        assert len(runs) == len(names), f'{sheet}: {len(runs)} Figuren statt {len(names)}'
        a = np.asarray(im)[:, :, 3]
        for (x0, x1), name in zip(runs, names):
            sub = a[:, x0:x1] > 40
            ys = np.where(sub.any(axis=1))[0]
            top = int(ys[0])
            h = im.height - top
            # Mitte am Kopf ausrichten (oberes Drittel der Figur), nicht an den Schultern
            head = sub[top:top + h // 3]
            xs = np.where(head.any(axis=0))[0]
            cx = x0 + (xs[0] + xs[-1]) / 2
            side = int(h * 1.06)
            left = int(round(cx - side / 2))
            y = top - int(h * 0.06)
            cell = Image.new('RGBA', (side, side), (0, 0, 0, 0))
            cell.alpha_composite(im.crop((max(0, left), max(0, y), min(im.width, left + side), min(im.height, y + side))),
                                 (max(0, -left), max(0, -y)))
            cell.resize((192, 192), Image.LANCZOS).save(OUT / f'team-{name}.webp', quality=86, method=6)


def build_hero():
    im = Image.open(SRC / 'hero-roh.webp').convert('RGB')
    im.resize((960, 640), Image.LANCZOS).save(OUT / 'hero.webp', quality=82, method=6)


def build_news():
    im = Image.open(SRC / 'news-roh.webp').convert('RGBA')
    runs = frames(im)
    assert len(runs) == len(NEWS), f'news: {len(runs)} Bilder statt {len(NEWS)}'
    for (x0, x1), name in zip(runs, NEWS):
        part = im.crop((x0, 0, x1, im.height))
        part = part.crop(part.getbbox())
        part.thumbnail((520, 400), Image.LANCZOS)
        part.save(OUT / f'news-{name}.webp', quality=84, method=6)


if __name__ == '__main__':
    OUT.mkdir(parents=True, exist_ok=True)
    build_team()
    build_hero()
    build_news()
    for f in sorted(OUT.glob('*.webp')):
        print(f'{f.name:28s} {f.stat().st_size / 1024:6.1f} KB')

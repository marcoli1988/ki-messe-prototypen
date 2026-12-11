"""
Guide-Figur „Expertin“ für das Spiel aufbereiten.

Quellen (art/guide-src/, erzeugt mit Gemini Nano Banana 3, Prompts liegen daneben):
  expertin-posen-roh.webp  5 Posen in einer Reihe: neutral, happy, shock, explain, cool
  expertin-jubel-roh.webp  6 Frames der Jubel-Animation
  guide-sheet-b-expertin.webp Character Sheet (Referenz für weitere Posen)

Ergebnis (public/img/): guide-<pose>.webp (quadratisch, Brustbild) und guide-jubel.webp (6 Zellen nebeneinander).
Beide Rohbilder zeigen die Figur ab der Hüfte in gleicher Größe; hier wird einheitlich auf ein Brustbild
beschnitten, damit die Figur beim Posenwechsel nicht springt.

Aufruf:  python art/build-guide.py      (braucht Pillow und numpy)
"""
import os

import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, 'guide-src')
OUT = os.path.join(HERE, '..', 'public', 'img')
POSES = ['neutral', 'happy', 'shock', 'explain', 'cool']
CELL = 360          # Kantenlänge der Ausgabe in Pixeln (reicht für 120 CSS-Pixel bei 3-facher Pixeldichte)
CROP = 0.62         # Anteil der Rohbildhöhe von oben: endet knapp unter dem Blazerknopf
ALPHA_MIN = 40


def frames(path, expected):
    """Frames über die transparenten Lücken finden; je Frame Ausschnitt und waagerechte Mitte der Hüfte."""
    img = Image.open(path).convert('RGBA')
    alpha = np.array(img)[:, :, 3]
    filled = (alpha > ALPHA_MIN).sum(axis=0) > 0
    runs, start, gap = [], None, 0
    for x, f in enumerate(filled):
        if f:
            start = x if start is None else start
            gap = 0
        elif start is not None:
            gap += 1
            if gap >= 12:
                runs.append((start, x - gap + 1))
                start, gap = None, 0
    if start is not None:
        runs.append((start, len(filled)))
    runs = [r for r in runs if r[1] - r[0] > 8]
    assert len(runs) == expected, f'{os.path.basename(path)}: {len(runs)} Frames statt {expected}'
    h = img.height
    out = []
    for x0, x1 in runs:
        base = alpha[int(h * 0.94):, x0:x1]                      # Hose an der Unterkante
        xs = np.where((base > ALPHA_MIN).sum(axis=0) > 0)[0]
        out.append((img, x0 + (xs[0] + xs[-1]) / 2, xs[-1] - xs[0]))
    return out


def cell(img, cx, scale=1.0):
    """Quadratisches Brustbild um die Körpermitte, auf CELL skaliert."""
    side = img.height * CROP / scale
    box = (round(cx - side / 2), 0, round(cx + side / 2), round(side))
    return img.crop(box).resize((CELL, CELL), Image.LANCZOS)


def main():
    poses = frames(os.path.join(SRC, 'expertin-posen-roh.webp'), len(POSES))
    jubel = frames(os.path.join(SRC, 'expertin-jubel-roh.webp'), 6)
    # Größenabgleich der beiden Rohbilder über die Hosenbreite der neutralen Pose
    scale = jubel[0][2] / poses[0][2]
    print(f'Größenverhältnis Jubel/Posen: {scale:.3f}')

    for name, (img, cx, _) in zip(POSES, poses):
        f = os.path.join(OUT, f'guide-{name}.webp')
        cell(img, cx).save(f, quality=88, method=6)
        print(f'guide-{name}.webp  {os.path.getsize(f) // 1024} KB')

    sheet = Image.new('RGBA', (CELL * len(jubel), CELL), (0, 0, 0, 0))
    for i, (img, cx, _) in enumerate(jubel):
        sheet.paste(cell(img, cx, scale), (i * CELL, 0))
    f = os.path.join(OUT, 'guide-jubel.webp')
    sheet.save(f, quality=88, method=6)
    print(f'guide-jubel.webp  {os.path.getsize(f) // 1024} KB')


if __name__ == '__main__':
    main()

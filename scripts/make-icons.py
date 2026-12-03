# Genera le icone della PWA "Calcolatrice": disegno originale e generico (quadrato verde, simboli bianchi).
# Uso: python3 prototype/scripts/make-icons.py
import os
from PIL import Image, ImageDraw

OUT = os.path.join(os.path.dirname(__file__), '..', 'public', 'pwa')
GREEN = (60, 157, 67, 255)
WHITE = (255, 255, 255, 255)

def draw(size, maskable=False, radius=0.22):
    s = 4  # supersampling per bordi morbidi
    W = size * s
    im = Image.new('RGBA', (W, W), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    if maskable:
        d.rectangle([0, 0, W, W], fill=GREEN)
        inset = W * 0.20
    else:
        d.rounded_rectangle([0, 0, W - 1, W - 1], radius=int(W * radius), fill=GREEN)
        inset = W * 0.20
    cell = (W - 2 * inset) / 2
    t = W * 0.055  # spessore tratto
    L = cell * 0.42  # lunghezza simbolo
    def center(ix, iy):
        return inset + cell * (ix + 0.5), inset + cell * (iy + 0.5)
    # +
    cx, cy = center(0, 0)
    d.rounded_rectangle([cx - L, cy - t / 2, cx + L, cy + t / 2], radius=t / 2, fill=WHITE)
    d.rounded_rectangle([cx - t / 2, cy - L, cx + t / 2, cy + L], radius=t / 2, fill=WHITE)
    # −
    cx, cy = center(1, 0)
    d.rounded_rectangle([cx - L, cy - t / 2, cx + L, cy + t / 2], radius=t / 2, fill=WHITE)
    # ×
    cx, cy = center(0, 1)
    k = Image.new('RGBA', (W, W), (0, 0, 0, 0))
    kd = ImageDraw.Draw(k)
    kd.rounded_rectangle([cx - L, cy - t / 2, cx + L, cy + t / 2], radius=t / 2, fill=WHITE)
    kd.rounded_rectangle([cx - t / 2, cy - L, cx + t / 2, cy + L], radius=t / 2, fill=WHITE)
    k = k.rotate(45, center=(cx, cy), resample=Image.BICUBIC)
    im.alpha_composite(k)
    # =
    cx, cy = center(1, 1)
    g = t * 1.1
    d.rounded_rectangle([cx - L, cy - g - t / 2, cx + L, cy - g + t / 2], radius=t / 2, fill=WHITE)
    d.rounded_rectangle([cx - L, cy + g - t / 2, cx + L, cy + g + t / 2], radius=t / 2, fill=WHITE)
    return im.resize((size, size), Image.LANCZOS)

os.makedirs(OUT, exist_ok=True)
draw(192).save(os.path.join(OUT, 'icon-192.png'))
draw(512).save(os.path.join(OUT, 'icon-512.png'))
draw(512, maskable=True).save(os.path.join(OUT, 'icon-maskable.png'))
draw(180, maskable=True).convert('RGB').save(os.path.join(OUT, 'apple-touch-icon.png'))
print('icone create')

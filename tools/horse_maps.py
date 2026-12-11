"""
Part 25c: turns the horse bakes (.cache/horse/horse_normal.png, horse_ao.png from tools/blender/horse_kit.py) into
the shipped textures in assets/horse/:
  horse_normal.webp / _1k   the tangent-space normal map (muscles, joints, hoof rings, the grain of the coat)
  horse_detail.webp / _1k   a grey map the coat colour is multiplied by: soft occlusion in the creases (armpits,
                            flank, jowl, between the legs) so the shape reads in sunlight too, not only in shade
Run from the project root: python tools/horse_maps.py
"""
import os, sys
import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, '.cache', 'horse')
OUT = os.path.join(ROOT, 'assets', 'horse')
DETAIL = {'ao_strength': 0.6, 'ao_gamma': 0.8}


def main():
    os.makedirs(OUT, exist_ok=True)
    n = Image.open(os.path.join(SRC, 'horse_normal.png')).convert('RGB')
    ao = np.asarray(Image.open(os.path.join(SRC, 'horse_ao.png')).convert('L')).astype(np.float32) / 255
    # pixels the bake never reached are 0 (black): treat them as unoccluded so filtering at island edges stays clean
    ao = np.where(ao < 0.02, 1.0, ao)
    det = 1 - DETAIL['ao_strength'] * (1 - ao ** DETAIL['ao_gamma'])
    d = Image.fromarray(np.clip(det * 255 + 0.5, 0, 255).astype(np.uint8), 'L')
    for img, name in ((n, 'horse_normal'), (d, 'horse_detail')):
        img.save(os.path.join(OUT, name + '.webp'), quality=90, method=6)
        img.resize((img.width // 2, img.height // 2), Image.LANCZOS).save(os.path.join(OUT, name + '_1k.webp'), quality=90, method=6)
    for f in sorted(os.listdir(OUT)):
        print(f, os.path.getsize(os.path.join(OUT, f)))


if __name__ == '__main__':
    sys.exit(main())

# Realistic, hard-to-compress inputs: camera-sized photo, phone photo of a signature, 2-page scanned PDF.
import random, sys
from PIL import Image, ImageDraw, ImageFilter
out = sys.argv[1]
random.seed(1)
def noise(im, amt):
    n = Image.effect_noise(im.size, amt).convert("L")
    return Image.composite(im, Image.new("RGB", im.size, (128,128,128)), n.point(lambda v: 255 - abs(v-128)//3))
# photo: 3000x4000 with gradient bg, face blob, noise
ph = Image.new("RGB", (3000, 4000))
d = ImageDraw.Draw(ph)
for y in range(4000):
    c = 200 + y * 40 // 4000
    d.line([(0, y), (3000, y)], fill=(c, c - 10, c - 25))
d.ellipse((900, 900, 2100, 2500), fill=(190, 140, 110))
d.ellipse((700, 2900, 2300, 5000), fill=(40, 50, 80))
ph = noise(ph, 60).filter(ImageFilter.GaussianBlur(0.6))
ph.save(f"{out}/photo.jpg", quality=92)
# signature photo: grey paper, vignette, blue scribble
sg = Image.new("RGB", (3000, 2000), (200, 196, 186))
d = ImageDraw.Draw(sg)
pts = [(800 + i * 12, 1000 + int(180 * __import__("math").sin(i / 9)) ) for i in range(120)]
d.line(pts, fill=(25, 40, 140), width=14, joint="curve")
d.line([(760, 1250), (2300, 1220)], fill=(25, 40, 140), width=12)
sg = noise(sg, 25)
sg.save(f"{out}/sign.jpg", quality=90)
# 2-page scanned document PDF
pages = []
for p in range(2):
    pg = Image.new("RGB", (2480, 3508), (235, 233, 226))
    d = ImageDraw.Draw(pg)
    d.rectangle((200, 200, 2280, 3308), outline=(120, 90, 40), width=12)
    for i in range(40):
        d.rectangle((320, 500 + i * 70, 320 + random.randint(900, 1800), 530 + i * 70), fill=(40, 40, 40))
    pages.append(noise(pg, 30))
pages[0].save(f"{out}/cert.pdf", save_all=True, append_images=pages[1:], resolution=300, quality=85)
import os
for f in ["photo.jpg", "sign.jpg", "cert.pdf"]:
    print(f, os.path.getsize(f"{out}/{f}"))

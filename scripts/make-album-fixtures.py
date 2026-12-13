# Generates test/fixtures/album/*.jpg: 2 moments (>20 min apart), the first with a 3-shot burst.
import struct, random
from PIL import Image, ImageDraw, ImageFilter

def exif(dt):
    s = dt.encode() + b'\0'                       # 20 bytes
    ifd0_off = 8
    exif_ifd_off = ifd0_off + 2 + 12 + 4
    data_off = exif_ifd_off + 2 + 12 + 4
    t = b'II*\0' + struct.pack('<I', ifd0_off)
    t += struct.pack('<H', 1) + struct.pack('<HHII', 0x8769, 4, 1, exif_ifd_off) + struct.pack('<I', 0)
    t += struct.pack('<H', 1) + struct.pack('<HHII', 0x9003, 2, len(s), data_off) + struct.pack('<I', 0)
    return b'Exif\0\0' + t + s

def scene(seed, w, h):
    r = random.Random(seed)
    im = Image.new('RGB', (w, h), tuple(r.randrange(40, 220) for _ in range(3)))
    d = ImageDraw.Draw(im)
    for _ in range(14):
        x, y = r.randrange(w), r.randrange(h); s = r.randrange(30, 160)
        d.rectangle([x, y, x + s, y + s // 2], fill=tuple(r.randrange(256) for _ in range(3)))
        d.ellipse([x - s // 2, y, x, y + s], fill=tuple(r.randrange(256) for _ in range(3)))
    for i in range(0, w, 9): d.line([i, 0, i, h], fill=(0, 0, 0) if i % 2 else (255, 255, 255))
    return im

out = 'test/fixtures/album/'
burst = scene(1, 600, 400)
shots = [
    ('a1_burst.jpg', burst.filter(ImageFilter.GaussianBlur(2.5)), '2026:06:01 10:00:00'),
    ('a2_burst.jpg', burst, '2026:06:01 10:00:01'),
    ('a3_burst.jpg', burst.filter(ImageFilter.GaussianBlur(1.2)), '2026:06:01 10:00:02'),
    ('a4.jpg', scene(2, 600, 400), '2026:06:01 10:05:00'),
    ('b1.jpg', scene(3, 600, 400), '2026:06:01 11:30:00'),
    ('b2.jpg', scene(4, 400, 600), '2026:06:01 11:31:00'),
    ('b3.jpg', scene(5, 400, 600), '2026:06:01 11:32:00'),
]
for name, im, dt in shots:
    im.save(out + name, quality=90, exif=exif(dt))
print('ok', len(shots))

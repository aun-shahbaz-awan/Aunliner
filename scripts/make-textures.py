"""Bakes the surface textures in public/textures.

Source scans are CC0 materials from Poly Haven, taken from the npm package `fitout-assets`:
    npm pack fitout-assets && tar xzf fitout-assets-*.tgz
    python3 scripts/make-textures.py package/models public/textures
Needs numpy, Pillow and opencv-python-headless.

*-d.jpg  detail map: R,G = tangent-space normal, B = height/tone around 0.5
*-n.jpg  normal map
*.jpg    colour
"""
import base64, io, json, re, struct, sys
import cv2
import numpy as np
from PIL import Image

SRC, OUT = sys.argv[1], sys.argv[2]
rng = np.random.default_rng(7)


def scan(name):
    """The colour, normal and AO/roughness/metal images inside one packed material."""
    text = open(f'{SRC}/{name}.js').read()
    glb = base64.b64decode(max(re.findall(r'["\'`]([A-Za-z0-9+/=]{200,})["\'`]', text), key=len))
    n = struct.unpack('<I', glb[12:16])[0]
    doc, body = json.loads(glb[20:20 + n]), glb[28 + n:]
    out = []
    for im in doc['images']:
        v = doc['bufferViews'][im['bufferView']]
        o = v.get('byteOffset', 0)
        out.append(np.asarray(Image.open(io.BytesIO(body[o:o + v['byteLength']])).convert('RGB'), np.float32) / 255)
    return out


def fit(a, w, h=None):
    return cv2.resize(a, (w, h or w), interpolation=cv2.INTER_CUBIC)


def blur(a, s):
    """Gaussian blur that wraps round the edges, so tiles stay seamless."""
    p = int(s * 3) + 1
    b = np.pad(a, [(p, p), (p, p)] + [(0, 0)] * (a.ndim - 2), mode='wrap')
    return cv2.GaussianBlur(b, (0, 0), s)[p:-p, p:-p]


def noise(h, w, s):
    n = blur(rng.standard_normal((h, w)).astype(np.float32), s)
    return n / n.std()


def slope(height, k):
    """Normal xy from a height field in pixels."""
    dx = (np.roll(height, -1, 1) - np.roll(height, 1, 1)) / 2
    dy = (np.roll(height, -1, 0) - np.roll(height, 1, 0)) / 2
    return np.dstack([-dx * k, dy * k])


def pack(xy, b):
    z = 1 / np.sqrt(1 + (xy ** 2).sum(-1, keepdims=True))
    return np.dstack([xy * z * .5 + .5, b])


def normal(xy):
    z = 1 / np.sqrt(1 + (xy ** 2).sum(-1))
    return np.dstack([xy[..., 0] * z, xy[..., 1] * z, z]) * .5 + .5


def xy_of(nm, k):
    """Slopes of a scanned normal map with any overall tilt removed, strengthened by k."""
    v = nm * 2 - 1
    s = v[..., :2] / np.maximum(v[..., 2:], .2)
    return (s - s.mean((0, 1))) * k


def even(g, s):
    """Tone variation around 0.5 with large blotches taken out, so the tile does not show."""
    g = g - blur(g, s)
    return np.clip(.5 + g / (g.std() * 6), 0, 1)


def save(name, a, q=90):
    im = Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype(np.uint8))
    im.save(f'{OUT}/{name}.jpg', quality=q, subsampling=0, optimize=False)
    print(name, im.size)


def leather():
    d, n, arm = scan('fabric.leather')
    save('leather-d', pack(xy_of(n, 2.6), even(arm[..., 0] + d.mean(-1) * 2, 14)))


def cloth():
    # aircraft seat cloth: the scanned herringbone, two tones of yarn and a scatter of lighter threads
    d, n, _ = scan('floor.carpet-wool')
    n, g = fit(n, 512), fit(d.mean(-1), 512)
    save('cloth-d', pack(xy_of(n, 3.4), even(g, 10)))


def seat():
    # woven pattern for the row seats, 12 cm tile: small lighter wing marks on a plain ground
    S, k = 512, 4
    im = np.zeros((S * k, S * k), np.uint8)
    step = S * k // 6
    for j in range(-1, 8):
        for i in range(-1, 8):
            cx, cy = i * step + (j % 2) * step // 2, j * step
            pts = np.array([[cx - 62, cy + 16], [cx, cy - 26], [cx + 62, cy + 16]], np.int32)
            cv2.polylines(im, [pts], False, 255, 17, cv2.LINE_AA)
    m = cv2.resize(im, (S, S), interpolation=cv2.INTER_AREA).astype(np.float32) / 255
    # break the marks up into threads
    y, x = np.mgrid[0:S, 0:S]
    m = blur((m * (.72 + .28 * ((x + y) % 8 < 5))).astype(np.float32), .6)
    save('seat', np.repeat((.60 + .34 * m)[..., None], 3, 2), 88)


def linen():
    d, n, arm = scan('fabric.linen')
    save('linen-d', pack(xy_of(fit(n, 512), 4.5), even(fit(d.mean(-1) + arm[..., 0], 512), 12)))


def plastic():
    # spark-eroded grain of moulded cabin plastic: fine pebbles, no direction
    S = 512
    h = noise(S, S, 2.1) + .5 * noise(S, S, 1.1)
    h = np.tanh(h * .9)
    save('plastic-d', pack(slope(h, .42), np.clip(.5 + h * .14, 0, 1)))


def brushed():
    S = 512
    r = rng.standard_normal((S, S)).astype(np.float32)
    b = np.fft.ifft(np.fft.fft(r, axis=1) * np.exp(-(np.fft.fftfreq(S) * 90) ** 2)[None], axis=1).real.astype(np.float32)
    b /= b.std()
    save('brushed-d', pack(slope(b, .12), np.clip(.5 + b * .14, 0, 1)))


def quilt():
    # diamond quilting, 7.5 cm across, on a 30 cm tile: soft pillows, pinched seams, separate stitches
    S = 1024
    P = S / 4
    y, x = np.mgrid[0:S, 0:S].astype(np.float32)
    a, b = (x + y) / P, (x - y) / P
    da, db = np.abs(a - np.round(a - .5) - .5), np.abs(b - np.round(b - .5) - .5)
    mm = 300 / S
    k = P / np.sqrt(2) * mm
    da, db = da * k, db * k                                   # millimetres to each seam
    puff = (1 - np.exp(-da / 9)) * (1 - np.exp(-db / 9))
    along_a, along_b = (x - y) * mm / np.sqrt(2), (x + y) * mm / np.sqrt(2)
    T = 300 / np.sqrt(2) / 48                                 # stitch length that repeats over the tile
    def stitch(d, along):
        on = np.abs((along / T) % 1 - .5) < .36
        return np.where(on, np.exp(-(d / .75) ** 2), 0)
    st = np.maximum(stitch(da, along_a), stitch(db, along_b))
    pull = np.exp(-np.minimum(da, db) / 3.2)                   # little puckers beside the thread
    pk = np.where(da < db, np.cos(along_a / T * 2 * np.pi), np.cos(along_b / T * 2 * np.pi)) * pull
    h = puff * 5.2 + st * .55 + pk * .16                       # millimetres
    save('quilt-n', normal(slope(blur(h.astype(np.float32), .8), 1 / mm * .85)))
    shade = .70 + .30 * np.clip(np.minimum(da, db) / 7, 0, 1) ** .6
    shade = np.maximum(shade, st * 1.12)
    save('quilt', np.repeat(blur(shade.astype(np.float32), .6)[..., None], 3, 2) / 1.12)


def carpet():
    # tufted loop carpet, 72 cm tile: charcoal ground, a fine chevron in two greys, and loops you can count
    S = 1152
    n = 144                                                    # loops per side, 5 mm each
    c = S // n
    y, x = np.mgrid[0:S, 0:S]
    row = y // c
    ox = (row % 2) * (c // 2)
    col = ((x + ox) // c) % n
    jx, jy = rng.uniform(-.9, .9, (n, n)), rng.uniform(-.9, .9, (n, n))
    lx = ((x + ox) % c - c / 2 + .5 + jx[row, col]) / (c * .5)
    ly = (y % c - c / 2 + .5 + jy[row, col]) / (c * .5)
    r2 = lx ** 2 * .9 + ly ** 2 * 1.1
    h = np.sqrt(np.clip(1.25 - r2, 0, 1)) * (.8 + .4 * rng.random((n, n))[row, col])
    h = blur(h.astype(np.float32), .8) + .05 * noise(S, S, .8)
    cy, cx = np.mgrid[0:n, 0:n]
    tri = np.abs((cx % 24) - 12)
    band = (cy + tri) % 24
    tone = np.full((n, n), .125) + rng.normal(0, .014, (n, n))
    tone[band < 2] = .235
    tone[(band >= 11) & (band < 12)] = .185
    fleck = rng.random((n, n)) > .965
    tone[fleck] += .07
    t = tone[row, col] * (.42 + .72 * h)
    tint = np.array([.94, 1.0, 1.10])
    save('carpet', t[..., None] * tint * 1.25, 88)
    save('carpet-n', normal(slope(h, 2.6)), 78)


def walnut():
    # the veneer scan, taken darker and redder, with open pores along the grain
    d, n, arm = scan('wall.walnut')
    S = 1024
    d = fit(d, S)
    g = d.mean(-1)
    g = (g - g.mean()) / g.std()
    r = rng.standard_normal((S, S)).astype(np.float32)
    f = np.exp(-(np.fft.fftfreq(S) * 60) ** 2)[:, None]
    p = np.fft.ifft(np.fft.fft(r, axis=0) * f, axis=0).real.astype(np.float32)
    p /= p.std()
    pores = np.clip(p - 1.35, 0, 1.2) / 1.2
    fine = blur(p, .7)
    v = np.clip(.5 + g * .15 + fine * .05, 0, 1)[..., None]
    lo, hi = np.array([.19, .105, .06]), np.array([.57, .355, .215])
    col = lo + (hi - lo) * v
    col *= (1 - .5 * pores)[..., None]
    save('walnut', np.clip(col, 0, 1), 90)
    q = 512
    save('walnut-d', pack(slope(fit(-pores + fine * .12, q), .55), fit(np.clip(.5 + g * .08 - pores * .3, 0, 1).astype(np.float32), q)))


def skin():
    # aircraft skin, one tile = 2.6 m along (v) by 2.43 m around (u): lap joint, butt joint, frame and stringer rivets
    S = 1024
    ppm_u, ppm_v = S / 2.43, S / 2.6
    y, x = np.mgrid[0:S, 0:S].astype(np.float32)
    h = np.zeros((S, S), np.float32)
    line = lambda d, w: np.exp(-(d / w) ** 2)
    wrap = lambda a, c: np.abs((a - c + S / 2) % S - S / 2)
    h -= line(wrap(y, S * .06), 1.5) * 1.1                     # butt joint round the barrel
    lap = wrap(x, S * .12)
    h += np.where(((x - S * .12) % S) < S * .5, .0, 0) - line(lap, 1.4) * .9
    riv = np.zeros((S, S), np.float32)
    def dots(xs, ys):
        for cx in xs:
            for cy in ys:
                cv2.circle(riv, (int(round((cx % S) * 16)), int(round((cy % S) * 16))), int(1.9 * 16), 1., -1, cv2.LINE_AA, 4)
    along = np.arange(0, S, .034 * ppm_v)
    around = np.arange(0, S, .034 * ppm_u)
    for o in (-.022, .022):
        dots([S * .12 + o * ppm_u], along)
        dots(around, [S * .06 + o * ppm_v])
    for k in range(1, 5):
        dots(around[::2], [S * .06 + k * S / 5])
    for k in range(1, 12):
        dots([S * .12 + k * S / 12], along[::3])
    rb = blur(riv, .7)
    h -= rb * .55
    # very slight oil-canning between the frames
    sag = noise(S, S, 46) * 1.1
    rough = np.clip(.5 + noise(S, S, 60) * .012 + noise(S, S, 5) * .008 - rb * .3 - line(wrap(y, S * .06), 2) * .42 - line(lap, 2) * .34, 0, 1)
    save('skin-d', pack(slope(h, .5) + slope(sag, .16), rough), 92)


for f in (leather, cloth, seat, linen, plastic, brushed, quilt, carpet, walnut, skin):
    f()

"""Build 1200x630 og-image mosaic tests from shader stills.

Each cell is cropped out of a still (never downscaled as a whole), picking the
most contrasted window so cells show blob edges instead of flat colour.
  native: 1 still px = 1 og px
  half:   crop twice as large then halve (@2x render -> 1x screen scale)

usage: python3 mosaic.py OUT_DIR STILL.png [STILL.png ...]
"""
import os, random, subprocess, sys

W, H = 1200, 630
G = 216  # analysis thumbnail size (stills are square)


def size(path):
    out = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries",
                          "stream=width,height", "-of", "csv=p=0", path],
                         capture_output=True, text=True, check=True).stdout
    w, h = map(int, out.strip().split(","))
    return w, h


def integrals(path):
    raw = subprocess.run(["ffmpeg", "-loglevel", "error", "-i", path, "-vf",
                          f"scale={G}:{G}:flags=area,format=gray", "-f", "rawvideo", "-"],
                         capture_output=True, check=True).stdout
    s = [[0] * (G + 1) for _ in range(G + 1)]
    q = [[0] * (G + 1) for _ in range(G + 1)]
    for y in range(G):
        rs = rq = 0
        for x in range(G):
            v = raw[y * G + x]
            rs += v; rq += v * v
            s[y + 1][x + 1] = s[y][x + 1] + rs
            q[y + 1][x + 1] = q[y][x + 1] + rq
    return s, q


CACHE = {}


def best_crop(path, cw, ch, rnd, used):
    if path not in CACHE:
        CACHE[path] = (size(path), integrals(path))
    (sw, sh), (s, q) = CACHE[path]
    k = sw / G
    ww, wh = max(2, round(cw / k)), max(2, round(ch / k))
    n = ww * wh
    cands = []
    for y in range(0, G - wh + 1, 2):
        for x in range(0, G - ww + 1, 2):
            a = s[y + wh][x + ww] - s[y][x + ww] - s[y + wh][x] + s[y][x]
            b = q[y + wh][x + ww] - q[y][x + ww] - q[y + wh][x] + q[y][x]
            cands.append((b / n - (a / n) ** 2, x, y))
    cands.sort(reverse=True)
    # skip windows that overlap a crop already taken from the same still
    def free(x, y):
        return all(abs(x - ux) >= ww // 2 or abs(y - uy) >= wh // 2 for p, ux, uy in used if p == path)
    top = [c for c in cands[:200] if free(c[1], c[2])][:8] or cands[:8]
    _, x, y = rnd.choice(top)
    used.append((path, x, y))
    return min(round(x * k), sw - cw), min(round(y * k), sh - ch)


def build(out, stills, name, rows, cols, cell_w, cell_h, factor, seed, q=2):
    rnd = random.Random(seed)
    used = []
    n = len(stills)
    shift = cols % n or 2  # vertical neighbours never come from the same still
    args, fl, ins, lay = [], "", "", []
    for i in range(rows * cols):
        r, c = divmod(i, cols)
        path = stills[(c + r * shift) % n]
        cw, ch = cell_w * factor, cell_h * factor
        x, y = best_crop(path, cw, ch, rnd, used)
        args += ["-i", path]
        f = f"crop={cw}:{ch}:{x}:{y}"
        if factor != 1:
            f += f",scale={cell_w}:{cell_h}:flags=area"
        fl += f"[{i}:v]{f}[t{i}];"
        ins += f"[t{i}]"
        lay.append(f"{c * cell_w}_{r * cell_h}")
    gw, gh = cols * cell_w, rows * cell_h
    stack = f"xstack=inputs={rows * cols}:layout={'|'.join(lay)}," if rows * cols > 1 else "null,"
    fl += f"{ins}{stack}crop={W}:{H}:{(gw - W) // 2}:{(gh - H) // 2},format=yuvj444p"
    subprocess.run(["ffmpeg", "-loglevel", "error", "-y", *args, "-filter_complex", fl,
                    "-frames:v", "1", "-q:v", str(q), os.path.join(out, f"{name}.jpg")], check=True)
    print(name)


LAYOUTS = [
    # name, rows, cols, cell_w, cell_h
    ("2x3", 2, 3, 400, 315),   # 6 cells: each still once
    ("1x6", 1, 6, 200, 630),   # vertical strips: each still once
    ("2x4", 2, 4, 315, 315),
    ("3x6", 3, 6, 210, 210),
]

if __name__ == "__main__":
    out, stills = sys.argv[1], sys.argv[2:]
    os.makedirs(out, exist_ok=True)
    for seed in (1, 2):
        for name, rows, cols, cw, ch in LAYOUTS:
            for mode, factor in (("native", 1), ("half", 2)):
                build(out, stills, f"{name}-{mode}-s{seed}", rows, cols, cw, ch, factor, seed)

#!/usr/bin/env python3
"""Generate a QR code as an SVG with no third-party packages.

    python tools/make-qr.py OUT.svg "payload text" [--dark #0f0b08] [--light #ffffff]

Byte mode, error-correction level M, versions 1-10, best of 8 masks.
Follows the ISO/IEC 18004 construction (same structure as Project Nayuki's
reference encoder). After encoding it independently re-reads the symbol —
format bits from both copies, unmask, zig-zag read, de-interleave,
Reed-Solomon syndrome check, payload parse — and refuses to write a file
that doesn't round-trip.
"""
import sys

# ---- tables for ECC level M, versions 1..10 ----
ECC_PER_BLOCK = [None, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26]
NUM_BLOCKS = [None, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5]
ECL_M_BITS = 0  # format-info bits for level M


def raw_modules(ver):
    r = (16 * ver + 128) * ver + 64
    if ver >= 2:
        na = ver // 7 + 2
        r -= (25 * na - 10) * na - 55
        if ver >= 7:
            r -= 36
    return r


def data_codewords(ver):
    return raw_modules(ver) // 8 - ECC_PER_BLOCK[ver] * NUM_BLOCKS[ver]


# ---- GF(256) Reed-Solomon ----
def gf_mul(x, y):
    z = 0
    for i in reversed(range(8)):
        z = (z << 1) ^ ((z >> 7) * 0x11D)
        z ^= ((y >> i) & 1) * x
    return z


def rs_divisor(degree):
    res = [0] * (degree - 1) + [1]
    root = 1
    for _ in range(degree):
        for j in range(degree):
            res[j] = gf_mul(res[j], root)
            if j + 1 < degree:
                res[j] ^= res[j + 1]
        root = gf_mul(root, 0x02)
    return res


def rs_remainder(data, divisor):
    res = [0] * len(divisor)
    for b in data:
        factor = b ^ res.pop(0)
        res.append(0)
        for i, coef in enumerate(divisor):
            res[i] ^= gf_mul(coef, factor)
    return res


def gf_pow2(n):
    v = 1
    for _ in range(n):
        v = gf_mul(v, 2)
    return v


def rs_syndromes_ok(codeword_block, ecc_len):
    # c(x) evaluated at alpha^0 .. alpha^(ecc_len-1) must all be zero
    for i in range(ecc_len):
        a = gf_pow2(i)
        s = 0
        for c in codeword_block:
            s = gf_mul(s, a) ^ c
        if s:
            return False
    return True


# ---- symbol construction ----
def alignment_positions(ver):
    if ver == 1:
        return []
    size = ver * 4 + 17
    na = ver // 7 + 2
    step = (ver * 8 + na * 3 + 5) // (na * 4 - 4) * 2
    res = [6] + [0] * (na - 1)
    pos = size - 7
    for i in range(na - 1, 0, -1):
        res[i] = pos
        pos -= step
    return res


def format_bits(mask):
    data = ECL_M_BITS << 3 | mask
    rem = data
    for _ in range(10):
        rem = (rem << 1) ^ ((rem >> 9) * 0x537)
    return (data << 10 | rem) ^ 0x5412


def mask_bit(mask, x, y):
    return [
        (x + y) % 2 == 0,
        y % 2 == 0,
        x % 3 == 0,
        (x + y) % 3 == 0,
        (x // 3 + y // 2) % 2 == 0,
        x * y % 2 + x * y % 3 == 0,
        (x * y % 2 + x * y % 3) % 2 == 0,
        ((x + y) % 2 + x * y % 3) % 2 == 0,
    ][mask]


class Symbol:
    def __init__(self, ver):
        self.ver = ver
        self.size = ver * 4 + 17
        self.m = [[False] * self.size for _ in range(self.size)]
        self.fn = [[False] * self.size for _ in range(self.size)]

    def setf(self, x, y, dark):
        self.m[y][x] = dark
        self.fn[y][x] = True

    def draw_function_patterns(self):
        n = self.size
        for i in range(n):
            self.setf(6, i, i % 2 == 0)
            self.setf(i, 6, i % 2 == 0)
        for cx, cy in ((3, 3), (n - 4, 3), (3, n - 4)):
            for dy in range(-4, 5):
                for dx in range(-4, 5):
                    xx, yy = cx + dx, cy + dy
                    if 0 <= xx < n and 0 <= yy < n:
                        self.setf(xx, yy, max(abs(dx), abs(dy)) not in (2, 4))
        al = alignment_positions(self.ver)
        last = len(al) - 1
        for i, ax in enumerate(al):
            for j, ay in enumerate(al):
                if (i, j) in ((0, 0), (0, last), (last, 0)):
                    continue
                for dy in range(-2, 3):
                    for dx in range(-2, 3):
                        self.setf(ax + dx, ay + dy, max(abs(dx), abs(dy)) != 1)
        self.draw_format(0)
        if self.ver >= 7:
            rem = self.ver
            for _ in range(12):
                rem = (rem << 1) ^ ((rem >> 11) * 0x1F25)
            bits = self.ver << 12 | rem
            for i in range(18):
                bit = (bits >> i) & 1 == 1
                a, b = n - 11 + i % 3, i // 3
                self.setf(a, b, bit)
                self.setf(b, a, bit)

    def draw_format(self, mask):
        bits = format_bits(mask)
        g = lambda i: (bits >> i) & 1 == 1
        n = self.size
        for i in range(6):
            self.setf(8, i, g(i))
        self.setf(8, 7, g(6))
        self.setf(8, 8, g(7))
        self.setf(7, 8, g(8))
        for i in range(9, 15):
            self.setf(14 - i, 8, g(i))
        for i in range(8):
            self.setf(n - 1 - i, 8, g(i))
        for i in range(8, 15):
            self.setf(8, n - 15 + i, g(i))
        self.setf(8, n - 8, True)  # dark module

    def zigzag(self):
        """Yield (x, y) of every non-function module in placement order."""
        n = self.size
        right = n - 1
        while right >= 1:
            if right == 6:
                right = 5
            for vert in range(n):
                for j in range(2):
                    x = right - j
                    upward = ((right + 1) & 2) == 0
                    y = n - 1 - vert if upward else vert
                    if not self.fn[y][x]:
                        yield x, y
            right -= 2

    def draw_codewords(self, cw):
        bits = [(cw[i >> 3] >> (7 - (i & 7))) & 1 == 1 for i in range(len(cw) * 8)]
        for k, (x, y) in enumerate(self.zigzag()):
            self.m[y][x] = bits[k] if k < len(bits) else False

    def apply_mask(self, mask):
        for y in range(self.size):
            for x in range(self.size):
                if not self.fn[y][x] and mask_bit(mask, x, y):
                    self.m[y][x] = not self.m[y][x]

    def penalty(self):
        n, m, p = self.size, self.m, 0
        for line in [m[y] for y in range(n)] + [[m[y][x] for y in range(n)] for x in range(n)]:
            run, prev = 0, None
            for c in line:
                if c == prev:
                    run += 1
                else:
                    if run >= 5:
                        p += run - 2
                    run, prev = 1, c
            if run >= 5:
                p += run - 2
            s = "".join("1" if c else "0" for c in line)
            for pat in ("10111010000", "00001011101"):
                p += 40 * s.count(pat)
        for y in range(n - 1):
            for x in range(n - 1):
                if m[y][x] == m[y][x + 1] == m[y + 1][x] == m[y + 1][x + 1]:
                    p += 3
        dark = sum(sum(r) for r in m)
        k = (abs(dark * 20 - n * n * 10) + n * n - 1) // (n * n) - 1
        return p + k * 10


def encode(text):
    data = text.encode("utf-8")
    for ver in range(1, 11):
        cap = data_codewords(ver)
        if 4 + 8 + len(data) * 8 <= cap * 8:
            break
    else:
        raise SystemExit("payload too long for versions 1-10 at level M")

    bits = [0, 1, 0, 0] + [(len(data) >> i) & 1 for i in range(7, -1, -1)]
    for b in data:
        bits += [(b >> i) & 1 for i in range(7, -1, -1)]
    bits += [0] * min(4, cap * 8 - len(bits))
    bits += [0] * (-len(bits) % 8)
    cw = [int("".join(map(str, bits[i:i + 8])), 2) for i in range(0, len(bits), 8)]
    pad = 0xEC
    while len(cw) < cap:
        cw.append(pad)
        pad ^= 0xEC ^ 0x11

    # split into blocks, add ECC, interleave
    nb, ecl = NUM_BLOCKS[ver], ECC_PER_BLOCK[ver]
    raw = raw_modules(ver) // 8
    short = nb - raw % nb
    short_len = raw // nb
    div = rs_divisor(ecl)
    blocks, k = [], 0
    for i in range(nb):
        dat = cw[k:k + short_len - ecl + (0 if i < short else 1)]
        k += len(dat)
        ecc = rs_remainder(dat, div)
        if i < short:
            dat = dat + [0]
        blocks.append(dat + ecc)
    out = []
    for i in range(len(blocks[0])):
        for j, blk in enumerate(blocks):
            if i != short_len - ecl or j >= short:
                out.append(blk[i])
    assert len(out) == raw

    best, best_p = None, None
    for mask in range(8):
        s = Symbol(ver)
        s.draw_function_patterns()
        s.draw_codewords(out)
        s.apply_mask(mask)
        s.draw_format(mask)
        p = s.penalty()
        if best_p is None or p < best_p:
            best, best_p = s, p
    return best


# ---- independent read-back ----
def read_back(sym):
    n, m = sym.size, sym.m
    bit = lambda x, y: 1 if m[y][x] else 0
    # format copy 1 (around top-left finder), copy 2 (split top-right / bottom-left)
    c1 = [bit(8, i) for i in range(6)] + [bit(8, 7), bit(8, 8), bit(7, 8)] + [bit(14 - i, 8) for i in range(9, 15)]
    c2 = [bit(n - 1 - i, 8) for i in range(8)] + [bit(8, n - 15 + i) for i in range(8, 15)]
    v1 = sum(b << i for i, b in enumerate(c1))
    v2 = sum(b << i for i, b in enumerate(c2))
    assert v1 == v2, "format copies disagree"
    mask = next(mk for mk in range(8) if format_bits(mk) == v1)
    assert (v1 ^ 0x5412) >> 13 == ECL_M_BITS, "not level M"
    assert m[n - 8][8], "dark module missing"
    for cx, cy in ((3, 3), (n - 4, 3), (3, n - 4)):
        assert m[cy][cx] and not m[cy][cx - 2] and m[cy][cx - 3], "finder pattern wrong"

    # fresh function map, unmask, read
    ref = Symbol(sym.ver)
    ref.draw_function_patterns()
    bits = []
    for x, y in ref.zigzag():
        v = m[y][x] ^ mask_bit(mask, x, y)
        bits.append(1 if v else 0)
    raw = raw_modules(sym.ver) // 8
    cw = [int("".join(map(str, bits[i * 8:i * 8 + 8])), 2) for i in range(raw)]

    nb, ecl = NUM_BLOCKS[sym.ver], ECC_PER_BLOCK[sym.ver]
    short = nb - raw % nb
    short_len = raw // nb
    blocks = [[] for _ in range(nb)]
    k = 0
    for i in range(short_len + 1):
        for j in range(nb):
            if i == short_len - ecl and j < short:
                continue  # padding slot of short blocks
            if k < len(cw):
                blocks[j].append(cw[k])
                k += 1
    data = []
    for j, blk in enumerate(blocks):
        assert rs_syndromes_ok(blk, ecl), "Reed-Solomon check failed in block %d" % j
        data += blk[:len(blk) - ecl]
    bs = "".join(format(b, "08b") for b in data)
    assert bs[:4] == "0100", "not byte mode"
    length = int(bs[4:12], 2)
    payload = bytes(int(bs[12 + 8 * i:20 + 8 * i], 2) for i in range(length))
    return payload.decode("utf-8")


def to_svg(sym, dark, light, quiet=4):
    n = sym.size + quiet * 2
    path = []
    for y in range(sym.size):
        x = 0
        while x < sym.size:
            if sym.m[y][x]:
                start = x
                while x < sym.size and sym.m[y][x]:
                    x += 1
                path.append("M%d %dh%dv1h-%dz" % (start + quiet, y + quiet, x - start, x - start))
            else:
                x += 1
    return ('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 %d %d" shape-rendering="crispEdges">'
            '<rect width="%d" height="%d" fill="%s"/><path fill="%s" d="%s"/></svg>\n'
            % (n, n, n, n, light, dark, "".join(path)))


if __name__ == "__main__":
    args = sys.argv[1:]
    dark, light = "#000000", "#ffffff"
    if "--dark" in args:
        i = args.index("--dark"); dark = args[i + 1]; del args[i:i + 2]
    if "--light" in args:
        i = args.index("--light"); light = args[i + 1]; del args[i:i + 2]
    out, text = args
    # known answers from the spec's format-information table
    assert format_bits(0) == 0b101010000010010, "format BCH wrong (M, mask 0)"
    assert format_bits(5) == 0b100000011001110, "format BCH wrong (M, mask 5)"
    sym = encode(text)
    back = read_back(sym)
    assert back == text, "round-trip mismatch: %r" % back
    with open(out, "w", encoding="utf-8") as f:
        f.write(to_svg(sym, dark, light))
    print("wrote %s: version %d, %dx%d modules, round-trip OK" % (out, sym.ver, sym.size, sym.size))

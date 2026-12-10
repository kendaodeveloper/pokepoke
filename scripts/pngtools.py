"""Leitura/escrita mínima de PNG em Python puro (sem Pillow), para recortes de sprites.

Suporta PNG indexado (tipo 3, 1/2/4/8 bits) e RGBA de 8 bits (tipo 6), sem entrelaçamento.
"""
import struct, zlib


def read_png(path):
    """Retorna (largura, altura, linhas) com cada pixel como tupla RGBA."""
    data = open(path, "rb").read()
    i, idat, plte, trns = 8, b"", None, b""
    while i < len(data):
        n, = struct.unpack(">I", data[i:i + 4])
        kind, body = data[i + 4:i + 8], data[i + 8:i + 8 + n]
        i += 12 + n
        if kind == b"IHDR":
            w, h, depth, ctype, _, _, interlace = struct.unpack(">IIBBBBB", body)
            assert (ctype == 3 and depth in (1, 2, 4, 8) or ctype == 6 and depth == 8) and not interlace, \
                f"PNG não suportado: {path}"
        elif kind == b"PLTE":
            plte = [tuple(body[j:j + 3]) for j in range(0, len(body), 3)]
        elif kind == b"tRNS":
            trns = body
        elif kind == b"IDAT":
            idat += body
    bpp = 4 if ctype == 6 else 1           # bytes por pixel para os filtros (mín. 1)
    stride = w * 4 if ctype == 6 else (w * depth + 7) // 8
    raw, rows, prev = zlib.decompress(idat), [], bytearray(stride)
    for y in range(h):
        f = raw[y * (stride + 1)]
        line = bytearray(raw[y * (stride + 1) + 1:(y + 1) * (stride + 1)])
        for x in range(stride):
            a = line[x - bpp] if x >= bpp else 0
            b = prev[x]
            c = prev[x - bpp] if x >= bpp else 0
            if f == 1: line[x] = (line[x] + a) & 255
            elif f == 2: line[x] = (line[x] + b) & 255
            elif f == 3: line[x] = (line[x] + (a + b) // 2) & 255
            elif f == 4:
                p = a + b - c
                pa, pb, pc = abs(p - a), abs(p - b), abs(p - c)
                line[x] = (line[x] + (a if pa <= pb and pa <= pc else b if pb <= pc else c)) & 255
        prev = line
        if ctype == 6:
            rows.append([tuple(line[x:x + 4]) for x in range(0, stride, 4)])
        else:
            per = 8 // depth  # pixels por byte
            idx = [(line[x // per] >> (8 - depth * (x % per + 1))) & ((1 << depth) - 1) for x in range(w)]
            rows.append([plte[v] + ((trns[v] if v < len(trns) else 255),) for v in idx])
    return w, h, rows


def write_png(path, rows):
    """Grava linhas de pixels RGBA como PNG RGBA."""
    h, w = len(rows), len(rows[0])
    raw = b"".join(b"\x00" + bytes(c for px in row for c in px) for row in rows)
    chunk = lambda k, b: struct.pack(">I", len(b)) + k + b + struct.pack(">I", zlib.crc32(k + b))
    with open(path, "wb") as f:
        f.write(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 6, 0, 0, 0))
                + chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b""))


def crop(rows, x, y, w, h):
    return [row[x:x + w] for row in rows[y:y + h]]

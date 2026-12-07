#!/usr/bin/env python
"""Правка файла внутри образа ext4 «на месте»: заменяет байты ТОЛЬКО той же длины, ничего не двигает.
Использование: python ext4_patch.py ОБРАЗ ПУТЬ_В_ОБРАЗЕ СТАРОЕ НОВОЕ [--dry]
Ограничения (специально узкие, чтобы не испортить образ): нет metadata_csum, размер блока 4096, расширения (extents),
замена строго одинаковой длины, старый текст встречается в файле ровно один раз.
"""
import struct, sys

def main():
    args = [a for a in sys.argv[1:] if a != "--dry"]
    dry = "--dry" in sys.argv
    img, path, old, new = args[0], args[1], args[2].encode(), args[3].encode()
    if len(old) != len(new):
        sys.exit("Ошибка: старое и новое должны быть одной длины")
    f = open(img, "r+b" if not dry else "rb")
    f.seek(1024); sb = f.read(1024)
    if struct.unpack_from("<H", sb, 0x38)[0] != 0xEF53: sys.exit("Это не ext4")
    bs = 1024 << struct.unpack_from("<I", sb, 0x18)[0]
    ipg = struct.unpack_from("<I", sb, 0x28)[0]
    isz = struct.unpack_from("<H", sb, 0x58)[0]
    incompat = struct.unpack_from("<I", sb, 0x60)[0]
    rocompat = struct.unpack_from("<I", sb, 0x64)[0]
    if rocompat & 0x400: sys.exit("metadata_csum включён: такой образ эта утилита не правит")
    if not incompat & 0x40: sys.exit("нет extents")
    gd_size = 64 if incompat & 0x80 else 32
    gd0 = (2 if bs == 1024 else 1) * bs

    def inode_off(n):
        g, i = divmod(n - 1, ipg)
        f.seek(gd0 + g * gd_size); gd = f.read(gd_size)
        itable = struct.unpack_from("<I", gd, 8)[0]
        if gd_size == 64: itable |= struct.unpack_from("<I", gd, 0x28)[0] << 32
        return itable * bs + i * isz

    def read_inode(n):
        f.seek(inode_off(n)); return f.read(isz)

    def extents(ino):
        blk = ino[0x28:0x28 + 60]
        out = []
        def walk(node):
            magic, ent, mx, depth = struct.unpack_from("<HHHH", node, 0)
            if magic != 0xF30A: sys.exit("битый extent-узел")
            for k in range(ent):
                e = node[12 + 12 * k:24 + 12 * k]
                if depth == 0:
                    lblk, ln, hi, lo = struct.unpack("<IHHI", e)
                    if ln > 32768: ln -= 32768
                    out.append((lblk, ln, (hi << 32) | lo))
                else:
                    lblk, lo, hi = struct.unpack("<IIH", e[:10])
                    f.seek(((hi << 32) | lo) * bs); walk(f.read(bs))
        walk(blk); return out

    def size_of(ino):
        return struct.unpack_from("<I", ino, 4)[0] | (struct.unpack_from("<I", ino, 0x6C)[0] << 32)

    def read_file(ino):
        data = bytearray()
        for lblk, ln, pb in sorted(extents(ino)):
            f.seek(pb * bs); data += f.read(ln * bs)
        return bytes(data[:size_of(ino)])

    cur = 2
    for part in [p for p in path.split("/") if p]:
        ino = read_inode(cur)
        if (struct.unpack_from("<H", ino, 0)[0] & 0xF000) != 0x4000: sys.exit(f"{part}: родитель не папка")
        found = None
        for lblk, ln, pb in sorted(extents(ino)):
            f.seek(pb * bs); blk = f.read(ln * bs)
            off = 0
            while off + 8 <= len(blk):
                n, rl, nl = struct.unpack_from("<IHB", blk, off)
                if rl < 8: break
                if n and blk[off + 8:off + 8 + nl] == part.encode(): found = n; break
                off += rl
            if found: break
        if not found: sys.exit(f"Не найдено: {part}")
        cur = found
    ino = read_inode(cur)
    data = read_file(ino)
    cnt = data.count(old)
    if cnt != 1: sys.exit(f"Старый текст найден {cnt} раз (нужно ровно 1)")
    pos = data.index(old)
    # физическое место первого байта
    rem = pos
    for lblk, ln, pb in sorted(extents(ino)):
        if rem < ln * bs:
            phys = pb * bs + rem; break
        rem -= ln * bs
    f.seek(phys); check = f.read(len(old))
    assert check == old
    print(f"Файл {path}: инод {cur}, смещение в образе {phys}, {'(пробный запуск, ничего не записано)' if dry else 'запись'}")
    if not dry:
        f.seek(phys); f.write(new); f.flush()
    f.close()

main()

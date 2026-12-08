#!/usr/bin/env python
"""Точечная правка строк в resources.arsc внутри APK, без пересборки приложения.

python arsc_patch.py вход.apk выход_без_подписи.apk правки.json [--locale ru]

правки.json: {"имя_строки": "новый текст", ...}
- если у строки в языке (по умолчанию ru) уже есть значение, меняется только эта запись (другие языки не затрагиваются);
- если значения в этом языке нет, оно добавляется (берётся ключ записи из основного языка).
Всё остальное в APK (код, картинки, разметка) остаётся байт в байт: пересобирается только таблица строк.
Подпись снимается: подписывайте apksigner'ом (тем же ключом, чем подписан оригинал).
"""
import json, struct, sys, zipfile


def u32(d, o):
    return struct.unpack_from('<I', d, o)[0]


def read_pool(d, off):
    """Разбор пула строк: возвращает dict с полями для повторной сборки."""
    t, hs, sz = struct.unpack_from('<HHI', d, off)
    assert t == 0x0001
    n, sc, flags, sstart, ystart = struct.unpack_from('<IIIII', d, off + 8)
    offs = list(struct.unpack_from('<%dI' % n, d, off + hs))
    soffs = list(struct.unpack_from('<%dI' % sc, d, off + hs + 4 * n))
    s_abs = off + sstart
    if sc:
        strings_end = off + ystart
    else:
        strings_end = off + sz
    strings = d[s_abs:strings_end]
    styles = d[off + ystart:off + sz] if sc else b''
    return dict(hs=hs, flags=flags, offs=offs, soffs=soffs, strings=strings, styles=styles, utf8=bool(flags & 0x100), size=sz)


def enc(p, s):
    if p['utf8']:
        b = s.encode('utf-8')

        def ln(x):
            return bytes([x]) if x < 0x80 else bytes([(x >> 8) | 0x80, x & 0xFF])
        return ln(len(s)) + ln(len(b)) + b + b'\0'
    b = s.encode('utf-16le')
    n = len(s)
    pre = struct.pack('<H', n) if n < 0x8000 else struct.pack('<HH', (n >> 16) | 0x8000, n & 0xFFFF)
    return pre + b + b'\0\0'


def dec(p, i):
    d = p['strings']
    o = p['offs'][i]
    if p['utf8']:
        l = d[o]
        o += 1 if not (l & 0x80) else 2
        l2 = d[o]
        o += 1
        if l2 & 0x80:
            l2 = ((l2 & 0x7f) << 8) | d[o]
            o += 1
        return d[o:o + l2].decode('utf-8', 'replace')
    l = struct.unpack_from('<H', d, o)[0]
    return d[o + 2:o + 2 + l * 2].decode('utf-16le', 'replace')


def build_pool(p):
    n = len(p['offs'])
    sc = len(p['soffs'])
    sstart = p['hs'] + 4 * n + 4 * sc
    strings = p['strings']
    while len(strings) % 4:
        strings += b'\0'
    ystart = (sstart + len(strings)) if sc else 0
    size = sstart + len(strings) + len(p['styles'])
    head = struct.pack('<HHI', 0x0001, p['hs'], size) + struct.pack('<IIIII', n, sc, p['flags'], sstart, ystart)
    head += b'\0' * (p['hs'] - len(head))
    return head + struct.pack('<%dI' % n, *p['offs']) + struct.pack('<%dI' % sc, *p['soffs']) + strings + p['styles']


def patch_arsc(d, edits, locale='ru', skip_missing=False):
    d = bytearray(d)
    tt, ths, tsz = struct.unpack_from('<HHI', d, 0)
    gp_off = ths
    pool = read_pool(d, gp_off)
    old_pool_size = pool['size']
    added = {}  # текст -> индекс

    def add(text):
        if text in added:
            return added[text]
        pool['offs'].append(len(pool['strings']))
        pool['strings'] += enc(pool, text)
        added[text] = len(pool['offs']) - 1
        return added[text]

    # найти пакет
    off = gp_off + old_pool_size
    changed = {}
    plan = []  # (абсолютное смещение u32 с индексом строки, имя) или добавление записи
    while off < len(d):
        t, hs, sz = struct.unpack_from('<HHI', d, off)
        if t == 0x0200:
            ts, _l, ks, _k = struct.unpack_from('<4I', d, off + 8 + 4 + 256)
            types = read_pool(d, off + ts)
            keys = read_pool(d, off + ks)
            kname = [dec(keys, i) for i in range(len(keys['offs']))]
            p = off + hs
            end = off + sz
            string_tid = [i + 1 for i in range(len(types['offs'])) if dec(types, i) == 'string'][0]
            default_entry_key = {}  # имя -> ключ-индекс из основного языка
            chunks = []
            while p < end:
                ct, chs, csz = struct.unpack_from('<HHI', d, p)
                if ct == 0x0201:
                    tid, flags, _r, ec, es = struct.unpack_from('<BBHII', d, p + 8)
                    if tid == string_tid:
                        cfgsz = u32(d, p + 20)
                        cfg = d[p + 20:p + 20 + cfgsz]
                        lang = cfg[8:10].rstrip(b'\0').decode('ascii', 'ignore') if cfgsz >= 12 else ''
                        reg = cfg[10:12].rstrip(b'\0').decode('ascii', 'ignore') if cfgsz >= 12 else ''
                        chunks.append((p, chs, csz, ec, es, lang, reg, flags))
                p += csz
            for (p, chs, csz, ec, es, lang, reg, flags) in chunks:
                if lang == '' and reg == '':
                    offs = struct.unpack_from('<%dI' % ec, d, p + chs)
                    for i, eo in enumerate(offs):
                        if eo != 0xFFFFFFFF:
                            key = struct.unpack_from('<I', d, p + es + eo + 4)[0]
                            default_entry_key[kname[key]] = (i, key)
            target = [c for c in chunks if c[5] == locale and c[6] == '']
            assert target, 'нет строкового раздела для языка ' + locale
            tp, chs, csz, ec, es, lang, reg, flags = target[0]
            offs = list(struct.unpack_from('<%dI' % ec, d, tp + chs))
            entry_area_end = tp + csz
            new_entries = b''
            for name, text in edits.items():
                if name not in default_entry_key:
                    if skip_missing:
                        continue
                    raise SystemExit('в основном языке нет строки ' + name)
                idx, key = default_entry_key[name]
                if offs[idx] != 0xFFFFFFFF:
                    e = tp + es + offs[idx]
                    vt = d[e + 11]
                    assert vt == 3, 'не строка: ' + name
                    struct.pack_into('<I', d, e + 12, add(text))
                    changed[name] = 'изменена'
                else:
                    rel = (entry_area_end - (tp + es)) + len(new_entries)
                    new_entries += struct.pack('<HHI', 8, 0, key) + struct.pack('<HBBI', 8, 0, 3, add(text))
                    offs[idx] = rel
                    changed[name] = 'добавлена'
            if new_entries:
                struct.pack_into('<%dI' % ec, d, tp + chs, *offs)
                d[entry_area_end:entry_area_end] = new_entries
                struct.pack_into('<I', d, tp + 4, csz + len(new_entries))
                struct.pack_into('<I', d, off + 4, sz + len(new_entries))
                struct.pack_into('<I', d, 4, len(d))
            off += struct.unpack_from('<I', d, off + 4)[0]
            continue
        off += sz
    # пул: пересобрать и вставить
    new_pool = build_pool(pool)
    d[gp_off:gp_off + old_pool_size] = new_pool
    struct.pack_into('<I', d, 4, len(d))
    return bytes(d), changed


def main():
    src, dst, edits_file = sys.argv[1:4]
    locale = sys.argv[sys.argv.index('--locale') + 1] if '--locale' in sys.argv else 'ru'
    edits = json.load(open(edits_file, encoding='utf-8'))
    zin = zipfile.ZipFile(src)
    skip = '--skip-missing' in sys.argv
    arsc, changed = patch_arsc(zin.read('resources.arsc'), edits, locale, skip)
    missing = set(edits) - set(changed)
    if missing and not skip:
        raise SystemExit('не применено: ' + ', '.join(sorted(missing)))
    with zipfile.ZipFile(dst, 'w') as zout:
        for i in zin.infolist():
            if i.filename.startswith('META-INF/') and i.filename.upper().endswith(('.SF', '.RSA', '.DSA', '.EC', '/MANIFEST.MF')):
                continue  # старая подпись снимается
            if i.filename == 'resources.arsc':
                zout.writestr(zipfile.ZipInfo('resources.arsc', date_time=i.date_time), arsc, compress_type=zipfile.ZIP_STORED)
            else:
                zout.writestr(i, zin.read(i.filename), compress_type=i.compress_type)
    print(json.dumps(changed, ensure_ascii=False))


if __name__ == '__main__':
    main()

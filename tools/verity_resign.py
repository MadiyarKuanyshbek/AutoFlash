#!/usr/bin/env python
"""Пересчёт dm-verity (версия 1, sha256) для образа system и подпись метаданных тестовым ключом AOSP.

python verity_resign.py образ.img --check      сверить: дерево и корневой хеш образа совпадают с метаданными
python verity_resign.py образ.img --resign     пересчитать дерево после правок и подписать (меняет образ на месте)
Ключ: AF_VERITY_KEY (по умолчанию C:/AF/vk/verity.pk8). Подходит только если /verity_key в образе — публичный тестовый ключ AOSP.
"""
import hashlib, os, struct, sys
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import padding

BS = 4096
META_MAGIC = 0xB001B001
META_SIZE = 32768


def find_meta(f, size, fs_end):
    f.seek(fs_end)
    tail = f.read(size - fs_end)
    i = tail.find(struct.pack('<I', META_MAGIC))
    if i < 0:
        raise SystemExit('метаданные verity не найдены')
    return fs_end + i


def parse_table(tab):
    p = tab.decode().split()
    # 1 data_dev hash_dev data_bs hash_bs data_blocks hash_start alg root salt
    return dict(ver=p[0], data_dev=p[1], hash_dev=p[2], data_bs=int(p[3]), hash_bs=int(p[4]), blocks=int(p[5]), hash_start=int(p[6]), alg=p[7], root=p[8], salt=p[9])


def build_tree(f, blocks, salt):
    """Возвращает (корневой хеш, байты дерева: верхний уровень первым)."""
    levels = []
    f.seek(0)
    cur = []
    for _ in range(blocks):
        b = f.read(BS)
        cur.append(hashlib.sha256(salt + b).digest())
    while True:
        data = b''.join(cur)
        pad = (-len(data)) % BS
        data += b'\0' * pad
        levels.append(data)
        if len(data) == BS:
            break
        cur = [hashlib.sha256(salt + data[i:i + BS]).digest() for i in range(0, len(data), BS)]
    root = hashlib.sha256(salt + levels[-1]).hexdigest()
    return root, b''.join(reversed(levels))


def main():
    img = sys.argv[1]
    mode = sys.argv[2]
    size = os.path.getsize(img)
    with open(img, 'r+b') as f:
        # размер ФС: из суперблока ext4 (блоков * 4096)
        f.seek(1024 + 4)
        fs_blocks = struct.unpack('<I', f.read(4))[0]
        fs_end = fs_blocks * BS
        moff = find_meta(f, size, fs_end)
        f.seek(moff)
        magic, ver = struct.unpack('<II', f.read(8))
        sig = f.read(256)
        tl = struct.unpack('<I', f.read(4))[0]
        tab = f.read(tl)
        t = parse_table(tab)
        assert t['blocks'] == fs_blocks and t['alg'] == 'sha256', 'неожиданная таблица'
        salt = bytes.fromhex(t['salt'])
        root, tree = build_tree(f, fs_blocks, salt)
        f.seek(fs_end)
        old = f.read(len(tree))
        print('блоков ФС:', fs_blocks, '| дерево байт:', len(tree), '| метаданные по смещению', moff, '(дерево+зазор', moff - fs_end, ')')
        print('корень в образе :', t['root'])
        print('корень пересчёт :', root)
        print('дерево совпадает с записанным:', old == tree)
        if mode == '--check':
            return
        key = serialization.load_der_private_key(open(os.environ.get('AF_VERITY_KEY', 'C:/AF/vk/verity.pk8'), 'rb').read(), None)
        new_tab = ' '.join([t['ver'], t['data_dev'], t['hash_dev'], str(t['data_bs']), str(t['hash_bs']), str(t['blocks']), str(t['hash_start']), t['alg'], root, t['salt']]).encode()
        new_sig = key.sign(new_tab, padding.PKCS1v15(), hashes.SHA256())
        meta = struct.pack('<II', META_MAGIC, 0) + new_sig + struct.pack('<I', len(new_tab)) + new_tab
        meta += b'\0' * (META_SIZE - len(meta))
        f.seek(fs_end)
        f.write(tree)
        f.seek(moff)
        f.write(meta)
        print('дерево и метаданные записаны, корень', root)


main()

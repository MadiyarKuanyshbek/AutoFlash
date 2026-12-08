#!/usr/bin/env python
"""Разбор бинарного AndroidManifest.xml из APK без Java: пакет, версия, sharedUserId, запускаемые окна, права.
Использование: python axml.py app.apk [--json]"""
import struct, sys, zipfile, json

def parse_axml(data):
    off = 8
    strings = []
    out = []
    ns_stack = []
    while off < len(data):
        t, hs, sz = struct.unpack_from('<HHI', data, off)
        if t == 0x0001:  # string pool
            n, sc, flags, sstart, ystart = struct.unpack_from('<IIIII', data, off + 8)
            utf8 = bool(flags & 0x100)
            offs = struct.unpack_from('<%dI' % n, data, off + 28)
            base = off + sstart
            for o in offs:
                p = base + o
                if utf8:
                    l = data[p]; p += 1 if not (l & 0x80) else 2
                    l2 = data[p]; p += 1
                    if l2 & 0x80:
                        l2 = ((l2 & 0x7f) << 8) | data[p]; p += 1
                    strings.append(data[p:p + l2].decode('utf-8', 'replace'))
                else:
                    l = struct.unpack_from('<H', data, p)[0]; p += 2
                    if l & 0x8000:
                        l = ((l & 0x7fff) << 16) | struct.unpack_from('<H', data, p)[0]; p += 2
                    strings.append(data[p:p + l * 2].decode('utf-16le', 'replace'))
        elif t == 0x0102:  # start element
            ln, cm = struct.unpack_from('<II', data, off + 8)
            ns, name, attrstart, attrsize, attrcount = struct.unpack_from('<iiHHH', data, off + 16)
            attrs = {}
            ap = off + 16 + attrstart
            for i in range(attrcount):
                ans, an, raw, vsz, res0, vtype, vdata = struct.unpack_from('<iiiHBBI', data, ap + i * 20)
                key = strings[an] if an >= 0 else '?'
                if raw >= 0:
                    val = strings[raw]
                elif vtype == 0x03:
                    val = strings[vdata]
                elif vtype == 0x12:
                    val = bool(vdata)
                elif vtype == 0x10:
                    val = struct.unpack('<i', struct.pack('<I', vdata))[0]
                elif vtype == 0x01:
                    val = '@0x%08x' % vdata
                else:
                    val = '0x%x' % vdata
                attrs[key] = val
            out.append(('start', strings[name], attrs))
        elif t == 0x0103:
            ln, cm = struct.unpack_from('<II', data, off + 8)
            ns, name = struct.unpack_from('<ii', data, off + 16)
            out.append(('end', strings[name], {}))
        off += sz
    return out

def summarize(apk):
    z = zipfile.ZipFile(apk)
    ev = parse_axml(z.read('AndroidManifest.xml'))
    s = {'apk': apk, 'perms': [], 'launchers': [], 'services': 0, 'receivers': 0, 'providers': 0, 'activities': 0}
    stack = []
    cur = None
    for kind, name, a in ev:
        if kind == 'start':
            stack.append(name)
            if name == 'manifest':
                s['package'] = a.get('package'); s['versionName'] = a.get('versionName'); s['versionCode'] = a.get('versionCode')
                s['sharedUserId'] = a.get('sharedUserId')
            elif name == 'uses-permission':
                s['perms'].append(a.get('name'))
            elif name == 'application':
                s['persistent'] = a.get('persistent'); s['debuggable'] = a.get('debuggable'); s['label'] = a.get('label')
                s['allowBackup'] = a.get('allowBackup'); s['usesCleartext'] = a.get('usesCleartextTraffic')
            elif name in ('activity', 'service', 'receiver', 'provider'):
                s[{'activity': 'activities', 'service': 'services', 'receiver': 'receivers', 'provider': 'providers'}[name]] += 1
                cur = a.get('name')
            elif name == 'category' and a.get('name') == 'android.intent.category.LAUNCHER':
                s['launchers'].append(cur)
        else:
            if stack: stack.pop()
    return s

if __name__ == '__main__':
    r = [summarize(a) for a in sys.argv[1:] if not a.startswith('--')]
    if '--json' in sys.argv:
        print(json.dumps(r, ensure_ascii=False, indent=1))
    else:
        for s in r:
            print(s.get('package'), s.get('versionName'), s.get('sharedUserId') or '', 'launcher' if s['launchers'] else '', len(s['perms']))

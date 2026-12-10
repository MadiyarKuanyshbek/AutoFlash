#!/usr/bin/env python
"""Автосборка: новая прошивка из копии, снятой с этой же машины.

python auto_build.py задание.json
Задание: {"backup": папка копии (с ПАСПОРТ.json), "out": новая папка, "e2fs": папка e2fsprogs,
          "apps": [{"src": apk, "sha256": "...", "name": "RuStore", "package": "ru.vk.store"}],
          "verity_key": публичный ключ AOSP (для сравнения), "verity_pk8": тестовый ключ подписи}

Что делает: копирует system, ставит русский язык и время Казахстана в build.prop, добавляет приложения,
проверяет ext4 и пересчитывает dm-verity. vendor, boot, dtbo переносятся без изменений.
Если что-то не сходится, сборка отменяется целиком: лучше не собрать, чем записать в машину негодное.
Сообщения для человека печатаются строками «STEP ...», итог одной строкой «RESULT {json}».
"""
import hashlib, json, os, re, shutil, struct, subprocess, sys, tempfile, zipfile

BS = 4096
META_MAGIC = 0xB001B001
META_SIZE = 32768
LOCALE = {"ro.product.locale": "ru-RU", "persist.sys.locale": "ru-RU", "persist.sys.language": "ru", "persist.sys.country": "RU", "persist.sys.timezone": "Asia/Aqtobe"}


class Refuse(Exception):
    pass


def say(t):
    print("STEP " + t, flush=True)


def sha256(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for b in iter(lambda: f.read(1 << 22), b""):
            h.update(b)
    return h.hexdigest()


def new_props(text):
    """Меняет значения языка и пояса в build.prop; чего нет, дописывает в конец. Остальные строки не трогаются."""
    lines = text.split("\n")
    seen = set()
    for i, line in enumerate(lines):
        key = line.split("=", 1)[0].strip()
        if key in LOCALE and not line.lstrip().startswith("#"):
            lines[i] = key + "=" + LOCALE[key]
            seen.add(key)
    while lines and lines[-1] == "":
        lines.pop()
    lines += [k + "=" + v for k, v in LOCALE.items() if k not in seen]
    return "\n".join(lines) + "\n"


class Ext4:
    def __init__(self, img, e2fs, work):
        self.img, self.e2fs, self.work = img, e2fs, work

    def cyg(self, p):
        p = os.path.abspath(p).replace("\\", "/")
        return "/cygdrive/" + p[0].lower() + p[2:]

    def arg(self, p):
        """Путь для строки сценария debugfs: в кавычках (в нём могут быть пробелы)."""
        return '"%s"' % self.cyg(p)

    def run(self, exe, *args):
        env = dict(os.environ, PATH=self.e2fs + os.pathsep + os.environ.get("PATH", ""))
        r = subprocess.run([os.path.join(self.e2fs, exe)] + list(args), capture_output=True, env=env)
        return r.returncode, r.stdout.decode("utf-8", "replace"), r.stderr.decode("utf-8", "replace")

    def query(self, command):
        return self.run("debugfs.exe", "-R", command, self.cyg(self.img))[1]

    def exists(self, path):
        return "Inode:" in self.query("stat " + path)

    def dump(self, path):
        dst = os.path.join(self.work, "dumped")
        if os.path.exists(dst):
            os.remove(dst)
        self.query('dump %s %s' % (path, self.arg(dst)))
        if not os.path.exists(dst):
            raise Refuse("не удалось прочитать %s из образа" % path)
        return open(dst, "rb").read()

    def script(self, lines):
        cmd = os.path.join(self.work, "cmds.txt")
        with open(cmd, "w", newline="\n", encoding="utf-8") as f:
            f.write("\n".join(lines) + "\n")
        code, out, err = self.run("debugfs.exe", "-w", "-f", self.cyg(cmd), self.cyg(self.img))
        bad = [l for l in err.splitlines() if re.search(r"not found|Could not|No space|No such|while |Ext2 inode|invalid", l)]
        if code != 0 or bad:
            raise Refuse("правка образа не удалась: " + ("; ".join(bad) or err)[:300])

    def fsck(self):
        code, out, err = self.run("e2fsck.exe", "-fn", self.cyg(self.img))
        if code != 0:
            raise Refuse("проверка файловой системы нашла ошибки: " + out[-300:])

    def free_bytes(self):
        out = self.run("dumpe2fs.exe", "-h", self.cyg(self.img))[1]
        m = re.search(r"Free blocks:\s+(\d+)", out)
        return int(m.group(1)) * BS if m else 0


def fs_blocks_of(f):
    f.seek(1024 + 56)
    if f.read(2) != b"\x53\xef":
        raise Refuse("образ system не в формате ext4: такой автосборщик не умеет")
    f.seek(1024 + 4)
    return struct.unpack("<I", f.read(4))[0]


def build_tree(f, blocks, salt):
    f.seek(0)
    cur = [hashlib.sha256(salt + f.read(BS)).digest() for _ in range(blocks)]
    levels = []
    while True:
        data = b"".join(cur)
        data += b"\0" * ((-len(data)) % BS)
        levels.append(data)
        if len(data) == BS:
            break
        cur = [hashlib.sha256(salt + data[i:i + BS]).digest() for i in range(0, len(data), BS)]
    return hashlib.sha256(salt + levels[-1]).hexdigest(), b"".join(reversed(levels))


def read_verity(img):
    """Метаданные dm-verity после файловой системы, либо None, если их нет."""
    with open(img, "rb") as f:
        blocks = fs_blocks_of(f)
        end = blocks * BS
        f.seek(end)
        pos, found = end, None
        while True:
            chunk = f.read(1 << 22)
            if not chunk:
                break
            i = chunk.find(struct.pack("<I", META_MAGIC))
            while i >= 0 and (pos + i) % BS:
                i = chunk.find(struct.pack("<I", META_MAGIC), i + 1)
            if i >= 0:
                found = pos + i
                break
            pos += len(chunk)
        if found is None:
            return None
        f.seek(found + 8 + 256)
        tab = f.read(struct.unpack("<I", f.read(4))[0]).decode().split()
    if len(tab) < 10 or tab[7] != "sha256" or int(tab[5]) != blocks:
        raise Refuse("защита dm-verity в непонятном формате")
    return {"offset": found, "blocks": blocks, "table": tab, "root": tab[8], "salt": bytes.fromhex(tab[9])}


def resign(img, meta, pk8):
    from cryptography.hazmat.primitives import hashes, serialization
    from cryptography.hazmat.primitives.asymmetric import padding

    with open(img, "r+b") as f:
        root, tree = build_tree(f, meta["blocks"], meta["salt"])
        tab = list(meta["table"][:10])
        tab[8] = root
        table = " ".join(tab).encode()
        key = serialization.load_der_private_key(open(pk8, "rb").read(), None)
        block = struct.pack("<II", META_MAGIC, 0) + key.sign(table, padding.PKCS1v15(), hashes.SHA256()) + struct.pack("<I", len(table)) + table
        f.seek(meta["blocks"] * BS)
        f.write(tree)
        f.seek(meta["offset"])
        f.write(block + b"\0" * (META_SIZE - len(block)))


def image_of(backup, name):
    for suffix in ("", "_a", "_b"):
        p = os.path.join(backup, name + suffix + ".img")
        if os.path.exists(p):
            return p
    return None


def build(job):
    backup, out, e2fs = job["backup"], job["out"], job["e2fs"]
    passport = json.load(open(os.path.join(backup, "ПАСПОРТ.json"), encoding="utf-8"))
    props = passport.get("props", {})
    sums = {i["file"]: i["sha256"] for i in passport.get("images", [])}
    need = {n: image_of(backup, n) for n in ("system", "vendor", "boot", "kernel", "dtb", "dtbo")}
    if not need["system"]:
        raise Refuse("в копии нет образа system: снимите копию заново")
    # На части магнитол (GS8 II V3.1) вместо boot разделы kernel и dtb
    if not need["boot"] and not need["kernel"]:
        raise Refuse("в копии нет образа ядра (boot или kernel): снимите копию заново")
    if not os.path.exists(os.path.join(e2fs, "debugfs.exe")):
        raise Refuse("не найдены инструменты ext4: " + e2fs)
    say("Проверяю копию (она же страховка для отката)")
    for n, p in need.items():
        if p and sha256(p) != sums.get(os.path.basename(p)):
            raise Refuse("копия %s не совпадает с паспортом: собирать из неё нельзя" % os.path.basename(p))
    # AVB (vbmeta): без разблокированного загрузчика изменённая система не запустится
    if any(p.startswith("vbmeta") for p in passport.get("partitions", [])) and props.get("ro.boot.verifiedbootstate", "") != "orange":
        raise Refuse("на магнитоле защита AVB (раздел vbmeta) и загрузчик закрыт: изменённая система не запустится")
    os.makedirs(out, exist_ok=False)
    try:
        return assemble(job, passport, props, need, out)
    except BaseException:
        shutil.rmtree(out, ignore_errors=True)
        raise


def assemble(job, passport, props, need, out):
    work = tempfile.mkdtemp(prefix="af_build_")
    try:
        device = passport.get("device") or props.get("ro.product.device", "")
        system = os.path.join(out, "system.img")
        say("Копирую system")
        shutil.copyfile(need["system"], system)
        fs = Ext4(system, job["e2fs"], work)
        say("Проверяю исходную файловую систему")
        fs.fsck()
        meta = read_verity(system)
        mode = props.get("ro.boot.veritymode", "")
        if meta:
            say("Проверяю защиту dm-verity на исходной копии")
            with open(system, "rb") as f:
                root, tree = build_tree(f, meta["blocks"], meta["salt"])
                f.seek(meta["blocks"] * BS)
                if root != meta["root"] or f.read(len(tree)) != tree:
                    raise Refuse("дерево dm-verity на копии не сходится: формат не тот, что мы умеем пересчитывать")
        prefix = "system/" if fs.exists("/system/build.prop") else ""
        bp = "/" + prefix + "build.prop"
        if not fs.exists(bp):
            raise Refuse("в образе нет build.prop")
        if meta and fs.exists("/verity_key"):
            if fs.dump("/verity_key") != open(job["verity_key"], "rb").read():
                raise Refuse("защита dm-verity подписана закрытым ключом производителя: изменить систему так, чтобы она запустилась, нельзя")
        elif meta and mode == "enforcing":
            raise Refuse("защита dm-verity включена, а её ключ вне образа system: переподписать нечем")
        say("Ставлю русский язык и время Казахстана")
        m = re.search(r"Mode:\s+0?([0-7]{3,4})", fs.query("stat " + bp))
        mode_bits = "010%04o" % int(m.group(1), 8) if m else "0100600"
        old = fs.dump(bp).decode("utf-8", "surrogateescape")
        text = new_props(old)
        new_bp = os.path.join(work, "build.prop")
        with open(new_bp, "wb") as f:
            f.write(text.encode("utf-8", "surrogateescape"))
        label = os.path.join(work, "label")
        with open(label, "wb") as f:
            f.write(b"u:object_r:system_file:s0\0")
        d = "/" + prefix.rstrip("/") if prefix else "/"
        fs.script(["rm " + bp, "cd " + d, "write %s build.prop" % fs.arg(new_bp), "sif build.prop mode " + mode_bits, "sif build.prop uid 0", "sif build.prop gid 0", "ea_set -f %s %s security.selinux" % (fs.arg(label), bp)])
        if fs.dump(bp) != text.encode("utf-8", "surrogateescape"):
            raise Refuse("build.prop записался не так, как задумано")
        added, skipped = [], []
        installed = set(passport.get("packages", []))
        abi = props.get("ro.product.cpu.abi", "arm64-v8a")
        for app in job.get("apps", []):
            name = app["name"]
            if app["package"] in installed or fs.exists("/%sapp/%s" % (prefix, name)):
                skipped.append(name + ": уже есть")
                continue
            if not os.path.exists(app["src"]) or sha256(app["src"]) != app["sha256"]:
                skipped.append(name + ": нет проверенного файла приложения на компьютере")
                continue
            with zipfile.ZipFile(app["src"]) as z:
                libs = [i for i in z.infolist() if i.filename.startswith("lib/%s/" % abi) and i.filename.endswith(".so")]
                has_native = any(i.filename.startswith("lib/") for i in z.infolist())
                if has_native and not libs:
                    skipped.append(name + ": не подходит к процессору " + abi)
                    continue
                size = os.path.getsize(app["src"]) + sum(i.file_size for i in libs) + 4 * 1048576
                if size > fs.free_bytes():
                    skipped.append(name + ": в разделе system не хватает места")
                    continue
                say("Добавляю " + name)
                apps_dir = "/%sapp" % prefix
                d = apps_dir + "/" + name
                lab = fs.arg(label)
                apk = os.path.join(work, name + ".apk")
                shutil.copyfile(app["src"], apk)
                lines = ["mkdir " + d, "cd " + d, "write %s %s.apk" % (fs.arg(apk), name), "sif %s.apk mode 0100644" % name, "sif %s.apk uid 0" % name, "sif %s.apk gid 0" % name, "cd " + apps_dir, "sif %s mode 040755" % name, "ea_set -f %s %s security.selinux" % (lab, d), "ea_set -f %s %s/%s.apk security.selinux" % (lab, d, name)]
                if libs:
                    sub = "arm64" if abi.startswith("arm64") else "arm"
                    ld = d + "/lib/" + sub
                    lines += ["cd " + d, "mkdir lib", "sif lib mode 040755", "cd lib", "mkdir " + sub, "sif %s mode 040755" % sub, "cd " + sub]
                    for i in libs:
                        lib = os.path.basename(i.filename)
                        tmp = os.path.join(work, lib)
                        with open(tmp, "wb") as f:
                            f.write(z.read(i))
                        lines += ["write %s %s" % (fs.arg(tmp), lib), "sif %s mode 0100644" % lib, "ea_set -f %s %s/%s security.selinux" % (lab, ld, lib)]
                    lines += ["ea_set -f %s %s/lib security.selinux" % (lab, d), "ea_set -f %s %s security.selinux" % (lab, ld)]
                fs.script(lines)
                added.append(name)
        say("Проверяю новую файловую систему")
        fs.fsck()
        if meta:
            say("Пересчитываю защиту dm-verity")
            resign(system, meta, job["verity_pk8"])
            after = read_verity(system)
            with open(system, "rb") as f:
                if build_tree(f, after["blocks"], after["salt"])[0] != after["root"]:
                    raise Refuse("пересчитанная защита не сходится")
        say("Переношу vendor и ядро без изменений")
        images = {"system": "system.img"}
        for n in ("vendor", "boot", "kernel", "dtb", "dtbo"):
            if need[n]:
                shutil.copyfile(need[n], os.path.join(out, n + ".img"))
                images[n] = n + ".img"
        say("Считаю контрольные суммы")
        hashes_ = {f: sha256(os.path.join(out, f)) for f in images.values()}
        with open(os.path.join(out, "SHA256SUMS.txt"), "w", encoding="utf-8") as f:
            f.write("".join("%s  %s\n" % (h, n) for n, h in hashes_.items()))
        done = ["русский язык по умолчанию", "время Казахстана (UTC+5)"] + ["добавлено: " + a for a in added] + (["защита dm-verity пересчитана"] if meta else [])
        info = {"device": device.lower(), "build": passport.get("build", ""), "serialno": props.get("ro.serialno", ""), "backup": job["backup"], "images": images, "added": added, "skipped": skipped, "changes": done}
        with open(os.path.join(out, "СБОРКА.json"), "w", encoding="utf-8") as f:
            json.dump(info, f, ensure_ascii=False, indent=1)
        with open(os.path.join(out, "ЧИТАЙ.txt"), "w", encoding="utf-8") as f:
            f.write("Новая прошивка из копии этой же машины (%s)\r\n\r\n" % passport.get("build", ""))
            f.write("".join("- %s\r\n" % c for c in done + ["не добавлено " + s for s in skipped]))
            f.write("\r\nСтарая прошивка для отката: %s\r\n" % job["backup"])
        return info
    finally:
        shutil.rmtree(work, ignore_errors=True)


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    try:
        info = build(json.load(open(sys.argv[1], encoding="utf-8")))
        print("RESULT " + json.dumps({"ok": True, **info}, ensure_ascii=False))
    except Refuse as e:
        print("RESULT " + json.dumps({"ok": False, "error": str(e)}, ensure_ascii=False))
    except Exception as e:  # любая неожиданность: честно сообщаем, образ уже удалён
        print("RESULT " + json.dumps({"ok": False, "error": "сборка прервана: %s: %s" % (type(e).__name__, e)}, ensure_ascii=False))

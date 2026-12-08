#!/usr/bin/env python
"""Сборка изменённой прошивки GS8 II по рецепту (JSON). Сток не трогается: образы копируются в рабочую папку.

python gs8_build.py рецепт.json

Рецепт:
{
  "name": "v2 ...", "stock_dir": "...", "out_dir": "...", "work_dir": "C:/AF/work",
  "images": ["system_a", "system_b"],                       # какие образы из стока правим
  "patch":  [{"path": "system/build.prop", "old": "...", "new": "..."}],   # замена строки ТОЙ ЖЕ длины
  "add":    [{"src": "C:/.../App.apk", "sha256": "...", "dir": "system/app/RuStore", "name": "RuStore.apk"}]
}
Инструменты: e2fsprogs для Windows (debugfs, e2fsck) из %LOCALAPPDATA%\\AutoFlash-tools\\e2fs (Cygwin, хеши сверены при скачивании).
После правок образ проверяется e2fsck: если есть ошибки, сборка отвергается.
"""
import hashlib, json, os, shutil, subprocess, sys

E2FS = os.path.join(os.environ.get("LOCALAPPDATA", ""), "AutoFlash-tools", "e2fs")
HERE = os.path.dirname(os.path.abspath(__file__))


def cyg(p):
    p = os.path.abspath(p).replace("\\", "/")
    return "/cygdrive/" + p[0].lower() + p[2:]


def run(exe, *args):
    env = dict(os.environ, PATH=E2FS + os.pathsep + os.environ["PATH"])
    r = subprocess.run([os.path.join(E2FS, exe)] + list(args), capture_output=True, env=env)
    return r.returncode, (r.stdout + r.stderr).decode("utf-8", "replace")


def sha256(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for b in iter(lambda: f.read(1 << 22), b""):
            h.update(b)
    return h.hexdigest()


def extract_libs(add, work):
    """Вынимает из APK библиотеки нужной архитектуры (по умолчанию arm64-v8a) в рабочую папку."""
    import zipfile
    abi = add["native"]
    out = os.path.join(work, "libs_" + add["name"].replace(".apk", ""))
    shutil.rmtree(out, ignore_errors=True)
    os.makedirs(out)
    res = []
    with zipfile.ZipFile(add["src"]) as z:
        for i in z.infolist():
            if i.filename.startswith("lib/%s/" % abi) and i.filename.endswith(".so"):
                dst = os.path.join(out, os.path.basename(i.filename))
                open(dst, "wb").write(z.read(i))
                res.append(dst)
    return res


def find_image(stock_dir, key):
    for root, _, files in os.walk(stock_dir):
        for f in files:
            if key in f and f.endswith(".bin"):
                return os.path.join(root, f)
    sys.exit("В стоке нет образа " + key)


def main():
    rec = json.load(open(sys.argv[1], encoding="utf-8"))
    work = rec.get("work_dir", "C:/AF/work")
    os.makedirs(work, exist_ok=True)
    os.makedirs(rec["out_dir"], exist_ok=True)
    report = {"name": rec["name"], "images": {}}
    for add in rec.get("add", []):
        if sha256(add["src"]) != add["sha256"]:
            sys.exit("Хеш файла %s не совпал с рецептом" % add["src"])
    sel = os.path.join(work, "sel.bin")
    open(sel, "wb").write(b"u:object_r:system_file:s0\0")
    for key in rec["images"]:
        src = find_image(rec["stock_dir"], key)
        stock_hash = sha256(src)
        img = os.path.join(work, key + ".img")
        shutil.copyfile(src, img)
        os.chmod(img, 0o666)
        # 1) добавление файлов (debugfs)
        lines = []
        for add in rec.get("add", []):
            libs = extract_libs(add, work) if add.get("native") else []
            d = "/" + add["dir"].strip("/")
            parent, leaf = d.rsplit("/", 1)
            lines += [
                "mkdir " + d, "cd " + d,
                "write %s %s" % (cyg(add["src"]), add["name"]),
                "sif %s mode 0100644" % add["name"], "sif %s uid 0" % add["name"], "sif %s gid 0" % add["name"],
                "cd " + parent,
                "sif %s mode 040755" % leaf, "sif %s uid 0" % leaf, "sif %s gid 0" % leaf,
                "ea_set -f %s %s security.selinux" % (cyg(sel), d),
                "ea_set -f %s %s/%s security.selinux" % (cyg(sel), d, add["name"]),
            ]
            if libs:
                # как в штатной сборке Android: нативные библиотеки лежат рядом с приложением в lib/arm64
                lines += ["cd " + d, "mkdir lib", "cd lib", "mkdir arm64", "cd arm64"]
                for lf in libs:
                    n = os.path.basename(lf)
                    lines += ["write %s %s" % (cyg(lf), n), "sif %s mode 0100644" % n, "sif %s uid 0" % n, "sif %s gid 0" % n, "ea_set -f %s %s/lib/arm64/%s security.selinux" % (cyg(sel), d, n)]
                for sub in ("", "/arm64"):
                    lines += ["cd " + d + "/lib" + sub if sub else "cd " + d]
                    leaf2 = "lib" if not sub else "arm64"
                    pdir = d if not sub else d + "/lib"
                    lines += ["cd " + pdir, "sif %s mode 040755" % leaf2, "sif %s uid 0" % leaf2, "sif %s gid 0" % leaf2, "ea_set -f %s %s/%s security.selinux" % (cyg(sel), pdir, leaf2)]
        # замена существующих файлов (например, исправленных APK): удалить, записать заново, вернуть права и метку SELinux
        reps = rec.get("replace", [])
        reps = reps.get(key, []) if isinstance(reps, dict) else reps
        for rep in reps:
            if rep.get("sha256") and sha256(rep["src"]) != rep["sha256"]:
                sys.exit("Хеш файла %s не совпал с рецептом" % rep["src"])
            full = "/" + rep["path"].strip("/")
            dr, leaf = full.rsplit("/", 1)
            lines += ["rm " + full, "cd " + dr, "write %s %s" % (cyg(rep["src"]), leaf), "sif %s mode 0100644" % leaf, "sif %s uid 0" % leaf, "sif %s gid 0" % leaf, "ea_set -f %s %s security.selinux" % (cyg(sel), full)]
        if lines:
            cmd = os.path.join(work, "cmds.txt")
            open(cmd, "w", newline="\n").write("\n".join(lines) + "\n")
            code, out = run("debugfs.exe", "-w", "-f", cyg(cmd), img)
            if "not found" in out.lower() or "error" in out.lower() and "Allocated inode" not in out:
                sys.exit("debugfs: ошибка\n" + out)
        # 2) замены строк той же длины
        for p in rec.get("patch", []):
            r = subprocess.run([sys.executable, os.path.join(HERE, "ext4_patch.py"), img, p["path"], p["old"], p["new"]], capture_output=True)
            if r.returncode != 0:
                sys.exit("Правка не удалась: " + (r.stdout + r.stderr).decode("utf-8", "replace"))
        # 3) проверка файловой системы
        code, out = run("e2fsck.exe", "-fn", img)
        if code != 0:
            sys.exit("e2fsck нашёл ошибки, образ отвергнут:\n" + out)
        summary = [l for l in out.splitlines() if "blocks" in l][-1]
        dst = os.path.join(rec["out_dir"], os.path.basename(src))
        shutil.move(img, dst)
        report["images"][key] = {"file": os.path.basename(dst), "stock_sha256": stock_hash, "sha256": sha256(dst), "e2fsck": summary.strip()}
        print(key, "готов:", summary.strip())
    report["patch"] = rec.get("patch", [])
    report["replace"] = {k2: [{k: v for k, v in a.items() if k != "src"} for a in lst] for k2, lst in rec.get("replace", {}).items()} if isinstance(rec.get("replace"), dict) else rec.get("replace", [])
    report["add"] = [{k: v for k, v in a.items() if k != "src"} for a in rec.get("add", [])]
    json.dump(report, open(os.path.join(rec["out_dir"], "ИЗМЕНЕНИЯ.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    with open(os.path.join(rec["out_dir"], "SHA256SUMS.txt"), "w", encoding="utf-8") as f:
        for k, v in report["images"].items():
            f.write("%s *%s\n" % (v["sha256"], v["file"]))


main()

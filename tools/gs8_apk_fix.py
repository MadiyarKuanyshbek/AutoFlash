#!/usr/bin/env python
"""Исправляет русские строки в системных приложениях GS8 II и подписывает их тем же платформенным ключом.

python gs8_apk_fix.py правки.json папка_результата

Берёт оригинальные APK из заводского образа (переменная AF_IMG: system_a или system_b; у каждого слота свои версии приложений) (сток не меняется), правит только resources.arsc (tools/arsc_patch.py),
выравнивает (zipalign), подписывает публичным платформенным ключом AOSP (отпечаток 27196e38…, как у оригинала),
проверяет подпись и что все прочие файлы APK совпадают с оригиналом. Нужны Java и build-tools из %LOCALAPPDATA%\\AutoFlash-tools.
"""
import glob, hashlib, json, os, subprocess, sys, zipfile

T = os.path.join(os.environ["LOCALAPPDATA"], "AutoFlash-tools")
E2 = os.path.join(T, "e2fs")
BT = os.path.join(T, "build-tools")
HERE = os.path.dirname(os.path.abspath(__file__))
KEY = os.environ.get("AF_KEYDIR", "C:/AF/dl")
PLATFORM_SHA1 = "27196e386b875e76adf700e7ea84e4c6eee33dfa"
STOCK = os.environ.get("AF_STOCK", "C:/Users/madia/Documents/AutoFlash/12 Сток (не менять)/GAC GS8 II")
ENV = dict(os.environ, PATH=E2 + os.pathsep + os.path.join(T, "jdk", "bin") + os.pathsep + os.environ["PATH"], JAVA_HOME=os.path.join(T, "jdk"))


def cert_sha1(apk):
    z = zipfile.ZipFile(apk)
    for n in z.namelist():
        if n.startswith("META-INF/") and n.upper().endswith((".RSA", ".DSA", ".EC")):
            d = z.read(n)
            j = 0
            while True:
                j = d.find(b"\x30\x82", j)
                if j < 0:
                    break
                ln = int.from_bytes(d[j + 2:j + 4], "big")
                body = d[j:j + 4 + ln]
                if body[4:6] == b"\x30\x82" and b"\xa0\x03\x02\x01\x02" in body[8:20]:
                    return hashlib.sha1(body).hexdigest()
                j += 2
    return None


def main():
    edits = json.load(open(sys.argv[1], encoding="utf-8"))
    out = sys.argv[2]
    os.makedirs(out, exist_ok=True)
    which = os.environ.get("AF_IMG", "system_a")
    img = [f for f in glob.glob(os.path.join(STOCK, "**", "*" + which + "*"), recursive=True) if f.endswith(".bin")][0]
    work = os.path.join(out, "_work")
    os.makedirs(work, exist_ok=True)
    report = {}
    for app, ed in edits.items():
        orig = os.path.join(work, app + ".orig.apk")
        r = subprocess.run([os.path.join(E2, "debugfs.exe"), "-R", "dump /system/priv-app/%s/%s.apk %s" % (app, app, orig), img], capture_output=True, env=ENV)
        if not os.path.exists(orig):
            sys.exit("Не удалось достать %s из стока" % app)
        if cert_sha1(orig) != PLATFORM_SHA1:
            sys.exit("%s подписан не платформенным ключом AOSP: переподписывать нельзя" % app)
        ej = os.path.join(work, app + ".json")
        json.dump(ed, open(ej, "w", encoding="utf-8"), ensure_ascii=False)
        unsigned = os.path.join(work, app + ".unsigned.apk")
        subprocess.run([sys.executable, os.path.join(HERE, "arsc_patch.py"), orig, unsigned, ej, "--skip-missing"], check=True, env=dict(ENV, PYTHONIOENCODING="utf-8"))
        aligned = os.path.join(work, app + ".aligned.apk")
        if os.path.exists(aligned):
            os.remove(aligned)
        subprocess.run([os.path.join(BT, "zipalign.exe"), "-p", "-f", "4", unsigned, aligned], check=True)
        final = os.path.join(out, app + ".apk")
        if os.path.exists(final):
            os.remove(final)
        subprocess.run([os.path.join(BT, "apksigner.bat"), "sign", "--key", KEY + "/platform.pk8", "--cert", KEY + "/platform.x509.pem", "--v1-signing-enabled", "true", "--v2-signing-enabled", "true", "--v3-signing-enabled", "false", "--min-sdk-version", "21", "--out", final, aligned], check=True, env=ENV, shell=True)
        v = subprocess.run([os.path.join(BT, "apksigner.bat"), "verify", "-v", final], capture_output=True, env=ENV, shell=True, text=True)
        if "Verifies" not in v.stdout:
            sys.exit("Подпись %s не прошла проверку: %s" % (app, v.stdout + v.stderr))
        if cert_sha1(final) != PLATFORM_SHA1:
            sys.exit("Отпечаток сертификата %s не совпал с оригиналом" % app)
        za, zb = zipfile.ZipFile(orig), zipfile.ZipFile(final)
        diff = [n for n in za.namelist() if not n.startswith("META-INF/") and (n not in zb.namelist() or za.read(n) != zb.read(n))]
        if diff != ["resources.arsc"]:
            sys.exit("%s: изменилось не только resources.arsc: %s" % (app, diff[:5]))
        h = hashlib.sha256(open(final, "rb").read()).hexdigest()
        report[app] = {"file": final, "sha256": h, "strings": len(ed), "cert_sha1": PLATFORM_SHA1, "only_resources_arsc_changed": True}
        print(app, "OK", len(ed), "строк", h[:12])
    json.dump(report, open(os.path.join(out, "report.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)


main()

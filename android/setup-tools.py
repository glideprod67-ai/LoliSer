#!/usr/bin/env python3
"""Скачивает инструменты для сборки APK без Android Studio.

Нужен только python3 + java (openjdk 17+). Всё складывается в TOOLS:
  tx/            aapt2 из Termux (Android-бинарник, работает внутри proot)
  android.jar    эталонные классы Android 14 для javac и d8
  r8.jar         d8 — компилятор .class -> classes.dex
  apksigner.jar  подпись APK (v1 + v2 + v3)
"""
import gzip
import io
import os
import sys
import tarfile
import urllib.request

TOOLS = sys.argv[1] if len(sys.argv) > 1 else '/root/.loliser-android'
TERMUX = 'https://packages.termux.dev/apt/termux-main/'
R8_VERSION = '8.13.25'
ANDROID_JAR = 'https://raw.githubusercontent.com/Sable/android-platforms/master/android-34/android.jar'


def fetch(url, dest):
    if os.path.exists(dest) and os.path.getsize(dest) > 0:
        return
    print('  скачиваем', url.rsplit('/', 1)[-1])
    tmp = dest + '.part'
    with urllib.request.urlopen(url, timeout=180) as r, open(tmp, 'wb') as f:
        while True:
            chunk = r.read(1 << 16)
            if not chunk:
                break
            f.write(chunk)
    os.replace(tmp, dest)


def extract_tar(raw, tx):
    mode = 'r:xz' if raw[:6] == b'\xfd7zXZ\x00' else 'r:gz'
    with tarfile.open(fileobj=io.BytesIO(raw), mode=mode) as tf:
        for m in tf.getmembers():
            if '/usr/' not in m.name:
                continue
            rel = m.name.split('/usr/', 1)[1]
            if not rel or m.isdir():
                continue
            m.name = rel
            try:
                tf.extract(m, tx, filter='data')
            except TypeError:
                tf.extract(m, tx)


def deb_data(path):
    with open(path, 'rb') as f:
        assert f.read(8) == b'!<arch>\n'
        while True:
            hdr = f.read(60)
            if len(hdr) < 60:
                break
            name = hdr[:16].decode().strip().rstrip('/')
            size = int(hdr[48:58].decode().strip())
            data = f.read(size)
            if size % 2:
                f.read(1)
            if name.startswith('data.tar'):
                return data
    raise RuntimeError('в %s нет data.tar' % path)


def main():
    os.makedirs(TOOLS, exist_ok=True)
    tx = os.path.join(TOOLS, 'tx')
    debs = os.path.join(TOOLS, 'debs')
    os.makedirs(debs, exist_ok=True)
    os.makedirs(os.path.join(tx, 'bin'), exist_ok=True)
    os.makedirs(os.path.join(tx, 'lib'), exist_ok=True)
    os.makedirs(os.path.join(tx, 'share', 'java'), exist_ok=True)

    # 1. Индекс пакетов Termux -> все зависимости aapt2
    idx = os.path.join(TOOLS, 'Packages.gz')
    fetch(TERMUX + 'dists/stable/main/binary-aarch64/Packages.gz', idx)
    pkgs = {}
    for block in gzip.open(idx, 'rt', errors='replace').read().split('\n\n'):
        d = {}
        for line in block.split('\n'):
            if ': ' in line and not line.startswith(' '):
                k, v = line.split(': ', 1)
                d[k] = v
        if d.get('Package'):
            pkgs[d['Package']] = d

    need, queue = [], ['aapt2']
    while queue:
        n = queue.pop(0)
        if n in need or n not in pkgs:
            continue
        need.append(n)
        for part in pkgs[n].get('Depends', '').split(','):
            dep = part.strip().split(' ')[0].split('(')[0]
            if dep:
                queue.append(dep)

    # 2. aapt2 и его библиотеки (libc++ кладём первым)
    need.sort(key=lambda n: (n != 'libc++', n))
    for n in need:
        deb = os.path.join(debs, n + '.deb')
        print('пакет Termux:', n)
        fetch(TERMUX + pkgs[n]['Filename'], deb)
        extract_tar(deb_data(deb), tx)
    os.chmod(os.path.join(tx, 'bin', 'aapt2'), 0o755)

    # 3. android.jar, r8 (d8), apksigner
    fetch(ANDROID_JAR, os.path.join(TOOLS, 'android.jar'))
    fetch('https://maven.google.com/com/android/tools/r8/%s/r8-%s.jar' % (R8_VERSION, R8_VERSION),
          os.path.join(TOOLS, 'r8.jar'))
    fetch(TERMUX + pkgs['apksigner']['Filename'], os.path.join(debs, 'apksigner.deb'))
    raw = deb_data(os.path.join(debs, 'apksigner.deb'))
    with tarfile.open(fileobj=io.BytesIO(raw), mode='r:xz') as tf:
        for m in tf.getmembers():
            if m.name.endswith('apksigner.jar'):
                with open(os.path.join(TOOLS, 'apksigner.jar'), 'wb') as out:
                    out.write(tf.extractfile(m).read())
    print('Инструменты готовы:', TOOLS)


if __name__ == '__main__':
    main()

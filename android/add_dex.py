#!/usr/bin/env python3
"""Добавляет classes.dex в APK, собранный aapt2 link.

classes.dex кладётся первым (как это делает современная сборка), а resources.arsc
остаётся несжатым и выровненным по 4 байта — иначе Android 11+ откажется ставить APK.
"""
import struct
import sys
import zipfile


def main():
    src, dex_path, dst = sys.argv[1], sys.argv[2], sys.argv[3]
    with open(dex_path, 'rb') as f:
        dex = f.read()
    with zipfile.ZipFile(src) as zin, zipfile.ZipFile(dst, 'w') as zout:
        info = zipfile.ZipInfo('classes.dex', date_time=(2026, 1, 1, 0, 0, 0))
        info.compress_type = zipfile.ZIP_DEFLATED
        info.external_attr = 0o644 << 16
        zout.writestr(info, dex)
        for item in zin.infolist():
            if item.filename == 'classes.dex':
                continue
            data = zin.read(item.filename)
            zi = zipfile.ZipInfo(item.filename, date_time=item.date_time)
            zi.create_system = item.create_system
            zi.external_attr = item.external_attr
            zi.internal_attr = item.internal_attr
            if item.filename == 'resources.arsc':
                zi.compress_type = zipfile.ZIP_STORED
                # Выравниваем начало данных на 4 байта через пустое extra-поле.
                offset = zout.fp.tell()
                name_len = len(item.filename.encode('utf-8'))
                pad = (-(offset + 30 + name_len + 4)) % 4
                zi.extra = struct.pack('<HH', 0, pad) + b'\x00' * pad
            else:
                zi.compress_type = item.compress_type
            zout.writestr(zi, data)
    print('classes.dex добавлен:', dst)


if __name__ == '__main__':
    main()

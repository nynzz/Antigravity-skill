#!/usr/bin/env python3
# Placeholder: split audio jadi stem dengan Demucs.
# Ganti isi main() sesuai kebutuhan (demucs / spleeter / custom).
import subprocess, sys, os

def main(audio, out_dir='output'):
    os.makedirs(out_dir, exist_ok=True)
    # TODO: jalankan demucs --mp3 inp.mp3 -o output
    print('audio-split placeholder. ganti dengan panggilan demucs.')
    print('contoh: demucs --two-stems=vocals ' + audio + ' -o ' + out_dir)

if __name__ == '__main__':
    main(sys.argv[1] if len(sys.argv)>1 else 'lagu.mp3')

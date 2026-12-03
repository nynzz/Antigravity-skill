#!/usr/bin/env python3
"""
Beat / onset analysis for jj-edit.
Usage: python beat.py <audio> <out.json> [--bpm-min 60] [--bpm-max 200]

Prefers librosa (accurate beat tracking); falls back to numpy spectral-flux.
Output JSON:
{
  bpm, duration,
  beats: [t...],          # beat times (sec)
  downbeats: [t...],      # every 4th beat (bar starts)
  onsets: [t...],         # transient peaks
  sections: [{start,end,level}],   # low/high energy (intro vs drop)
  energy: [{t,e}...]      # RMS curve (sampled)
}
"""
import sys, json, wave
import numpy as np

def read_wav(path):
    with wave.open(path, 'rb') as w:
        n, sr, ch, sw = w.getnframes(), w.getframerate(), w.getnchannels(), w.getsampwidth()
        raw = w.readframes(n)
    if sw == 2:
        x = np.frombuffer(raw, dtype=np.int16).astype(np.float32) / 32768.0
    elif sw == 1:
        x = (np.frombuffer(raw, dtype=np.uint8).astype(np.float32) - 128) / 128.0
    else:
        x = np.frombuffer(raw, dtype=np.int32).astype(np.float32) / 2147483648.0
    if ch > 1:
        x = x.reshape(-1, ch).mean(axis=1)
    return x, sr

def energy_sections(x, sr, win=0.5):
    w = int(sr * win)
    n = len(x) // w
    if n < 1:
        return [], []
    rms = np.array([np.sqrt(np.mean(x[i*w:(i+1)*w]**2)) for i in range(n)])
    if len(rms) >= 3:
        rms = np.convolve(rms, np.ones(3)/3, mode='same')
    thr = rms.mean()
    secs, cur, start = [], None, 0.0
    for i, e in enumerate(rms):
        level = 'high' if e > thr else 'low'
        t = i * win
        if level != cur:
            if cur is not None:
                secs.append({'start': round(start,2), 'end': round(t,2), 'level': cur})
            cur, start = level, t
    secs.append({'start': round(start,2), 'end': round(n*win,2), 'level': cur})
    curve = [{'t': round(i*win,2), 'e': round(float(e),3)} for i, e in enumerate(rms)]
    return secs, curve

def analyze_librosa(path):
    import librosa
    y, sr = librosa.load(path, sr=22050, mono=True)
    tempo, beat_frames = librosa.beat.beat_track(y=y, sr=sr, units='frames')
    beats = librosa.frames_to_time(beat_frames, sr=sr).tolist()
    onset_env = librosa.onset.onset_strength(y=y, sr=sr)
    onsets = librosa.frames_to_time(librosa.onset.onset_detect(onset_envelope=onset_env, sr=sr), sr=sr).tolist()
    bpm = float(tempo) if np.isscalar(tempo) else float(tempo[0])
    while bpm < 85: bpm *= 2
    while bpm > 175: bpm /= 2
    downbeats = beats[::4]
    return {
        'bpm': round(bpm, 2),
        'duration': round(float(librosa.get_duration(y=y, sr=sr)), 3),
        'beats': [round(b,3) for b in beats],
        'downbeats': [round(b,3) for b in downbeats],
        'onsets': [round(o,3) for o in onsets][:800],
        'engine': 'librosa',
    }

def analyze_numpy(path):
    x, sr = read_wav(path)
    n_fft, hop = 1024, 256
    window = np.hanning(n_fft).astype(np.float32)
    n_frames = 1 + (len(x) - n_fft) // hop
    idx = np.arange(n_fft)[None, :] + hop * np.arange(n_frames)[:, None]
    mag = np.abs(np.fft.rfft(x[idx] * window, axis=1)).astype(np.float32)
    diff = np.diff(mag, axis=0); diff[diff < 0] = 0
    flux = diff.sum(axis=1)
    if flux.max() > 0: flux = flux / flux.max()
    env = flux - flux.mean()
    ac = np.correlate(env, env, mode='full')[len(env)-1:]
    if ac[0] > 0: ac = ac / ac[0]
    fps = sr / hop
    min_lag, max_lag = int(fps*60/200), int(fps*60/60)
    max_lag = min(max_lag, len(ac)-1)
    lag = int(np.argmax(ac[min_lag:max_lag])) + min_lag
    bpm = 60.0*fps/lag
    while bpm < 85: bpm *= 2
    while bpm > 175: bpm /= 2
    # beats via phase search
    period = 60.0/bpm; dur = len(flux)/fps
    best_phase, best = 0.0, -1
    for ph in np.linspace(0, period, 48, endpoint=False):
        t, sc = ph, 0.0
        while t < dur:
            i = int(t*fps)
            if 0 <= i < len(flux): sc += flux[max(0,i-1):i+2].max()
            t += period
        if sc > best: best, best_phase = sc, ph
    beats, t = [], best_phase
    while t < dur:
        beats.append(round(float(t),3)); t += period
    thr = flux.mean() + 0.3*flux.std()
    onsets = [round(i/fps,3) for i in range(1,len(flux)-1) if flux[i] > thr and flux[i] >= flux[i-1] and flux[i] > flux[i+1]]
    return {
        'bpm': round(float(bpm),2), 'duration': round(len(x)/sr,3),
        'beats': beats, 'downbeats': beats[::4],
        'onsets': onsets[:800], 'engine': 'numpy',
    }

def main():
    path, out = sys.argv[1], sys.argv[2]
    try:
        res = analyze_librosa(path)
    except Exception as e:
        print(f'[beat] librosa unavailable ({e}), using numpy', file=sys.stderr)
        res = analyze_numpy(path)
    x, sr = read_wav(path)
    secs, curve = energy_sections(x, sr)
    res['sections'] = secs
    res['energy'] = curve[:3000]
    with open(out, 'w') as f:
        json.dump(res, f, ensure_ascii=False)
    print(f'[beat] engine={res["engine"]} bpm={res["bpm"]} beats={len(res["beats"])} -> {out}')

if __name__ == '__main__':
    main()

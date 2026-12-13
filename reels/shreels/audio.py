"""Voice and original background music for the reels.

Voice: Kokoro-82M (Apache-2.0 weights, kokoro-onnx MIT) for the languages it speaks; it
sounds much more like a person talking. Piper (free) stays as the fallback and for the
languages Kokoro does not speak (Telugu, Tamil, Arabic, ...).
Music: synthesised here from sine waves and noise, so it is our own and never matches
anyone's song (no Content ID claims).
"""
import json
import os
import subprocess
import sys
import urllib.request
import wave

import numpy as np

SR = 44100
CACHE = os.environ.get('SH_REELS_VOICES', os.path.join(os.path.expanduser('~'), '.cache', 'sh-reels', 'voices'))
HF = 'https://huggingface.co/rhasspy/piper-voices/resolve/main/'

# One clear voice per language (Piper voice ids). Indian languages first.
VOICES = {
    'en': 'en/en_US/ryan/high/en_US-ryan-high',
    'en_alt': 'en/en_GB/alan/medium/en_GB-alan-medium',
    'hi': 'hi/hi_IN/rohan/medium/hi_IN-rohan-medium',
    'te': 'te/te_IN/venkatesh/medium/te_IN-venkatesh-medium',
    'ml': 'ml/ml_IN/arjun/medium/ml_IN-arjun-medium',
    'ne': 'ne/ne_NP/google/medium/ne_NP-google-medium',
    'es': 'es/es_MX/claude/high/es_MX-claude-high',
    'fr': 'fr/fr_FR/siwis/medium/fr_FR-siwis-medium',
    'de': 'de/de_DE/thorsten/high/de_DE-thorsten-high',
    'pt': 'pt/pt_BR/faber/medium/pt_BR-faber-medium',
    'ar': 'ar/ar_JO/kareem/medium/ar_JO-kareem-medium',
    'ru': 'ru/ru_RU/dmitri/medium/ru_RU-dmitri-medium',
    'it': 'it/it_IT/paola/medium/it_IT-paola-medium',
    'nl': 'nl/nl_NL/mls/medium/nl_NL-mls-medium',
    'tr': 'tr/tr_TR/dfki/medium/tr_TR-dfki-medium',
    'sw': 'sw/sw_CD/lanfrica/medium/sw_CD-lanfrica-medium',
    'vi': 'vi/vi_VN/vais1000/medium/vi_VN-vais1000-medium',
    'zh': 'zh/zh_CN/huayan/medium/zh_CN-huayan-medium',
    'pl': 'pl/pl_PL/darkman/medium/pl_PL-darkman-medium',
    'uk': 'uk/uk_UA/ukrainian_tts/medium/uk_UA-ukrainian_tts-medium',
    'id': 'id/id_ID/news_tts/medium/id_ID-news_tts-medium',
}


# ---------- Kokoro (natural voice) ----------
KOKORO_URL = 'https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/'
KCACHE = os.environ.get('SH_REELS_KOKORO', os.path.join(os.path.expanduser('~'), '.cache', 'sh-reels', 'kokoro'))
# reel voice key -> (Kokoro voice, espeak language)
KOKORO_VOICES = {
    'en': ('am_fenrir', 'en-us'),        # lively male, app tours and news
    'en_story': ('bm_george', 'en-gb'),  # warm storyteller, history and records
    'en_f': ('af_heart', 'en-us'),
    'es': ('em_alex', 'es'),
    'fr': ('ff_siwis', 'fr-fr'),
    'hi': ('hm_omega', 'hi'),
    'it': ('im_nicola', 'it'),
    'pt': ('pm_alex', 'pt-br'),
}
_kokoro = None


def _kokoro_model():
    global _kokoro
    if _kokoro is None:
        from kokoro_onnx import Kokoro
        os.makedirs(KCACHE, exist_ok=True)
        files = []
        for name in ('kokoro-v1.0.onnx', 'voices-v1.0.bin'):
            dst = os.path.join(KCACHE, name)
            if not os.path.exists(dst):
                urllib.request.urlretrieve(KOKORO_URL + name, dst + '.part')
                os.replace(dst + '.part', dst)
            files.append(dst)
        _kokoro = Kokoro(*files)
    return _kokoro


def kokoro_ok(key):
    if key not in KOKORO_VOICES or os.environ.get('SH_REELS_NO_KOKORO'):
        return False
    try:
        _kokoro_model()
        return True
    except Exception as e:
        print(f'[voice] kokoro unavailable ({e.__class__.__name__}: {e}); using Piper', file=sys.stderr)
        return False


def _tidy(a, sr):
    if sr != SR:
        x = np.linspace(0, len(a) - 1, int(len(a) * SR / sr))
        a = np.interp(x, np.arange(len(a)), a)
    a = np.asarray(a, np.float32)
    nz = np.where(np.abs(a) > 0.01)[0]
    if len(nz):
        a = a[max(0, nz[0] - 800): nz[-1] + 2400]
    peak = float(np.max(np.abs(a))) or 1.0
    return (a / peak * 0.89).astype(np.float32)


def _download_voice(key):
    vid = VOICES.get(key) or VOICES['en']
    name = vid.split('/')[-1]
    os.makedirs(CACHE, exist_ok=True)
    model = os.path.join(CACHE, name + '.onnx')
    for suffix in ('.onnx.json', '.onnx'):
        dst = os.path.join(CACHE, name + suffix)
        if not os.path.exists(dst):
            urllib.request.urlretrieve(HF + vid + suffix, dst + '.part')
            os.replace(dst + '.part', dst)
    return model


def voice_available(key):
    if kokoro_ok(key):
        return True
    try:
        _download_voice(key)
        return True
    except Exception as e:  # offline sandbox: render a silent preview instead
        print(f'[voice] {key} unavailable ({e.__class__.__name__}); silent preview', file=sys.stderr)
        return False


def read_wav(path):
    with wave.open(path) as w:
        sr, n, ch = w.getframerate(), w.getnframes(), w.getnchannels()
        a = np.frombuffer(w.readframes(n), dtype=np.int16).astype(np.float32) / 32768
    if ch > 1:
        a = a.reshape(-1, ch).mean(1)
    if sr != SR:
        x = np.linspace(0, len(a) - 1, int(len(a) * SR / sr))
        a = np.interp(x, np.arange(len(a)), a).astype(np.float32)
    return a


def speak(key, text, out_wav, rate=0.92, speed=1.0):
    """Synthesize one line; returns mono float32 at 44.1 kHz. Kokoro where it can, else Piper."""
    if kokoro_ok(key):
        v, lang = KOKORO_VOICES[key]
        a, sr = _kokoro_model().create(text, voice=v, speed=speed, lang=lang)
        return _tidy(a, sr)
    if key not in VOICES:
        key = key.split('_')[0]
    model = _download_voice(key)
    cmd = [sys.executable, '-m', 'piper', '-m', model, '-f', out_wav, '--length-scale', str(rate), '--sentence-silence', '0.15']
    p = subprocess.run(cmd, input=text.encode('utf-8'), capture_output=True, timeout=180)
    if p.returncode != 0 or not os.path.exists(out_wav):
        raise RuntimeError('piper failed: ' + p.stderr.decode('utf-8', 'ignore')[-400:])
    a = read_wav(out_wav)
    # trim leading/trailing silence, normalise to -1 dBFS peak
    nz = np.where(np.abs(a) > 0.01)[0]
    if len(nz):
        a = a[max(0, nz[0] - 800): nz[-1] + 2400]
    peak = float(np.max(np.abs(a))) or 1.0
    return (a / peak * 0.89).astype(np.float32)


def estimate_seconds(text):
    """Duration guess for silent previews (about 15 characters a second)."""
    return max(1.6, len(text) / 15.0)


# ---------- music ----------
STYLES = {
    # bpm, root Hz, chord offsets (semitones), brightness
    'news': (112, 55.0, [0, 0, 5, 3], 0.9),
    'record': (84, 49.0, [0, 8, 3, 10], 0.6),
    'onthisday': (92, 52.0, [0, 9, 5, 7], 0.55),
    'top3': (124, 61.7, [0, 3, 10, 8], 1.0),
    'module': (100, 65.4, [0, 5, 9, 7], 0.8),
    'promo': (118, 58.3, [0, 7, 9, 5], 1.0),
    'tour': (104, 58.3, [0, 5, 7, 3], 0.85),
}


def _env(n, attack, decay):
    t = np.arange(n) / SR
    return np.minimum(1, t / max(attack, 1e-4)) * np.exp(-t / decay)


def music(style, seconds, seed=7):
    bpm, root, prog, bright = STYLES.get(style, STYLES['news'])
    rng = np.random.default_rng(seed)
    n = int(seconds * SR) + SR
    out = np.zeros((n, 2), np.float32)
    beat = 60.0 / bpm
    bar = beat * 4
    t_all = np.arange(n) / SR
    # pad chords (soft saw-ish via a few harmonics), one chord per bar
    for b in range(int(seconds / bar) + 2):
        semi = prog[b % len(prog)]
        f0 = root * 4 * 2 ** (semi / 12)
        s0, s1 = int(b * bar * SR), int((b + 1) * bar * SR)
        if s0 >= n:
            break
        s1 = min(s1, n)
        tt = t_all[s0:s1] - b * bar
        env = np.minimum(1, tt / 0.4) * np.minimum(1, (bar - tt) / 0.3)
        sig = np.zeros_like(tt)
        for k, ratio in enumerate([1, 1.26, 1.5, 2.0]):  # major-ish stack
            if style in ('record', 'top3') and k == 1:
                ratio = 1.19  # minor third for darker styles
            for h in (1, 2, 3):
                sig += np.sin(2 * np.pi * f0 * ratio * h * tt + k) / (h * 1.6)
        sig *= env * 0.035 * bright
        out[s0:s1, 0] += sig
        out[s0:s1, 1] += np.roll(sig, 90)
        # bass on each beat
        for q in range(4):
            q0 = s0 + int(q * beat * SR)
            m = min(int(beat * SR * .9), n - q0)
            if m <= 0:
                continue
            tb = np.arange(m) / SR
            bass = np.sin(2 * np.pi * root * 2 ** (semi / 12) * tb) * _env(m, 0.005, 0.25) * 0.22
            out[q0:q0 + m] += bass[:, None]
    # drums
    steps = int(seconds / (beat / 2)) + 4
    for i in range(steps):
        s = int(i * beat / 2 * SR)
        if s >= n:
            break
        if i % 4 == 0 or (style in ('top3', 'promo') and i % 8 == 6):  # kick
            m = min(int(0.3 * SR), n - s)
            tk = np.arange(m) / SR
            f = 120 * np.exp(-tk * 18) + 45
            out[s:s + m] += (np.sin(2 * np.pi * np.cumsum(f) / SR) * _env(m, 0.002, 0.12) * 0.55)[:, None]
        if i % 4 == 2:  # clap / snare
            m = min(int(0.22 * SR), n - s)
            sn = rng.standard_normal(m) * _env(m, 0.001, 0.06) * 0.18
            out[s:s + m, 0] += sn
            out[s:s + m, 1] += sn * .9
        if style != 'record' or i % 2 == 0:  # hats
            m = min(int(0.05 * SR), n - s)
            hh = np.diff(rng.standard_normal(m + 1)) * _env(m, 0.0005, 0.012) * 0.05 * bright
            out[s:s + m, 0] += hh * (0.7 if i % 2 else 1)
            out[s:s + m, 1] += hh * (1 if i % 2 else 0.7)
    out = out[:int(seconds * SR)]
    # fades
    f = int(0.6 * SR)
    out[:f] *= np.linspace(0, 1, f)[:, None]
    out[-int(1.2 * SR):] *= np.linspace(1, 0, int(1.2 * SR))[:, None]
    peak = float(np.max(np.abs(out))) or 1
    return out / peak * 0.8


def sfx_whoosh(seconds=0.5, seed=3):
    rng = np.random.default_rng(seed)
    n = int(seconds * SR)
    noise = rng.standard_normal(n)
    # band-ish: smooth then emphasise rising envelope
    k = 30
    noise = np.convolve(noise, np.ones(k) / k, mode='same')
    env = np.sin(np.linspace(0, np.pi, n)) ** 2
    s = noise * env
    return (s / (np.max(np.abs(s)) or 1) * 0.5).astype(np.float32)


def mix_track(seconds, voice_clips, style, hits=()):
    """voice_clips: [(start_s, mono np.array)], hits: start times for whooshes. Returns stereo float32."""
    bed = music(style, seconds)
    n = len(bed)
    voice = np.zeros(n, np.float32)
    for st, clip in voice_clips:
        s = int(st * SR)
        m = min(len(clip), n - s)
        if m > 0:
            voice[s:s + m] += clip[:m]
    # duck music under voice (smoothed envelope)
    env = np.abs(voice)
    win = int(0.25 * SR)
    env = np.convolve(env, np.ones(win) / win, mode='same')
    duck = np.where(env > 0.01, 0.16, 0.42).astype(np.float32)
    duck = np.convolve(duck, np.ones(win) / win, mode='same')
    out = bed * duck[:, None] + voice[:, None] * 0.95
    wh = sfx_whoosh()
    for h in hits:
        s = int(h * SR)
        m = min(len(wh), n - s)
        if m > 0 and s >= 0:
            out[s:s + m] += wh[:m, None] * 0.35
    peak = float(np.max(np.abs(out))) or 1
    if peak > 0.98:
        out = out / peak * 0.98
    return out


def write_wav(path, stereo):
    a = (np.clip(stereo, -1, 1) * 32767).astype(np.int16)
    with wave.open(path, 'wb') as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(a.tobytes())

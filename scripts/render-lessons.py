#!/usr/bin/env python3
"""Render the original ServerLab lesson cards, synthetic narration, and captions."""
import json
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import subprocess as sp
import tempfile
import textwrap
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]
LESSONS = ROOT / "site" / "lessons"
MEDIA = LESSONS / "media"
MEDIA.mkdir(exist_ok=True)
FONTS = Path("/usr/share/fonts/truetype/dejavu")

def font(name, size):
    return ImageFont.truetype(str(FONTS / f"DejaVu{name}.ttf"), size)

def render_card(item, beat, out):
    im = Image.new("RGB", (768, 432), "#101814")
    d = ImageDraw.Draw(im)
    for x in range(0, 768, 32):
        d.line((x, 0, x, 432), fill="#18231d")
    for y in range(0, 432, 32):
        d.line((0, y, 768, y), fill="#18231d")
    d.rounded_rectangle((25, 26, 743, 405), radius=18, fill="#15211b", outline="#34483b", width=2)
    d.text((49, 47), "SERVERLAB  /  LEARN", font=font("SansMono-Bold", 15), fill="#baff98")
    d.text((710, 47), f"{beat + 1:02d} / 03", font=font("SansMono", 15), fill="#a7c1ae", anchor="ra")
    d.line((48, 78, 712, 78), fill="#34483b", width=2)
    d.text((49, 102), (item.get("code", "FOUNDATIONS") + "  /  " + item["track"]).upper(),
           font=font("SansMono-Bold", 13), fill="#ffce87")
    title, _, command = item["concepts"][beat]
    d.text((48, 131), title, font=font("Sans-Bold", 32), fill="#f0f7ee")
    d.rounded_rectangle((48, 194, 720, 328), radius=11, fill="#0b120e", outline="#345140", width=2)
    wrapped = [part for line in command.splitlines() for part in textwrap.wrap(line, width=61)]
    for n, line in enumerate(wrapped[:4]):
        d.text((68, 211 + 26*n), line, font=font("SansMono", 17), fill="#baff98")
    d.text((49, 360), item["title"], font=font("Sans", 16), fill="#d4e4d7")
    for n in range(3):
        x = 545 + n * 58
        d.rounded_rectangle((x, 368, x + 49, 373), radius=2, fill="#baff98" if n <= beat else "#36493d")
    im.save(out)

def ff(*args):
    sp.run(["ffmpeg","-hide_banner","-loglevel","error","-y",*map(str,args)], check=True)

def stamp(seconds):
    ms = round(seconds * 1000)
    return f"{ms // 3600000:02}:{ms // 60000 % 60:02}:{ms // 1000 % 60:02}.{ms % 1000:03}"

def render(item):
    ident = item["id"]
    with tempfile.TemporaryDirectory() as work:
        work = Path(work)
        cues = ["WEBVTT\n"]
        start = 0
        for n, speech in enumerate(item["narration"]):
            card = work / f"{n}.png"
            render_card(item, n, card)
            if n == 0:
                Image.open(card).save(MEDIA / f"{ident}.jpg", quality=81, optimize=True)
            (work / "line.txt").write_text(speech, encoding="utf-8")
            wav = work / "voice.wav"
            ff("-f","lavfi","-i",f"flite=textfile={work / 'line.txt'}:voice=slt","-af","apad=pad_dur=0.5",wav)
            duration = float(sp.check_output(["ffprobe","-v","error","-show_entries","format=duration","-of","csv=p=0",str(wav)],text=True))
            # Frame-aligned duration to keep caption cue boundaries stable after concatenation.
            duration = (int(duration * 12) + 1) / 12
            ff("-loop","1","-framerate","12","-i",card,"-i",wav,"-t",f"{duration:.3f}",
               "-af","apad","-c:v","libx264","-threads:v","1","-tune","stillimage","-crf","29",
               "-pix_fmt","yuv420p","-c:a","aac","-b:a","18k","-ac","1","-ar","22050",work / f"{n}.mp4")
            cues.append(f"{stamp(start)} --> {stamp(start + duration)}\n" + "\n".join(textwrap.wrap(speech, width=68)) + "\n")
            start += duration
        (work / "concat.txt").write_text("".join(f"file '{n}.mp4'\n" for n in range(3)),encoding="utf-8")
        ff("-f","concat","-safe","0","-i",work / "concat.txt","-c","copy","-movflags","+faststart",MEDIA / f"{ident}.mp4")
        ff("-i", MEDIA / f"{ident}.mp4", "-c:v", "libvpx-vp9", "-threads", "1", "-deadline", "good",
           "-cpu-used", "4", "-b:v", "0", "-crf", "42", "-c:a", "libopus", "-b:a", "16k",
           "-application", "voip", MEDIA / f"{ident}.webm")
        (MEDIA / f"{ident}.vtt").write_text("\n".join(cues), encoding="utf-8")
        print(ident, f"{start:.1f}s", flush=True)

if __name__ == "__main__":
    with ThreadPoolExecutor(max_workers=3) as pool:
        list(pool.map(render, json.loads((LESSONS / "library.json").read_text(encoding="utf-8"))))

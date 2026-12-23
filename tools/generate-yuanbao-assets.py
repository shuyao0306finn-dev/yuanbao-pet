#!/usr/bin/env python3
import math
import os
from pathlib import Path

from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parents[1]
REFERENCE_CANDIDATES = [
    Path(os.environ["YUANBAO_REF"]) if os.environ.get("YUANBAO_REF") else None,
    Path("/Users/finn/Desktop/元宝形象照.png"),
    Path("/Users/finn/Desktop/37759e20e7820975f24cfe6b40649d4160629ecb738f944d6e514a635add9199.png"),
]
REFERENCE = next((item for item in REFERENCE_CANDIDATES if item and item.exists()), REFERENCE_CANDIDATES[-1])
OUT = ROOT / "assets" / "cat"
CHECKS = ROOT / "assets" / "checks"
SIZE = 512
FRAME_COUNT = 16

CROPS = {
    "walk_right": (333, 0, 665, 410),
    "sit_idle": (666, 0, 998, 410),
    "teaser": (999, 0, 1330, 410),
    "scratch": (0, 444, 287, 773),
    "lick_face": (0, 444, 287, 773),
    "stretch": (290, 444, 604, 773),
    "pounce": (608, 444, 976, 773),
    "sleep": (980, 444, 1330, 773),
    "act_cute": (221, 809, 431, 1130),
    "sit_down": (0, 809, 218, 1130),
    "stand_up": (333, 0, 665, 410),
    "wake_up": (980, 444, 1330, 773),
}

ALL_ACTIONS = [
    "sit_idle",
    "scratch",
    "act_cute",
    "teaser",
    "walk_right",
    "walk_left",
    "lick_face",
    "stretch",
    "pounce",
    "sit_down",
    "stand_up",
    "sleep",
    "wake_up",
]


def remove_green_background(image):
    rgba = image.convert("RGBA")
    pixels = rgba.load()
    width, height = rgba.size
    for y in range(height):
        for x in range(width):
            r, g, b, a = pixels[x, y]
            green_screen = g > 95 and g > r * 1.16 and g > b * 1.12 and (g - r) > 22 and (g - b) > 16
            if green_screen:
                pixels[x, y] = (r, g, b, 0)
            elif g > r and g > b and a:
                # Gentle despill for green bounce light on white fur.
                pixels[x, y] = (r, min(g, max(r, b) + 12), b, a)
    bbox = rgba.getbbox()
    if not bbox:
        return rgba
    return rgba.crop(bbox)


def fit_subject(subject, max_width=430, max_height=420):
    width, height = subject.size
    scale = min(max_width / width, max_height / height, 1.75)
    next_size = (max(1, round(width * scale)), max(1, round(height * scale)))
    return subject.resize(next_size, Image.Resampling.LANCZOS)


def frame_transform(subject, action, index):
    t = index / FRAME_COUNT
    wave = math.sin(t * math.tau)
    scale_x = 1.0
    scale_y = 1.0
    rotate = 0.0
    shift_x = 0

    if action in {"sit_idle", "sleep"}:
        scale_y = 1.0 + wave * 0.012
    elif action in {"scratch", "lick_face", "act_cute", "teaser"}:
        rotate = wave * 2.4
        shift_x = round(wave * 3)
    elif action == "stretch":
        scale_x = 1.0 + math.sin(t * math.pi) * 0.055
        scale_y = 1.0 - math.sin(t * math.pi) * 0.025
    elif action == "pounce":
        scale_x = 1.0 + math.sin(t * math.pi) * 0.085
        scale_y = 1.0 - math.sin(t * math.pi) * 0.035
        shift_x = round(math.sin(t * math.pi) * 18)
    elif action == "walk_right":
        rotate = wave * 1.4
        shift_x = round(wave * 4)
    elif action == "sit_down":
        scale_y = 1.0 - t * 0.08
    elif action == "stand_up":
        scale_y = 0.94 + t * 0.06
    elif action == "wake_up":
        rotate = -3.0 + t * 3.0
        scale_y = 0.92 + t * 0.08

    width, height = subject.size
    next_size = (max(1, round(width * scale_x)), max(1, round(height * scale_y)))
    frame = subject.resize(next_size, Image.Resampling.LANCZOS)
    if rotate:
        frame = frame.rotate(rotate, resample=Image.Resampling.BICUBIC, expand=True)
    return frame, shift_x


def compose_frame(subject, action, index):
    transformed, shift_x = frame_transform(subject, action, index)
    canvas = Image.new("RGBA", (SIZE, SIZE), (255, 255, 255, 0))
    x = (SIZE - transformed.size[0]) // 2 + shift_x
    y = SIZE - transformed.size[1] - 18
    canvas.alpha_composite(transformed, (x, y))
    return canvas


def crop_subject(reference, action):
    crop_box = CROPS[action]
    crop = reference.crop(crop_box)
    return fit_subject(remove_green_background(crop))


def save_action_frames(action, frames):
    out_dir = OUT / action
    out_dir.mkdir(parents=True, exist_ok=True)
    for old in out_dir.glob("frame_*.png"):
        old.unlink()
    for index, frame in enumerate(frames, start=1):
        frame.save(out_dir / f"frame_{index:04d}.png")


def make_check_sheet(action, frames, background):
    thumb_size = 128
    cols = 8
    rows = math.ceil(len(frames) / cols)
    sheet = Image.new("RGBA", (cols * thumb_size, rows * thumb_size), background)
    for index, frame in enumerate(frames):
        thumb = frame.resize((thumb_size, thumb_size), Image.Resampling.LANCZOS)
        x = (index % cols) * thumb_size
        y = (index // cols) * thumb_size
        sheet.alpha_composite(thumb, (x, y))
    CHECKS.mkdir(parents=True, exist_ok=True)
    suffix = "black" if background[:3] == (0, 0, 0) else "white"
    sheet.convert("RGB").save(CHECKS / f"{action}_{suffix}.jpg", quality=92)


def main():
    if not REFERENCE.exists():
        raise SystemExit(f"Reference image not found: {REFERENCE}")

    reference = Image.open(REFERENCE).convert("RGB")
    subjects = {action: crop_subject(reference, action) for action in CROPS}

    generated = {}
    for action in ALL_ACTIONS:
        if action == "walk_left":
            continue
        subject = subjects.get(action) or subjects["sit_idle"]
        frames = [compose_frame(subject, action, index) for index in range(FRAME_COUNT)]
        generated[action] = frames
        save_action_frames(action, frames)
        make_check_sheet(action, frames, (0, 0, 0, 255))
        make_check_sheet(action, frames, (255, 255, 255, 255))

    walk_left = [ImageOps.mirror(frame) for frame in generated["walk_right"]]
    save_action_frames("walk_left", walk_left)
    make_check_sheet("walk_left", walk_left, (0, 0, 0, 255))
    make_check_sheet("walk_left", walk_left, (255, 255, 255, 255))

    print(f"Generated {FRAME_COUNT} frames for {len(ALL_ACTIONS)} actions in {OUT}")
    print(f"Generated black/white check sheets in {CHECKS}")


if __name__ == "__main__":
    main()

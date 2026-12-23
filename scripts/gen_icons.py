# -*- coding: utf-8 -*-
"""生成 TabBar 图标（81x81 PNG）。

风格：细线圆形/矩形轮廓，朱砂红（选中）与墨灰（未选中），透明背景。
运行：python scripts/gen_icons.py
"""
import os

from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_DIR = os.path.join(ROOT, "miniprogram", "assets", "icons")

SIZE = 324  # 4x 超采样，缩到 81
FINAL = 81
STROKE = 16

COLORS = {
    "normal": (140, 129, 122, 255),   # #8C817A
    "active": (181, 57, 45, 255),     # #B5392D
}


def hollow_rect(draw, box, radius, stroke):
    draw.rounded_rectangle(box, radius=radius, fill=255)
    inner = (
        box[0] + stroke,
        box[1] + stroke,
        box[2] - stroke,
        box[3] - stroke,
    )
    draw.rounded_rectangle(inner, radius=max(radius - stroke, 2), fill=0)


def draw_chat(mask):
    draw = ImageDraw.Draw(mask)
    hollow_rect(draw, (44, 76, 280, 240), 56, STROKE)
    for x in (112, 162, 212):
        draw.ellipse((x - 13, 145, x + 13, 171), fill=255)


def draw_mistake(mask):
    draw = ImageDraw.Draw(mask)
    hollow_rect(draw, (78, 40, 246, 284), 28, STROKE)
    draw.line((122, 132, 202, 212), fill=255, width=STROKE)
    draw.line((202, 132, 122, 212), fill=255, width=STROKE)


def draw_diary(mask):
    draw = ImageDraw.Draw(mask)
    hollow_rect(draw, (52, 84, 272, 280), 32, STROKE)
    draw.line((52, 140, 272, 140), fill=255, width=STROKE)
    draw.rounded_rectangle((104, 44, 124, 96), radius=10, fill=255)
    draw.rounded_rectangle((200, 44, 220, 96), radius=10, fill=255)
    for x in (104, 150, 196):
        draw.rounded_rectangle((x, 184, x + 22, 206), radius=6, fill=255)


def draw_library(mask):
    draw = ImageDraw.Draw(mask)
    books = [
        (66, 60, 118, 276),
        (146, 84, 198, 276),
        (226, 108, 278, 276),
    ]
    for box in books:
        draw.rounded_rectangle(box, radius=10, fill=255)
    for box in books:
        draw.rounded_rectangle(
            (box[0] + 10, box[1] + 14, box[2] - 10, box[3] - 14), radius=4, fill=0
        )


def draw_mine(mask):
    draw = ImageDraw.Draw(mask)
    draw.ellipse((110, 40, 214, 144), fill=255)
    draw.ellipse((110 + STROKE, 40 + STROKE, 214 - STROKE, 144 - STROKE), fill=0)
    draw.arc((64, 128, 260, 312), start=180, end=360, fill=255, width=STROKE)


ICONS = {
    "chat": draw_chat,
    "mistake": draw_mistake,
    "diary": draw_diary,
    "library": draw_library,
    "mine": draw_mine,
}


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    for name, painter in ICONS.items():
        for state, rgba in COLORS.items():
            mask = Image.new("L", (SIZE, SIZE), 0)
            painter(mask)
            color = Image.new("RGBA", (SIZE, SIZE), rgba)
            icon = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
            icon.paste(color, (0, 0), mask)
            icon = icon.resize((FINAL, FINAL), Image.LANCZOS)
            suffix = "" if state == "normal" else "-active"
            path = os.path.join(OUT_DIR, f"{name}{suffix}.png")
            icon.save(path)
            print("saved", path)


if __name__ == "__main__":
    main()

"""把提取的 PNG 压缩为 WebP（分层清晰度），并检查各档体积。"""
import os
from PIL import Image

OUT = r"d:\Blogger\repo\images\mindmaps"
for key in ("coa", "os"):
    src = os.path.join(OUT, "tmp_%s.png" % key)
    im = Image.open(src).convert("RGB")
    w, h = im.size
    print(key, "src", w, h)
    for scale, q in ((1.0, 82), (0.75, 82), (0.5, 80)):
        nw, nh = int(w * scale), int(h * scale)
        im2 = im.resize((nw, nh), Image.LANCZOS)
        p = os.path.join(OUT, "%s_%d.webp" % (key, int(scale * 100)))
        im2.save(p, "WEBP", quality=q, method=6)
        print("  %d%% q%d -> %dx%d %.1f KB" % (scale * 100, q, nw, nh, os.path.getsize(p) / 1024))

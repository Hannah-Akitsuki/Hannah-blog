"""从 XMind 导出的 PDF 中提取整页位图，压缩为 WebP，并输出尺寸信息。"""
import fitz, os, sys, struct

ATT = r"c:\Users\a\.trae-cn\attachments"
OUT = r"d:\Blogger\repo\images\mindmaps"
os.makedirs(OUT, exist_ok=True)

JOBS = [
    ("3e88cfd5-e400-41a7-a763-7cc12ee29030_8f156c64-b9f9-45be-9e5d-4922affde1ff_计算机组成原理.pdf",
     "coa", "计算机组成原理"),
    ("8e55be0c-e439-4d32-bcaf-ba6d366c9dab_a05e558c-cee4-47a5-a47a-791eed6a9fd1_操作系统.pdf",
     "os", "操作系统"),
]

for fn, key, label in JOBS:
    doc = fitz.open(os.path.join(ATT, fn))
    page = doc[0]
    # 先看 PDF 内嵌位图原始尺寸与采样方式
    imgs = page.get_images()
    xref = imgs[0][0]
    pix_info = doc.extract_image(xref)
    print(fn[:20], "embedded:", pix_info["width"], "x", pix_info["height"],
          "ext", pix_info["ext"], "bytes", len(pix_info["image"]) // 1024, "KB")
    # 按原始分辨率渲染整页（保持矢量清晰度，这里本来就是位图所以等于原图）
    pix = page.get_pixmap(matrix=fitz.Matrix(1, 1))
    png_path = os.path.join(OUT, "tmp_%s.png" % key)
    pix.save(png_path)
    print("  rendered:", pix.width, "x", pix.height, os.path.getsize(png_path) // 1024, "KB")

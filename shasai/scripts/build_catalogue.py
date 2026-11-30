"""Builds optimised product images + data/products.json from the original source photos.
Rules: one product per unique photo; exact-duplicate files are skipped and reported; nothing is invented."""
import glob, hashlib, json, os
from collections import Counter
from PIL import Image
SRC = os.environ.get("SRC", "/home/claude/src")
OUT = "public/images/products"
CATS = {  # key: (folder, label, sku prefix, price, compare-at)
 "bedding": ("01_Beddings", "Bedding", "BED", 5999, 7500),
 "nightwear": ("02_Womens_Nightwear", "Women's Nightwear", "NW", 1999, 2500),
 "hoodies": ("04_Mens_Hoodies_and_Sweatshirts", "Men's Hoodie", "HOD", 2599, 3300),
 "sweatshirts": ("04_Mens_Hoodies_and_Sweatshirts", "Men's Sweatshirt", "SWT", 1599, 2000),
 "tracksuits": ("05_Mens_Tracksuits", "Men's Tracksuit", "TRK", 3999, 5000),
}
# The mixed hoodie/sweatshirt folder was split by eye: 01-02 hoodies, 03-06 sweatshirts.
SPLIT = {"hoodies": ["01", "02"], "sweatshirts": ["03", "04", "05", "06"]}
REVIEW = {("sweatshirts", "03"): "Photo shows a T-shirt, not a sweatshirt - confirm category.",
          ("hoodies", "02"): "Looks like a near-duplicate of photo 01 (different file) - confirm it is a separate product."}
def sha(p): return hashlib.md5(open(p, "rb").read()).hexdigest()
seen, products, skipped = {}, [], []
for cat, (folder, label, pre, price, cmp_) in CATS.items():
    files = sorted(glob.glob(f"{SRC}/{folder}/*_source.jpeg"))
    if cat in SPLIT: files = [f for f in files if os.path.basename(f)[:2] in SPLIT[cat]]
    n = 0
    for f in files:
        num = os.path.basename(f)[:2]; h = sha(f)
        if h in seen:
            skipped.append({"file": f"{folder}/{os.path.basename(f)}", "duplicate_of": seen[h]}); continue
        seen[h] = f"{folder}/{os.path.basename(f)}"; n += 1
        sku = f"SH-{pre}-{n:03d}"; fn = f"{sku.lower()}.jpg"
        im = Image.open(f).convert("RGB"); im.thumbnail((1200, 1200)); im.save(f"{OUT}/{fn}", "JPEG", quality=82, optimize=True)
        flags = ["Name is a placeholder - rename in admin", "SKU is generated - replace with real SKU", "Sizes and colours not supplied"]
        if (cat, num) in REVIEW: flags.append(REVIEW[(cat, num)])
        products.append({"sku": sku, "slug": sku.lower(), "name": f"{label} Design {n:02d}", "category": cat,
          "price": price, "compare_at_price": cmp_, "images": [f"/images/products/{fn}"],
          "source_file": f"{folder}/{os.path.basename(f)}", "sizes": [], "colours": [], "needs_review": flags})
json.dump(products, open("data/products.json", "w"), indent=1, ensure_ascii=False)
json.dump(skipped, open("data/skipped_duplicates.json", "w"), indent=1)
print(Counter(p["category"] for p in products), len(products), "skipped duplicates:", len(skipped))

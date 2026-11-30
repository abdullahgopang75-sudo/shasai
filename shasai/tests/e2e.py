import json, sys
from playwright.sync_api import sync_playwright
B = "http://localhost:8899"; fails = []
def check(name, cond):
    print(("PASS " if cond else "FAIL ") + name); 
    if not cond: fails.append(name)
with sync_playwright() as p:
    br = p.chromium.launch(); pg = br.new_page(viewport={"width": 1280, "height": 900}); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e))); pg.on("console", lambda m: errs.append(m.text) if m.type == "error" else None)
    pg.goto(B); pg.wait_for_selector(".grid .card")
    check("homepage loads", "SHASAI" in pg.title())
    # every category page + count products + image loading
    exp = {"bedding": 40, "nightwear": 5, "hoodies": 2, "sweatshirts": 4, "tracksuits": 6}; total = 0; slugs = []
    for c, n in exp.items():
        pg.goto(f"{B}/#/c/{c}"); pg.wait_for_selector(".grid .card"); k = pg.locator(".grid .card").count(); total += k
        check(f"{c}: {k} products", k == n)
        slugs += pg.eval_on_selector_all(".grid .card", "e=>e.map(x=>x.getAttribute('href'))")
        pg.wait_for_timeout(150)
    check("57 unique product links", len(set(slugs)) == 57 == total)
    broken = pg.evaluate("""async()=>{const urls=[...new Set((await (await fetch('/api/products')).json()).products.map(p=>p.images[0]))];let bad=0;for(const u of urls){const r=await fetch(u);if(!r.ok)bad++}return bad}""")
    check("all product images load (HTTP 200)", broken == 0)
    # price check on every product page
    prices = {"bedding": "5,999", "nightwear": "1,999", "hoodies": "2,599", "sweatshirts": "1,599", "tracksuits": "3,999"}; ok = True
    for s in slugs[:57]:
        pg.goto(B + "/" + s); pg.wait_for_selector(".pdp h1"); t = pg.inner_text(".pdp .price"); cat = pg.inner_text(".crumbs a:nth-child(2)")
        key = {"Bedding": "bedding", "Women's Nightwear": "nightwear", "Men's Hoodies": "hoodies", "Men's Sweatshirts": "sweatshirts", "Men's Tracksuits": "tracksuits"}[cat]
        if prices[key] not in t: ok = False; print("bad price", s, t)
    check("every product page shows correct price", ok)
    # cart + checkout
    pg.goto(B + "/#/p/sh-trk-001"); pg.wait_for_selector("#add"); pg.click("#add"); pg.goto(B + "/#/p/sh-bed-001"); pg.wait_for_selector("#add"); pg.click("[data-q='1']"); pg.click("#add")
    check("cart count 3", pg.inner_text("#cartCount") == "3")
    pg.reload(); pg.wait_for_selector("#cartCount"); check("cart persists after reload", pg.inner_text("#cartCount") == "3")
    pg.goto(B + "/#/cart"); pg.wait_for_selector(".tbl"); check("cart total 3,999 + 2x5,999 = 15,997", "Rs. 15,997" in pg.inner_text(".box"))
    pg.click("[data-rm='0']"); check("remove item works", pg.inner_text("#cartCount") == "2")
    pg.goto(B + "/#/checkout"); pg.wait_for_selector("#co")
    pg.fill("[name=name]", "Test Customer"); pg.fill("[name=phone]", "03001234567"); pg.fill("[name=whatsapp]", "03001234567"); pg.fill("[name=address]", "House 1 Street 2"); pg.fill("[name=city]", "Karachi")
    pg.click("#co button"); pg.wait_for_selector(".pay")
    txt = pg.inner_text(".box"); check("confirmation shows reference + Easypaisa details", "SH-" in txt and "03162133972" in txt and "Shazia" in txt and "Rs. 11,998" in txt)
    href = pg.get_attribute("a.btn[href*='wa.me']", "href"); check("WhatsApp link targets 923089776345 with reference", "wa.me/923089776345" in href and "SH-" in href)
    # coming soon: nav shows, no products
    check("coming-soon categories shown in nav", "Mama & Baby" in pg.inner_text("#nav") or "Mama &amp; Baby" in pg.inner_html("#nav"))
    # mobile layout
    m = br.new_page(viewport={"width": 390, "height": 800}); m.goto(B); m.wait_for_selector(".grid .card")
    check("mobile: no horizontal overflow", m.evaluate("document.documentElement.scrollWidth<=window.innerWidth+1"))
    m.click("#menuBtn"); check("mobile: menu opens", m.locator("#nav.open").count() == 1)
    m.screenshot(path="/tmp/mobile.png"); pg.goto(B); pg.wait_for_selector(".grid .card"); pg.screenshot(path="/tmp/home.png")
    check("no JS errors", not errs or print(errs))
    br.close()
print("FAILED:", fails) if fails else print("E2E: ALL PASSED"); sys.exit(1 if fails else 0)

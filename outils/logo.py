"""Fabrique les icônes PNG de TriFlow à partir de logo.svg (navigateur Chromium de Playwright).
Usage : python3 outils/logo.py   (à relancer après une modification de logo.svg)
Tuile arrondie pour le navigateur ; pleine page pour les téléphones, qui arrondissent eux-mêmes
(iPhone : apple-touch-icon ; Android : maskable, dessin réduit pour rester dans la partie toujours visible)."""
import asyncio, os
from playwright.async_api import async_playwright
ICI = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
# nom, taille, tuile arrondie, taille du dessin
SORTIES = [('icon-512.png', 512, True, 1), ('icon-192.png', 192, True, 1), ('apple-touch-icon.png', 180, False, .94), ('icon-maskable-512.png', 512, False, .74)]
def remplace(svg, a, b):
    assert svg.count(a) == 1, a
    return svg.replace(a, b)
async def main():
    svg = open(os.path.join(ICI, 'logo.svg'), encoding='utf-8').read()
    svg = remplace(svg, 'width="512" height="512">\n  <!--', 'width="100%" height="100%" style="display:block">\n  <!--')
    async with async_playwright() as p:
        b = await p.chromium.launch(**({"executable_path": "/opt/pw-browsers/chromium"} if os.path.isfile("/opt/pw-browsers/chromium") else {}))
        for nom, taille, ronde, k in SORTIES:
            s = svg if ronde else remplace(svg, 'rx="116"', 'rx="0"')
            if k != 1:
                s = remplace(s, '<g id="dessin">', f'<g id="dessin" transform="translate(256 256) scale({k}) translate(-256 -256)">')
            pg = await b.new_page(viewport={'width': taille, 'height': taille}, reduced_motion='reduce')
            await pg.set_content(f'<html><body style="margin:0;background:transparent"><div style="width:{taille}px;height:{taille}px">{s}</div></body></html>')
            await pg.wait_for_timeout(200)
            await pg.screenshot(path=os.path.join(ICI, nom), omit_background=ronde)
            await pg.close()
        await b.close()
asyncio.run(main())

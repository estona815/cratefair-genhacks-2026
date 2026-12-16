"""Run python3 -B batch_note.py with Playwright, Chromium and WebKit. Synthetic fixtures by OpenAI Codex."""
import os,sys
from pathlib import Path
from playwright.sync_api import sync_playwright

page=Path(__file__).resolve().with_name('packing.html')
with sync_playwright() as pw:
 for engine,width in [(pw.chromium,320),(pw.webkit,1150)]:
    browser=engine.launch(executable_path=os.getenv('PLAYWRIGHT_WEBKIT_PATH') if engine==pw.webkit else None)
    p=browser.new_page(viewport=dict(width=width,height=850))
    p.set_default_timeout(4500)
    errors=[]
    p.on('pageerror',lambda e:errors.append(str(e)))
    url='https://estona815.github.io/cratefair-genhacks-2026/packing.html' if '--live' in sys.argv else page.as_uri()
    assert p.goto(url).body()==page.read_bytes()
    p.context.set_offline(True)
    p.click('#appeal>summary')
    p.select_option('#goalShare','67/100')
    p.select_option('#offerLang','es')
    p.select_option('#offerLevel','4')
    p.click('#batch>summary')
    def note(count,total):
        p.select_option('#acceptCount',str(count))
        area=p.locator('#batchRequest textarea')
        if not total:
            assert area.count()==0 and 'No more books needed' in p.inner_text('#batchRequest')
            return
        text=area.input_value()
        assert 'After accepting '+str(count) in text and 'looking for '+str(total)+' book' in text
        assert text.startswith('SAMPLE ONLY') and not any(n in text for n in ['Willow','Alder','Cedar','Birch','Comet','Tides'])
        p.click('#batchRequest summary')
        p.click('#batchRequest button')
        assert area.evaluate('a=>a.selectionStart===0 && a.selectionEnd===a.value.length')
        assert p.evaluate('document.documentElement.scrollWidth<=innerWidth')
    note(1,2)
    note(2,1)
    assert '- 1 × es · Level 1' in p.input_value('#batchRequest textarea')
    assert 'looking for 2 books' in p.input_value('#remaining textarea')
    p.select_option('#offerLevel','1')
    note(3,0)
    p.select_option('#offerLevel','8')
    assert not p.locator('#batchRequest').count()
    p.click('#edit')
    p.fill('#inventory','lot,language,level,copies\nPrivateLot,es,2,1')
    p.fill('#requests','room,languages,low,high,requested\nPrivateWest,en|es,1,4,3\nPrivateEast,en,1,4,3')
    p.click('#editor button.primary')
    if not p.is_visible('#goalShare'):p.click('#appeal>summary')
    p.select_option('#goalShare','67/100')
    p.select_option('#offerLang','en')
    p.select_option('#offerLevel','2')
    if not p.is_visible('#acceptCount'):p.click('#batch>summary')
    p.select_option('#acceptCount','2')
    text=p.input_value('#batchRequest textarea')
    assert 'Private' not in text and 'SAMPLE' not in text and 'looking for 3 books' in text,text
    assert not errors,errors
    print(engine.name,'sample 2/1/0 remaining, no gain cleared, private names absent')
    browser.close()

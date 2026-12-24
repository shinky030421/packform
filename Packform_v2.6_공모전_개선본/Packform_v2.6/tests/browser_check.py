"""Optional real Chromium test. Run after installing Playwright + Chromium.
python tests/browser_check.py [http://127.0.0.1:8000]
PASS means browser behavior/layout assertions, not contest judge approval.
"""
from pathlib import Path
import sys
from playwright.sync_api import sync_playwright, expect
URL=sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:8000'
out=Path(__file__).resolve().parents[1]/'test-output';out.mkdir(exist_ok=True)
with sync_playwright() as p:
    browser=p.chromium.launch()
    errors=[]
    page=browser.new_page(viewport={'width':1440,'height':900})
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.goto(URL,wait_until='domcontentloaded')
    expect(page.locator('#insight')).not_to_be_empty()
    expect(page.locator('#itemCount')).to_have_text('7')
    # Allow for live data changes: test default fully using next candidate comparison
    page.wait_for_function("document.getElementById('apiRefresh').getAttribute('aria-busy')==='false'",timeout=30000)
    expect(page.locator('#placedCount')).not_to_be_empty()
    page.screenshot(path=str(out/'desktop.png'))
    # Default compact workbench: the form actions must be in the initial viewport.
    for width,height in ((1366,768),(1280,720)):
        page.set_viewport_size({'width':width,'height':height})
        page.evaluate('scrollTo(0,0)')
        page.wait_for_timeout(200)
        for selector in ('#applyBag','#itemSubmit','#calculateBtn','#saveBtn'):
            box=page.locator(selector).bounding_box()
            assert box and box['y']>=0 and box['y']+box['height']<=height,(selector,width,height,box)
    page.set_viewport_size({'width':1440,'height':900})
    page.locator('#calculateBtn').click()
    expect(page.locator('#feedback')).to_have_text(page.locator('#unplacedCount').inner_text()=='0개' and 'O' or 'X')
    page.locator('#viewBottom').click();expect(page.locator('#xrayLabel')).to_be_visible()
    page.locator('#viewIso').click();expect(page.locator('#xrayLabel')).to_be_hidden()
    before=page.locator('#placedCount').inner_text()
    page.locator('#improveBtn').click();expect(page.locator('#panelImprove')).to_be_visible();expect(page.locator('#panelDesign')).to_be_hidden();page.screenshot(path=str(out/'improve.png'))
    page.locator('#backToDesign').click();expect(page.locator('#placedCount')).to_have_text(before)
    page.locator('#saveBtn').click();expect(page.locator('#panelTrip')).to_be_visible();expect(page.locator('#savedStatus')).to_contain_text('저장했습니다')
    page.reload(wait_until='domcontentloaded');expect(page.locator('#savedTrips option')).not_to_have_count(1)
    page.locator('#tabTrip').click();page.locator('#savedTrips').select_option(index=1);page.locator('#loadTrip').click();expect(page.locator('#panelDesign')).to_be_visible()
    expect(page.locator('#savedStatus')).to_contain_text('불러왔습니다')
    for width in (390,360):
        page.set_viewport_size({'width':width,'height':844})
        page.evaluate('scrollTo(0,0)')
        page.wait_for_timeout(350)
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth'),f'horizontal overflow at {width}px'
        assert page.locator('#calculateBtn').bounding_box()['width']>=200
        page.screenshot(path=str(out/f'mobile-{width}.png'),full_page=False)
        page.locator('#stage').scroll_into_view_if_needed()
        page.screenshot(path=str(out/f'mobile-viewer-{width}.png'))
        for tab in ('tabImprove','tabTrip'):
            page.locator('#'+tab).click()
            assert page.evaluate('document.documentElement.scrollWidth<=innerWidth'),f'horizontal overflow at {width}px in {tab}'
            page.screenshot(path=str(out/f'mobile-{tab}-{width}.png'))
        page.locator('#tabDesign').click()
    assert not errors,errors
    assert page.request.get(URL.rstrip('/')+'/share.png').ok
    assert page.request.get(URL.rstrip('/')+'/sitemap.xml').ok
    response=page.request.get(URL.rstrip('/')+'/api/genrank');assert response.ok
    result=response.json();print('API state:',result.get('state'),'live:',result.get('live'))
    print('Browser checks passed. Inspect screenshots in test-output/ for visual review.')
    browser.close()

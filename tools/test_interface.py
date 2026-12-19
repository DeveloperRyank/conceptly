"""Responsive interface checks. Uses a disposable database; no real user work or providers."""
import sys,tempfile,threading,json
from pathlib import Path
from unittest.mock import patch
ROOT=Path(__file__).resolve().parents[1];sys.path.insert(0,str(ROOT))
import app as web
import profile
import tutor
from tools.test_teaching import fixture_script
from tools.test_lesson_browser import MOCK_SPEECH
from playwright.sync_api import sync_playwright
from werkzeug.serving import make_server

def main():
    with tempfile.TemporaryDirectory() as tmp:
        old=profile.DB_PATH;profile.DB_PATH=Path(tmp)/'design.db';profile.init_db()
        sid=profile.create_account('Alex Test','Form 3','design@example.invalid','Fixture-only-password-83',birth_date='2005-01-01')
        for i in range(5):
            profile.record_answer('mathematics','numbers',i%2==0,question='Fixture question',answer='Fixture answer',feedback='Fixture feedback',sid=sid)
        cookie=web.app.session_interface.get_signing_serializer(web.app).dumps({'sid':sid,'_csrf':'design-csrf'})
        def state(subject,topic,*a,**kw):return ('ready',None,tutor._illustrate_lesson(fixture_script(),subject,topic), [], 0)
        with patch.object(web.llm,'check_config',return_value=[]),patch.object(web,'lesson_state',side_effect=state),patch.object(web,'_prefetch_narration'),patch.object(web.llm,'tts_available',return_value=True):
            server=make_server('127.0.0.1',0,web.app,threaded=True);threading.Thread(target=server.serve_forever,daemon=True).start();base=f'http://127.0.0.1:{server.server_port}'
            try:
                with sync_playwright() as pw:
                    import os
                    chrome_path = os.environ.get('PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH', 
                        r'C:\Users\PC\AppData\Local\ms-playwright\chromium-1260\chrome-win64\chrome.exe')
                    browser=pw.chromium.launch(executable_path=chrome_path,headless=True)
                    for width in (1440,768,390,320):
                        ctx=browser.new_context(viewport={'width':width,'height':1000},reduced_motion='reduce');ctx.add_init_script(MOCK_SPEECH)
                        page=ctx.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
                        def check(route,name):
                            r=page.goto(base+route);assert r.status==200,(route,r.status)
                            page.wait_for_timeout(150)
                            assert page.locator('main h1').count()==1,(route,'h1')
                            overflow=page.evaluate('document.documentElement.scrollWidth>innerWidth+1')
                            if overflow:
                                print(page.evaluate('Array.from(document.querySelectorAll("body *")).filter(e=>e.getBoundingClientRect().right>innerWidth+1).map(e=>[e.tagName,e.className,e.getBoundingClientRect().right]).slice(0,15)'))
                            assert not overflow,(route,width,'overflow')
                            assert page.locator('#studio .wordmark' if name=='lesson' else '.site-nav .brand').inner_text()=='Conceptly'
                            assert name in ("lesson","styleguide") or not page.evaluate('Array.from(document.querySelectorAll("body *")).some(e=>getComputedStyle(e).backgroundImage.includes("gradient") && e.getBoundingClientRect().width && e.getBoundingClientRect().height)'),(route,'gradient')
                            if width in (1440,390):page.screenshot(path=f'/workspace/work/redesign-{name}-{width}.png',full_page=True)
                        check('/','landing');assert page.locator('.landing-copy').is_visible()
                        page.locator('#name').fill('Alex');page.locator('label').filter(has=page.locator('input[name="grade"][value="Form 3"]')).click()
                        page.locator('#su-next').click();assert page.locator('#email').is_visible()
                        page.locator('#su-back').click();assert page.locator('#name').is_visible()
                        check('/sign-in','signin')
                        ctx.add_cookies([{'name':'session','value':cookie,'url':base}])
                        for route,name in [('/','subjects'),('/subject/chemistry','syllabus'),('/upload','upload'),('/analytics','progress'),('/account','account'),('/styleguide','styleguide'),('/quiz','quiz'),('/exam/physics/pressure','exam'),('/lesson/mathematics/volume_area','lesson'),('/privacy','privacy'),('/terms','terms')]:check(route,name)
                        # The ready-state fixture does not write a database entry.
                        page.route('**/api/lesson/mathematics/volume_area/data',
                                   lambda route: route.fulfill(json={'lesson':fixture_script()}))
                        with patch.object(web,'lesson_state',return_value=('pending',None,None, [], 0)):
                            page.goto(base+'/lesson/mathematics/volume_area')
                            assert page.locator('#lesson-loader .loader-atom').is_visible()
                            assert page.locator('#lesson-loader .loader-flask').is_visible()
                            assert not page.locator('#dock').is_visible()
                            box=page.locator('#lesson-loader').bounding_box()
                            assert abs(box['x']+box['width']/2-width/2)<2
                            assert abs(box['y']+box['height']/2-500)<2
                            def sample():
                                return page.locator('.science-loader').evaluate("""svg => {
                                    const style = selector => getComputedStyle(svg.querySelector(selector));
                                    return [style('.loader-flask').transform, style('.atom-orbits').transform,
                                            style('.electron').strokeDashoffset, style('.flask-bubble').transform,
                                            style('.loader-flask').opacity, style('.loader-atom').opacity];
                                }""")
                            # The flask reverses direction, so two frames can be identical.
                            for preference in ("reduce", "no-preference"):
                                page.emulate_media(reduced_motion=preference)
                                frames = [sample()]
                                for delay in (140, 210):
                                    page.wait_for_timeout(delay)
                                    frames.append(sample())
                                assert all(len(set(values)) > 1 for values in zip(*(frame[:4] for frame in frames))), frames
                            page.emulate_media(reduced_motion="reduce")
                            assert page.locator('[data-enable-motion],#lesson-motion').count()==0
                            page.wait_for_timeout(150)
                            before=sample()
                            page.wait_for_timeout(250)
                            assert before[:4]!=sample()[:4]
                            page.emulate_media(reduced_motion="no-preference")
                            print("Motion verified",width,flush=True)
                            # Keep animating beyond the former opening timer.
                            page.wait_for_timeout(1200)
                            assert page.locator('#lesson-loader').is_visible()
                            assert before[:4]!=sample()[:4]
                        # Let the pending request complete without navigating away.
                        page.locator('#studio:not(.preparing)').wait_for(timeout=8000)
                        assert page.evaluate("inkProgress>0 && !!shown && !byId('notice').textContent")
                        assert not page.locator('#lesson-loader').is_visible()
                        if width == 390:
                            # A stuck provider must not block the board indefinitely.
                            with patch.object(web,'lesson_state',return_value=('generating',None,None, [], 0)):
                                page.route('**/api/lesson/physics/fluid_flow/status',lambda route: None)
                                page.goto(base+'/lesson/physics/fluid_flow')
                                page.locator('#studio:not(.preparing)').wait_for(timeout=15000)
                                assert page.evaluate("reviewing && inkProgress>0 && !cacheRead(keyLesson)")
                                assert "Review" in page.locator("#heading").inner_text()
                                assert page.evaluate('course.some(b => b.text.includes("0.10 m/s"))')
                                page.locator('#contents').click()
                                assert page.locator('.drawer-actions').evaluate("el=>el.children.length===3 && [...el.children].every(b=>b.scrollWidth<=b.clientWidth+1 && b.offsetHeight<55)")
                                page.screenshot(path='/workspace/shared/Conceptly-outline.png')
                                page.locator('#dismiss').click()
                                print("Stalled request opened notes review",flush=True)
                        # Cached lessons use exactly the same first-ink handoff.
                        page.emulate_media(reduced_motion='reduce')
                        page.goto(base+'/lesson/mathematics/volume_area')
                        page.locator('#studio:not(.preparing)').wait_for()
                        assert page.evaluate("inkProgress>0 && !!shown && !byId('notice').textContent")
                        sample_player = "[inkProgress,document.querySelector('#orb canvas').toDataURL()]"
                        first = page.evaluate(sample_player)
                        page.wait_for_timeout(280)
                        later = page.evaluate(sample_player)
                        assert first[0] < later[0] and first[1] != later[1]
                        page.goto(base+'/')
                        avatar=page.locator('.profile-circle')
                        assert avatar.inner_text().strip()=='AT'
                        bounds=avatar.bounding_box()
                        assert bounds['width']==bounds['height']==42,bounds
                        with page.expect_navigation():page.locator('#study-curriculum').select_option('sat')
                        assert page.locator('#study-curriculum').input_value()=='sat'
                        with page.expect_navigation():page.locator('#study-curriculum').select_option('kcse')
                        assert page.locator('#study-curriculum').input_value()=='kcse'
                        page.goto(base+'/subject/chemistry');page.locator('#tp-q').fill('atom');assert page.locator('.topic-row:visible').count()==1
                        assert 'Atom' in page.locator('.topic-row:visible').inner_text()
                        page.locator('#tp-q').fill('zzzznomatch');assert page.locator('.topic-row:visible').count()==0;assert page.locator('.tp-none').is_visible()
                        assert not errors,errors
                        print(f'PASS {width}px: 13 routes, navigation, signup steps, topic filtering, responsive layout')
                        ctx.close()
                    browser.close()
            finally:server.shutdown();profile.DB_PATH=old
if __name__=='__main__':main()

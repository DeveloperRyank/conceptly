"""Responsive interface checks. Uses a disposable database; no real user work or providers."""
import sys,tempfile,threading,io,wave,math,array
from pathlib import Path
from unittest.mock import patch
ROOT=Path(__file__).resolve().parents[1];sys.path.insert(0,str(ROOT))
import app as web
import profile
from playwright.sync_api import sync_playwright
from werkzeug.serving import make_server

def verify(page, width, dest):
    page.set_default_timeout(3500)
    page.locator('#mg-bloom').wait_for()
    page.evaluate("document.fonts.ready")
    page.wait_for_timeout(450)
    assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
    page.screenshot(path=dest/'01-idle.png')
    page.click('[value="speaking"]')
    page.wait_for_timeout(550)
    page.screenshot(path=dest/'02-speaking.png')
    page.click('[value="thinking"]')
    page.locator('#mg-ring').click()
    page.locator('.cm-toggle').first.click()
    if width<600:page.evaluate("document.querySelector('#mg-bloom').scrollIntoView({block:'center',behavior:'instant'})")
    page.wait_for_timeout(560)
    button=page.locator('#mg-bloom')
    box=button.bounding_box()
    page.mouse.move(box['x']+20,box['y']+20)
    page.mouse.down()
    page.wait_for_timeout(155)
    opacity="el=>Number(getComputedStyle(el,'::before').opacity)"
    assert button.evaluate(opacity)>.9
    page.screenshot(path=dest/'03-pressed.png')
    page.mouse.up()
    page.wait_for_timeout(210)
    assert 0<button.evaluate(opacity)<1
    page.screenshot(path=dest/'04-afterglow.png')
    page.wait_for_timeout(800)
    assert button.evaluate(opacity)==0
    page.locator('.cm-key').first.click()
    page.locator('.cm-halo').last.click()
    page.wait_for_timeout(480)
    page.screenshot(path=dest/'05-selected.png')
    page.evaluate("scrollTo({top:0,behavior:'instant'})")
    page.click('[value="listening"]')
    page.wait_for_timeout(540)
    assert page.evaluate("""()=>{const x=document.querySelector('#motion-guide .cm-pill i').getBoundingClientRect(), y=document.querySelector('#motion-guide .cm-pill [aria-pressed=true]').getBoundingClientRect();return Math.abs(x.x-y.x)<2&&Math.abs(x.width-y.width)<2}""")
    page.click('#mg-mic')
    page.get_by_text("Stop microphone").wait_for()
    page.wait_for_timeout(300)
    page.screenshot(path=dest/'06-listening.png')
    page.click('#mg-mic')
    page.emulate_media(reduced_motion='reduce')
    page.click('[value="speaking"]')
    page.wait_for_timeout(200)
    assert page.evaluate("document.querySelector('#motion-guide').getAnimations({subtree:true}).filter(a=>a.playState==='running').length===0")
    shot="document.querySelector('canvas').toDataURL()"
    first=page.evaluate(shot)
    page.wait_for_timeout(240)
    assert first==page.evaluate(shot)
    page.screenshot(path=dest/'07-reduced.png')
    page.emulate_media(reduced_motion='no-preference')
    canvas=page.locator('canvas')
    canvas.evaluate("e=>e.style.transform='translateY(-3000px)'")
    page.wait_for_timeout(240)
    first=page.evaluate(shot)
    page.wait_for_timeout(240)
    assert first==page.evaluate(shot)
    canvas.evaluate("e=>e.style.transform=''")
    buf=io.BytesIO()
    with wave.open(buf,'wb') as wav:
        wav.setparams((1,2,16000,0,'NONE',''))
        wav.writeframes(array.array('h',(int(4000*math.sin(i*.17)) for i in range(32000))).tobytes())
    page.evaluate("""()=>{window.signal=false;const p=AnalyserNode.prototype,read=p.getFloatTimeDomainData;
    p.getFloatTimeDomainData=function(a){read.call(this,a);if(a.some(x=>x>.01))window.signal=true}}""")
    page.locator('#mg-file').set_input_files(dict(name='tone.wav',mimeType='audio/wav',buffer=buf.getvalue()))
    page.wait_for_timeout(650)
    assert page.evaluate("window.signal && !document.querySelector('audio').paused")
    page.click('[value="thinking"]')
    print('PASS' ,width,'controls, simulated microphone, audio signal, offscreen and reduced motion',flush=True)

def rollout(page,base,dest):
    page.goto(base+'/')
    card=page.locator('.subject-choice').first
    card.wait_for()
    assert card.evaluate("e=>e.classList.contains('cm-halo')")
    assert page.locator('.segments.cm-pill i').count()==1
    page.wait_for_timeout(500)
    page.screenshot(path=dest/'08-subjects.png')
    card.hover()
    page.wait_for_timeout(170)
    assert card.evaluate("e=>e.classList.contains('lit')")
    page.screenshot(path=dest/'09-halo.png')
    page.goto(base+'/subject/chemistry')
    button=page.locator('.topic-row .btn').first
    button.focus()
    page.wait_for_timeout(450)
    assert button.evaluate("e=>e.classList.contains('cm-bloom')")
    page.screenshot(path=dest/'10-topic.png')
    page.goto(base+'/upload')
    page.locator('label.mode-chip').last.click()
    assert page.locator('input[value=walkthrough]').is_checked()
    page.wait_for_timeout(450)
    page.screenshot(path=dest/'11-upload.png')
    page.goto(base+'/exam/mathematics/numbers')
    page.locator('.exam-calculator summary').click()
    key=page.locator('.calc-keys button.cm-key').first
    key.scroll_into_view_if_needed()
    page.wait_for_timeout(400)
    page.screenshot(path=dest/'12-exam.png')
    page.goto(base+"/analytics")
    page.add_script_tag(url="/static/js/session.js")
    page.evaluate("""()=>{const host=document.querySelector('main');
    window.renderBreakdown({subject:'mathematics',results:[
     {question:'Solve 2x = 12',correct:true,teacher_note:'Dividing both sides by two gives six.'},
     {question:'Solve x + 4 = 7',correct:false,teacher_note:'Subtract four from both sides.'}]},host);scrollTo(0,0)}""")
    page.wait_for_timeout(1000)
    assert page.locator('.ring-wrap.cm-fill').count()==1
    page.screenshot(path=dest/'13-feedback.png')
    page.emulate_media(reduced_motion='reduce')
    page.wait_for_timeout(300)
    assert page.evaluate("document.getAnimations().filter(a=>a.playState==='running').length===0")
    print('PASS rollout',dest.name,flush=True)

def main():
    with tempfile.TemporaryDirectory() as tmp, patch.object(web.llm,'check_config',return_value=[]):
        profile.DB_PATH=Path(tmp)/'test.db'
        profile.init_db()
        sid=profile.create_account('Alex','Form 3','test@example.invalid','Fixture-only-password-83',birth_date='2005-01-01')
        cookie=web.app.session_interface.get_signing_serializer(web.app).dumps({'sid':sid,'_csrf':'fixture'})
        server=make_server('127.0.0.1',0,web.app,threaded=True)
        threading.Thread(target=server.serve_forever,daemon=True).start()
        base=f'http://127.0.0.1:{server.server_port}'
        with sync_playwright() as pw:
            browser=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream'])
            for width,height in [(1440,900),(390,844)]:
                dest=Path(tmp if len(sys.argv)==1 else sys.argv[1])/f'{width}x{height}'
                dest.mkdir(exist_ok=True,parents=True)
                ctx=browser.new_context(viewport=dict(width=width,height=height),has_touch=width==390,permissions=['microphone'])
                ctx.add_cookies([dict(name='session',value=cookie,url=base)])
                page=ctx.new_page()
                errors=[]
                page.on('pageerror',lambda e:errors.append(str(e)))
                page.goto(base+'/styleguide')
                verify(page,width,dest)
                assert not errors,errors
                cdp=ctx.new_cdp_session(page)
                rate=4 if width==390 else 1
                cdp.send('Emulation.setCPUThrottlingRate',{'rate':rate})
                ms=page.evaluate("""async()=>{const frames=[];let last=await new Promise(requestAnimationFrame);
                for(let i=0;i<90;i++){const t=await new Promise(requestAnimationFrame);frames.push(t-last);last=t}return frames}""")
                print(width,rate,'x slowdown',round(90000/sum(ms),1),'fps',round(sorted(ms)[85],1),'ms p95',flush=True)
                cdp.send('Emulation.setCPUThrottlingRate',{'rate':1})
                rollout(page,base,dest)
                assert not errors,errors
                ctx.close()
            browser.close()
        server.shutdown()
if __name__=='__main__':main()

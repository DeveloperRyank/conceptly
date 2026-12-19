"""Browser integration using isolated accounts and mocked audio/AI, not real microphone tests."""
import json
import sys
import tempfile
import threading
from pathlib import Path
from unittest.mock import patch
ROOT=Path(__file__).resolve().parents[1];sys.path.insert(0,str(ROOT))
import profile
import tutor
import app as web
from tools.test_teaching import fixture_script
from playwright.sync_api import sync_playwright
from werkzeug.serving import make_server
MOCK_SPEECH='''
Object.defineProperty(navigator,'mediaDevices',{value:undefined});
window.__recognitions=[];
window.SpeechRecognition=class {
 constructor(){window.__recognitions.push(this);}
 start(){this.active=true;}
 stop(){this.active=false;if(this.onend)this.onend();}
 abort(){this.active=false;if(this.onend)this.onend();}
};
window.speechSynthesis.speak=()=>{throw Error("Forbidden browser voice")};
window.__clips=[];
const doFetch=window.fetch.bind(window);
window.fetch=async(url,options)=>{
 if(url!=="/api/tts")return doFetch(url,options);
 const text=JSON.parse(options.body).text;
 window.__clips.push(text);
 return new Response(text,{headers:{"Content-Type":"audio/wav"}});
};
window.AudioContext=undefined;
window.Audio=class {
 constructor(){this.duration=4;this.paused=true;}
 get currentTime(){return window.__buffering?0:(performance.now()-this.began)/1000;}
 play(){
   this.paused=false;this.began=performance.now();
   window.__clip=this;
   if(!window.__buffering)this.onplaying?.();
   return Promise.resolve();
 }
 pause(){this.paused=true;}
};
'''

def wait_for_clip(page):
    for _ in range(60):
        if page.evaluate("!!window.__clip?.onended && Voice.hasStarted()"):
            return
        page.wait_for_timeout(50)
    raise AssertionError("The voice did not start")

def main():
    with tempfile.TemporaryDirectory() as tmp:
        old=profile.DB_PATH;profile.DB_PATH=Path(tmp)/'browser.db';profile.init_db()
        sid=profile.create_account('Browser fixture','Form 3','browser@example.invalid','Fixture-only-password-83',birth_date='2005-01-01')
        cookie=web.app.session_interface.get_signing_serializer(web.app).dumps({'sid':sid,'_csrf':'browser-csrf'})
        live_state=web.lesson_state
        def state(subject,topic,*a,**kw):
            if topic in {"waves_ii","matrices_transformations"}:
                return live_state(subject,topic,*a,**kw)
            if topic=="refraction_of_light":
                with patch.object(tutor,"_generate_lesson_draft",side_effect=RuntimeError("offline")):
                    return ("ready",None,tutor.generate_lesson(subject,topic,[],"",notes=web.notes.topic_notes(subject,topic)), [], 0)
            script=fixture_script()
            script['steps'][0]={'op':'caption','text':'Introduction'}
            return ('ready',None,tutor._illustrate_lesson(script,subject,topic), [], 0)
        with patch.object(web.llm,'chat',side_effect=TimeoutError),patch.object(web,'lesson_state',side_effect=state),patch.object(web,'_prefetch_narration'),patch.object(web.llm,'tts_available',return_value=True),patch.object(web.llm,'PROVIDER','gemini'),patch.object(web.tutor,'ask_question',return_value={'answer':'Volume is measured in cubic units.','points':['Use cm³.']}),patch.object(web.tutor,'grade_drawing',return_value={'correct':True,'error_type':None,'teacher_note':'Drawing received and checked.'}):
            server=make_server('127.0.0.1',0,web.app,threaded=True);threading.Thread(target=server.serve_forever,daemon=True).start()
            base=f'http://127.0.0.1:{server.server_port}'
            try:
                with sync_playwright() as pw:
                    import os
                    chrome_path = os.environ.get('PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH', 
                        r'C:\Users\PC\AppData\Local\ms-playwright\chromium-1260\chrome-win64\chrome.exe')
                    browser=pw.chromium.launch(executable_path=chrome_path,headless=True)
                    for width in (1440,390):
                        context=browser.new_context(viewport={'width':width,'height':844 if width==390 else 900},has_touch=True,reduced_motion='reduce')
                        context.add_cookies([{'name':'session','value':cookie,'url':base}]);context.add_init_script(MOCK_SPEECH)
                        page=context.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
                        page.emulate_media(reduced_motion="no-preference")
                        for topic in ("physics/waves_ii","mathematics/matrices_transformations"):
                            page.goto(base+"/lesson/"+topic)
                            page.locator("#studio:not(.preparing)").wait_for(timeout=10000)
                            assert page.evaluate("course.length > 0"),page.locator("#notice").inner_text()
                            page.wait_for_timeout(180)
                            first=page.evaluate("inkProgress")
                            page.set_viewport_size({"width":width,"height":810})
                            page.wait_for_timeout(230)
                            assert 0 < first < page.evaluate("inkProgress") < 1
                            assert page.locator("#working [data-writing]").count()
                            if topic=="physics/waves_ii":
                                # Simulate a speech engine that has not produced a first sample.
                                page.evaluate("""()=>{
                                  window.__buffering=true;
                                  jump(course.findIndex(b=>b.scene?.id==='wave'));
                                }""")
                                page.wait_for_timeout(300)
                                assert page.evaluate("!Voice.hasStarted() && inkProgress>0 && inkProgress<1")
                                grip=page.locator(".grip")
                                start=grip.get_attribute("aria-valuenow")
                                grip.press("ArrowUp")
                                assert grip.get_attribute("aria-valuenow")!=start
                            page.set_viewport_size({"width":width,"height":844 if width==390 else 900})
                        page.emulate_media(reduced_motion="reduce")
                        before=profile.get_history(sid=sid)
                        page.goto(base+'/lesson/physics/refraction_of_light')
                        page.locator('#milestones i').first.wait_for()
                        page.emulate_media(reduced_motion="no-preference")
                        page.evaluate("jump(course.findIndex(b=>b.scene?.id==='refraction'))")
                        page.locator('.media-pair select').first.wait_for()
                        assert page.evaluate("course[index].saved.refracted.toFixed(1)==='25.4'")
                        page.locator('.media-pair select').first.select_option('1.5')
                        page.locator('.media-pair select').last.select_option('1')
                        page.locator('.grip').press('ArrowUp')
                        page.locator('.grip').press('ArrowUp')
                        assert page.evaluate("course[index].saved.refracted===null")
                        page.locator('.media-pair select').first.select_option('1')
                        page.locator('.media-pair select').last.select_option('1.5')
                        assert page.locator('#working .katex').count()
                        path=page.locator('#orb canvas')
                        old=path.evaluate('c=>c.toDataURL()')
                        page.wait_for_timeout(220)
                        assert path.evaluate('c=>c.toDataURL()')!=old
                        page.screenshot(path=f'/workspace/work/ray-{width}.png')
                        page.emulate_media(reduced_motion="reduce")
                        page.set_default_timeout(6000)
                        def answer(route):
                            body=route.request.post_data_json
                            if body["intent"]=="boundary":
                                return route.fulfill(json={"move":"ask_open","say":"Which line do we measure from?","question_id":"issued"})
                            if body.get("question_id")=="issued":
                                return route.fulfill(json={"move":"continue","say":"Yes, the normal.","graded":True})
                            return route.fulfill(json={"move":"elaborate","say":"Multiply the three perpendicular dimensions."})
                        page.route('**/api/lesson/respond',answer)
                        assert page.evaluate("""()=> {
                          const mistakes=[];
                          for(const b of course){
                            for(const l of b.lines){
                              const el=document.createElement("div");
                              typeset(el,l.text);
                              if(el.dataset.formulaFallback||el.innerText.includes('$'))mistakes.push(l.text);
                            }
                          }
                          return mistakes.length===0 && course.filter(b=>b.challenge).length===2;
                        }""")
                        # One board through prediction, working and the final check.
                        page.evaluate("""()=>{
                          jump(course.findIndex(b=>b.predict));
                          window.problemLine=document.querySelector('#working [data-problem]');
                          afterPart(course[index]);
                        }""")
                        page.locator('#answer').wait_for()
                        assert page.evaluate("!!waiting && tutorRequest===null && !!course[index].followUp")
                        page.locator('#skip').click()
                        assert page.evaluate("""()=>{
                          const sheet=course[index].sheet;
                          while(course[index+1]?.sheet===sheet) {index++;paint(course[index]);}
                          return !!window.problemLine && window.problemLine.isConnected &&
                            !window.problemLine.hidden && document.querySelectorAll('#working .ink-line').length>=4;
                        }""")
                        page.evaluate("jump(course.findIndex(b=>b.title==='The normal is our reference'))")
                        page.evaluate("askTutor('', 'boundary')")
                        page.locator("#answer").wait_for()
                        # Simulate a lost reply while the mic fires an interim event.
                        page.evaluate("""() => {
                          window.originalFetch = window.fetch;
                          window.fetch = (url, opts) => {
                            if (!url.endsWith('/respond')) return originalFetch(url, opts);
                            return new Promise((_, reject) => {
                              window.timeoutReply = () => reject(new DOMException("signal timed out", "TimeoutError"));
                            });
                          };
                        }""")
                        page.locator("#answer").fill("The normal")
                        page.locator("#submit-answer").click()
                        page.wait_for_timeout(2250)
                        assert page.evaluate("Voice.isDone() && !__clips.some(t=>/thinking that through/i.test(t))")
                        page.evaluate("interrupt(); timeoutReply(); window.fetch = originalFetch; void 0")
                        page.get_by_text("Retry",exact=True).wait_for()
                        assert page.locator("#answer").input_value()=="The normal"
                        assert page.locator("#answer").is_editable()
                        assert "Feedback took too long" in page.locator("#prompt").inner_text()
                        assert page.evaluate("questionId==='issued' && tutorRequest===null")

                        page.locator("#submit-answer").click()
                        page.get_by_text("Yes, the normal.",exact=True).wait_for()
                        page.evaluate("window.__clip.onended()")
                        page.wait_for_timeout(180)
                        assert page.evaluate("!waiting && byId('check').hidden")
                        page.evaluate("jump(course.findIndex(b=>b.challenge))")
                        page.evaluate("afterPart(course[index])")
                        page.locator("#skip").click()
                        assert page.evaluate("course[index-1].challenge && !waiting")
                        page.evaluate("jump(course.findIndex(b=>b.title.startsWith('Worked example ·'))+4)")
                        page.screenshot(path=f'/workspace/work/working-{width}.png')
                        for subject,topic in [('physics','reflection_at_curved_surfaces'),('chemistry','introduction_to_chemistry'),('computer','hardware'),('mathematics','volume_area')]:
                            page.goto(f'{base}/lesson/{subject}/{topic}')
                            page.locator('#milestones i').first.wait_for()
                            assert page.evaluate('!course[0].scene')
                            assert not page.locator('#spoken').count()
                            if subject=='physics':
                                page.emulate_media(reduced_motion='no-preference')
                                page.evaluate('jump(0)')
                                page.wait_for_timeout(200)
                                assert page.evaluate('inkProgress>0 && inkProgress<1')
                                assert page.locator('.ink-line').first.evaluate("el=>!!el.style.clipPath")
                                page.locator('#freeze').click()
                                assert page.evaluate('pauseRequested && !paused && !Voice.isDone()')
                                page.evaluate('window.__clip.onended()')
                                page.locator('#freeze.paused').wait_for()
                                assert page.evaluate('chunk===0 && index===0')
                                page.locator('#freeze').click()
                                assert page.evaluate('chunk===1 && !paused')
                                page.emulate_media(reduced_motion='reduce')
                            if subject=='mathematics':
                                assert page.evaluate(r'''()=> {
                                    const el=document.createElement('div');
                                    typeset(el,'Simplify (x² - 9)/(x - 3) and state the restriction.');
                                    if(!el.querySelector('.mfrac')||!el.textContent.includes('restriction'))return false;
                                    typeset(el,String.raw`Use \(\frac{1}{2}\) and $$x^{12}$$.`);
                                    if(el.querySelectorAll('.katex').length!==2)return false;
                                    typeset(el,'H⁺(aq) + OH⁻(aq) → H₂O(l). Spectator ions are omitted.', 'chemistry');
                                    return !!el.querySelector('.katex')&&el.textContent.includes('Spectator ions');
                                }''')
                            if subject=='computer':
                                page.emulate_media(reduced_motion='no-preference')
                                page.evaluate('jump(course.findIndex(b=>b.figure))')
                                strokes=page.locator('#illustration path[stroke-dashoffset]')
                                initial=strokes.evaluate_all("paths=>paths.map(p=>p.getAttribute('stroke-dashoffset'))")
                                page.wait_for_timeout(350)
                                assert initial and initial!=strokes.evaluate_all("paths=>paths.map(p=>p.getAttribute('stroke-dashoffset'))")
                                page.emulate_media(reduced_motion='reduce')
                            page.evaluate("jump(course.findIndex(b=>b.figure||b.scene||b.title==='Lesson objectives'&&SUBJECT==='chemistry'))")
                            page.wait_for_timeout(300)
                            assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
                            assert not page.locator('#notice').text_content(),page.locator('#notice').text_content()
                            page.screenshot(path=f'/workspace/work/{subject}-{width}.png')
                            if subject=='computer':assert 'CPU' in page.locator('#illustration').text_content()
                            if subject=='chemistry':assert page.evaluate('course.every(b=>!b.scene)')
                            if subject in ('physics','mathematics'):
                                grip=page.locator('.grip')
                                val=grip.get_attribute('aria-valuenow')
                                grip.press('ArrowUp')
                                assert val!=grip.get_attribute('aria-valuenow')
                        result=page.evaluate('''()=>{
                            const box=byId('working');
                            byId('illustration').replaceChildren(); const saved=box.innerHTML;
                            box.replaceChildren();
                            for(let i=0;i<3;i++){
                              const el=document.createElement('button');
                              el.className='ink-line';
                              typeset(el,'Simplify (x² - 9)/(x - 3) and state the restriction. The denominator must remain nonzero.');
                              box.append(el);
                            }
                            fitBoard();
                            const fits=box.scrollWidth<=box.clientWidth+1&&box.scrollHeight<=box.clientHeight+1;
                            const report=[fits,box.scrollWidth,box.clientWidth,box.scrollHeight,box.clientHeight,...Array.from(box.children,l=>l.getBoundingClientRect().height)];
                            box.innerHTML=saved;
                            return report;
                        }''')
                        assert result[0],result
                        assert page.evaluate("micOn && window.__recognitions.length > 0")
                        assert page.evaluate("!questionIntent('the music is playing') && questionIntent('Why cubic units?')")
                        page.evaluate("""()=>{const result=[{transcript:'Why cubic units?'}];result.isFinal=true;window.__recognitions.at(-1).onresult({resultIndex:0,results:[result]})}""")
                        page.locator('#orb[data-mode="Speaking"]').wait_for()
                        assert 'Multiply the three' in page.evaluate('spokenLine')
                        page.locator('#orb').click()
                        with page.expect_request(lambda r: r.url.endswith('/api/lesson/respond') and r.post_data_json['intent']=='reexplain'):
                            page.locator('#back-part').click()
                        assert not page.locator('#transcript').count()
                        page.locator('#contents').click()
                        assert page.locator('#entries button').count()>10
                        page.locator('#dismiss').click()
                        assert profile.get_history(sid=sid)==before
                        assert profile.get_lesson_activity(sid=sid)
                        for slug,scene in [('fluid_flow','flow'),('hookes_law','loadLab')]:
                            page.goto(base+'/lesson/physics/'+slug)
                            page.locator('#studio:not(.preparing)').wait_for()
                            assert page.evaluate("course[0].text.includes('welcome') && course.at(-1).section==='closing'")
                            page.locator('#contents').click()
                            page.screenshot(path=f'/workspace/work/outline-{width}.png')
                            page.locator('#find-section').fill('Simulation')
                            page.locator('#entries button:visible').first.click()
                            page.locator('.experiment input').wait_for()
                            assert page.evaluate("shown.scene.id") == scene
                            change=20 if scene=='flow' else 200
                            track='.experiment circle' if scene=='flow' else '.experiment polyline'
                            old=page.locator(track).first.evaluate("el=>el.outerHTML")
                            page.locator('.experiment input').evaluate("(el,x)=>{el.value=x;el.dispatchEvent(new Event('input'))}",change)
                            page.wait_for_timeout(320)
                            assert page.locator(track).first.evaluate("el=>el.outerHTML") != old
                            assert page.evaluate("shown.saved.speed===1" if scene=='flow' else "shown.saved.extension===.08")
                            page.screenshot(path=f'/workspace/work/{scene}-{width}.png')
                            page.evaluate("afterPart(course[index])")
                            assert page.evaluate("waiting.kind==='explore' && byId('prompt').innerText.length>20")
                            page.locator('#skip').click()
                            page.evaluate("jump(course.findIndex(b=>b.scene?.experiment))")
                            page.locator('#skip-lab').click()
                            assert not page.locator('.experiment').count()
                            page.evaluate("jump(course.length-1,course.at(-1).chunks.length-1)")
                            wait_for_clip(page)
                            if scene=='flow':
                                page.evaluate("window.__clip.onended()")
                            else:
                                page.evaluate("window.__clip.onerror()")
                                assert not page.locator('#read-line').count()
                                assert not page.locator('#finish').is_visible()
                                page.locator('#audio-retry').click()
                                wait_for_clip(page)
                                page.evaluate("window.__clip.onended()")
                            page.locator('#finish').wait_for(timeout=5000)
                            assert page.evaluate("!micOn && completed && Voice.isDone()")
                            assert not page.locator('#dock').is_visible()
                            if scene=='flow':
                                page.screenshot(path=f'/workspace/shared/Conceptly-finished-{width}.png')
                            page.locator('#replay-course').click()
                            assert page.evaluate("index===0 && !completed")
                        # Calculator and real image submission from the pointer pad.
                        page.goto(base+'/exam/physics/pressure');page.locator('.answer-canvas').wait_for()
                        page.locator('.exam-calculator summary').click();page.locator('.calc-expression').fill('12 × sin(30)');page.locator('.calc-expression').press('Enter')
                        assert page.locator('.exam-calculator output').inner_text()=='6'
                        canvas=page.locator('.answer-canvas');canvas.scroll_into_view_if_needed();box=canvas.bounding_box()
                        page.locator('[data-tool="line"]').click()
                        page.mouse.move(box['x']+30,box['y']+30);page.mouse.down();page.mouse.move(box['x']+120,box['y']+70,steps=5);page.mouse.up()
                        page.wait_for_timeout(600)
                        assert page.evaluate('draft.answers[0].strokes.length')==1
                        page.reload();page.locator('.answer-canvas').wait_for()
                        assert page.evaluate('draft.answers[0].strokes.length')==1
                        page.locator('[data-tool="undo"]').click();assert page.evaluate('!draft.answers[0]')
                        page.locator('[data-tool="pen"]').click()
                        canvas=page.locator('.answer-canvas');canvas.scroll_into_view_if_needed();box=canvas.bounding_box()
                        # Touch pointer drawing uses the same coordinate conversion as mouse/stylus.
                        cdp=context.new_cdp_session(page)
                        cdp.send('Input.dispatchTouchEvent',{'type':'touchStart','touchPoints':[{'x':box['x']+25,'y':box['y']+25}]})
                        cdp.send('Input.dispatchTouchEvent',{'type':'touchMove','touchPoints':[{'x':box['x']+90,'y':box['y']+70}]})
                        cdp.send('Input.dispatchTouchEvent',{'type':'touchEnd','touchPoints':[]})
                        cdp.detach()
                        page.locator('.ans-work').fill('P = F/A = 120/0.03');page.locator('.ans-final').fill('4000 Pa')
                        page.screenshot(path=f'/workspace/work/exam-{width}.png',full_page=True)
                        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
                        assert page.evaluate('!!draft.answers[0].image')
                        page.locator('#btn-submit').click();page.wait_for_url('**/results/*');page.locator('.result-row').wait_for()
                        assert page.locator('.submitted-drawing').count()==1
                        assert 'Drawing received' in page.locator('.result-row').inner_text()
                        page.goto(base+'/exam/physics/heat_transfer');assert page.locator('.answer-canvas').count()==0
                        assert page.locator('textarea').count()==1
                        page.goto(base+'/exam/mathematics/numbers');assert page.locator('.answer-canvas').count()==1
                        page.goto(base+'/exam/computer/hardware');assert page.locator('.exam-calculator,.answer-canvas').count()==0
                        assert not errors,errors
                        print(f'PASS {width}px: hands-free voice, outline, inline 3D, hardware diagram, calculator, drawing persistence/submission, theory unchanged')
                        context.close()
                    browser.close()
            finally:server.shutdown();profile.DB_PATH=old

if __name__=='__main__':main()

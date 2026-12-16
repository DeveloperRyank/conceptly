"""Run the actual browser adapter against all live topic guides, offline."""
import json
from pathlib import Path
import subprocess
import sys
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
import app
import curriculum
import tutor
from tools.test_teaching import fixture_script


class CourseTests(unittest.TestCase):
    def test_every_guide_and_legacy_steps(self):
        cases = []
        for subject in ('chemistry', 'mathematics', 'physics', 'computer'):
            for topic in curriculum.topics(subject):
                slug = topic['slug']
                if not app.topic_ready(subject, slug):
                    continue
                script = fixture_script()
                script["steps"][0] = dict(op="caption", text=topic["name"])
                cases.append([subject, slug, tutor._illustrate_lesson(script, subject, slug)])
        js = '\n'.join((ROOT/'static/js'/file).read_text() for file in ('scenes.js', 'labs.js', 'experiments.js', 'course.js'))
        js += """
const assert=require('node:assert/strict');
const PRACTICE=[],CONCEPT_NAMES={};
const cases=JSON.parse(require('fs').readFileSync(0,'utf8'));
const coverage=[],reviewing=false;let TOPIC,SUBJECT;
for (const [subject,topic,data] of cases){
 TOPIC=topic; SUBJECT=subject;
 const course=planLesson(prepareCourse(data,subject,topic),topic);
 assert.equal(course[0].section,'welcome');
 assert.equal(course.at(-1).section,'closing');
 assert(course.some(b=>b.followUp),topic);
 if(course.some(b=>b.scene))coverage.push(topic);
 const lab=labs.get(subject+':'+topic);if(lab)assert(course.some(b=>b.scene?.id===lab.id),topic);
 assert(!course[0].scene && course[0].lines.length,topic);
 assert(course.every(b=>b.chunks.length && b.additions.length<=3 && b.lines.filter(l=>!l.problem).length<=6),topic);
 assert(course.findIndex(b=>b.section==='recap')<course.findIndex(b=>b.title.startsWith('Test question')),topic);
 assert.equal(course.filter(b=>b.title.startsWith('Test question')).length,2,topic);
 if(topic.startsWith('intro')||topic==='hardware'||topic==='ethics')assert(course.every(b=>!b.scene),topic);
 if(['volume_area','thin_lenses','reflection_at_curved_surfaces','waves_i','hookes_law'].includes(topic))
   assert(course.some(b=>b.scene),topic);
}
const old=prepareCourse({title:'Test',steps:[{narration:'Read the axis.',actions:[{type:'label',text:'x'},{type:'draw',shape:'circle',cx:50,cy:50,r:20},{type:'highlight',cx:50,cy:50}]}]},'mathematics','numbers');
assert.equal(old[0].actions.length,2);
assert.equal(old[0].lines[0].text,'x');
for(const scene of scenes.values()){
 if(scene.experiment){assert(['flow','loadLab'].includes(scene.id));continue;}
 const [lo,hi,initial]=scene.schema[scene.key];
 assert.equal(scene.validate({[scene.key]:Infinity}),initial);
 for(const v of [lo,initial,hi]){
   const frame=scene.render(v);
   assert(!/NaN|Infinity/.test(frame.svg),scene.id);
   assert(Object.keys(frame.anchors).length,scene.id);
 }
}
assert(Math.abs(refract(40,1,1.5).refracted-25.374)<0.01);
assert.equal(refract(42,1.5,1).refracted,null);
assert.equal(refract(0,1.5,1).refracted,0);
assert.equal(refract(30,2,1).refracted,90);
assert.equal(scenes.get('atom').render(11).state.shells.join(','),'2,8,1');
assert.equal(scenes.get('loop').render(4).state.sum,10);
assert.equal(scenes.get('plot_physics_pressure').render(4).state.y,15);
console.log(coverage.length,coverage.join(', '));
console.log(cases.length+' topic adapters, '+scenes.size+' scenes');
"""
        subprocess.run(['node', '-e', js], input=json.dumps(cases), text=True, check=True)


if __name__ == '__main__':
    unittest.main()

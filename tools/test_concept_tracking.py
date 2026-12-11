"""Concept coverage and recovery regression checks; all writes use a disposable database."""
import sys,tempfile,unittest
from pathlib import Path
from unittest.mock import patch
from concurrent.futures import ThreadPoolExecutor
ROOT=Path(__file__).resolve().parents[1];sys.path.insert(0,str(ROOT))
import app as web,profile,classifier,concepts,tutor

class ConceptTrackingTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory();self.old=profile.DB_PATH
        profile.DB_PATH=Path(self.tmp.name)/'test.db';profile.init_db()
        self.a=profile.create_account('A','Form 3','a@example.invalid','Fixture-password-83',birth_date='2005-01-01')
        self.b=profile.create_account('B','Form 3','b@example.invalid','Fixture-password-83',birth_date='2005-01-01')
        self.row=classifier.questions_for_topic('mathematics','numbers')[0]
        self.client=web.app.test_client()
        with self.client.session_transaction() as s:s.update(sid=self.a,_csrf='fixture')
    def tearDown(self):
        profile.DB_PATH=self.old;profile.set_current(None);self.tmp.cleanup()
    def old_answer(self,sid=None,correct=False,question=None):
        profile.record_answer('mathematics','numbers',correct,error_type=None if correct else 'computational',question=question or self.row['question'],sid=sid or self.a)
    def test_every_live_question_has_a_valid_concept(self):
        total=0
        for subject in ['chemistry','mathematics','physics','computer']:
            for row in classifier.load_subject(subject).to_dict('records'):
                self.assertIsNotNone(concepts.concept_entry(subject,row['topic'],row['concept']))
                total+=1
        self.assertEqual(total,443)
    def test_submission_uses_server_tag_and_updates_progress(self):
        response=self.client.post('/api/submit_test',json={'subject':'mathematics','topic':'numbers','answers':[{'uid':self.row['uid'],'answer':'17','concept':'forged'}]},headers={'X-CSRF-Token':'fixture'})
        self.assertEqual(response.status_code,200)
        job=profile.get_grading_job(response.json['job_id'],self.a)
        self.assertEqual(job['payload'][0]['concept'],self.row['concept'])
        with patch.object(tutor,'grade_answers',return_value=[{'correct':True,'error_type':None,'teacher_note':'Checked'}]):
            web.run_grading(job['id'],self.a,'mathematics','numbers',job['payload'])
        rows=profile.get_concepts(sid=self.a)
        self.assertEqual(rows[0]['answers'],1)
        response=self.client.get('/analytics')
        self.assertIn(b'Order of operations',response.data)
    def test_old_answers_replay_in_order_once_and_remain_private(self):
        self.old_answer(correct=True);self.old_answer(correct=False)
        profile.record_answer('mathematics','numbers',True,concept=self.row['concept'],question=self.row['question'],sid=self.a)
        self.old_answer(sid=self.b)
        before=profile.get_history(sid=self.a)
        self.assertEqual(profile.reconcile_concept_history(self.a),2)
        self.assertEqual(profile.reconcile_concept_history(self.a),0)
        row=profile.get_concepts(sid=self.a)[0]
        p=profile.P_INIT
        for correct in [True,False,True]:p=round(profile._bkt_step(p,correct),4)
        self.assertEqual(row['answers'],3);self.assertEqual(row['p'],p)
        self.assertEqual(profile.get_concepts(sid=self.b),[])
        self.assertEqual([r['ts'] for r in before],[r['ts'] for r in profile.get_history(sid=self.a)])
    def test_unknown_questions_and_lesson_views_are_not_mastery(self):
        self.old_answer(question='Unmatched question')
        profile.record_lesson_activity('mathematics','numbers',True,sid=self.a)
        self.assertEqual(profile.reconcile_concept_history(self.a),0)
        self.assertEqual(profile.get_concepts(sid=self.a),[])
    def test_progress_replays_repeated_mistakes_once(self):
        self.old_answer()
        self.old_answer()
        for _ in range(2):
            self.assertEqual(self.client.get('/analytics').status_code,200)
            tally=profile.get_error_tally(sid=self.a)
            self.assertEqual(tally[('mathematics:numbers',self.row['concept'])]['computational'],2)

    def test_concurrent_repairs_do_not_double_count(self):
        self.old_answer()
        with ThreadPoolExecutor(max_workers=2) as pool:
            counts=list(pool.map(profile.reconcile_concept_history,[self.a,self.a]))
        self.assertEqual(sum(counts),1)
        self.assertEqual(profile.get_concepts(sid=self.a)[0]['answers'],1)
    def test_repair_rolls_back_if_mastery_update_fails(self):
        self.old_answer()
        with patch.object(profile,'_mastery_update',side_effect=RuntimeError('fixture failure')):
            with self.assertRaises(RuntimeError):profile.reconcile_concept_history(self.a)
        self.assertIsNone(profile.get_history(sid=self.a)[0]['concept'])
        self.assertEqual(profile.get_concepts(sid=self.a),[])
        self.assertEqual(profile.reconcile_concept_history(self.a),1)

if __name__=='__main__':unittest.main()

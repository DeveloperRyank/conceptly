"""Activity persistence, privacy and error-page regression checks with a disposable DB."""
import sys, tempfile, unittest
from unittest.mock import patch
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1];sys.path.insert(0,str(ROOT))
import profile
import app as web

class ProgressTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory();self.old=profile.DB_PATH
        profile.DB_PATH=Path(self.tmp.name)/'test.db';profile.init_db()
        self.a=profile.create_account('A','Form 3','a@example.invalid','Fixture-password-83',birth_date='2005-01-01')
        self.b=profile.create_account('B','Form 3','b@example.invalid','Fixture-password-83',birth_date='2005-01-01')
        self.client=web.app.test_client()
        with self.client.session_transaction() as session:session.update(sid=self.a,_csrf='fixture-csrf')
    def tearDown(self):
        profile.DB_PATH=self.old;profile.set_current(None);self.tmp.cleanup()
    def post(self,completed=False,**kw):
        return self.client.post('/api/lesson/activity',json=dict(subject='mathematics',topic='volume_area',completed=completed,**kw),headers={'X-CSRF-Token':'fixture-csrf'})
    def test_replay_is_idempotent_and_does_not_change_mastery(self):
        for completed in [False,True,True,False]:self.assertEqual(self.post(completed).status_code,200)
        rows=profile.get_lesson_activity(self.a)
        self.assertEqual(len(rows),1);self.assertEqual(rows[0]['completed'],1)
        self.assertEqual(profile.get_history(sid=self.a),[])
        self.assertEqual(profile.get_lesson_activity(self.b),[])
        page=self.client.get('/analytics');self.assertEqual(page.status_code,200)
        self.assertIn(b'1 opened',page.data);self.assertIn(b'Completed',page.data)
        self.assertEqual(self.client.get('/account').status_code,200)
        self.assertEqual(len(profile.export_account(self.a)['data']['lesson_activity']),1)
        profile.delete_account(self.a);self.assertEqual(profile.get_lesson_activity(self.a),[])
    def test_live_answer_tracks_only_the_issued_question(self):
        import json
        subject, topic = "mathematics", "numbers"
        concept = next(iter(web.classifier.tagged_concepts(subject, topic)))
        def respond(intent, response, **fields):
            with patch.object(web.llm, "chat", return_value=json.dumps(response)):
                r = self.client.post("/api/lesson/respond",
                    json=dict(subject=subject, topic=topic, intent=intent, **fields),
                    headers={"X-CSRF-Token": "fixture-csrf"})
                self.assertEqual(r.status_code, 200)
                return r.get_json()
        issued = respond("boundary", dict(move="ask_open", say="What is three plus two?", concept=concept))
        feedback = dict(move="elaborate", say="The sum is five.", correct=True)
        respond("speech",feedback,speech="Five",question_id="stale")
        self.assertFalse(profile.get_concepts(sid=self.a))
        for _ in range(2):
            respond("speech",feedback,speech="Five",question_id=issued["question_id"])
        self.assertEqual(profile.get_concepts(sid=self.a)[0]["answers"],1)
        self.assertFalse(profile.get_concepts(sid=self.b))

    def test_guided_practice_checks_cached_material(self):
        import json
        subject, topic = "physics", "refraction_of_light"
        prompt = "What is the angle to the normal if a ray is 60 degrees to the surface?"
        script = {"steps":[{"op":"caption","section":"example","concept":"snells_law"},
                           {"op":"write","id":"question","text":prompt},
                           {"op":"caption","section":"continuation"},
                           {"op":"write","id":"answer","text":"30 degrees"}]}
        profile.save_lesson(subject,topic,script,"fixture",sid=self.a)
        with patch.object(web.llm, "chat", side_effect=TimeoutError):
            result = self.client.post("/api/lesson/respond",json=dict(
                subject=subject,topic=topic,intent="speech",speech="Twenty degrees",challenge=prompt),
                headers={"X-CSRF-Token":"fixture-csrf"}).get_json()
            self.assertIsNone(result["graded"])
            self.assertIn("30 degrees", result["say"])
            self.assertFalse(profile.get_concepts(sid=self.a))
        with patch.object(web.llm, "chat", return_value=json.dumps(dict(
            say="Correct, those angles add up to ninety degrees.",move="continue",correct=True))) as model:
            response=self.client.post("/api/lesson/respond",json=dict(
                subject=subject,topic=topic,intent="speech",speech="Thirty degrees",challenge=prompt),
                headers={"X-CSRF-Token":"fixture-csrf"})
            self.assertTrue(response.get_json()["graded"])
            self.assertEqual(json.loads(model.call_args.args[1])["reference"],"30 degrees")
            self.assertEqual(profile.get_concepts(sid=self.a)[0]["answers"],1)

    def test_account_photo_round_trip(self):
        from io import BytesIO
        from PIL import Image
        raw=BytesIO()
        Image.new("RGB",(200,140),"navy").save(raw,"PNG")
        raw.seek(0)
        response=self.client.post("/account/avatar",data={"csrf_token":"fixture-csrf","photo":(raw,"avatar.png")})
        self.assertEqual(response.status_code,302)
        self.assertIn(b"data:image/jpeg;base64,",self.client.get("/account").data)
        for path in ("/", "/upload", "/analytics", "/subject/physics"):
            html = self.client.get(path).data
            self.assertIn(b'class="profile-circle"', html)
            self.assertNotIn(b'data:image/jpeg;base64,', html)
        self.assertIsNone(profile.get_student(self.b)["avatar"])
        self.client.post("/account/avatar",data={"csrf_token":"fixture-csrf","remove":"yes"})
        self.assertIsNone(profile.get_student(self.a)["avatar"])

    def test_validation_and_csrf(self):
        self.assertEqual(self.client.post('/api/lesson/activity',json={}).status_code,400)
        self.assertEqual(self.post('yes').status_code,400)
        with self.client.session_transaction() as session:session.pop('sid')
        self.assertEqual(self.post().status_code,401)
    def test_new_password_policy_and_hashing(self):
        with self.assertRaises(ValueError):
            profile.create_account('C','Form 3','c@example.invalid','shortpass',birth_date='2005-01-01')
        self.assertEqual(profile.sign_in('a@example.invalid','Fixture-password-83'),self.a)
        self.assertIsNone(profile.sign_in('a@example.invalid','wrong-password'))
    def test_server_error_survives_database_failure(self):
        with patch.object(profile, 'get_student', side_effect=RuntimeError('fixture database offline')):
            with patch.dict(web.app.config, {'PROPAGATE_EXCEPTIONS': False}):
                response=self.client.get('/account')
        self.assertEqual(response.status_code,500)
        self.assertIn(b'Conceptly',response.data)
        self.assertNotIn(b'fixture database offline',response.data)

    def test_errors_and_private_cache(self):
        response=self.client.get('/does-not-exist')
        self.assertEqual(response.status_code,404);self.assertIn(b'Conceptly',response.data)
        self.assertEqual(response.headers['Cache-Control'],'private, no-store')
        self.assertEqual(response.headers['X-Content-Type-Options'],'nosniff')
        self.assertIn('frame-ancestors',response.headers['Content-Security-Policy'])
        with self.client.session_transaction() as session:session.clear()
        self.assertEqual(self.client.get('/does-not-exist').status_code,404)

if __name__=='__main__':unittest.main()

import hashlib, importlib.util, json, pathlib, shutil, tempfile, time, unittest
MODULE=pathlib.Path(__file__).with_name('pull.py')
spec=importlib.util.spec_from_file_location('standby_pull',MODULE)
pull=importlib.util.module_from_spec(spec); spec.loader.exec_module(pull)
class SnapshotAcceptance(unittest.TestCase):
    def setUp(self):
        self.temporary=tempfile.TemporaryDirectory()
        self.root=pathlib.Path(self.temporary.name)
        self.export=self.root/'export'; self.export.mkdir()
        pull.ROOT=self.root/'standby'; pull.ROOT.mkdir()
        self.old_fetch=pull.fetch
        def fetch(remote,local,extra=()):
            src=self.export/remote; dst=pathlib.Path(local)
            if src.is_dir(): shutil.copytree(src,dst,dirs_exist_ok=True)
            else: dst.parent.mkdir(parents=True,exist_ok=True); shutil.copyfile(src,dst)
        pull.fetch=fetch
    def tearDown(self):
        pull.fetch=self.old_fetch
        self.temporary.cleanup()
    def publish(self,gen,contents=b'first'):
        snap=self.export/'snapshots'/gen; (snap/'runtime/web').mkdir(parents=True)
        (snap/'runtime/web/index.html').write_bytes(contents)
        manifest={'generation':gen,'files':{'runtime/web/index.html':{'sha256':hashlib.sha256(contents).hexdigest(),'size':len(contents),'mode':420}},'images':{}}
        (snap/'manifest.json').write_text(json.dumps(manifest))
        pointer={'generation':gen,'manifest_sha256':pull.digest(snap/'manifest.json'),'checked_at':int(time.time())}
        (self.export/'latest.json').write_text(json.dumps(pointer))
        return snap,pointer
    def test_verified_snapshot_becomes_current(self):
        self.publish('20261129T020000Z-12345678')
        pull.pull()
        self.assertEqual(json.loads((pull.ROOT/'current.json').read_text())['generation'],'20261129T020000Z-12345678')
        self.assertTrue(json.loads((pull.ROOT/'pull-status.json').read_text())['ok'])
    def test_corruption_preserves_previous_snapshot(self):
        self.publish('20261129T020000Z-12345678'); pull.pull()
        before=(pull.ROOT/'current.json').read_bytes()
        snap,_=self.publish('20261129T020100Z-12345678',b'next')
        (snap/'runtime/web/index.html').write_bytes(b'corrupt')
        with self.assertRaises(AssertionError): pull.pull()
        self.assertEqual((pull.ROOT/'current.json').read_bytes(),before)
        self.assertEqual((pull.ROOT/'snapshots/20261129T020000Z-12345678/runtime/web/index.html').read_bytes(),b'first')
    def test_stale_primary_does_not_report_success(self):
        _,pointer=self.publish('20261129T020000Z-12345678')
        pointer['checked_at']-=700
        (self.export/'latest.json').write_text(json.dumps(pointer))
        with self.assertRaises(AssertionError): pull.pull()
        self.assertFalse((pull.ROOT/'current.json').exists())
    def test_unlisted_file_is_rejected(self):
        snap,_=self.publish('20261129T020000Z-12345678')
        (snap/'unexpected').write_text('not in manifest')
        with self.assertRaises(AssertionError): pull.pull()
        self.assertFalse((pull.ROOT/'current.json').exists())
    def test_manifest_path_traversal_is_rejected(self):
        for path in ('../secret','/etc/shadow','runtime/../../secret'):
            with self.assertRaises(ValueError): pull.relative(path)
if __name__=='__main__': unittest.main()

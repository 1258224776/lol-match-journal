import importlib.util
import json
import os
import pathlib
import tempfile
import time
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location('exchange', pathlib.Path(__file__).with_name('exchange.py'))
exchange = importlib.util.module_from_spec(spec)
spec.loader.exec_module(exchange)


class ExchangeTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = pathlib.Path(self.temp.name)
        self.src = self.root / 'source'
        self.src.mkdir()
        (self.src / 'index.json').write_text('{"current":"ok"}')
        self.out = self.root / 'export'

    def tearDown(self):
        self.temp.cleanup()

    def publish(self):
        return exchange.publish(self.src, self.out, 'catalog')

    def test_roundtrip_and_unlisted_file_rejected(self):
        pointer = self.publish()
        snapshot = self.out / 'catalog' / pointer['generation']
        exchange.verify(snapshot, pointer, 'catalog')
        (snapshot / 'files' / 'surprise.json').write_text('{}')
        with self.assertRaises(ValueError):
            exchange.verify(snapshot, pointer, 'catalog')

    def test_unchanged_publish_reuses_generation(self):
        pointer = self.publish()
        self.assertEqual(self.publish(), pointer)
        generations = [p for p in (self.out / 'catalog').iterdir() if p.is_dir()]
        self.assertEqual(len(generations), 1)

    def test_changed_generation_reuses_only_immutable_files(self):
        (self.src / 'other.json').write_text('{"v":1}')
        first = self.publish()
        first_dir = self.out / 'catalog' / first['generation'] / 'files'
        (self.src / 'index.json').write_text('{"current":"new"}')
        second = self.publish()
        second_dir = self.out / 'catalog' / second['generation'] / 'files'
        self.assertNotEqual(first, second)
        self.assertEqual((first_dir / 'other.json').stat().st_ino, (second_dir / 'other.json').stat().st_ino)
        self.assertNotEqual((self.src / 'other.json').stat().st_ino, (second_dir / 'other.json').stat().st_ino)
        self.assertEqual(json.loads((first_dir / 'index.json').read_text()), {'current': 'ok'})
        (self.src / 'other.json').write_text('{"v":2}')
        self.assertEqual(json.loads((second_dir / 'other.json').read_text()), {'v': 1})
        exchange.verify(self.out / 'catalog' / second['generation'], second, 'catalog')

    def test_corrupt_previous_file_is_not_republished(self):
        first = self.publish()
        (self.out / 'catalog' / first['generation'] / 'files/index.json').write_text('{"bad":true}')
        second = self.publish()
        self.assertNotEqual(first, second)
        exchange.verify(self.out / 'catalog' / second['generation'], second, 'catalog')

    def test_retention_starts_when_superseded_and_runs_on_noop(self):
        first = self.publish()
        first_dir = self.out / 'catalog' / first['generation']
        old = time.time() - 2 * 86400
        os.utime(first_dir, (old, old))
        (self.src / 'index.json').write_text('{"v":2}')
        second = self.publish()
        self.assertTrue(first_dir.exists(), 'in-flight previous generation was removed')
        self.assertGreater(first_dir.stat().st_mtime, old + 86400)
        os.utime(first_dir, (old, old))
        current = self.out / 'catalog' / second['generation']
        os.utime(current, (old, old))
        self.assertEqual(self.publish(), second)
        self.assertFalse(first_dir.exists())
        self.assertTrue(current.exists(), 'current generation must never expire')

    def test_tamper_and_unsafe_paths_rejected(self):
        pointer = self.publish()
        snapshot = self.out / 'catalog' / pointer['generation']
        (snapshot / 'files' / 'index.json').write_text('{"current":"bad"}')
        with self.assertRaises(ValueError):
            exchange.verify(snapshot, pointer, 'catalog')
        for p in ('../secret.json', '/etc/shadow', 'a/../index.json', 'a\\b.json', '.cache/a.json', 'app.js', 'a\nb.json', 'a\x00b.json'):
            with self.assertRaises(ValueError, msg=p):
                exchange.safe_path(p, 'catalog')
        with self.assertRaises(ValueError):
            exchange.safe_path('index.json', 'stats')

    def test_invalid_json_preserves_old_pointer(self):
        self.publish()
        latest = self.out / 'catalog' / 'latest.json'
        before = latest.read_bytes()
        (self.src / 'index.json').write_text('broken')
        with self.assertRaises(ValueError):
            self.publish()
        self.assertEqual(latest.read_bytes(), before)

    def test_staging_keeps_previous_files_without_mutating_them(self):
        pointer = self.publish()
        snap = self.out / 'catalog' / pointer['generation']
        manifest = exchange.verify(snap, pointer, 'catalog')
        current = self.root / 'live'
        current.mkdir()
        (current / 'index.json').write_text('{"old":true}')
        (current / 'retained.json').write_text('{}')
        stage = exchange.prepare(current, snap, manifest)
        self.assertEqual((current / 'index.json').read_text(), '{"old":true}')
        self.assertEqual(json.loads((stage / 'index.json').read_text()), {'current': 'ok'})
        self.assertTrue((stage / 'retained.json').exists())

    def test_manifest_bounds_before_payload_fetch(self):
        pointer = self.publish()
        snap = self.out / 'catalog' / pointer['generation']
        manifest = json.loads((snap / 'manifest.json').read_text())
        manifest['files']['index.json']['size'] = exchange.MAX_BYTES + 1
        (snap / 'manifest.json').write_text(json.dumps(manifest))
        pointer['sha256'] = exchange.digest(snap / 'manifest.json')
        with self.assertRaises(ValueError):
            exchange.verify_manifest(snap, pointer, 'catalog')

    def test_acceptance_failure_restores_previous_tree(self):
        live = self.root / 'live'
        stage = self.root / 'stage'
        live.mkdir(); stage.mkdir()
        (live / 'index.json').write_text('old')
        (stage / 'index.json').write_text('new')
        def swap(a, b):
            tmp = self.root / 'swapping'
            a.replace(tmp); b.replace(a); tmp.replace(b)
        with patch.object(exchange, 'activate', side_effect=swap), patch.object(exchange, 'atomic_json', side_effect=OSError('disk full')):
            with self.assertRaises(OSError):
                exchange.commit(stage, live, self.root / 'accepted.json', {})
        self.assertEqual((live / 'index.json').read_text(), 'old')

    def test_future_timestamp_cannot_poison_next_generation(self):
        pointer = self.publish()
        snap = self.out / 'catalog' / pointer['generation']
        manifest = json.loads((snap / 'manifest.json').read_text())
        manifest['created_at'] += 3600
        (snap / 'manifest.json').write_text(json.dumps(manifest))
        pointer['sha256'] = exchange.digest(snap / 'manifest.json')
        with self.assertRaises(ValueError):
            exchange.verify_manifest(snap, pointer, 'catalog')


if __name__ == '__main__':
    unittest.main()

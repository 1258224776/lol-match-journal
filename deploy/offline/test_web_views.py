import copy
import hashlib
import json
import pathlib
import tempfile
import unittest
import web_views


class WebViewsTest(unittest.TestCase):
    def test_projection_preserves_scope_and_counts_without_mutating_export(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = pathlib.Path(tmp)
            full = {'schema': 'haidou-data/v1', 'game_patch': '16.23', 'patches': [{'patch': '15.21'}],
                    'catalogue': {'augments': {'1': {'name': '强化'}}, 'champions': {}, 'items': {'3': {}}},
                    'official': {'game_patch': '16.23', 'augments': [{'id': 1, 'win_rate': 51.2}], 'champion_details': {'14': {'builds': [1]}}},
                    'community': {'game_patch': '16.22', 'ruleset': 'normal', 'matches': 200,
                                  'augments': [{'id': 1, 'wins': 0, 'games': 1}],
                                  'champion_augments': {'14': [{'id': 1, 'wins': 0, 'games': 1}]}, 'builds': {'14': [1]}}}
            raw = json.dumps(full, ensure_ascii=False).encode()
            digest = hashlib.sha256(raw).hexdigest()
            file = root / 'snapshots' / (digest + '.json')
            file.parent.mkdir(); file.write_bytes(raw)
            index = {'current': {'file': 'snapshots/' + digest + '.json', 'sha256': digest, 'game_patch': '16.23'}}
            index_raw = json.dumps(index).encode(); (root / 'index.json').write_bytes(index_raw)
            self.assertEqual(web_views.materialize(root), 1)
            manifest = json.loads((root / 'browser-v1' / (digest + '.json')).read_text())
            def read(entry):
                body = (root / entry['file']).read_bytes()
                self.assertEqual(hashlib.sha256(body).hexdigest(), entry['sha256'])
                return json.loads(body)
            summary = read(manifest['summary'])
            self.assertEqual(summary['official']['augments'], full['official']['augments'])
            self.assertEqual(summary['community']['game_patch'], '16.22')
            self.assertEqual(summary['community']['augments'], full['community']['augments'])
            self.assertEqual(summary['community']['champion_augments'], {})
            self.assertEqual(read(manifest['heroes']['14']), full['community']['champion_augments']['14'])
            self.assertEqual(read(manifest['notes']), full['patches'])
            self.assertEqual(file.read_bytes(), raw)
            self.assertEqual((root / 'index.json').read_bytes(), index_raw)
            self.assertEqual(web_views.materialize(root), 0)

    def test_corrupt_and_escaping_sources_are_rejected(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = pathlib.Path(tmp); (root / 'snapshots').mkdir()
            entry = {'file': 'snapshots/' + 'a'*64 + '.json', 'sha256': 'a'*64, 'game_patch': '16.23'}
            (root / entry['file']).write_text('{}')
            (root / 'index.json').write_text(json.dumps({'current': entry}))
            with self.assertRaisesRegex(ValueError, 'checksum'):
                web_views.materialize(root)
            entry['file'] = '../outside.json'
            (root / 'index.json').write_text(json.dumps({'current': entry}))
            with self.assertRaisesRegex(ValueError, 'Invalid source'):
                web_views.materialize(root)


if __name__ == '__main__':
    unittest.main()

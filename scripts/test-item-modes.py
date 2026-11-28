"""Regression checks for cold-cache and offline equipment-mode builds."""
import importlib.util
import hashlib
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
from urllib.error import HTTPError

spec = importlib.util.spec_from_file_location('item_modes', Path(__file__).with_name('build-item-modes.py'))
modes = importlib.util.module_from_spec(spec)
spec.loader.exec_module(modes)

ARCHIVE = {'patches': {'16.23': {'cards': [0, 1], 'sources': []}}, 'sources': {}, 'cards': [
    {'id': 1336, 'name': '升级：无尽之刃', 'description': 'Current active upgrade.', 'icon': '/game-assets/mayhem/icon-test.png', 'rarity': 'gold'},
    {'id': 1340, 'name': '升级：米凯尔的祝福', 'description': 'Retained inactive record.'},
]}
LISTS = [{'modeName': 'KIWI', 'augmentList': ['Maps/ModeSpecificData/Augments/ARAM_Upgrade_IE']}]
NAMES = [{'id': 1336, 'augmentNameId': 'ARAM_Upgrade_IE'},
         {'id': 1340, 'augmentNameId': 'Upgrade_MikaelsBlessing'}]
ARCHIVE['sources']['16.23-cherry-augments'] = {
    'url': modes.CD + '16.23/plugins/rcp-be-lol-game-data/global/zh_cn/v1/cherry-augments.json',
    'sha256': hashlib.sha256(json.dumps(NAMES).encode()).hexdigest(),
}


class ModeCacheTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.root_patch = patch.object(modes, 'ROOT', self.root)
        self.cache_patch = patch.object(modes, 'CACHE', self.root / 'cache')
        self.out_patch = patch.object(modes, 'OUT', self.root / 'out')
        self.root_patch.start(); self.cache_patch.start(); self.out_patch.start()
        self.addCleanup(self.root_patch.stop)
        self.addCleanup(self.cache_patch.stop)
        self.addCleanup(self.out_patch.stop)
        hashes = patch.dict(modes.AUGMENT_LIST_HASHES, {'16.23': hashlib.sha256(json.dumps(LISTS).encode()).hexdigest()})
        hashes.start(); self.addCleanup(hashes.stop)

    @staticmethod
    def source(url):
        if url.endswith('/augment-lists.json'):
            return json.dumps(LISTS).encode()
        if url.endswith('/cherry-augments.json'):
            return json.dumps(NAMES).encode()
        raise AssertionError('Unexpected source ' + url)

    def test_cold_cache_fetches_pinned_membership_and_replays_offline(self):
        with patch.object(modes.history, 'read', side_effect=self.source) as download:
            upgrades, rewards = modes.load_upgrades('16.23', ARCHIVE)
        self.assertEqual([x['augment'] for x in upgrades], [1336])
        self.assertEqual(upgrades[0]['icon'], '/game-assets/mayhem/icon-test.png')
        self.assertEqual(upgrades[0]['rarity'], 'gold')
        self.assertEqual(rewards, {})
        self.assertEqual({call.args[0] for call in download.call_args_list}, {
            modes.CD + '16.23/plugins/rcp-be-lol-game-data/global/default/v1/augment-lists.json',
            modes.CD + '16.23/plugins/rcp-be-lol-game-data/global/zh_cn/v1/cherry-augments.json',
        })
        with patch.object(modes.history, 'read', side_effect=AssertionError('Offline network access')):
            self.assertEqual(modes.load_upgrades('16.23', ARCHIVE, offline=True), (upgrades, rewards))

    def test_missing_offline_membership_cache_fails_instead_of_expanding_items(self):
        with patch.object(modes.history, 'read', side_effect=AssertionError('Offline network access')):
            with self.assertRaisesRegex(FileNotFoundError, '16.23-augment-lists.json'):
                modes.load_upgrades('16.23', ARCHIVE, offline=True)

    def test_missing_offline_name_cache_and_changed_source_both_fail(self):
        modes.history.save(modes.CACHE / '16.23-augment-lists.json', json.dumps(LISTS).encode())
        with self.assertRaisesRegex(FileNotFoundError, '16.23-cherry-augments.json'):
            modes.load_upgrades('16.23', ARCHIVE, offline=True)
        with patch.object(modes.history, 'read', return_value=b'[]'):
            with self.assertRaisesRegex(ValueError, 'sha256'):
                modes.load_upgrades('16.23', ARCHIVE)
        self.assertFalse((modes.CACHE / '16.23-cherry-augments.json').exists())

    def test_old_missing_endpoint_has_explicit_cached_404(self):
        archived = {**ARCHIVE, 'patches': {'15.21': ARCHIVE['patches']['16.23']}}
        def missing(url):
            raise HTTPError(url, 404, 'Not Found', None, None)
        with patch.object(modes.history, 'read', side_effect=missing):
            online = modes.load_upgrades('15.21', archived)
        self.assertEqual(len(online[0]), 2)
        with patch.object(modes.history, 'read', side_effect=AssertionError('Offline network access')):
            self.assertEqual(modes.load_upgrades('15.21', archived, offline=True), online)

    def test_online_build_allows_exact_item_snapshot_download(self):
        modes.history.save(self.root / 'web/ui/item-history/index.json', modes.history.encode({
            'builds': [{'v': '16.23.1', 'sha256': 'abc'}]}))
        modes.history.save(self.root / 'web/ui/mayhem-archive.json', modes.history.encode(ARCHIVE))
        modes.history.save(modes.CACHE / 'patches.json', modes.history.encode(['16.23']))
        def mode_source(patch_name, map_id, offline):
            name = {11: 'CLASSIC', 12: 'KIWI', 30: 'CHERRY'}[map_id]
            return {'url': 'https://example.invalid/client', 'sha256': 'abc',
                    'modes': {name: {'ids': [3031], 'key': name, 'lists': []}}}
        snapshot = {'data': {'3031': {'description': 'Infinity Edge'}}}
        with patch.object(modes, 'mode_source', side_effect=mode_source), \
             patch.object(modes, 'granted_items', return_value=({}, {})), \
             patch.object(modes.history, 'read', side_effect=self.source), \
             patch.object(modes.history, 'snapshot', return_value=(snapshot, 'abc')) as fetch_snapshot:
            modes.build(offline=False, jobs=1)
        fetch_snapshot.assert_called_once_with('16.23.1', False)
        index = json.loads((modes.OUT / 'index.json').read_bytes())
        payload = json.loads((modes.OUT / index['patches']['16.23']['file']).read_bytes())
        self.assertEqual([x['augment'] for x in payload['upgrades']], [1336])

    def test_grants_use_selectable_runes_and_actual_item_description(self):
        styles = [{'slots': [{'runes': [{'id': 8313, 'name': '三重补药', 'longDesc': '获得技能合剂。'},
                                        {'id': 8345, 'name': '饼干配送', 'longDesc': '获得永续意志夹心饼干。'}]}]}]
        rows = {'2150': {'name': '技能合剂'}, '2010': {'name': '永续意志夹心饼干'},
                '2403': {'name': '小兵去质器'}, '2419': {'name': '始动的秒表'}}
        sets = {'sr': [2150, 2010, 2403, 2419], 'mayhem': [2150, 2010, 2403, 2419], 'arena': [2150, 2010]}
        with patch.object(modes.history, 'read', return_value=json.dumps(styles).encode()):
            grants, source = modes.granted_items('16.23.1', rows, sets, False)
        self.assertEqual(set(grants), {'2150', '2010'})
        self.assertEqual(grants['2150']['modes'], ['sr', 'mayhem'])
        self.assertIn('runesReforged.json', source['url'])
        with patch.object(modes.history, 'read', side_effect=AssertionError('offline download')):
            self.assertEqual(modes.granted_items('16.23.1', rows, sets, True), (grants, source))


if __name__ == '__main__':
    unittest.main()

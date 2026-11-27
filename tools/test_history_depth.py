import unittest
from history_depth import collect, platform_from_issuer, ProbeError, window_exhausted, resolve_platform


def entry(game_id, created, queue=2400):
    return {'json': {'gameId': game_id, 'gameCreation': created, 'queueId': queue,
                     'gameVersion': '16.20.1', 'participants': [
                         {'puuid': 'owner', 'playerAugment1': 123, 'win': True}]}}


class HistoryDepthTests(unittest.TestCase):
    def test_current_chat_platform_can_identify_shard_with_generic_issuer(self):
        self.assertEqual(resolve_platform('https://entitlements.auth.riotgames.com',
                                         {'lol': {'platformId': 'HN1'}}), 'HN1')
        self.assertEqual(resolve_platform('https://entitlements.auth.riotgames.com',
                                         {'platformId': 'HN1'}), 'HN1')
        with self.assertRaises(ProbeError):
            resolve_platform('http://hn1-bcs-internal.lol.qq.com:28088',
                             {'lol': {'platformId': 'HN10'}})
        with self.assertRaises(ProbeError):
            resolve_platform('https://unknown.test', {'lol': {'platformId': 'UNKNOWN'}})

    def test_only_rechecked_empty_end_and_verified_detail_prove_window_end(self):
        valid = {'stop_reason': 'empty_page', 'end_recheck_empty': True,
                 'oldest_detail_verified': True, 'unique_games': 30}
        self.assertTrue(window_exhausted(valid))
        for field, value in [('stop_reason', 'page_limit'), ('stop_reason', 'repeated_page'),
                             ('end_recheck_empty', False), ('oldest_detail_verified', False),
                             ('unique_games', 0)]:
            self.assertFalse(window_exhausted(dict(valid, **{field: value})))

    def test_only_explicit_tencent_hosts(self):
        self.assertEqual(platform_from_issuer('http://hn1-bcs-internal.lol.qq.com:28088'), 'HN1')
        self.assertEqual(platform_from_issuer('http://hn1-k8s-bcs-internal.lol.qq.com:28088'), 'HN1')
        for bad in ['https://hn1-bcs-internal.lol.qq.com.evil.test',
                    'http://evil.test/hn1-bcs-internal.lol.qq.com',
                    'http://user:pass@hn1-bcs-internal.lol.qq.com',
                    'http://unlisted-bcs-internal.lol.qq.com']:
            with self.assertRaises(ProbeError):
                platform_from_issuer(bad)

    def test_oldest_found_after_multiple_pages_and_short_page(self):
        pages = {0: [entry(9007199254740993, 300), entry(2, 200)],
                 2: [entry(3, 100)], 3: []}
        offsets, saved = [], []
        def fetch(start, count):
            offsets.append(start)
            return {'games': pages[start]}
        report = collect(fetch, lambda name, v: saved.append(name), 'owner', max_pages=10)
        self.assertEqual(report['stop_reason'], 'empty_page')
        self.assertEqual(report['unique_games'], 3)
        self.assertEqual(report['oldest']['game_id'], '3')
        self.assertEqual(offsets, [0, 2, 3])
        self.assertEqual(report['newest']['game_id'], '9007199254740993')

    def test_repeated_page_is_not_exhaustion(self):
        r = collect(lambda *_: {'games': [entry(1, 100)]}, lambda *_: None, 'owner')
        self.assertEqual(r['stop_reason'], 'repeated_page')

    def test_budget_is_not_exhaustion(self):
        r = collect(lambda *_: {'games': [entry(1, 100)]}, lambda *_: None, 'owner', max_pages=1)
        self.assertEqual(r['stop_reason'], 'page_limit')

    def test_wrong_account_queue_and_schema_are_rejected(self):
        for page in [{'games': [entry(1, 100, 450)]}, {'unexpected': []},
                     {'games': [{'json': {'gameId': 1, 'queueId': 2400,
                                         'gameCreation': 100, 'participants': []}}]}]:
            with self.assertRaises(ProbeError):
                collect(lambda *_: page, lambda *_: None, 'owner')

    def test_credential_fields_never_saved(self):
        page = {'games': [entry(1, 100)], 'accessToken': 'secret'}
        saved = []
        collect(lambda *_: page, lambda _, data: saved.append(data), 'owner', max_pages=1)
        self.assertEqual(saved[0]['accessToken'], '[REDACTED]')


if __name__ == '__main__':
    unittest.main()

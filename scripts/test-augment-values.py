"""Regression checks against the versioned, SHA-256-recorded client archives."""
import importlib.util
import json
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'tmp/mayhem-python'))
spec = importlib.util.spec_from_file_location('archive_builder', ROOT / 'scripts/build-mayhem-archive.py')
builder = importlib.util.module_from_spec(spec)
spec.loader.exec_module(builder)


class ClientValues(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.records = {}
        for patch in ['15.21', '16.3', '16.23']:
            cards = builder.read_patch(patch, {}, {}, {k: {} for k in builder.BAND_ORDER + ['KDA-16.21']})['cards']
            cls.records[patch] = {c['key']: c for c in cards}

    def desc(self, key, patch='16.23'):
        return self.records[patch][key]['description']

    def test_hashed_fixed_stats(self):
        text = self.desc('fortified')
        self.assertIn('20', text)
        self.assertIn('25%', text)
        self.assertNotIn('动态', text)

    def test_scaling_is_a_formula_not_one_invented_total(self):
        text = self.desc('aram_courageofthecolossus')
        for value in ['150', '450', '4%最大生命值']:
            self.assertIn(value, text)
        self.assertNotIn('动态', text)

    def test_melee_ranged_and_mode_scope(self):
        text = self.desc('glasscannon')
        for value in ['近战', '远程', '25%', '15%']:
            self.assertIn(value, text)
        self.assertIn('7%最大法力值', self.desc('aram_juiced'))
        self.assertNotIn('9%最大法力值', self.desc('aram_juiced'))

    def test_quest_and_localized_references(self):
        self.assertIn('18', self.desc('aram_quest_urfschampion'))
        self.assertIn('攻击特效', self.desc('aram_etherealweapon'))
        self.assertIn('被强化的技能', self.desc('jeweledbracelet'))
        self.assertNotIn('随游戏状态变化', self.desc('jeweledbracelet'))

    def test_detail_not_short_summary_or_live_counter(self):
        text = self.desc('steadfastpresence')
        for value in ['16%', '32%', '20%', '40%']:
            self.assertIn(value, text)
        self.assertNotIn('已造成的伤害', self.desc('aram_spintowin'))

    def test_historical_values_are_not_overwritten(self):
        old, new = self.desc('aram_courageofthecolossus', '15.21'), self.desc('aram_courageofthecolossus')
        self.assertNotEqual(old, new)
        for text in [old, new]:
            self.assertNotIn('动态', text)

    def test_stat_formula_and_percent_units(self):
        self.assertIn('25 + 0.045 × 法术强度',self.desc('aram_jeweledgauntlet'))
        self.assertIn('0.35 × 额外护甲',self.desc('aram_proteinshake'))
        self.assertNotIn('%%',self.desc('aram_jeweledgauntlet'))
        self.assertIn('远程 100攻击距离',self.desc('aram_scopierweapons'))
        self.assertIn('5%',self.desc('pressurecooker'))
        self.assertNotIn('0.05%',self.desc('pressurecooker'))

    def test_hashed_bin_keys_unknowns_and_cycles(self):
        from augment_values import Resolver,fnv
        resolver=Resolver({'DataValues':[{'name':'Damage','values':[5]*7}],
            'mSpellCalculations':{'bonus':{'__type':'GameCalculation', 'mFormulaParts':[
                {'__type':'NamedDataValueCalculationPart','mDataValue':fnv('Damage')}]}}},
            {'AugmentNameId':'test'},{},lambda k:'')
        self.assertEqual(resolver.token('bonus'),'5')
        with self.assertRaises(ValueError): resolver.token('missing')
        resolver.calcs['loop']={'__type':'GameCalculationModified','mModifiedGameCalculation':'loop'}
        with self.assertRaises(ValueError): resolver.token('loop')


if __name__ == '__main__':
    unittest.main()

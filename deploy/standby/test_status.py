import importlib.util, pathlib, unittest

spec=importlib.util.spec_from_file_location('standby_status',pathlib.Path(__file__).with_name('status.py'))
status=importlib.util.module_from_spec(spec); spec.loader.exec_module(status)

class StandbyHealth(unittest.TestCase):
    def healthy(self):
        return {'recovery':True,'same_cluster':True,'primary_gap_bytes':0,
                'receiver':{'status':'streaming','last_message_age_seconds':1,'unreplayed_bytes':0}}

    def test_streaming_but_behind_primary_is_unhealthy(self):
        db=self.healthy(); db['primary_gap_bytes']=32*1024*1024
        self.assertFalse(status.database_healthy(db))

    def test_wrong_cluster_or_promoted_database_is_unhealthy(self):
        for field in ('same_cluster','recovery'):
            db=self.healthy(); db[field]=False
            self.assertFalse(status.database_healthy(db))

    def test_stale_or_missing_receiver_is_unhealthy(self):
        db=self.healthy(); db['receiver']['last_message_age_seconds']=121
        self.assertFalse(status.database_healthy(db))
        db['receiver']=None
        self.assertFalse(status.database_healthy(db))

    def test_current_standby_is_healthy(self):
        self.assertTrue(status.database_healthy(self.healthy()))

    def test_wal_position_crosses_four_gigabyte_boundary(self):
        self.assertEqual(status.lsn_position('1/0')-status.lsn_position('0/FFFFFFFF'),1)
        for bad in ('not-a-position','1/100000000',None):
            with self.assertRaises(ValueError): status.lsn_position(bad)

if __name__=='__main__': unittest.main()

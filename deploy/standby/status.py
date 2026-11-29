#!/usr/bin/env python3
"""Report replica transport/replay and runtime mirror health without user rows."""
import json, pathlib, re, subprocess, sys, time
ROOT=pathlib.Path('/var/lib/haidou-standby')
SQL="""SELECT json_build_object(
'system_identifier', (SELECT system_identifier::text FROM pg_control_system()),
'recovery', pg_is_in_recovery(),
'replay_lsn', pg_last_wal_replay_lsn(),
'receiver', (SELECT json_build_object('status',status,'last_message_age_seconds',extract(epoch FROM now()-last_msg_receipt_time),'received_lsn',flushed_lsn,'unreplayed_bytes',pg_wal_lsn_diff(flushed_lsn,pg_last_wal_replay_lsn())) FROM pg_stat_wal_receiver LIMIT 1));"""
COMPOSE=['docker','compose','-f','/opt/lol/standby/compose.yaml','exec','-T','postgres','psql','-X','-At']
def lsn_position(value):
    if not isinstance(value,str) or not re.fullmatch(r'[0-9A-Fa-f]{1,8}/[0-9A-Fa-f]{1,8}',value):
        raise ValueError('Invalid WAL position')
    high,low=value.split('/')
    return (int(high,16)<<32)+int(low,16)
def database_healthy(db):
    receiver=db.get('receiver') or {}
    return bool(db.get('recovery') and db.get('same_cluster') and receiver.get('status')=='streaming'
        and 0<=receiver.get('last_message_age_seconds',9999)<120
        and db.get('primary_gap_bytes',999999999)<16*1024*1024)
def main():
    result={'checked_at':int(time.time()),'ok':False}
    try:
        primary=subprocess.check_output(COMPOSE+['--dbname=host=127.0.0.1 port=15432 user=haidou_repl dbname=replication replication=true passfile=/run/secrets/replication.pgpass connect_timeout=8 application_name=aliyun_health','-c','IDENTIFY_SYSTEM'],text=True,stderr=subprocess.DEVNULL,timeout=12).strip().split('|')
        if len(primary)!=4 or not primary[0].isdigit():
            raise ValueError('Invalid primary identity')
        primary_position=lsn_position(primary[2])
        raw=subprocess.check_output(COMPOSE+['-p','15433','-U','postgres','-d','postgres','-c',SQL],text=True,stderr=subprocess.DEVNULL,timeout=12)
        db=json.loads(raw)
        db['same_cluster']=db.pop('system_identifier')==primary[0]
        db['primary_lsn']=primary[2]
        # The standby query runs later and may already have passed the sampled primary LSN.
        db['primary_gap_bytes']=max(0,primary_position-lsn_position(db.get('replay_lsn')))
        result['database']=db
        file_status=json.loads((ROOT/'pull-status.json').read_text())
        result['files']=file_status
        result['ok']=bool(database_healthy(db) and file_status.get('ok') and 0<=time.time()-file_status['checked_at']<600)
    except Exception as error:
        result['error_type']=type(error).__name__
    temporary=ROOT/'status.json.tmp'
    temporary.write_text(json.dumps(result,sort_keys=True)); temporary.chmod(0o600); temporary.replace(ROOT/'status.json')
    print(json.dumps(result,sort_keys=True))
    return 0 if result['ok'] else 1
if __name__=='__main__': sys.exit(main())

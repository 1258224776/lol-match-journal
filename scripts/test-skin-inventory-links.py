"""Inventory IDs must use explicit client links, never numeric-offset guesses."""
import importlib.util
from pathlib import Path

p=Path(__file__).with_name('build-skin-archive.py')
spec=importlib.util.spec_from_file_location('skins',p);m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
meta={'skins':[{'id':1001,'hero':1,'kind':'skin','name':'original','sources':['https://example.invalid/1.jpg']}],
      'heroes':{'1':['安妮','黑暗之女','Annie']},'metadata_sources':[]}
docs=[{'id':60001,'alias':'Jade_Annie','skins':[
 {'id':60001001,'relatedPrimeItemId':1001,'name':'镜像皮肤','isBase':False},
 {'id':60001301,'name':'经典 安妮','isBase':False,'splashPath':'/lol-game-data/assets/ASSETS/Characters/Jade_Annie/skin.jpg','chromas':[]}]}]
out=m.add_inventory_variants(meta,docs,'https://raw.communitydragon.org/16.23/plugins/rcp-be-lol-game-data/global')
assert out['aliases']['60001001']['target']==1001
assert out['aliases']['60001001']['edition']=='classic'
assert next(s for s in out['skins'] if s['id']==60001301)['sources']==['https://raw.communitydragon.org/16.23/plugins/rcp-be-lol-game-data/global/default/assets/characters/jade_annie/skin.jpg']
assert '60001002' not in out['aliases']
print('PASS explicit inventory links and independent artwork; absent IDs are not guessed')

#!/usr/bin/env python3
"""Convert osmium-export GeoJSONSeq pharmacy features into read-only local discovery JSON.
No network calls, database writes or simulated pharmacies.
"""
import argparse
import datetime
import json
import math
import os
from pathlib import Path
import re
import tempfile

ID = re.compile(r'^(node|way|relation)/(\d+)$')

def coordinates_of(geometry):
    if not isinstance(geometry, dict):
        return None
    kind = geometry.get('type')
    coords = geometry.get('coordinates')
    if kind == 'Point' and isinstance(coords, list) and len(coords) >= 2:
        try:
            return float(coords[0]), float(coords[1])
        except (TypeError,ValueError):
            return None
    # For polygons/lines, use the average coordinate position as an approximate display marker.
    positions = []
    def visit(node):
        if isinstance(node,list) and len(node)>=2 and all(isinstance(v,(float,int)) and not isinstance(v,bool) for v in node[:2]):
            positions.append((node[0],node[1])); return
        if isinstance(node,list):
            for child in node:visit(child)
    visit(coords)
    if not positions:return None
    return sum(x for x,y in positions)/len(positions),sum(y for x,y in positions)/len(positions)

def normalize(feature):
    if not isinstance(feature,dict) or feature.get('type') != 'Feature':return None
    p = feature.get('properties')
    if not isinstance(p,dict):return None
    if p.get('amenity') != 'pharmacy':return None
    ref = p.get('@id') or feature.get('id') or p.get('id')
    if not isinstance(ref,str) or not ID.fullmatch(ref):return None
    pos=coordinates_of(feature.get('geometry'))
    if pos is None:return None
    lon,lat=pos
    if not all(map(math.isfinite,(lat,lon))) or not -90<=lat<=90 or not -180<=lon<=180:return None
    # Bangladesh-only bounding guard (approximate, not a national border polygon).
    if not (20.5<=lat<=26.7 and 88.0<=lon<=93.0):return None
    name=str(p.get('name:en') or p.get('name') or 'Pharmacy (OpenStreetMap)').strip()[:140]
    addr=', '.join(str(p[k]).strip() for k in ('addr:housenumber','addr:street','addr:city') if p.get(k))[:300]
    return {'id':ref,'name':name or 'Pharmacy (OpenStreetMap)', 'address':addr or 'Address not listed on OpenStreetMap',
            'latitude':lat,'longitude':lon,'source':'openstreetmap',
            **({'open24Hours': True} if str(p.get('opening_hours', '')).strip() == '24/7' else {})}

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('geojsonseq',type=Path,help='GeoJSONSeq output of osmium export')
    parser.add_argument('output',type=Path,help='New dataset path, must not exist')
    args=parser.parse_args()
    if args.output.exists():parser.error('Output already exists; refusing overwrite')
    if not args.geojsonseq.is_file():parser.error('Input not found')
    if args.geojsonseq.resolve()==args.output.resolve():parser.error('Input/output identical')
    records={}; seen=0; rejected=0
    with args.geojsonseq.open('r',encoding='utf-8') as fh:
        for line in fh:
            line=line.strip().lstrip('\x1e')
            if not line:continue
            seen+=1
            try:record=normalize(json.loads(line))
            except (ValueError,TypeError):record=None
            if record:records[record['id']]=record
            else:rejected+=1
    if not records:parser.error('No valid amenity=pharmacy entries. Check osmium output tags/IDs; no dataset created.')
    obj={'schema':'medimate.osm-pharmacies.v1','country':'BD',
         'generatedAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),
         'attribution':'© OpenStreetMap contributors, ODbL 1.0; extract supplied by Geofabrik',
         'data':list(records.values())}
    args.output.parent.mkdir(parents=True,exist_ok=True)
    # Atomic exclusive create; no in-place mutation.
    fd=os.open(args.output,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
    try:
        with os.fdopen(fd,'w',encoding='utf8') as out:json.dump(obj,out,ensure_ascii=False,separators=(',',':'))
    except BaseException:
        args.output.unlink(missing_ok=True)
        raise
    print('PASS:',len(records),'unique pharmacies; rejected:',rejected,'total lines:',seen)
    print('DATASET:',args.output)
if __name__=='__main__':main()

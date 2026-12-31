"""Package fixed-frame AVC captures and the recorded AAC mix as standard MP4.

Only container metadata is written. Encoded audio/video samples are copied
without transcoding, resulting in a seekable, non-fragmented 30 fps MP4 with
the index at the front of the file.
"""
import json
import pathlib
import struct
import sys

ROOT = pathlib.Path(__file__).resolve().parents[1]
TRAILER = ROOT / 'store-preparation' / 'trailer'
for argument,variant in [('--v2','v2'),('--v3','v3')]:
    if argument in sys.argv:
        TRAILER = TRAILER / variant
        sys.argv.remove(argument)
WORK = TRAILER / 'working'
U16 = lambda value: struct.pack('>H', value)
U32 = lambda value: struct.pack('>I', value)


def box(name, *parts):
    data = b''.join(parts)
    return U32(8 + len(data)) + name.encode('ascii') + data


def full(name, version, flags, *parts):
    return box(name, bytes([version]) + flags.to_bytes(3, 'big'), *parts)


def read32(data, offset):
    return struct.unpack_from('>I', data, offset)[0]


def boxes(data, start=0, end=None):
    end = len(data) if end is None else end
    pos = start
    while pos + 8 <= end:
        size, typ = struct.unpack_from('>I4s', data, pos)
        header = 8
        if size == 1:
            size = struct.unpack_from('>Q', data, pos + 8)[0]
            header = 16
        elif size == 0:
            size = end - pos
        if size < header or pos + size > end:
            raise ValueError('Invalid MP4 box')
        yield (typ.decode('ascii'), pos + header, pos + size, pos)
        pos += size


def child(data, parent, name):
    return next(b for b in boxes(data, parent[1], parent[2]) if b[0] == name)


def audio_track(source):
    data = source.read_bytes()
    top = list(boxes(data))
    moov = next(b for b in top if b[0] == 'moov')
    mdats = [(b[1], b[2]) for b in top if b[0] == 'mdat']
    for trak in (b for b in boxes(data, moov[1], moov[2]) if b[0] == 'trak'):
        mdia = child(data, trak, 'mdia')
        handler = child(data, mdia, 'hdlr')
        if data[handler[1]+8:handler[1]+12] != b'soun':
            continue
        tkhd = child(data, trak, 'tkhd')
        track_id = read32(data, tkhd[1] + (20 if data[tkhd[1]] else 12))
        mdhd = child(data, mdia, 'mdhd')
        scale = read32(data, mdhd[1] + (20 if data[mdhd[1]] else 12))
        stsd = child(data, child(data, child(data, mdia, 'minf'), 'stbl'), 'stsd')
        sample_description = data[stsd[3]:stsd[2]]
        assert data[stsd[1]+12:stsd[1]+16] == b'mp4a'
        break
    else:
        raise ValueError('No AAC track in source')

    default_duration = default_size = 0
    for trex in boxes(data, child(data, moov, 'mvex')[1], child(data, moov, 'mvex')[2]):
        if trex[0] == 'trex' and read32(data, trex[1]+4) == track_id:
            default_duration = read32(data, trex[1]+12)
            default_size = read32(data, trex[1]+16)
    samples = []
    since = 0
    for frag in (b for b in top if b[0] == 'moof'):
        for traf in (b for b in boxes(data, frag[1], frag[2]) if b[0] == 'traf'):
            tfhd = child(data, traf, 'tfhd')
            start = tfhd[1]
            flags = read32(data, start) & 0xffffff
            if read32(data, start+4) != track_id:
                continue
            cursor = start+8
            base = frag[3]
            duration, size = default_duration, default_size
            if flags & 1:
                base = struct.unpack_from('>Q', data, cursor)[0]
                cursor += 8
            if flags & 2:
                cursor += 4
            if flags & 8:
                duration = read32(data, cursor)
                cursor += 4
            if flags & 16:
                size = read32(data, cursor)
                cursor += 4
            tfdt = child(data, traf, 'tfdt')
            decode_time = struct.unpack_from('>Q' if data[tfdt[1]] else '>I', data, tfdt[1]+4)[0]
            # MediaRecorder introduces small fragment-boundary timing rounding.
            # Preserve the original timestamp by absorbing a sub-frame gap into
            # the preceding sample duration, rather than dropping audio.
            gap = decode_time - since
            if gap:
                if not samples or abs(gap) > 512:
                    raise ValueError('AAC fragment timing discontinuity')
                delta, payload, key = samples[-1]
                samples[-1] = (delta + gap, payload, key)
                since = decode_time
            sample_pos = None
            for trun in (b for b in boxes(data, traf[1], traf[2]) if b[0] == 'trun'):
                flags = read32(data, trun[1]) & 0xffffff
                count = read32(data, trun[1]+4)
                cursor = trun[1]+8
                if flags & 1:
                    sample_pos = base + struct.unpack_from('>i', data, cursor)[0]
                    cursor += 4
                if flags & 4:
                    cursor += 4
                if sample_pos is None:
                    raise ValueError('AAC sample data location is absent')
                for _ in range(count):
                    delta, length = duration, size
                    if flags & 0x100:
                        delta = read32(data, cursor)
                        cursor += 4
                    if flags & 0x200:
                        length = read32(data, cursor)
                        cursor += 4
                    if flags & 0x400:
                        cursor += 4
                    if flags & 0x800:
                        cursor += 4
                    if not delta or not length or not any(a <= sample_pos and sample_pos+length <= b for a,b in mdats):
                        raise ValueError('Invalid AAC sample')
                    samples.append((delta, memoryview(data)[sample_pos:sample_pos+length], True))
                    sample_pos += length
                    since += delta
    assert len(samples) > 100 and scale == 48000
    return dict(samples=samples, scale=scale, stsd=sample_description, kind='soun', id=2)


def video_track(source):
    data = source.read_bytes()
    size = read32(data, 0)
    header = json.loads(data[4:4+size])
    pos = 4+size
    width, height, fps = header['width'], header['height'], header['fps']
    assert (width,height,fps) == (1920,1080,30)
    samples = []
    for i,sample in enumerate(header['samples']):
        expected = round(i*1000000/fps)
        assert sample['timestamp'] == expected
        n = sample['size']
        assert n > 0 and pos+n <= len(data)
        samples.append((1000, memoryview(data)[pos:pos+n], sample['key']))
        pos += n
    assert pos == len(data) and len(samples) == 52*fps and samples[0][2]
    avcc = bytes(header['decoderConfig'])
    assert avcc[0] == 1
    compressor = b'\x09H.264 AVC' + bytes(22)
    entry = box('avc1', bytes(6), U16(1), bytes(16), U16(width), U16(height),
                U32(72 << 16), U32(72 << 16), U32(0), U16(1), compressor,
                U16(24), U16(0xffff), box('avcC', avcc),
                box('pasp', U32(1), U32(1)))
    stsd = full('stsd',0,0,U32(1),entry)
    return dict(samples=samples, scale=30000, stsd=stsd, kind='vide', id=1,
                width=width,height=height)



def fragmented_video_track(source):
    data=source.read_bytes(); top=list(boxes(data)); moov_box=next(b for b in top if b[0]=='moov')
    mdats=[(b[1],b[2]) for b in top if b[0]=='mdat']
    for tr in (b for b in boxes(data,moov_box[1],moov_box[2]) if b[0]=='trak'):
        mdia=child(data,tr,'mdia'); hd=child(data,mdia,'hdlr')
        if data[hd[1]+8:hd[1]+12]!=b'vide':continue
        tk=child(data,tr,'tkhd'); track_id=read32(data,tk[1]+(20 if data[tk[1]] else 12))
        width=read32(data,tk[2]-8)>>16;height=read32(data,tk[2]-4)>>16
        md=child(data,mdia,'mdhd');scale=read32(data,md[1]+(20 if data[md[1]] else 12))
        st=child(data,child(data,child(data,mdia,'minf'),'stbl'),'stsd');desc=data[st[3]:st[2]]
        break
    else:raise ValueError('No video track')
    def is_key(payload):
        pos=0
        while pos+4<len(payload):
            n=read32(payload,pos);pos+=4
            if n<1 or pos+n>len(payload):break
            if payload[pos]&31==5:return True
            pos+=n
        return False
    dd=ds=0
    mvex=child(data,moov_box,'mvex')
    for t in boxes(data,mvex[1],mvex[2]):
        if t[0]=='trex' and read32(data,t[1]+4)==track_id:dd=read32(data,t[1]+12);ds=read32(data,t[1]+16)
    samples=[];since=0
    for f in (b for b in top if b[0]=='moof'):
        for tr in (b for b in boxes(data,f[1],f[2]) if b[0]=='traf'):
            h=child(data,tr,'tfhd');start=h[1];flags=read32(data,start)&0xffffff
            if read32(data,start+4)!=track_id:continue
            cursor=start+8;base=f[3];duration,size=dd,ds
            if flags&1:base=struct.unpack_from('>Q',data,cursor)[0];cursor+=8
            if flags&2:cursor+=4
            if flags&8:duration=read32(data,cursor);cursor+=4
            if flags&16:size=read32(data,cursor);cursor+=4
            dt=child(data,tr,'tfdt');decode_time=struct.unpack_from('>Q' if data[dt[1]] else '>I',data,dt[1]+4)[0]
            gap=decode_time-since
            if gap:
                if not samples or abs(gap)>scale//2:raise ValueError('Video timeline discontinuity')
                d,p,k=samples[-1];samples[-1]=(d+gap,p,k);since=decode_time
            pos=None
            for run in (b for b in boxes(data,tr[1],tr[2]) if b[0]=='trun'):
                flags=read32(data,run[1])&0xffffff;n=read32(data,run[1]+4);cur=run[1]+8
                if flags&1:pos=base+struct.unpack_from('>i',data,cur)[0];cur+=4
                if flags&4:cur+=4
                for _ in range(n):
                    delta,length=duration,size
                    if flags&256:delta=read32(data,cur);cur+=4
                    if flags&512:length=read32(data,cur);cur+=4
                    if flags&1024:cur+=4
                    if flags&2048:
                        if read32(data,cur):raise ValueError('Composition offsets cannot be dropped')
                        cur+=4
                    if not delta or not length or not any(a<=pos and pos+length<=b for a,b in mdats):raise ValueError('Invalid video sample')
                    payload=memoryview(data)[pos:pos+length];samples.append((delta,payload,is_key(payload)));pos+=length;since+=delta
    assert samples and samples[0][2] and (width,height)==(1920,1080)
    return dict(samples=samples,scale=scale,stsd=desc,kind='vide',id=1,width=width,height=height)

def runs(values):
    result=[]
    for value in values:
        if result and result[-1][1] == value:
            result[-1][0] += 1
        else:
            result.append([1,value])
    return result


MATRIX = b''.join(U32(x) for x in [0x10000,0,0,0,0x10000,0,0,0,0x40000000])


def group(track):
    chunks=[]; batch=[]; elapsed=0; start=0
    for sample in track['samples']:
        if batch and elapsed-start >= track['scale']:
            chunks.append(dict(track=track, samples=batch, time=start/track['scale'], offset=0))
            batch=[]; start=elapsed
        batch.append(sample); elapsed += sample[0]
    if batch:
        chunks.append(dict(track=track, samples=batch, time=start/track['scale'], offset=0))
    track['duration']=elapsed
    track['chunks']=chunks


def trak(track):
    video=track['kind']=='vide'
    track_duration=round(1000*track['duration']/track['scale'])
    tkhd=full('tkhd',0,7,U32(0),U32(0),U32(track['id']),U32(0),U32(track_duration),
              bytes(8),U16(0),U16(0),U16(0 if video else 0x100),U16(0),MATRIX,
              U32(track.get('width',0)<<16),U32(track.get('height',0)<<16))
    mdhd=full('mdhd',0,0,U32(0),U32(0),U32(track['scale']),U32(track['duration']),
              U16(0x55c4),U16(0))
    hdlr=full('hdlr',0,0,U32(0),track['kind'].encode(),bytes(12),
              b'VideoHandler\0' if video else b'SoundHandler\0')
    media_header=full('vmhd',0,1,bytes(8)) if video else full('smhd',0,0,bytes(4))
    dinf=box('dinf',full('dref',0,0,U32(1),full('url ',0,1)))
    entries=runs([sample[0] for sample in track['samples']])
    stts=full('stts',0,0,U32(len(entries)),b''.join(U32(n)+U32(d) for n,d in entries))
    changes=[]
    for i,chunk in enumerate(track['chunks'],1):
        n=len(chunk['samples'])
        if not changes or n!=changes[-1][1]:
            changes.append((i,n))
    stsc=full('stsc',0,0,U32(len(changes)),b''.join(U32(i)+U32(n)+U32(1) for i,n in changes))
    stsz=full('stsz',0,0,U32(0),U32(len(track['samples'])),
              b''.join(U32(len(sample[1])) for sample in track['samples']))
    stco=full('stco',0,0,U32(len(track['chunks'])),
              b''.join(U32(chunk['offset']) for chunk in track['chunks']))
    parts=[track['stsd'],stts,stsc,stsz,stco]
    if video:
        keyframes=[i for i,s in enumerate(track['samples'],1) if s[2]]
        parts.append(full('stss',0,0,U32(len(keyframes)),b''.join(U32(i) for i in keyframes)))
    minf=box('minf',media_header,dinf,box('stbl',*parts))
    return box('trak',tkhd,box('mdia',mdhd,hdlr,minf))


def moov(tracks):
    duration=max(round(t['duration']*1000/t['scale']) for t in tracks)
    mvhd=full('mvhd',0,0,U32(0),U32(0),U32(1000),U32(duration),U32(0x10000),
              U16(0x100),U16(0),bytes(8),MATRIX,bytes(24),U32(3))
    return box('moov',mvhd,*(trak(t) for t in tracks))


def mux(locale,realtime=False):
    if realtime:
        original=WORK/f'realtime-video-{locale}.mp4'
        tracks=[fragmented_video_track(original),audio_track(original)]
    else:
        tracks=[video_track(WORK/f'Glyph-Invasion-trailer-{locale}.gvt'),audio_track(WORK/'real-time-score-and-effects.mp4')]
    for track in tracks:
        group(track)
    assert abs(tracks[1]['duration']/tracks[1]['scale']-52) < .4
    all_chunks=sorted([chunk for track in tracks for chunk in track['chunks']],
                      key=lambda c:(c['time'],c['track']['id']))
    ftyp=box('ftyp',b'isom',U32(512),b'isomiso2avc1mp41')
    initial=moov(tracks)
    offset=len(ftyp)+len(initial)+8
    for chunk in all_chunks:
        chunk['offset']=offset
        offset+=sum(len(sample[1]) for sample in chunk['samples'])
    index=moov(tracks)
    assert len(index)==len(initial)
    prefix='Glyph-Invasion-trailer-'+TRAILER.name if TRAILER.name in ('v2','v3') else 'Glyph-Invasion-trailer'
    out=TRAILER/f'{prefix}-{locale}.mp4'
    partial=out.with_suffix('.mp4.partial')
    with partial.open('wb') as stream:
        stream.write(ftyp)
        stream.write(index)
        stream.write(U32(offset-len(ftyp)-len(index))+b'mdat')
        for chunk in all_chunks:
            for _,sample,_ in chunk['samples']:
                stream.write(sample)
    assert partial.stat().st_size==offset
    partial.replace(out)
    result={
        'file':out.name,'bytes':offset,'width':1920,'height':1080,'fps':round(len(tracks[0]['samples'])*tracks[0]['scale']/tracks[0]['duration'],3),
        'video_frames':len(tracks[0]['samples']),'duration':round(max(t['duration']/t['scale'] for t in tracks),3),
        'video_codec':'H.264/AVC','audio_codec':'AAC',
        'video_bitrate':round(sum(len(s[1]) for s in tracks[0]['samples'])*8/52),
        'audio_sample_rate':tracks[1]['scale'],
        'audio_duration':tracks[1]['duration']/tracks[1]['scale'],
        'container':'standard MP4, fast-start'
    }
    (TRAILER/f'format-{locale}.json').write_text(json.dumps(result,indent=2)+'\n',encoding='utf-8')
    print(json.dumps(result))


if __name__=='__main__':
    realtime='--realtime' in sys.argv
    if realtime:sys.argv.remove('--realtime')
    for locale in sys.argv[1:] or ['ko','en']:
        if locale not in ['ko','en']:
            raise SystemExit('Expected ko/en')
        mux(locale,realtime)

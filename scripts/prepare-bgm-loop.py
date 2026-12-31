"""Prepare gentle seamless PCM loops from the two original generated scores.
The original source WAV is preserved. An equal-power overlap joins the tail to
its head; the loop starts immediately after that overlap. RMS and peak are
bounded to leave room for the existing game effects.
"""
from array import array
from pathlib import Path
import math, sys, wave
ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/'src'/'renderer'/'music'
OUT.mkdir(exist_ok=True)

def make(source, name):
    with wave.open(str(source),'rb') as f:
        ch,rate,depth,n=f.getnchannels(),f.getframerate(),f.getsampwidth(),f.getnframes()
        assert ch==2 and depth==2 and rate==48000 and n>rate*10
        raw=array('h',f.readframes(n))
    # Remove only silence at very beginning/end if present; leave active score intact.
    interval=rate//10
    def rms(start,end):
        seg=raw[start*ch:end*ch]
        return math.sqrt(sum(x*x for x in seg)/max(1,len(seg)))/32768
    start=0;end=n
    while start+interval<rate*2 and rms(start,start+interval)<.001:start+=interval
    while end-interval>n-rate*2 and rms(end-interval,end)<.001:end-=interval
    raw=raw[start*ch:end*ch];n=end-start
    overlap=int(rate*1.5);middle=raw[overlap*ch:(n-overlap)*ch]
    cross=array('h')
    for i in range(overlap):
        t=i/max(1,overlap-1);a=math.cos(math.pi*t/2);b=math.sin(math.pi*t/2)
        for k in range(ch):
            x=raw[(n-overlap+i)*ch+k]*a+raw[i*ch+k]*b
            cross.append(round(max(-32768,min(32767,x))))
    output=middle+cross
    average=math.sqrt(sum(x*x for x in output)/len(output))/32768
    peak=max(abs(x) for x in output)/32768
    assert average>0
    # Match perceived levels across tracks without letting brief transients
    # force an unusually quiet average. The soft knee preserves headroom.
    gain=min(.085/average,8)
    def soft_limit(sample):
        y=sample*gain/32768; mag=abs(y)
        if mag>.55:mag=.55+.27*math.tanh((mag-.55)/.27)
        return round(math.copysign(mag,y)*32768)
    result=array('h',(soft_limit(x) for x in output))
    result_rms=math.sqrt(sum(x*x for x in result)/len(result))/32768
    result_peak=max(abs(x) for x in result)/32768
    target=OUT/name
    with wave.open(str(target),'wb') as f:
        f.setparams((ch,depth,rate,0,'NONE','not compressed'));f.writeframes(result.tobytes())
    boundary=max(abs(result[k]-result[-ch+k]) for k in range(ch))/32768
    print(f'{name}: {len(result)/ch/rate:.3f}s, gain {gain:.2f}, RMS {result_rms:.3f}, peak {result_peak:.3f}, seam step {boundary:.5f}')

if __name__=='__main__':
    make(Path(sys.argv[1]),sys.argv[2])

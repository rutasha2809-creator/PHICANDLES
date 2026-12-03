from PIL import Image, ImageOps, ImageDraw, ImageFont
from pathlib import Path
import numpy as np, wave, subprocess, os
tmp=Path('story_temp')
tmp.mkdir(exist_ok=True)
clip=Path(os.environ['TEMP'])
src=Path('assets/img/products')
cards=[(clip/'codex-clipboard-73231c3b-ae7b-47bb-83b5-c709bef235b9.png','Козочка'),(clip/'codex-clipboard-9ff9dc5d-654f-4490-a86a-08f44e70efd8.png','Девочка с лошадкой'),(src/'n27-karusel-1.jpg','Карусель'),(clip/'codex-clipboard-005f68e9-1baf-4b5e-88ff-58d320d81c25.png','Шишки'),(src/'n27-sharE-1.jpg','Золотые ёлочки'),(src/'n27-sharZ-1.jpg','Золотые линии'),(src/'n27-igr-3.jpg','Ёлочная игрушка')]
serif=ImageFont.truetype('C:/Windows/Fonts/georgia.ttf',49)
sans=ImageFont.truetype('C:/Windows/Fonts/arial.ttf',21)
cards.append((clip/'codex-clipboard-5054c00a-0b2d-40db-8431-1639653093be.png','Ёлочная игрушка'))
frames=[]
for idx,(path,title) in enumerate(cards):
    photo=ImageOps.exif_transpose(Image.open(path)).convert('RGB')
    card=Image.new('RGB',(720,1280),'#f6f1e7')
    card.paste(ImageOps.fit(photo,(656,804),centering=(.5,.52)),(32,160))
    pen=ImageDraw.Draw(card)
    pen.text((360,113),'P H I . C A N D L E S',font=sans,fill='#3c4a40',anchor='mm')
    pen.text((360,1023),title,font=serif,fill='#39463b',anchor='mm')
    pen.text((360,1098),'Выбрать подарок · phicandles.ru' if idx==len(cards)-1 else 'Новогодняя коллекция',font=sans,fill='#665a4c',anchor='mm')
    frames.append(card)
sr=44100
beat_seconds=0.34
song=np.zeros(round(22.4*sr))
def note(start,beats,midi,vol,bell):
    offset=int(start*sr*beat_seconds)
    t=np.arange(min(len(song)-offset,int((beats*beat_seconds+.55)*sr)))/sr
    f=440*2**((midi-69)/12)
    env=np.minimum(t/.013,1)*np.exp(-t*(3 if bell else 4))*np.exp(-np.maximum(t-beats*beat_seconds,0)*9)
    song[offset:offset+len(t)]+=vol*env*(np.sin(2*np.pi*f*t)+.28*np.sin(4*np.pi*f*t)+.10*np.sin(2*np.pi*f*(3.99 if bell else 3)*t))
phrase=[(76,1),(76,1),(76,2),(76,1),(76,1),(76,2),(76,1),(79,1),(72,1.5),(74,.5),(76,4),(77,1),(77,1),(77,1.5),(77,.5),(77,1),(76,1),(76,1),(76,.5),(76,.5),(76,1),(74,1),(74,1),(76,1),(74,2),(79,2)]
beat=0
ending=[(77,1),(77,1),(77,1),(77,1),(77,1),(76,1),(76,1),(76,.5),(76,.5),(79,1),(79,1),(77,1),(74,1),(72,4)]
for key,dur in phrase+phrase[:11]+ending:
    note(beat,dur,key,.19,True)
    beat+=dur
assert beat==64
chords=[(48,55,64)]*4+[(53,57,65),(48,55,64)]
for bar,chord in enumerate(chords+[(50,57,66),(43,55,59)]+chords+[(43,55,59)]):
    for k,pitch in enumerate([chord[0],chord[1],chord[2],chord[1]]):
        note(4*bar+k,.9,pitch,.085,False)
for pitch in (48,55,64):
    note(60,4,pitch,.075,False)
tail_start=round(60*beat_seconds*sr)
tail=np.arange(len(song)-tail_start)/sr
song[tail_start:]+=.09*np.minimum(tail/.015,1)*np.exp(-2.1*tail)*np.sin(2*np.pi*523.25*tail)
song[-sr//2:]*=np.linspace(1,0,sr//2)
wav=tmp/'bells-story.wav'
with wave.open(str(wav),'wb') as out:
    out.setparams((1,2,sr,0,'NONE',''))
    out.writeframes((song*32767).astype('<i2').tobytes())
ff=Path(os.environ['LOCALAPPDATA'])/'CapCut/Apps/8.8.0.3774/ffmpeg.exe'
dest=tmp/'PHICANDLES-Jingle-Bells-brisk.mp4'
proc=subprocess.Popen([str(ff),'-y','-loglevel','error','-f','rawvideo','-pix_fmt','rgb24','-s','720x1280','-r','25','-i','-','-i',str(wav),'-c:v','mpeg4','-q:v','3','-pix_fmt','yuv420p','-c:a','aac','-b:a','128k','-movflags','+faststart',str(dest)],stdin=subprocess.PIPE)
for i in range(len(song)*25//sr):
    index=min(i//68,len(cards)-1)
    local=i-index*68
    current=frames[index]
    if index and local<7:
        current=Image.blend(frames[index-1],current,(local+1)/7)
    proc.stdin.write(current.tobytes())
proc.stdin.close()
assert proc.wait()==0
subprocess.run([str(ff),'-hide_banner','-i',str(dest),'-f','null','-'],check=True)


import math, random, wave, struct
from PIL import Image, ImageDraw, ImageFilter

random.seed(12)
flakes = [(random.randrange(360), random.randrange(640), random.uniform(0.35, 1.1), random.choice([1, 1, 2, 2, 3])) for _ in range(75)]
for frame in range(300):
    im = Image.new('RGBA', (360, 640))
    d = ImageDraw.Draw(im)
    for x, y, speed, radius in flakes:
        xx = (x + 9 * math.sin(frame / 55 + y)) % 360
        yy = (y + frame * speed) % 640
        d.ellipse((xx-radius, yy-radius, xx+radius, yy+radius), fill=(255,255,255,150))
    im.save('story_temp/snow%03d.png' % frame)

rate = 44100
melody = [(0,659),(0.5,659),(1,659),(1.5,523),(1.75,659),(2.25,784),(3.25,392),
          (4,523),(4.75,392),(5.5,330),(6.25,440),(6.75,494),(7.25,466),(7.5,440),
          (8,392),(8.35,659),(8.7,784),(9.05,880),(9.55,698),(9.8,784),(10.3,659),(10.8,523),(11.3,587)]
chords = [(0,[261.63,329.63,392]),(3,[196,246.94,293.66]),(6,[220,261.63,329.63]),(9,[174.61,220,261.63])]
with wave.open('story_temp/music.wav','wb') as w:
    w.setparams((1,2,rate,rate*12,'NONE','not compressed'))
    data = bytearray()
    for i in range(rate*12):
        t = i/rate
        value = 0.0
        for start, freq in melody:
            dt=t-start
            if 0 <= dt < 1.5:
                value += .16*math.exp(-4*dt)*(math.sin(2*math.pi*freq*dt)+.32*math.sin(2*math.pi*freq*2.01*dt)+.13*math.sin(2*math.pi*freq*3.98*dt))
        for start, notes in chords:
            dt=t-start
            if 0 <= dt < 3:
                value += .025*math.exp(-1.0*dt)*sum(math.sin(2*math.pi*f*dt) for f in notes)
        value *= min(1,t*2,(12-t)*1.5)
        data.extend(struct.pack('<h',int(max(-1,min(1,value))*32767)))
    w.writeframes(data)

# The battle

One page. Two armies fight on a plain below mountains, by themselves, a little different each time. The person watches, flies the
camera, changes how many soldiers there are, and switches between the engines (DragonBallZ Engine and three.js): the same battle,
the same models, the same picture as near as each can draw it.

- **Honest.** Every number is measured while it runs; what a browser can't tell is said to be unknown.
  three.js is used well, never held back. Where it wins, that is shown.
- **Our own world.** The mood is that of a great fantasy battle, but nothing is taken from Tolkien or any film: no names, no
  emblems, no eye on the tower, no white tree.
  - **The Dawn Alliance** (`dawn`): steel, white and deep blue with gold. A white city on a green hill with waterfalls, on the west.
  - **The Ashen Horde** (`ash`): black iron, bone and ember red. A black citadel with a crown of burning spikes, before a volcano, on the east.
- **Places.** Metres, y up. West is -X (Dawn), east is +X (Ash). The armies meet around the middle; the fighting takes about 1,400 m
  by 1,000 m of nearly level plain. The camera mostly looks from the south-west, some 60 to 150 m up, towards the north-east; the sun
  is low in the west-north-west; the sky is golden there and turns into black smoke with a red glow in the east.
- **Models.** `.glb`, metres, feet at y = 0, middle at x = z = 0, facing +Z. A soldier has about 14,000 triangles and pictures of his cloth and
  steel; both engines make plainer levels of him as they load, down to a few dozen triangles far away. Phones get a third of the detail
  (`units/light`, `sky/battle-light.webp`, `land/*-light.avif`).
- **Banners.** Each regiment carries one, and the camps have larger ones: real cloth that the wind, the march and the sun move (`src/battlefield/banners.ts`).
  Dawn: deep blue wool with a white border and a rising sun in gold thread. Ash: coarse cloth dyed ember red, burnt at the edges, a broken crown sewn on. Their
  pictures are painted by `scripts/banners` from nothing but code (no photograph, 180 KB for both), the poles by `scripts/models/machines/banner-*.mjs`.
- **Light.** One sun, low in the west-north-west, with shadows; the sky lights everything else. The haze takes the sky's colour behind it, the
  clouds' shadows lie on the land, and the volcano lights its side of the plain.
- **Weight.** What a phone fetches before the battle stays under 25 MB, a computer under 50 MB. All of it is there before the battle starts: what came in while it ran cost both engines long frames.

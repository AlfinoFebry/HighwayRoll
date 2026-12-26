# Highway Roll

A third-person downhill skating game built with Three.js. Descend the wet coastal highway on **Sunset Pass** (3.2 km) or skate through torii and cherry blossoms on **Sakura Ridge** (2.8 km). Pick a longboard or inline skates and ride alone or race with up to five friends.

The first finisher wins the race. The highest-scoring finisher earns a separate style award, including ties. Once someone finishes, the rest of the field has 45 seconds to cross the line. A multiplayer race keeps running when a player opens the menu.

## Start locally

Use Node.js 22.12 or newer with npm. In the project directory run

```sh
npm ci
npm run dev
```

Open the local URL printed by Vite. WebGL 2 and hardware acceleration are recommended for smooth play. Both the development server and the production server support multiplayer.

## Docker and VPS deployment

Run `docker compose up -d --build --wait` and open [Highway Roll in Docker](http://127.0.0.1:4175/). With local dependencies installed, run `node deploy/check.mjs http://127.0.0.1:4175 6` to test a full private match and the six-player limit. Stop this container with `docker compose stop game`.

The [shared Ubuntu VPS guide](DEPLOY.md) covers uploading the archive, adding higwayroll.alfino.dev to the existing Nginx server, enabling TLS, verifying multiplayer and rolling back.

## Play

Choose a map on the title screen to preview the road. **Ride solo** uses that map. A new multiplayer room starts with the same selection.

Select **Longboard** or **Inline skates**, then **Customize**. The **Outfit** tab changes your jersey color and design, helmet and race number. The other tab shows the selected ride up close. Choose a deck graphic or boot design and a wheel color. **Reset** affects the open tab. **Save** keeps both rides and the shared outfit on this browser. Close the editor to discard changes. In a lobby, saving updates your appearance for the other riders.

Gravity accelerates you automatically. Sunset Pass has 19 marked bends and 16 launch ramps. Its tightest corner has a radius of about 33 m. Sakura Ridge has 15 ramps, a different series of switchbacks and left-hand traffic. Look for the first ramp on the left at 118 m. Tucking on a straight can take you close to the 162 km/h speed limit. As speed rises, a bend pulls you farther toward the outside rail.

The gold arrow gives the direction and distance to the apex. When it turns orange, release the tuck, brake before entry or hold a slide through the bend. Tap a direction for small corrections. Contact with a car or the rail costs speed and breaks a combo.

| Action | Keyboard | Touch | Standard controller |
| --- | --- | --- | --- |
| Steer | A / D or left / right | Hold or slide between arrows | Left stick or D-pad |
| Tuck | W or up | Tuck | Right trigger |
| Brake | S or down | Down | Left trigger |
| Slide | Shift or X while steering | Slide and a direction | X while steering |
| Jump | Space | Up arrow | A |
| Spin | Steer in the air | Steer in the air | Steer in the air |
| Pause or race menu | Esc or P | Pause | Start |
| Restart solo | R | Pause menu | Pause menu |

Try the striped ramps for longer airtime. Land spins, link slides and pass close to cars for points. Each successful trick within 3.5 seconds increases the multiplier, up to 5×. Each map has its own best solo time and style score. Your existing Sunset Pass records, settings and kit stay in this browser. Audio and the optional radio start after interaction.

On phones the steering area includes the space between the arrows. Slide one thumb between them and use the other for tuck, brake or tricks. The chase camera holds a fixed field of view on touch devices. While riding, the game suppresses multi-touch zoom gestures and fits to the visible area if the browser magnifies the page.

On phones, the first tap on **Ride solo** or **Start race** requests fullscreen and landscape orientation when available. In portrait, the multiplayer page stays upright. During play CSS rotates the game and its touch targets if the browser has stayed in portrait. Safari may retain browser controls. Launching from the Home Screen can give the game more space.

## Race with friends

For another player on the same machine, open the same server URL in a second browser window. For phones and other devices on a trusted local network, build the game, then start the included server on the host computer.

```powershell
npm run build
$env:HOST = '0.0.0.0'
npm start
```

Open `http://<host-LAN-IP>:4173` on each device. Choose **Multiplayer** to open the full page. Enter your rider name and choose **Create room**. Tap the room code to copy it. Friends can type it on the multiplayer page, or open the room URL to prefill it and tap **Join**. The code only works on the same running server.

- The host chooses the map for everyone and can **Start race** with two to six riders. The room remembers the map for the next race. Changes here leave each rider's solo selection alone.
- While waiting, switch between a longboard and inline skates, or open **Customize**. The rider count stays live. **Save** returns to the room. Back cancels edits. If the host starts while you’re editing, the race uses your last saved look.
- **Leave room** or Back from the lobby releases your place. If the host leaves, another rider becomes host. Reloading a room URL opens the join page.

Riders can bump each other. A shoulder check can move you across the lane, and catching another rider from behind can slow you down. Bumps preserve your style combo. There is enough clearance for a high ramp jump to pass over a rider. A rider directly between you and the camera fades from view. The server still checks the contact. When names would overlap, look for each rider's jersey color and number from the lobby. The nearest rider's label takes priority.

### Diagnosing a stutter

Switch on **Settings → Show FPS and connection**. The overlay updates every half second. It shows the current graphics preset, frame rate and the longest gap between display frames in that interval. In multiplayer it shows the median round-trip ping from up to five recent samples, variation in race update timing and the maximum server scheduling delay in the last 40 updates (about two seconds). A gap over 250 ms shows **Waiting for server**.

- If the frame time spikes in both solo and multiplayer, compare with Balanced or Performance on the same stretch. Settings also shows the graphics device when the browser exposes it.
- **Server lag** measures how late the server starts a physics step. A spike on all devices at once is a reason to check the VPS workload.
- If frame times and server lag stay steady while the ping or jitter increases, compare the same room on another connection. The [30-second network check](DEPLOY.md#6-test-from-outside-the-vps) lets you compare the public route and the server directly.

The build precompresses JavaScript and CSS once with Brotli and gzip. The included server selects the format supported by each browser and keeps the original files available. Only the hashed assets use long-term caching.

The production server defaults to `127.0.0.1` and port `4173`. Override them with `HOST` and `PORT`. For internet play, run one instance behind an HTTPS reverse proxy that preserves the host header and forwards WebSocket upgrades at `/race`. Static hosting supports solo play only. Rooms live in memory and end when everyone leaves or the server stops. This is a private-room prototype without accounts, public matchmaking or reconnecting to a race in progress.

## Rendering and simulation

- `src/course.js` defines road tangents, banking, elevation, traffic and ramps. A seeded generator makes repeatable scenery.
- `src/simulation.js` and `src/contacts.js` run at 60 fixed steps per second. `server/races.js` accepts inputs, resolves contacts, decides the results and sends 20 snapshots per second. Updated clients negotiate compact frames. Rooms containing an older client use the original object format.
- Solo playback interpolates between fixed steps. In multiplayer, `src/playback.js` samples everyone on the same clock, replays unacknowledged inputs, predicts up to 240 ms ahead of the last snapshot and eases corrections. A late packet cannot rewind the camera clock. At the line, the stopwatch waits for server confirmation before advancing past the earliest possible finish.
- `src/graphics/` builds the articulated rider, wardrobe, vehicles, coastal terrain, forest, sky and bridge from geometry, canvas textures and GLSL. There are no imported 3D models, image textures or audio tracks.
- Feet anchor the articulated rider. The pose solver preserves limb lengths while the hips, shoulders and helmet turn independently. Cloth deforms through bent knees and elbows. The rider leans into slides, plants the inside glove and absorbs landings. Opponents keep the same animation with lighter equipment and fewer fabric vertices.
- The sky texture is computed at startup and refreshed when you switch maps. The sky, car glass, metal, helmet and wet pavement share it. A second narrow texture stores the shoreline and its lights for the water reflections. The map also supplies a baked field of direct sunlight along the road.
- Cars keep one silhouette and material per vehicle through each pass. Shared geometry, shader-animated wheels, pooled vehicles and a gradual fade beyond 160 m reduce cost. Roadside fixtures use batching and instancing, forest cards share a generated atlas, and terrain is culled in sections.
- For a capable desktop GPU, try **Settings → Graphics → Ultra**. It enables higher resolution, floating-point lighting where supported, stronger antialiasing, detailed trees and grass, longer sightlines, sharper shadows and 72%-per-axis reflections with ripples and wheel tracks. Depth of field is reserved for the menu, gear viewer and opening transition. All gameplay and multiplayer rules are identical at every preset.
- High and Balanced use a planar reflection at 42% of the main width and height. The mirror follows the local road slope, so reflections are approximate over crests. Both modes include contact shading, glare and short motion blur around the rider. Turning off camera motion removes the blur. High also uses multisample antialiasing. Performance keeps the same lighting palette, uses a cheaper sky reflection and omits the extra light and motion filters.
- Automatic starts at Balanced on high-density touchscreens and High elsewhere. It reduces rendering resolution, shadows and reflection cost when frames run slowly. If Performance remains overloaded, Automatic can lower the 3D buffer further, then gradually recover resolution as headroom returns. Menus and controls stay at display resolution. Choose a fixed preset to override automatic adjustment. WebGL 2 is required. Hardware acceleration has a large effect on frame rate.
- `src/audio.js` synthesizes wind, tires, traffic, impact sounds and music with Web Audio.

For preset budgets, repeatable measurements and a visual checklist, see [Rendering the courses](GRAPHICS.md).

## Verify

```sh
npm test
npm run build
npm run test:delivery
npx playwright install chromium
npm run test:browser
```

The delivery test starts a temporary production HTTP server and checks that Brotli and gzip decode to the original build. The browser suite starts an isolated Vite server and saves screenshots under `.checks/`. It covers traffic continuity, saved outfits and equipment, Ultra, solo play, rotated and landscape touch controls, zoom safeguards, solo and host map selection, editing during joins, a full six-rider phone lobby and results screen, two clients bumping into each other, independent awards and replay. It shortens the multiplayer finish for speed. The simulation tests cover both full courses. To run the browser suite on WebKit in PowerShell, install WebKit with Playwright and select it before running the command.

```powershell
npx playwright install webkit
$env:BROWSER = 'webkit'
npm run test:browser
```

### Full multiplayer run

With Google Chrome and Playwright WebKit installed, run the following in your local project. Allow about two minutes for all riders to finish. The test connects to the local Docker port, which defaults to 4175. If you changed it, set `HIGHWAY_ROLL_PORT` in the shell to match.

```powershell
docker compose up -d --build --wait game
$env:HIGHWAY_ROLL_MAP = 'sakura'   # Or 'sunset' for the default course
npm run test:race
```

Chrome runs Ultra at 1600 × 900. WebKit uses touch controls and Automatic at 844 × 390 with 2× density. Four scripted WebSocket riders complete the field. Both browsers must agree on the standings and awards, with no backward timer steps, page zoom or overlapping labels detected. The test also logs long frames, visible canvas size and internal rendering resolutions. The internal resolution can change while the viewport stays fixed. For isolated frame timings use [the performance benchmark](GRAPHICS.md#measure-a-build).


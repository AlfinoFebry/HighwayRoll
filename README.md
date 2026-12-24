# Highway Roll

A third-person downhill skating game built with Three.js. Sunset Pass is a 3.2 km descent along a wet coastal highway. Pick a longboard or inline skates and ride alone or race with up to five friends.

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

Gravity accelerates you automatically. The new Sunset Pass has 19 marked bends and 16 launch ramps. Its tightest corner has a radius of about 33 m. Tucking on a straight can take you close to the 162 km/h speed limit. As speed rises, a bend pulls you farther toward the outside rail.

The gold arrow gives the direction and distance to the apex. When it turns orange, release the tuck, brake before entry or hold a slide through the bend. Tap a direction for small corrections. Contact with a car or the rail costs speed and breaks a combo.

| Action | Keyboard | Touch | Standard controller |
| --- | --- | --- | --- |
| Steer | A / D or left / right | Left / right | Left stick or D-pad |
| Tuck | W or up | Tuck | Right trigger |
| Brake | S or down | Down | Left trigger |
| Slide | Shift or X while steering | Slide and a direction | X while steering |
| Jump | Space | Up arrow | A |
| Spin | Steer in the air | Steer in the air | Steer in the air |
| Pause or race menu | Esc or P | Pause | Start |
| Restart solo | R | Pause menu | Pause menu |

Try the striped ramps for longer airtime. Land spins, link slides and pass close to cars for points. Each successful trick within 3.5 seconds increases the multiplier, up to 5×. Solo records and settings stay in the current browser. The new course keeps separate personal bests. Settings and rider names carry over from the original course, and the old records remain in the original storage key. Audio and the optional radio start after interaction.

On phones the first tap requests fullscreen and landscape orientation when available. If the browser remains in portrait, CSS rotates the complete game surface, including touch targets. Safari may retain browser controls. Launching from the Home Screen can give the game more space.

## Race with friends

For another player on the same machine, open the same server URL in a second browser window. For phones and other devices on a trusted local network, build the game, then start the included server on the host computer.

```powershell
npm run build
$env:HOST = '0.0.0.0'
npm start
```

Open `http://<host-LAN-IP>:4173` on each device. Choose **Multiplayer** and create a room. The host shares the five-character code and starts the race once at least two riders have joined. A room code works only on the same running server. If the host leaves, another rider becomes host.

The build precompresses JavaScript and CSS once with Brotli and gzip. The included server selects the format supported by each browser and keeps the original files available. Only the hashed assets use long-term caching.

The production server defaults to `127.0.0.1` and port `4173`. Override them with `HOST` and `PORT`. For internet play, run one instance behind an HTTPS reverse proxy that preserves the host header and forwards WebSocket upgrades at `/race`. Static hosting supports solo play only. Rooms live in memory and end when everyone leaves or the server stops. This is a private-room prototype without accounts, public matchmaking or reconnecting to a race in progress.

## Rendering and simulation

- `src/course.js` defines road tangents, banking, elevation, traffic and ramps. A seeded generator makes repeatable scenery.
- `src/simulation.js` runs at 60 fixed steps per second. `server/races.js` uses the same physics and accepts player inputs only. The host sends snapshots 15 times per second. Solo playback interpolates between fixed steps on higher refresh displays. Online playback predicts movement briefly and smooths corrections between snapshots.
- `src/graphics/` builds the articulated rider, wardrobe, vehicles, coastal terrain, forest, sky and bridge from geometry, canvas textures and GLSL. There are no imported 3D models, image textures or audio tracks.
- Feet anchor the articulated rider. The pose solver preserves limb lengths while the hips, shoulders and helmet turn independently. Cloth deforms through bent knees and elbows. The rider leans into slides, plants the inside glove and absorbs landings. Opponents keep the same animation with lighter equipment and fewer fabric vertices.
- A single sunset texture is computed at startup. The sky, car glass, metal, helmet and wet pavement share it. A second narrow texture stores the shoreline and its lights for the water reflections. The map also supplies a baked field of direct sunlight along the road.
- Cars keep one silhouette and material per vehicle through each pass. Shared geometry, shader-animated wheels, pooled vehicles and a gradual fade beyond 160 m reduce cost. Roadside fixtures use batching and instancing, forest cards share a generated atlas, and terrain is culled in sections.
- High and Balanced use a planar reflection at 42% of the main width and height. The mirror follows the local road slope, so reflections are approximate over crests. Both modes include contact shading, glare and short motion blur around the rider. Turning off camera motion removes the blur. High also uses multisample antialiasing. Performance keeps the same lighting palette, uses a cheaper sky reflection and omits the extra light and motion filters.
- Automatic starts at Balanced on high-density touchscreens and High elsewhere. It reduces rendering resolution, shadows and reflection cost when frames run slowly. If Performance remains overloaded, Automatic can lower the 3D buffer further, then gradually recover resolution as headroom returns. Menus and controls stay at display resolution. Choose a fixed preset to override automatic adjustment. WebGL 2 is required. Hardware acceleration has a large effect on frame rate.
- `src/audio.js` synthesizes wind, tires, traffic, impact sounds and music with Web Audio.

For preset budgets, repeatable measurements and a visual checklist, see [Rendering Sunset Pass](GRAPHICS.md).

## Verify

```sh
npm test
npm run build
npm run test:delivery
npx playwright install chromium
npm run test:browser
```

The delivery test starts a temporary production HTTP server and checks that Brotli and gzip decode to the original build. The browser suite starts an isolated Vite server and saves screenshots under `.checks/`. It covers traffic continuity, solo play, touch controls in a rotated viewport, room creation, two clients, independently awarded results and replay. It shortens the multiplayer finish for speed. The simulation tests cover the full course. To run the browser suite on WebKit in PowerShell, install WebKit with Playwright and select it before running the command.

```powershell
npx playwright install webkit
$env:BROWSER = 'webkit'
npm run test:browser
```


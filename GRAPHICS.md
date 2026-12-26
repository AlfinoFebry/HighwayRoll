# Rendering the courses

## What to look for

The same late sun should be visible on the road, in the glass of the car ahead, along the helmet and across the bay. That continuity is the most useful idea to take from [Afterlight’s published scene](https://afterlight-piscine-des-ormes.openai.chatgpt.site/iris/afterlight.jpg). Its [public options](https://afterlight-piscine-des-ormes.openai.chatgpt.site/) expose controls for bounced light, shafts, reflections and exposure. They do not establish how the project implements those effects or what it costs on a given GPU. Highway Roll builds its own scene from code.

On Sunset Pass the first ten seconds make a good visual check. Tuck on the straight, stay between the two cars and move right onto the first striped ramp. Spin left in the air. At the next left bend, let go of tuck and slide. Check four details.

- The sedan should have the same roofline, lights and paint throughout the pass. Both car types keep the same geometry from the far fade to the camera. The lamp streaks on the road move with the car.
- The camera should show the whole board at the height of the jump. The board should stay with the feet through the spin. Watch the knees absorb the landing.
- The inside glove should reach the pavement before sparks appear in a sustained slide. The other arm should counterbalance the torso.
- A still puddle should have a narrower reflection than the damp aggregate around it. On Performance, the road uses an estimate of the sky and the nearby lights.

In Ultra, also inspect the wheel tracks across the puddles, small ripples and individual grass blades on the shoulders. Check the bridge and forest on the far shore at the last overlook. Open **Customize** to see the jersey weave, skate hardware and printed deck with a shallow focus effect. Distant scenery should come back into focus before the start signal.

On Sakura Ridge, check the upswept black caps and ropes on the first two torii. Petals should tumble along both shoulders and collect outside the lane lines. The first ramp is on the left. The jump after 280 m passes beneath a raised gate. Watch for the snow-capped peak above the lake on the right and check that the finish banner stays visible through the last gate.

## Where the rendering time goes

The renderer uses Three.js with WebGL 2. All four presets use the same course geometry and animated rigs. The runtime loads a small SVG mark and generates textures, scenery, vehicles, clothing and audio locally. The first frame includes construction of the geometry, cloud integration and shader compilation.

| Cost | Ultra | High | Balanced | Performance |
| --- | --- | --- | --- | --- |
| Base pixel budget before scaling | 3.69 MP | 2.70 MP | 2.70 MP | 2.70 MP |
| Linear resolution scale after the cap | 100% | 100% | 83% | 66% |
| Sun shadow width | 2560 | 1536 | 1024 | 768 |
| Road reflection per axis | 72% | 42% | 42% | Analytic |
| Requested scene multisampling | Up to 4× | 2× | Off | Off |
| Contact shading, glare and optional motion blur | On | On | On | Off |
| Cloud texture | 4096 × 640 | 2304 × 352 | 2304 × 352 | 2304 × 352 |
| Terrain section range | 620 m | 480 m | 480 m | 335 m |

Select **Settings → Graphics → Ultra** for a powerful GPU. Ultra requests a pixel ratio of at least 1.12 before the cap to improve thin lines at 1080p. A half-float scene buffer preserves highlights through the lighting passes on devices with the required extension. An 8-bit target is the fallback. The final pass compresses the highlights, sharpens local detail and adds fine grain. The game outputs standard display colors.

Automatic starts with Balanced on high-density touchscreens and High elsewhere. It leaves Ultra as a manual choice. Under sustained load it can switch down to Performance, then reduce the 3D pixel budget to 129,600 pixels, equivalent to 480 × 270 at 16:9, with a 512-pixel shadow map. The HUD stays at full resolution. Spare frame time releases the pixel cap in steps.

The sky is computed once per quality change and reused for lighting and reflections. Ultra uses twice as many atmospheric samples. Distant reflected town lights come from a narrow texture of the coastline. Nearby 3D pines, scrub, gravel and grasses use instanced shapes grouped in 80 m cells. Only Ultra builds those groups. The remaining trees share a generated atlas and pivot around their trunks. The other side of the bay uses one instanced forest draw on Ultra. Shared vehicle silhouettes avoid a visible geometry change during fast approaches. The mirror skips far terrain and fine roadside detail.

Sakura Ridge reuses the rider, traffic, camera and lighting systems. The renderer builds each map on first use and releases the inactive road’s reflection buffer. The cherry trees, lanterns and gates share instanced meshes. The shadow and reflection passes draw only nearby instances. Petals have fixed origins in road space, with wind, spin and descent evaluated in the vertex shader. Performance draws fewer falling petals and shortens the view distance for the groves.

## Measure a build

Set `$env:HIGHWAY_ROLL_MAP = 'sakura'` in PowerShell to measure Sakura Ridge. The default is `sunset`. The existing sample timings below refer to Sunset Pass.

Use `npm run build` and install Playwright Chromium once with `npx playwright install chromium`. Run measurements without another intensive graphics task in the background.

```sh
npm run test:delivery
npm run measure -- high medium low auto
```

To use installed Chrome and its high-performance GPU on Windows, run the following in PowerShell. Leave `MEASURE_RIDERS` at 1 for a solo run. A value of 6 renders one game and drives five other riders through separate WebSockets on the same local server.

```powershell
$env:BROWSER = 'chrome'
$env:VIEW_WIDTH = '1920'
$env:VIEW_HEIGHT = '1080'
$env:MEASURE_FRAMES = '1200'
$env:MEASURE_RIDERS = '6'
npm run measure -- high ultra
```

To measure the start signal, set `$env:MEASURE_LAUNCH = '1'` before running the same command. The test records the interval from the last countdown frame to the first moving frame, followed by the requested number of frames. The `linksWhileMoving` array lists race times when the browser linked a WebGL program after Go. An empty list rules out new program links in that window. Drivers can still defer work and frame time can spike for other reasons. Set the flag back to `'0'` to use the standard 60 km/h starting point.

For a mobile layout check, install WebKit once with `npx playwright install webkit`, then use a fresh PowerShell window. The touch flag sets a device scale factor of two and a default viewport of 844 × 390. Explicit width and height override those defaults.

```powershell
$env:BROWSER = 'webkit'
$env:MEASURE_TOUCH = '1'
$env:MEASURE_FRAMES = '300'
$env:MEASURE_RIDERS = '6'
npm run measure -- auto low
```

Each setting starts a fresh headless browser. The test checks the first frame by reading a pixel, starts a race and tucks past 60 km/h. It measures animation callback intervals, then drains the GPU queue once before reporting average FPS. It also reports the first six gaps longer than 33.4 ms and the game times when they occurred. Defaults are 60 frames, a 1024 × 576 viewport, device scale one and solo play.

Look at the renderer name in the results. SwiftShader uses software rendering. Use the target GPU for comparisons. At 60 FPS each frame has about 16.7 ms. Try Balanced if High misses that budget. Performance skips the extra scene pass for the road mirror.

## Local hardware sample

Headless Google Chrome on Windows reported an NVIDIA GeForce GTX 1650 under ANGLE / Direct3D 11. These are local measurements of the opening stretch at 1920 × 1080 and 1× display density, with 1,200 display frames in each run. The transfer was about 195 KB, including the page, SVG mark, Brotli-compressed CSS and JavaScript.

| Race | Graphics | 3D buffer | First frame | Mean FPS | 95th percentile | 99th percentile | Longest frame | Frames over 33.4 ms |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Solo | High | 1920 × 1080 | 3.61 s | 143.7 | 7.1 ms | 7.1 ms | 20.8 ms | 0 |
| Solo | Ultra | 2150 × 1210 | 3.93 s | 132.7 | 13.9 ms | 14 ms | 20.9 ms | 0 |
| Six riders | High | 1920 × 1080 | 3.43 s | 140.5 | 7.1 ms | 13.9 ms | 14.1 ms | 0 |
| Six riders | Ultra | 2150 × 1210 | 3.72 s | 125.4 | 13.9 ms | 14 ms | 14 ms | 0 |

Treat the numbers as a sample. Some runs had clusters of long frames even in solo mode. Average FPS can hide those. A local six-rider test uses one renderer and five simulated clients. It does not measure internet latency, server load on the VPS or performance on an iPhone.

Earlier 1,200-frame samples on this machine during development averaged 97.8 FPS on solo High, 93.1 on solo Ultra, 96.1 on six-rider High and 86 on six-rider Ultra. The slowest frames in those runs ranged from 132 to 208 ms. The variation between samples is larger than the difference between the presets. Avoid attributing the change to a code optimization.

One additional six-rider Ultra run over 2,000 frames averaged 120.2 FPS, with a 14 ms 99th percentile and one 34.8 ms frame. Another over 1,800 frames averaged 91.9 FPS, with 47 gaps over 33.4 ms. During the interval containing the worst 187.5 ms gap, system CPU use was about 92%. The Chrome test processes and local Node server together accounted for roughly 12% of machine capacity. The machine was busy with other work during this test. That makes local CPU contention a plausible contributor. It does not identify the cause of stutter on a remote player's device.

### Starting grid

During a full six-rider race on this machine, the browser stalled for 327 ms near the start. A subsequent trace found two programs linking during acceleration. The wheel spray now prepares its line material in the opening view, the longboard underside casts the deck shadow, and riders have a dedicated depth material. The trace alone cannot attribute the stall to those links.

After these changes a separate 840-frame launch test at 1080p with six riders recorded zero new program links after Go. The first moving frame took 7 ms on High and 13.9 ms on Ultra. Peak frame times in the following samples were 14.2 and 27.7 ms respectively. This run transferred 194,655 bytes. It measured 125.5 FPS on High and 116.1 FPS on Ultra. These samples include the start of the race, when all six riders are in the same area.

### Phone-sized WebKit sample

In a local solo test with the Performance preset, moving two full-screen HUD gradients into the last graphics pass increased desktop WebKit from 21.1 FPS to 32.9 FPS at 844 × 390 and 2× density. Adding the original CSS layers back on top of the scene for a comparison gave 20.8 FPS. The new shader keeps the shading behind the timer and speedometer.

A production build with six riders in this window averaged 29.7 FPS on Automatic and 29.4 on Performance over 300 frames each. Both ended with a 1114 × 515 game buffer. These measurements use Playwright WebKit on Windows. An iPhone's GPU, browser chrome and touch gestures can behave differently.

The optional `npm run test:race` check runs both browsers on one computer. During one complete race Chrome reported a 250 ms peak frame gap and WebKit a 1,772 ms gap early in the run. The two clients still agreed on the results. Page scale stayed at 1 and WebKit reported a constant 844 × 390 visible rectangle across six different internal buffer sizes. Simultaneous browser workloads and the test harness can affect timing. Use separate devices to evaluate the experience over the internet.

## Check multiplayer motion separately

`npm test` exercises a 120 Hz display and a repeating 24–101 ms delivery delay. Some snapshots arrive together. Both riders must advance continuously and the predicted state must leave the server's result intact. In a separate replay using this delay pattern, the previous 15 Hz client moved the race clock backward 28 times during a five-second sample. The updated client moved it backward zero times. Other tests cover contact, steering, jumps, score confirmation, a network gap and a long tab suspension. The Docker check in [the deployment guide](DEPLOY.md#updates-and-rollback) starts six actual WebSockets.

On the local Docker server, a 30-second six-rider WebSocket check measured a median update gap of 50 ms and a 95th percentile of 51 ms. The maximum server scheduling delay was 2 ms. The mean snapshot was 691 bytes per client. Use `node deploy/check.mjs https://higwayroll.alfino.dev 6 30` to measure the public connection after deploying.

Turn on **Show FPS and connection** for a live check. Compare the longest frame in the last half second with the ping, packet jitter and server scheduling delay. A long frame can also delay WebSocket handling, so simultaneous spikes do not establish a server fault.

## Remaining visual limits

This is an arcade simulation. The downhill speed and cornering forces are tuned for the race. Joint constraints and player input drive the rider. The cloth follows animated profiles, so fabric can still intersect in extreme transitions.

The road reflection assumes a plane tangent to the local slope. Over crests and changes of bank, distant reflected objects can slide. The bay uses a shoreline approximation. Individual branches use cutouts and the distant forests use flat silhouettes. Fine vegetation and reflected rails can shimmer in motion. The GPU cost of Ultra and memory available on the device matter more than the network download.

The gameplay preview uses scripted controller input, fixed simulation steps and individual frame captures. Use the benchmark or the in-game overlay to judge real-time performance.

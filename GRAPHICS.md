# Rendering Sunset Pass

## What to look for

The same late sun should be visible on the road, in the glass of the car ahead, along the helmet and across the bay. That continuity is the most useful idea to take from [Afterlight’s published scene](https://afterlight-piscine-des-ormes.openai.chatgpt.site/iris/afterlight.jpg). Its [public options](https://afterlight-piscine-des-ormes.openai.chatgpt.site/) expose controls for bounced light, shafts, reflections and exposure. They do not establish how the project implements those effects or what it costs on a given GPU. Highway Roll builds its own scene from code.

The first ten seconds make a good visual check. Tuck on the straight, stay between the two cars and move right onto the first striped ramp. Spin left in the air. At the next left bend, let go of tuck and slide. Check four details.

- The sedan should have the same roofline, lights and paint throughout the pass. Both car types keep the same geometry from the far fade to the camera. The lamp streaks on the road move with the car.
- The camera should show the whole board at the height of the jump. The board should stay with the feet through the spin. Watch the knees absorb the landing.
- The inside glove should reach the pavement before sparks appear in a sustained slide. The other arm should counterbalance the torso.
- A still puddle should have a narrower reflection than the damp aggregate around it. On Performance, the road uses an estimate of the sky and the nearby lights.

## Where the rendering time goes

The renderer uses Three.js and WebGL 2. All three presets share procedurally generated models and materials. The runtime loads a small SVG mark and generates textures, scenery, vehicles, clothing and sound locally. Startup still has to build the geometry, integrate the clouds and compile shaders.

| Cost | High | Balanced | Performance |
| --- | --- | --- | --- |
| Linear resolution scale after the 2.7 megapixel cap | 100% | 83% | 66% |
| Sun shadow width | 1536 | 1024 | 768 |
| Road reflection | 42% per axis | 42% per axis | Analytic |
| Scene multisampling | Requested | Off | Off |
| Contact shading, glare and optional motion blur | On | On | Off |
| Terrain drawn ahead | 480 m | 480 m | 335 m |

Automatic starts with Balanced on high-density touchscreens and High elsewhere. When the three fixed settings cannot keep up during a ride, it can reduce the 3D pixel budget to 129,600 pixels, equivalent to 480 × 270 at 16:9, with a 512-pixel shadow map. The HUD stays at full resolution. Spare frame time releases the pixel cap in steps.

The sky is computed once and reused. Distant reflected town lights come from a narrow texture of the coastline. Trees share one generated atlas. The mirror camera skips the far scenery and fine roadside detail. These choices leave rendering time for the rider, nearby traffic and the wet lane immediately ahead. An extra car impostor would have to stay aligned to the wheels, roofline and lights during a fast approach. Shared full silhouettes avoid that transition at the current traffic density.

## Measure a build

Use `npm run build` and install Playwright Chromium once with `npx playwright install chromium`. Run measurements without another intensive graphics task in the background.

```sh
npm run test:delivery
npm run measure -- high medium low auto
```

The measurement starts a local HTTP server and a fresh headless Chromium for each requested preset. It reports the encoded response body sizes together, the renderer, time from navigation to the first readable frame in milliseconds, and the median and 95th percentile frame intervals for 60 frames during the opening ride. The first frame uses one synchronous pixel read. The ride samples browser animation callbacks with no readback. The viewport is 1024 × 576 at a device scale of one.

Check the renderer name. SwiftShader measures software rendering. Browser scheduling, display refresh and other applications can affect the samples. Use a physical target device for the final judgment. For 60 frames per second the budget is about 16.7 ms. Try Balanced first if High misses that budget. Performance removes the second scene view for the road.

## Local software-rendering sample

A local build transferred 177,644 bytes of response bodies with Brotli, including the page, JavaScript, CSS and SVG. The table shows a single run per setting in headless Chromium on Windows using ANGLE and SwiftShader. It measures CPU rendering. No physical GPU or phone was benchmarked.

| Preset | 3D buffer during ride | First frame | Median frame interval | 95th percentile |
| --- | --- | --- | --- | --- |
| High | 1024 × 576 | 3.23 s | 433.2 ms | 516.7 ms |
| Balanced | 850 × 478 | 2.35 s | 183.4 ms | 216.6 ms |
| Performance | 676 × 380 | 2.15 s | 116.6 ms | 150.0 ms |
| Automatic | 480 × 270 | 3.74 s | 66.7 ms | 83.3 ms |

Automatic starts at High on this desktop, then reduces work in response to sustained slow frames. Even at the smallest buffer the software renderer falls short of smooth real-time play. Use hardware acceleration. The gameplay video was captured one frame at a time with scripted controller inputs at a fixed simulation rate.

## Remaining visual limits

This is an arcade simulation. The downhill speed and cornering forces are tuned for the race. Character motion is solved from joint constraints and rider input. It has no motion capture. The cloth follows animated profiles, so the fabric can still intersect in extreme transitions.

The road reflection assumes a plane tangent to the local slope. Over crests and changes of bank, distant reflected objects can slide. The bay uses a shoreline approximation. At grazing angles the crossed tree cards can reveal their flat edges.

For another realism pass, compare slow-motion skating footage to the rig from the side and behind. Tune weight transfer and shoulder timing first. Then check thin objects in motion, especially rails, leaves and reflected lights. A history buffer with motion and depth rejection is worth testing on High if those details shimmer. Profile the extra memory and frame time on the intended GPU before enabling it. Changing graphics APIs alone would leave the same animation and material limits in place.

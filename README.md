# Driver Alert Dial (DAD) — openpilot driving-confidence concept

A self-contained interactive prototype of a UI for **comma.ai's openpilot** that conveys,
while engaged, two things the driver currently cannot see:

1. **How confident openpilot is** that it can keep driving (a continuous spectrum).
2. **Which control limit it is running out of** — steering torque, braking, or acceleration —
   *before* the car deviates and the existing audible alert fires.

Both signals are merged into one glanceable, physics-based widget in the **bottom-left** of
the screen that behaves **like a cup of water reacting to how the car drives**: a ball whose
**color** is confidence and whose **position** is the force/limit the car is up against.

## Files

- `index.html` — markup (the simulated screen `<canvas>` + the director's control panel)
- `styles.css` — page / panel styling (the dial and scene are drawn on the canvas)
- `dad.js` — everything dynamic: the DAD model, slosh physics, rendering, and controls

## Run it

No build, no dependencies.

- Double-click `index.html` (opens `file://` in your browser), **or**
- `python3 -m http.server 8000` from the repo root → open `http://localhost:8000`

A live version is hosted via GitHub Pages:
**https://rk94407.github.io/comma_openpilot_design_challenge/**

Use the **scenario buttons** (or keys `1`–`5`) for scripted demos, or the sliders to drive
it by hand. `space` = engage/disengage · `L` = toggle legend · `H` = hide the control panel
for a clean screen recording.

## Signal → visual mapping

| openpilot signal | DAD visual | Why it's intuitive |
|---|---|---|
| Driving confidence | Ball **color**: cyan → yellow → red | Cyan = reliable, red = failing. Cyan (not green) so it never competes with openpilot's green engagement border. |
| Confidence (low) | Ball **wanders / jitters**, pulse speeds up | An unsure model is *restless*; a confident one sits still. |
| Steering torque running out | Ball pushed **left / right** | The eye tracks motion toward the side that needs help. |
| Braking authority running out | Ball pushed **up** | Braking throws you forward — the force comes from the front/top. |
| Acceleration running out | Ball pushed **down** | Acceleration pushes you back/down. |
| Approaching any limit | Ball moves toward the **rim**; heartbeat **pulse** quickens | Slow pulse = calm, fast pulse = act soon. No 0–1 scale to read. |
| Limit hit | Ball touches **red rim** + `TAKE CONTROL` flash | This is where openpilot's audible alert fires today — but now you saw it coming. |
| Disengaged | Dial greys out, **no ball** | Nothing to monitor when openpilot isn't driving. |

## Confidence classes (from the comma brief)

- **Reliable** — needs disengagement less than once every 10 min → cyan, slow pulse.
- **Uncertain** — needs disengagement every few minutes → yellow, restless.
- **Failing** — will likely need disengagement within seconds → red, fast pulse.

## Design goals it targets

- **Unobtrusive** — one small corner widget, zero new clutter across the screen.
- **No thinking required** — color + direction read in a glance; no numeric scale.
- **Intuitive / physics-based** — directions match the forces a driver already feels.

## Future: porting to the device

The prototype mirrors signals openpilot already publishes, so a later C++/Qt port into
`selfdrive/ui/qt/onroad/` (a new DAD widget alongside `hud.cc`; perimeter border untouched)
is straightforward:

- confidence ← model confidence signal
- steering headroom ← lateral actuator/torque vs `CarParams` limits + saturation flags
- brake/accel headroom ← longitudinal actuator `accel` vs tuning limits

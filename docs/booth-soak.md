# Booth soak test

- Date: 2026-12-24
- Chrome: Chrome/158.0.8127.110
- OS: macOS 27.2.1
- CPU: Apple M5 Max
- Visits: 120
- Time scale: 32x
- Wall time: 4m 05s

## Mix of endings

| Ending | Visits |
|---|---:|
| Saved score | 96 |
| Walked away during headset check | 4 |
| Walked away during intro | 4 |
| Walked away during play | 4 |
| Left result card without saving | 12 |
| Backwards headset detected (subset) | 14 |

## Samples

| Visits | JS heap (MB) | DOM nodes | JS event listeners | Saved scores |
|---:|---:|---:|---:|---:|
| 20 | 1.54 | 146 | 32 | 15 |
| 40 | 1.58 | 146 | 32 | 30 |
| 60 | 1.64 | 146 | 32 | 48 |
| 80 | 1.64 | 146 | 32 | 63 |
| 100 | 1.65 | 146 | 32 | 78 |
| 120 | 1.65 | 146 | 32 | 96 |

## Verdict

Across 120 browser visits, every visit returned to the clean start screen and the crowd tab reported no page errors. After forced garbage collection, JavaScript heap samples ranged from 1.54 to 1.65 MB, DOM nodes from 146 to 146, event listeners from 32 to 32, and saved scores from 15 to 96.

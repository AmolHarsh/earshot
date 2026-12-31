# Booth soak test

- Date: 2026-12-31
- Chrome: Chrome/158.0.8127.110
- OS: macOS 27.2.1
- CPU: Apple M5 Max
- Visits: 120
- Time scale: 32x
- Wall time: 4m 45s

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
| 20 | 1.63 | 146 | 35 | 15 |
| 40 | 1.66 | 146 | 35 | 30 |
| 60 | 1.73 | 146 | 35 | 48 |
| 80 | 1.74 | 146 | 35 | 63 |
| 100 | 1.75 | 146 | 35 | 78 |
| 120 | 1.77 | 146 | 35 | 96 |

## Verdict

Across 120 browser visits, every visit returned to the clean start screen and the crowd tab reported no page errors. After forced garbage collection, JavaScript heap samples ranged from 1.63 to 1.77 MB, DOM nodes from 146 to 146, event listeners from 35 to 35, and saved scores from 15 to 96.

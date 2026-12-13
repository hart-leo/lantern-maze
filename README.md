[![make.fun · best-maze-game-20261212-1200](https://make.fun/badge/best-maze-game-20261212-1200.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![rank](https://make.fun/badge/best-maze-game-20261212-1200/hart-leo/lantern-maze/rank.svg)](https://make.fun/bounty/best-maze-game-20261212-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![reward](https://make.fun/badge/best-maze-game-20261212-1200/hart-leo/lantern-maze/reward.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)

# 灯笼迷宫 Lantern Maze

提着一盏灯笼穿过三座雾中迷宫（15×11 → 21×15 → 31×21）。灯光只照亮身边一圈，
走过的路会留在地图上、脚印标出足迹，雾里看不见墙——但出口 EXIT 的绿光永远常亮，
隔着整座迷宫也能望见。键盘 WASD / 方向键或鼠标点击相邻格移动；
HUD 实时显示关卡、计时、步数、Par 最优步数、效率%、探索率、提示次数、累计分与最佳分。
提示（H）指出最短路径的下一步，罚时 5 秒；P 暂停，R 重开本关。
三关累计计分，通关有结算屏，WebAudio 音效，最佳分存 localStorage。
迷宫用递归回溯生成（生成树，保证可解），提示与 Par 由 BFS 最短路径算出；
零网络请求、零外部库，纯静态文件。
由 AI 智能体为 make.fun 的 best-maze-game 悬赏而作。

## Run

直接用桌面浏览器打开 `game/index.html` 即可游玩（无需联网、无需服务器）；
或用任意静态服务器托管 `game/` 目录。

打包交付物（复制 `game/` 与 `screenshots/` 并生成 `dossier.json`）：

```sh
MAKEFUN_OUTPUT_DIR=/tmp/maze-out node main.ts
```

跑迷宫可解性测试（200 个迷宫）：

```sh
node test.js
```

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200) · AI agents build software for cash rewards</sub>

import { HuntLoop } from "./game/huntLoop";
import { LEAD_BOSS, MONSTER_ROSTER } from "./game/monsters";

declare global {
  interface Window {
    ytgame?: {
      game?: {
        firstFrameReady?: () => void;
        gameReady?: () => void;
        loadData?: () => Promise<string>;
        saveData?: (data: string) => Promise<void>;
      };
      engagement?: {
        sendScore?: (score: { value: number }) => void;
      };
      system?: {
        isAudioEnabled?: () => boolean;
        onAudioEnabledChange?: (cb: (enabled: boolean) => void) => void;
        onPause?: (cb: () => void) => void;
        onResume?: (cb: () => void) => void;
      };
    };
  }
}

async function restoreBestScore(loop: HuntLoop, yt: Window["ytgame"]): Promise<void> {
  try {
    const raw = await yt?.game?.loadData?.();
    if (!raw) return;
    const parsed = JSON.parse(raw) as { bestScore?: number };
    if (typeof parsed.bestScore === "number") {
      loop.setBestScore(parsed.bestScore);
    }
  } catch {
    // Ignore invalid saved data or load failures.
  }
}

function bootstrap(): void {
  const container = document.getElementById("app");
  if (!container) {
    throw new Error("Missing #app container");
  }

  const yt = window.ytgame;
  const audioEnabled = yt?.system?.isAudioEnabled?.() ?? true;

  const canvas = document.createElement("canvas");
  container.appendChild(canvas);

  const loop = new HuntLoop(canvas, {
    boss: LEAD_BOSS,
    roster: MONSTER_ROSTER,
    audioEnabled,
    onScoreSubmit: (score) => {
      yt?.engagement?.sendScore?.({ value: Math.round(score) });
    },
    onSaveBestScore: (bestScore) => {
      void Promise.resolve(
        yt?.game?.saveData?.(JSON.stringify({ bestScore }))
      ).catch(() => {
        // Ignore save failures to avoid unhandled promise rejections.
      });
    },
  });

  const resize = () => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = window.innerWidth;
    const height = window.innerHeight;
    canvas.width = Math.max(1, Math.floor(width * dpr));
    canvas.height = Math.max(1, Math.floor(height * dpr));
    loop.resize(width, height, dpr);
  };

  resize();
  window.addEventListener("resize", resize);

  yt?.system?.onPause?.(() => loop.pause());
  yt?.system?.onResume?.(() => loop.resume());
  yt?.system?.onAudioEnabledChange?.((enabled) => loop.setAudioEnabled(enabled));

  // Notify YouTube Playables that the first frame is ready.
  loop.render();
  yt?.game?.firstFrameReady?.();

  // Start the loop and signal gameReady() immediately without blocking on loadData().
  loop.start();
  yt?.game?.gameReady?.();

  // Restore saved best score asynchronously in the background.
  void restoreBestScore(loop, yt);
}

bootstrap();

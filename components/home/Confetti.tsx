"use client";

const COLORS = ["#dc2626", "#ef4444", "#f87171", "#fca5a5", "#be123c", "#fecdd3", "#ffffff"];

// 乱数を使わず、番号から位置・速さ・遅れを決める（描くたびに変わらないように）
const PIECES = Array.from({ length: 36 }, (_, i) => ({
  left: (i * 37) % 100,
  duration: 2.4 + ((i * 7) % 10) / 6,
  delay: ((i * 13) % 12) / 10,
  rotate: (i * 53) % 360,
  color: COLORS[i % COLORS.length],
}));

/**
 * 紙吹雪。節目の日のホームを開いているあいだ、ずっと降らせ続ける。
 * 動きを減らす設定の端末では出さない
 */
export function Confetti() {
  return (
    <div
      aria-hidden
      className="pointer-events-none fixed inset-0 z-[60] overflow-hidden motion-reduce:hidden"
    >
      {PIECES.map((p, i) => (
        <span
          key={i}
          className="absolute -top-4 h-[11px] w-[7px] rounded-[2px]"
          style={{
            left: `${p.left}%`,
            background: p.color,
            boxShadow: p.color === "#ffffff" ? "0 0 0 1px #fecdd3" : undefined,
            transform: `rotate(${p.rotate}deg)`,
            animation: `confetti-fall ${p.duration}s linear ${p.delay}s infinite`,
          }}
        />
      ))}
    </div>
  );
}

"use client";

import { useEffect, useState } from "react";

// 端末ごとに、その日はじめてホームを開いたときだけ降らせる。値は「その日の印」（日付と節目）
const STORAGE_KEY = "anniversary-calendar:confettiShown";
const DURATION_MS = 4500;
const COLORS = ["#dc2626", "#ef4444", "#f87171", "#fca5a5", "#be123c", "#fecdd3", "#ffffff"];

// 乱数を使わず、番号から位置・速さ・遅れを決める（描くたびに変わらないように）
const PIECES = Array.from({ length: 36 }, (_, i) => ({
  left: (i * 37) % 100,
  duration: 2.4 + ((i * 7) % 10) / 6,
  delay: ((i * 13) % 12) / 10,
  rotate: (i * 53) % 360,
  color: COLORS[i % COLORS.length],
}));

const alreadyShown = (mark: string) => {
  try {
    return localStorage.getItem(STORAGE_KEY) === mark;
  } catch {
    return false; // 読めない（プライベートブラウズなど）ときは降らせる
  }
};

/**
 * 紙吹雪。mark が前に降らせたときの印と同じなら降らせない。
 * ホームはログインのあと、クライアントでだけこれを描くので、初期値で localStorage を読んでよい
 */
export function Confetti({ mark }: { mark: string }) {
  const [visible, setVisible] = useState(() => !alreadyShown(mark));

  useEffect(() => {
    if (!visible) return;
    try {
      localStorage.setItem(STORAGE_KEY, mark);
    } catch {
      // 書けなくても、降らせるだけにする
    }
    const timer = setTimeout(() => setVisible(false), DURATION_MS);
    return () => clearTimeout(timer);
  }, [visible, mark]);

  if (!visible) return null;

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
            animation: `confetti-fall ${p.duration}s linear ${p.delay}s 1 forwards`,
          }}
        />
      ))}
    </div>
  );
}

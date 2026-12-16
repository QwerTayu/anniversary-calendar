"use client";

import { Gem } from "lucide-react";
import { usePinnedMemory } from "@/hooks/usePinnedMemory";
import { ordinal } from "@/lib/milestone";

export function Header() {
  const { progress, loading } = usePinnedMemory();
  const milestone = progress?.milestone ?? null;

  return (
    <header className="fixed top-0 left-0 right-0 h-14 bg-background border-b z-50 flex items-center justify-center px-4">
      {/* 節目（n 周年・100 日ごと）の日だけ赤にする */}
      <h1
        className={`font-bold text-lg ${milestone ? "text-red-600" : "text-primary"}`}
      >
        {loading ? (
          // ロード中は仮表示
          <span className="opacity-50">Loading...</span>
        ) : progress ? (
          // ピン留めあり: 記念日の当日を 1st として数えた日数。n 周年の日は年で出す
          <span className="flex items-center gap-1">
            <Gem className="h-5 w-5 text-primary" />
            {milestone?.kind === "year" ? (
              <>{ordinal(milestone.n)} Year Anniversary</>
            ) : (
              <>{ordinal(progress.dayCount)} Day Anniversary</>
            )}
          </span>
        ) : (
          // ピン留めなし: アプリ名
          <span>Anniversary Calendar</span>
        )}
      </h1>
    </header>
  );
}

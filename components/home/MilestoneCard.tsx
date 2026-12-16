"use client";

import { format } from "date-fns";
import { Heart } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { nextMilestoneOf, type Milestone } from "@/lib/milestone";
import type { Memory } from "@/types";
import { Confetti } from "./Confetti";

const labelOf = (m: Milestone) => (m.kind === "year" ? `${m.n} 周年` : `${m.n} 日目`);

/**
 * ピン留めした記念日の節目（n 周年・100 日ごと）の日に、ホームのいちばん上に出すお祝いのカード。
 * 白いカードの縁に、淡い花の枠（クレヨン風）を添える。赤は数字とハートだけに使う
 */
export function MilestoneCard({
  memory,
  milestone,
  dayCount,
  today,
}: {
  memory: Memory;
  milestone: Milestone;
  dayCount: number;
  today: string; // 節目を数えた日（yyyy-MM-dd）。次の節目までの残りを、この日から数える
}) {
  const eventDate = memory.eventDate.toDate();
  const since = format(eventDate, "yyyy/M/d");
  const [y, m, d] = today.split("-").map(Number);
  const next = nextMilestoneOf(eventDate, new Date(y, m - 1, d));

  return (
    <>
      <Confetti />
      <Card className="relative overflow-visible py-0">
        {/* daily-report の挿絵と同じクレヨン風の花の枠（agy に描かせ、白を透かしたもの）。右下はケーキのために空けてある */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/stickers/flower-frame.webp"
          alt=""
          aria-hidden
          className="pointer-events-none absolute inset-0 h-full w-full rounded-xl object-fill"
        />
        <CardContent className="relative px-4 pt-9 pb-7 text-center">
          <div className="flex items-center justify-center gap-1 text-xs text-muted-foreground">
            <Heart className="h-3.5 w-3.5 fill-red-600 text-red-600" />
            <span className="truncate">{memory.title}</span>
          </div>
          <div className="mt-2 font-bold text-red-600">
            <span className="text-6xl leading-none">{milestone.n}</span>
            <span className="ml-1 text-base">
              {milestone.kind === "year" ? "周年" : "日目"}
            </span>
          </div>
          <p className="mt-2 text-xs text-muted-foreground">
            {milestone.kind === "year"
              ? `${since} から ${dayCount} 日目`
              : `${since} から`}
          </p>
          {next && (
            <p className="mt-4 text-[11px] text-muted-foreground">
              次の節目 {labelOf(next.milestone)}まで あと {next.daysLeft} 日
            </p>
          )}
        </CardContent>
        {/* daily-report の挿絵と同じ、クレヨンのステッカー風のケーキ */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/stickers/cake.png"
          alt=""
          width={56}
          height={64}
          className="pointer-events-none absolute -right-2.5 -bottom-5 w-16 rotate-[8deg] drop-shadow-sm"
        />
      </Card>
    </>
  );
}

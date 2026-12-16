"use client";

import { format } from "date-fns";
import { Heart } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import type { Milestone } from "@/lib/milestone";
import type { Memory } from "@/types";
import { Confetti } from "./Confetti";

/**
 * ピン留めした記念日の節目（n 周年・100 日ごと）の日に、ホームのいちばん上に出すお祝いのカード。
 * 見た目はほかのカードと同じ白で、赤は数字とハートだけに使う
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
  today: string; // 紙吹雪を 1 日 1 回にするための、今日の日付（yyyy-MM-dd）
}) {
  const since = format(memory.eventDate.toDate(), "yyyy/M/d");

  return (
    <>
      {/* 印が変わったら作り直し、その印でもう一度降らせるかを決め直す */}
      <Confetti
        key={`${today}:${memory.id}:${milestone.kind}${milestone.n}`}
        mark={`${today}:${memory.id}:${milestone.kind}${milestone.n}`}
      />
      <Card className="relative overflow-visible py-0">
        <CardContent className="px-4 py-5 text-center">
          <div className="flex items-center justify-center gap-1 text-xs text-muted-foreground">
            <Heart className="h-3.5 w-3.5 fill-red-600 text-red-600" />
            <span className="truncate">{memory.title}</span>
          </div>
          <div className="mt-1.5 font-bold text-red-600">
            <span className="text-4xl leading-none">{milestone.n}</span>
            <span className="ml-1 text-base">
              {milestone.kind === "year" ? "周年" : "日目"}
            </span>
          </div>
          <p className="mt-1.5 text-xs text-muted-foreground">
            {milestone.kind === "year"
              ? `${since} から ${dayCount} 日目`
              : `${since} から`}
          </p>
        </CardContent>
        {/* daily-report の挿絵と同じ、クレヨンのステッカー風のケーキ */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/stickers/cake.png"
          alt=""
          width={56}
          height={64}
          className="pointer-events-none absolute -right-2.5 -bottom-5 w-14 rotate-[8deg] drop-shadow-sm"
        />
      </Card>
    </>
  );
}

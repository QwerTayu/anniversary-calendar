"use client";

import { useEffect, useState } from "react";
import { doc, getDoc } from "firebase/firestore";
import { db } from "@/lib/firebase/client";
import { useAuth } from "@/hooks/useAuth";
import { getMainMemoryId } from "@/lib/firebase/user";
import {
  localDateKey,
  pinnedProgressOf,
  recountIfDayChanged,
  type PinnedProgress,
} from "@/lib/milestone";
import type { Memory } from "@/types";

export type PinnedMemoryState = {
  memory: Memory | null;
  progress: PinnedProgress | null; // 今日が何日目で、節目（n 周年・100 日ごと）か
  today: string | null; // progress を数えた日（yyyy-MM-dd）
  loading: boolean;
};

/**
 * ピン留めした記念日（users.mainMemoryId）と、今日がその何日目か。
 * ヘッダーとホームで使う。ピン留めを変えたときの "pinned-memory-updated" で読み直す。
 */
export function usePinnedMemory(): PinnedMemoryState {
  const { user } = useAuth();
  const [state, setState] = useState<PinnedMemoryState>({
    memory: null,
    progress: null,
    today: null,
    loading: true,
  });

  useEffect(() => {
    let cancelled = false;

    const fetchPinnedMemory = async () => {
      const empty = { memory: null, progress: null, today: null, loading: false };
      if (!user) {
        if (!cancelled) setState(empty);
        return;
      }
      try {
        const pinnedId = await getMainMemoryId(user.uid);
        if (!pinnedId) {
          if (!cancelled) setState(empty);
          return;
        }
        const snap = await getDoc(doc(db, "memories", pinnedId));
        if (!snap.exists()) {
          if (!cancelled) setState(empty);
          return;
        }
        const memory = { ...(snap.data() as Omit<Memory, "id">), id: snap.id };
        // 未来の日付はピン留めできないので、dayCount は 1 以上になる想定
        const now = new Date();
        const progress = pinnedProgressOf(memory.eventDate.toDate(), now);
        if (!cancelled) {
          setState({ memory, progress, today: localDateKey(now), loading: false });
        }
      } catch (error) {
        console.error("Pinned memory fetch error:", error);
        if (!cancelled) setState(empty);
      }
    };

    fetchPinnedMemory();

    const handleUpdate = () => fetchPinnedMemory();
    window.addEventListener("pinned-memory-updated", handleUpdate);

    // PWA を開いたまま日付をまたいで戻ったとき、記念日は読み直さず、日数と節目だけを数え直す
    const handleVisible = () => {
      if (document.visibilityState !== "visible") return;
      setState((prev) => {
        if (!prev.memory) return prev;
        const next = recountIfDayChanged(prev.memory.eventDate.toDate(), prev.today, new Date());
        return next ? { ...prev, ...next } : prev;
      });
    };
    document.addEventListener("visibilitychange", handleVisible);

    return () => {
      cancelled = true;
      window.removeEventListener("pinned-memory-updated", handleUpdate);
      document.removeEventListener("visibilitychange", handleVisible);
    };
  }, [user]);

  return state;
}

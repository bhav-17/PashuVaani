"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

interface FarmOption {
  id: string;
  name: string;
  location: string;
  role: string;
}

export function FarmSwitcher() {
  const router = useRouter();
  const [farms, setFarms] = useState<FarmOption[]>([]);
  const [activeFarmId, setActiveFarmId] = useState("");
  const [loading, setLoading] = useState(true);
  const [switching, setSwitching] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch("/api/auth/farms", { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error("Could not load farms.");
        return (await response.json()) as {
          farms: FarmOption[];
          activeFarmId: string;
        };
      })
      .then((result) => {
        if (!active) return;
        setFarms(result.farms);
        setActiveFarmId(result.activeFarmId);
      })
      .catch(() => {
        if (active) setError("Farm list unavailable");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function switchFarm(nextFarmId: string) {
    if (!nextFarmId || nextFarmId === activeFarmId) return;
    setSwitching(true);
    setError(null);
    try {
      const response = await fetch("/api/auth/farms/active", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ farmId: nextFarmId }),
      });
      if (!response.ok) throw new Error("Could not switch farms.");
      setActiveFarmId(nextFarmId);
      router.refresh();
    } catch {
      setError("Could not switch farm");
    } finally {
      setSwitching(false);
    }
  }

  if (loading || farms.length === 0) return null;
  if (farms.length === 1) {
    return (
      <span className="max-w-40 truncate text-xs text-[var(--ink-muted)]" title={farms[0].name}>
        {farms[0].name}
      </span>
    );
  }

  return (
    <label className="flex h-9 items-center gap-2 rounded-lg border border-[var(--border-control)] bg-[var(--surface)] px-2.5">
      <span className="sr-only">Active farm</span>
      <select
        aria-label="Active farm"
        value={activeFarmId}
        disabled={switching}
        onChange={(event) => void switchFarm(event.target.value)}
        className="max-w-36 bg-transparent text-xs font-medium outline-none disabled:opacity-60"
      >
        {farms.map((farm) => (
          <option key={farm.id} value={farm.id}>
            {farm.name}
          </option>
        ))}
      </select>
      {error && <span role="status" className="sr-only">{error}</span>}
    </label>
  );
}

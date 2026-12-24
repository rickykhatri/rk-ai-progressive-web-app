import React, { useState } from "react";
import { Armchair, Check } from "lucide-react";

interface BookingSeatPickerProps {
  layout: "flight" | "bus_sleeper" | "bus_seater" | "rail_berth";
  takenSeats?: string[];
  maxSeats: number;
  selectedSeats: string[];
  onChange: (seats: string[]) => void;
}

const RAIL_BERTH_PREFS = [
  "Lower Berth",
  "Middle Berth",
  "Upper Berth",
  "Side Lower",
  "Side Upper",
  "Window Seat",
];

export const BookingSeatPicker: React.FC<BookingSeatPickerProps> = ({
  layout,
  takenSeats = [],
  maxSeats,
  selectedSeats,
  onChange,
}) => {
  const [busDeck, setBusDeck] = useState<"lower" | "upper">("lower");
  const takenSet = new Set(takenSeats);

  const toggleSeat = (seatId: string) => {
    if (takenSet.has(seatId)) return;
    if (selectedSeats.includes(seatId)) {
      onChange(selectedSeats.filter((s) => s !== seatId));
      return;
    }
    if (selectedSeats.length >= maxSeats) {
      onChange([...selectedSeats.slice(1), seatId]);
      return;
    }
    onChange([...selectedSeats, seatId]);
  };

  if (layout === "rail_berth") {
    return (
      <div className="space-y-2.5">
        <div className="flex items-center justify-between text-xs">
          <span className="font-semibold text-ink-strong flex items-center gap-1.5">
            <Armchair className="w-3.5 h-3.5 text-accent-text" />
            Berth / Seat Preference
          </span>
          <span className="text-ink-muted tabular-nums">
            {selectedSeats.length}/{maxSeats} selected
          </span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          {RAIL_BERTH_PREFS.map((pref) => {
            const active = selectedSeats.includes(pref);
            return (
              <button
                key={pref}
                type="button"
                onClick={() => toggleSeat(pref)}
                className={`min-h-[38px] flex items-center justify-between gap-2 rounded-xl border px-3 text-xs font-medium transition cursor-pointer ${
                  active
                    ? "border-accent bg-accent-soft text-accent-text font-semibold"
                    : "border-line bg-surface text-ink hover:border-accent-line"
                }`}
              >
                <span className="truncate">{pref}</span>
                {active && <Check className="w-3.5 h-3.5 shrink-0" />}
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  const renderSeatBtn = (seatId: string, wide = false) => {
    const isTaken = takenSet.has(seatId);
    const isSelected = selectedSeats.includes(seatId);
    return (
      <button
        key={seatId}
        type="button"
        disabled={isTaken}
        onClick={() => toggleSeat(seatId)}
        title={isTaken ? `${seatId} — Occupied` : isSelected ? `${seatId} — Selected` : `Select ${seatId}`}
        className={`${
          wide ? "h-10 min-w-[54px] px-2" : "h-8 w-8 sm:h-9 sm:w-9"
        } rounded-lg border text-[11px] font-mono font-semibold transition flex items-center justify-center ${
          isTaken
            ? "border-line/40 bg-surface-raised text-ink-muted/40 cursor-not-allowed line-through"
            : isSelected
              ? "border-accent bg-accent text-white shadow-xs cursor-pointer"
              : "border-line bg-surface text-ink hover:border-accent-line hover:text-accent-text cursor-pointer"
        }`}
      >
        {seatId}
      </button>
    );
  };

  return (
    <div className="space-y-3 rounded-xl border border-line bg-surface-raised/50 p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs font-semibold text-ink-strong flex items-center gap-1.5">
          <Armchair className="w-3.5 h-3.5 text-accent-text" />
          <span>
            {layout === "flight"
              ? "Select Cabin Seats"
              : layout === "bus_sleeper"
                ? "Select Sleeper Berths"
                : "Select Bus Seats"}
          </span>
        </div>
        <span className="text-xs text-ink-muted tabular-nums">
          Selected:{" "}
          <strong className="text-ink-strong">
            {selectedSeats.length > 0 ? selectedSeats.join(", ") : "None"}
          </strong>{" "}
          ({selectedSeats.length}/{maxSeats})
        </span>
      </div>

      {/* Legend */}
      <div className="flex flex-wrap items-center gap-3 text-[11px] text-ink-muted">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3 w-3 rounded border border-line bg-surface" /> Available
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3 w-3 rounded bg-accent" /> Selected
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3 w-3 rounded border border-line/40 bg-surface-raised" /> Taken
        </span>
      </div>

      {layout === "bus_sleeper" && (
        <div className="flex items-center gap-1.5 rounded-lg bg-surface p-0.5 w-fit border border-line">
          <button
            type="button"
            onClick={() => setBusDeck("lower")}
            className={`px-3 py-1 rounded-md text-xs font-semibold transition cursor-pointer ${
              busDeck === "lower" ? "bg-accent text-white" : "text-ink-muted hover:text-ink-strong"
            }`}
          >
            Lower Deck
          </button>
          <button
            type="button"
            onClick={() => setBusDeck("upper")}
            className={`px-3 py-1 rounded-md text-xs font-semibold transition cursor-pointer ${
              busDeck === "upper" ? "bg-accent text-white" : "text-ink-muted hover:text-ink-strong"
            }`}
          >
            Upper Deck
          </button>
        </div>
      )}

      <div className="overflow-x-auto no-scrollbar pb-1">
        {layout === "flight" && (
          <div className="inline-flex flex-col gap-1.5 min-w-fit">
            <div className="flex items-center gap-1.5 text-[10px] font-mono text-ink-muted px-1">
              <span className="w-6 text-center">Row</span>
              <span className="w-8 sm:w-9 text-center">A</span>
              <span className="w-8 sm:w-9 text-center">B</span>
              <span className="w-8 sm:w-9 text-center">C</span>
              <span className="w-5" />
              <span className="w-8 sm:w-9 text-center">D</span>
              <span className="w-8 sm:w-9 text-center">E</span>
              <span className="w-8 sm:w-9 text-center">F</span>
            </div>
            {[1, 2, 3, 4, 5, 6, 7, 8].map((row) => (
              <div key={row} className="flex items-center gap-1.5 px-1">
                <span className="w-6 text-[10px] font-mono text-ink-muted text-center">{row}</span>
                {renderSeatBtn(`${row}A`)}
                {renderSeatBtn(`${row}B`)}
                {renderSeatBtn(`${row}C`)}
                <span className="w-5 text-center text-[9px] text-ink-muted/50">|</span>
                {renderSeatBtn(`${row}D`)}
                {renderSeatBtn(`${row}E`)}
                {renderSeatBtn(`${row}F`)}
              </div>
            ))}
          </div>
        )}

        {layout === "bus_sleeper" && (
          <div className="inline-flex flex-col gap-2 min-w-fit">
            {[1, 2, 3, 4, 5].map((r) => {
              const p = busDeck === "lower" ? "L" : "U";
              return (
                <div key={r} className="flex items-center gap-2">
                  {renderSeatBtn(`${p}${r}A`, true)}
                  <span className="w-6 text-center text-[9px] text-ink-muted/50">aisle</span>
                  {renderSeatBtn(`${p}${r}B`, true)}
                  {renderSeatBtn(`${p}${r}C`, true)}
                </div>
              );
            })}
          </div>
        )}

        {layout === "bus_seater" && (
          <div className="inline-flex flex-col gap-1.5 min-w-fit">
            {[1, 2, 3, 4, 5, 6, 7, 8].map((r) => (
              <div key={r} className="flex items-center gap-1.5">
                {renderSeatBtn(`${r}A`)}
                {renderSeatBtn(`${r}B`)}
                <span className="w-6 text-center text-[9px] text-ink-muted/50">|</span>
                {renderSeatBtn(`${r}C`)}
                {renderSeatBtn(`${r}D`)}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

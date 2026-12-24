import React, { useMemo } from "react";
import {
  AlarmClock,
  BedDouble,
  Bus,
  CheckCircle2,
  Download,
  ExternalLink,
  Plane,
  ShieldCheck,
  TrainFront,
  XCircle,
} from "lucide-react";
import {
  exportBookingTicketPDF,
  formatINR,
  type BookingRecord,
} from "../utils/bookingInventory";

interface BookingTicketCardProps {
  booking: BookingRecord;
  onSetAlarm?: () => void;
  alarmSaved?: boolean;
  onOpenOfficialSite?: () => void;
  onCancel?: () => void;
}

function buildQrGrid(seedText: string): boolean[] {
  const size = 9;
  const grid: boolean[] = [];
  let h = 2166136261;
  for (let i = 0; i < seedText.length; i++) {
    h ^= seedText.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      // Corner finder marks
      const inTL = r < 3 && c < 3;
      const inTR = r < 3 && c >= size - 3;
      const inBL = r >= size - 3 && c < 3;
      if (inTL || inTR || inBL) {
        const edge =
          (inTL && (r === 0 || r === 2 || c === 0 || c === 2)) ||
          (inTR && (r === 0 || r === 2 || c === size - 3 || c === size - 1)) ||
          (inBL && (r === size - 3 || r === size - 1 || c === 0 || c === 2));
        const center =
          (inTL && r === 1 && c === 1) ||
          (inTR && r === 1 && c === size - 2) ||
          (inBL && r === size - 2 && c === 1);
        grid.push(edge || center);
      } else {
        h = Math.imul(h ^ (r * 31 + c * 17), 16777619);
        grid.push((Math.abs(h) & 3) !== 0 && (Math.abs(h) & 1) === 1);
      }
    }
  }
  return grid;
}

export const BookingTicketCard: React.FC<BookingTicketCardProps> = ({
  booking,
  onSetAlarm,
  alarmSaved,
  onOpenOfficialSite,
  onCancel,
}) => {
  const qrCells = useMemo(() => buildQrGrid(booking.pnr), [booking.pnr]);
  const isCancelled = booking.status === "cancelled";

  const CategoryIcon =
    booking.tab === "railways"
      ? TrainFront
      : booking.tab === "bus"
        ? Bus
        : booking.tab === "hotels"
          ? BedDouble
          : Plane;

  return (
    <div className="rounded-2xl border border-accent-line bg-surface overflow-hidden shadow-lg">
      {/* Banner */}
      <div
        className={`px-5 py-4 flex flex-wrap items-center justify-between gap-3 ${
          isCancelled ? "bg-rose-600/90 text-white" : "bg-accent text-white"
        }`}
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/15 shrink-0">
            <CategoryIcon className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="text-[11px] font-medium uppercase tracking-wider text-white/80">
              {booking.tab === "hotels"
                ? "Hotel Reservation Voucher"
                : booking.tab === "flights"
                  ? "Flight Boarding Pass"
                  : booking.tab === "railways"
                    ? "Railway E-Ticket"
                    : "Bus E-Ticket"}
            </div>
            <div className="font-display text-base font-bold truncate">{booking.title}</div>
          </div>
        </div>

        <div className="text-right shrink-0">
          <div className="text-[10px] uppercase tracking-wider text-white/80">PNR / Booking ID</div>
          <div className="font-mono text-sm font-bold tracking-wide">{booking.pnr}</div>
        </div>
      </div>

      {/* Status + Demo Clarity Strip */}
      <div className="px-5 py-2.5 bg-surface-raised border-b border-line flex flex-wrap items-center justify-between gap-2 text-xs">
        <span
          className={`inline-flex items-center gap-1.5 font-semibold ${
            isCancelled
              ? "text-rose-600 dark:text-rose-400"
              : "text-emerald-600 dark:text-emerald-400"
          }`}
        >
          {isCancelled ? (
            <>
              <XCircle className="w-4 h-4" />
              Cancelled
            </>
          ) : (
            <>
              <CheckCircle2 className="w-4 h-4" />
              Confirmed in Rk Ai (Itinerary Pass)
            </>
          )}
        </span>
        <span className="inline-flex items-center gap-1 text-[11px] text-ink-muted">
          <ShieldCheck className="w-3.5 h-3.5 text-accent-text shrink-0" />
          Sample fare · No real payment charged
        </span>
      </div>

      {/* Ticket Body */}
      <div className="p-5 grid grid-cols-1 md:grid-cols-[1fr_auto] gap-5 items-center">
        <div className="space-y-4 min-w-0">
          {/* Route Timeline */}
          <div className="flex items-center justify-between gap-3 rounded-xl border border-line bg-surface-raised/50 p-3.5">
            <div className="min-w-0">
              <div className="font-mono text-lg font-bold text-ink-strong tabular-nums">
                {booking.departTime}
              </div>
              <div className="text-xs font-medium text-ink truncate">
                {booking.from || booking.destination}
              </div>
            </div>
            <div className="flex-1 flex flex-col items-center px-2 min-w-[70px]">
              <span className="text-[10px] font-medium text-ink-muted">{booking.duration}</span>
              <div className="w-full h-px bg-line my-1 relative">
                <span className="absolute left-0 -top-[2.5px] h-1.5 w-1.5 rounded-full bg-accent" />
                <span className="absolute right-0 -top-[2.5px] h-1.5 w-1.5 rounded-full bg-accent" />
              </div>
              <span className="text-[10px] font-semibold text-accent-text">{booking.date}</span>
            </div>
            <div className="text-right min-w-0">
              <div className="font-mono text-lg font-bold text-ink-strong tabular-nums">
                {booking.arriveTime}
              </div>
              <div className="text-xs font-medium text-ink truncate">
                {booking.to || booking.endDate || booking.destination}
              </div>
            </div>
          </div>

          {/* Meta Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
            <div>
              <div className="text-[11px] text-ink-muted">Fare / Class</div>
              <div className="font-semibold text-ink-strong truncate">{booking.fareLabel}</div>
            </div>
            <div>
              <div className="text-[11px] text-ink-muted">
                {booking.tab === "hotels" ? "Guests / Rooms" : "Seats / Preference"}
              </div>
              <div className="font-semibold text-ink-strong truncate">
                {booking.tab === "hotels"
                  ? `${booking.guestsCount} Guest(s) · ${booking.roomsCount || 1} Room(s)`
                  : booking.selectedSeats.length > 0
                    ? booking.selectedSeats.join(", ")
                    : "Auto-assigned"}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-ink-muted">Est. Total</div>
              <div className="font-semibold text-accent-text tabular-nums">
                {formatINR(booking.grandTotal)}
              </div>
            </div>
          </div>

          {(booking.boardingPoint || booking.droppingPoint) && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
              {booking.boardingPoint && (
                <div className="rounded-lg border border-line bg-surface-raised/40 px-3 py-1.5 truncate">
                  <span className="text-ink-muted">Boarding: </span>
                  <span className="font-medium text-ink-strong">{booking.boardingPoint}</span>
                </div>
              )}
              {booking.droppingPoint && (
                <div className="rounded-lg border border-line bg-surface-raised/40 px-3 py-1.5 truncate">
                  <span className="text-ink-muted">Dropping: </span>
                  <span className="font-medium text-ink-strong">{booking.droppingPoint}</span>
                </div>
              )}
            </div>
          )}

          {/* Travelers */}
          <div className="space-y-1">
            <div className="text-[11px] font-medium text-ink-muted">
              {booking.tab === "hotels" ? "Primary Guest" : "Passengers"}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {booking.travelers.map((tr, i) => (
                <span
                  key={`${tr.fullName}-${i}`}
                  className="inline-flex items-center gap-1 rounded-lg border border-line bg-surface-raised px-2.5 py-1 text-xs text-ink-strong"
                >
                  <span className="font-semibold">{tr.fullName || `Guest ${i + 1}`}</span>
                  {tr.age && (
                    <span className="text-ink-muted">
                      ({tr.age}y · {tr.gender[0]})
                    </span>
                  )}
                </span>
              ))}
            </div>
          </div>
        </div>

        {/* Visual Pass QR Code */}
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-line bg-white p-3 mx-auto shrink-0">
          <svg
            width="86"
            height="86"
            viewBox="0 0 9 9"
            shapeRendering="crispEdges"
            aria-label={`Pass code for ${booking.pnr}`}
          >
            <rect width="9" height="9" fill="#ffffff" />
            {qrCells.map((on, idx) =>
              on ? (
                <rect
                  key={idx}
                  x={idx % 9}
                  y={Math.floor(idx / 9)}
                  width="1"
                  height="1"
                  fill="#0f172a"
                />
              ) : null
            )}
          </svg>
          <span className="mt-1.5 font-mono text-[10px] font-bold text-slate-800 tracking-wider">
            {booking.pnr}
          </span>
        </div>
      </div>

      {/* Actions */}
      <div className="px-5 py-3.5 border-t border-line bg-surface-raised flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => exportBookingTicketPDF(booking)}
          className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-accent px-3.5 text-xs font-semibold text-white hover:bg-accent-hover transition cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Download PDF Ticket</span>
        </button>

        {onSetAlarm && !isCancelled && (
          <button
            type="button"
            onClick={onSetAlarm}
            className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3 text-xs font-medium text-ink-strong hover:bg-surface-hover transition cursor-pointer"
          >
            <AlarmClock className="w-3.5 h-3.5 text-accent-text" />
            <span>{alarmSaved ? "Alarm Set!" : "Set Reminder Alarm"}</span>
          </button>
        )}

        {onOpenOfficialSite && !isCancelled && (
          <button
            type="button"
            onClick={onOpenOfficialSite}
            className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border border-accent-line bg-accent-soft px-3 text-xs font-semibold text-accent-text hover:bg-accent-soft/80 transition cursor-pointer"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>Pay on Official Site</span>
          </button>
        )}

        {onCancel && !isCancelled && (
          <button
            type="button"
            onClick={onCancel}
            className="min-h-[38px] ml-auto inline-flex items-center gap-1 rounded-xl border border-rose-500/25 bg-rose-500/10 px-3 text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-500/15 transition cursor-pointer"
          >
            Cancel
          </button>
        )}
      </div>
    </div>
  );
};

// Jadwal kirim (BR-01..BR-04): murni berbasis waktu, wajib bertes.
// Zona Asia/Jakarta adalah UTC+7 tetap tanpa DST, jadi cukup digeser 7 jam
// lalu memakai pembaca UTC (determinis untuk pengujian).

const WEEKDAYS_ID = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"] as const;
export type WeekdayId = (typeof WEEKDAYS_ID)[number];

export const DEFAULT_WEEKEND_WEEKS = 4;
export const DEFAULT_COD_DAYS = 28;

export interface DeliveryOption {
  date: string;
  weekdayName: WeekdayId;
  isFull: boolean;
}

export interface ScheduleSettings {
  cutoffWeekday: number;
  cutoffTime: string;
  dailyCapacity: number;
  booked: Record<string, number>;
}

const MS_PER_DAY = 86_400_000;
const MS_PER_HOUR = 3_600_000;
const JAKARTA_OFFSET_MS = 7 * MS_PER_HOUR;

function jakartaShifted(now: Date): Date {
  return new Date(now.getTime() + JAKARTA_OFFSET_MS);
}

function isoDate(d: Date): string {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function toOption(
  d: Date,
  settings: Pick<ScheduleSettings, "dailyCapacity" | "booked">,
): DeliveryOption {
  const date = isoDate(d);
  return {
    date,
    weekdayName: WEEKDAYS_ID[d.getUTCDay()],
    isFull: (settings.booked[date] ?? 0) >= settings.dailyCapacity,
  };
}

// BR-02: pesanan Grab/Gojek sebelum batas (Kamis 23.59 usulan) dimulai akhir pekan ini,
// setelahnya dimulai akhir pekan berikutnya. BR-03: 4 akhir pekan ke depan (8 tanggal).
export function upcomingDeliveryDates(
  now: Date,
  settings: ScheduleSettings,
  weeks = DEFAULT_WEEKEND_WEEKS,
): DeliveryOption[] {
  const local = jakartaShifted(now);
  const daysSinceMonday = (local.getUTCDay() + 6) % 7;
  const [hourText, minuteText] = settings.cutoffTime.split(":");
  const hour = Number(hourText);
  const minute = Number(minuteText);
  if (!Number.isInteger(hour) || !Number.isInteger(minute)) {
    throw new Error("cutoffTime harus berformat HH:MM");
  }
  const cutoffIndex = settings.cutoffWeekday - 1;
  const cutoffMoment = Date.UTC(
    local.getUTCFullYear(),
    local.getUTCMonth(),
    local.getUTCDate() - daysSinceMonday + cutoffIndex,
    hour,
    minute,
  );
  const cutoffPassed = local.getTime() > cutoffMoment;
  const shiftDays = cutoffPassed ? 7 : 0;
  const mondayDate = local.getUTCDate() - daysSinceMonday;

  const options: DeliveryOption[] = [];
  for (let week = 0; week < weeks; week++) {
    const weekOffset = week * 7 + shiftDays;
    const saturday = new Date(
      Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), mondayDate + 5 + weekOffset),
    );
    const sunday = new Date(
      Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), mondayDate + 6 + weekOffset),
    );
    options.push(toOption(saturday, settings), toOption(sunday, settings));
  }
  return options;
}

// BR-01 & BR-03: pengiriman COD bebas pilih tanggal mulai H+1 (besok) s.d. 4 minggu ke depan,
// tetap mengikuti batas kapasitas harian.
export function codDeliveryDates(
  now: Date,
  settings: Pick<ScheduleSettings, "dailyCapacity" | "booked">,
  days = DEFAULT_COD_DAYS,
): DeliveryOption[] {
  const local = jakartaShifted(now);
  const options: DeliveryOption[] = [];
  for (let offset = 1; offset <= days; offset++) {
    const day = new Date(
      Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() + offset),
    );
    options.push(toOption(day, settings));
  }
  return options;
}

// Memilih daftar tanggal kirim sesuai kurir dan menyaring tanggal libur (BA-10).
export function deliveryDatesForCourier(
  now: Date,
  courier: string,
  settings: ScheduleSettings,
  closedDates: readonly string[] = [],
): DeliveryOption[] {
  const raw =
    courier === "COD" ? codDeliveryDates(now, settings) : upcomingDeliveryDates(now, settings);
  return closedDates.length === 0
    ? raw
    : raw.filter((option) => !closedDates.includes(option.date));
}

// BR-03: hanya tanggal yang ditawarkan sistem untuk kurir tersebut yang sah.
export function isDeliverableDate(date: string, options: DeliveryOption[]): boolean {
  return options.some((option) => option.date === date && !option.isFull);
}

// BR-12: batas waktu bayar dalam menit sejak pesanan dibuat.
export function expiresAt(now: Date, paymentTimeoutMinutes: number): Date {
  if (!Number.isInteger(paymentTimeoutMinutes) || paymentTimeoutMinutes < 1) {
    throw new Error("Batas waktu bayar minimal 1 menit");
  }
  return new Date(now.getTime() + paymentTimeoutMinutes * 60_000);
}

export function msUntil(target: Date, now: Date): number {
  return target.getTime() - now.getTime();
}

export { MS_PER_DAY, MS_PER_HOUR };

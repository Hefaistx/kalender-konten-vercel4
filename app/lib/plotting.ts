import { query } from '@/lib/db';
import { computePlan, Durasi, PlanTahap, toWib } from '@/lib/sla';
import { KontenSla, buildDurasi, findPlottingConflicts, getPicOptions, getWaktuTahapan } from '@/lib/sla-db';

export type BobotRow = { id: number; bobot: 'major' | 'minor'; jenis_konten_id: number; durasi_menit: number };

export type PlottingInput = {
  konten: KontenSla;
  picIds: number[];
  bobotId: number;
  tanggalProduksi: string;
  jamManager: string;
  now: Date;
};

export type PlottingResult = {
  plan: PlanTahap[];
  errors: string[];
  warnings: string[];
  durasi: Durasi | null;
  bobot: BobotRow | null;
  jamManager: Date | null;
};

/** Validasi input plotting, hitung rencana mundur dari jam Manager, dan kumpulkan peringatan bentrok. */
export async function buildPlotting(i: PlottingInput): Promise<PlottingResult> {
  const errors: string[] = [];
  const { konten } = i;

  if (!konten.jam_tayang) {
    return { plan: [], errors: ['Jam tayang belum diset oleh Head Digital Marketing.'], warnings: [], durasi: null, bobot: null, jamManager: null };
  }
  if (!i.picIds.length) errors.push('Pilih minimal satu PIC.');
  else {
    const valid = new Set((await getPicOptions(konten.jenis_konten_id)).map(p => p.id));
    if (i.picIds.some(p => !valid.has(p))) errors.push('PIC harus staff multimedia yang terdaftar untuk jenis konten ini (Master Jenis Konten).');
  }

  const bobotRows = await query<BobotRow>(
    `SELECT id, bobot, jenis_konten_id, durasi_menit FROM master_bobot_task WHERE id = $1`,
    [i.bobotId]
  );
  const bobot = bobotRows[0] ?? null;
  if (!bobot) errors.push('Pilih bobot task.');
  else if (bobot.jenis_konten_id !== konten.jenis_konten_id) errors.push('Bobot task tidak sesuai dengan jenis konten ini.');

  if (errors.length || !bobot) {
    return { plan: [], errors, warnings: [], durasi: null, bobot, jamManager: null };
  }

  const durasi = buildDurasi(bobot.durasi_menit, await getWaktuTahapan());
  const result = computePlan({
    tanggalProduksi: i.tanggalProduksi,
    jamManager: i.jamManager,
    jamTayang: konten.jam_tayang,
    durasi,
    now: i.now,
  });
  const warnings = [...result.warnings];
  const planErrors = [...result.errors];
  if (result.tahap.length) {
    const c = await findPlottingConflicts(konten.id, i.picIds, result.tahap);
    planErrors.push(...c.errors);
    warnings.push(...c.warnings);
  }
  const jamManager = result.tahap.length ? toWib(i.tanggalProduksi, i.jamManager) : null;
  return { plan: result.tahap, errors: planErrors, warnings, durasi, bobot, jamManager };
}

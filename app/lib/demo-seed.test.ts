import { readFileSync } from 'fs';
import { join } from 'path';
import { describe, expect, it } from 'vitest';
import {
  BOBOT_MENIT, REVISI_MENIT, WAKTU_TAHAPAN, buildDemoSeed, buildDemoSeedSql, demoSimNow, DemoKonten,
} from './demo-seed';
import {
  JendelaLain, WORK_START, cekJamTayangBesok, cekJarakJamTayang, cekTanggalNonSosmed, computePlan,
  picBentrokErrors, toWib, wibDateStr,
} from './sla';
import { kontenBolehReschedule, validasiTukarJamTayang } from './reschedule';

// Beberapa waktu reset: tengah hari, tengah malam WIB, akhir bulan, pergantian tahun.
const RESETS = [
  new Date('2026-11-23T05:00:00Z'),
  new Date('2026-11-23T17:30:00Z'), // 00:30 WIB 24 Nov
  new Date('2026-12-31T16:59:00Z'), // 23:59 WIB 31 Des
  new Date('2027-02-28T01:00:00Z'),
];

const sosmed = (ks: DemoKonten[]) => ks.filter(k => k.kategori === 'sosmed');

describe.each(RESETS.map(r => [r.toISOString(), r] as const))('seed demo, reset %s', (_n, realNow) => {
  const seed = buildDemoSeed(realNow);
  const S = seed.simNow;
  const ks = seed.kontens;
  const by = (key: string) => ks.find(k => k.key === key)!;
  const openTahap = (k: DemoKonten) => k.tahap.filter(t => t.tersediaAt && !t.selesaiAt && t.attempt === k.currentAttempt).map(t => t.tahap);

  it('jam simulasi 12:00 WIB pada tanggal reset', () => {
    expect(S).toEqual(demoSimNow(realNow));
    expect(S.toISOString().slice(11, 16)).toBe('05:00');
    expect(wibDateStr(S)).toBe(wibDateStr(realNow));
    expect(S.getTime() - realNow.getTime()).toBe(seed.offsetSeconds * 1000);
  });

  it('semua situasi ada', () => {
    const statuses = ks.map(k => k.workflowStatus);
    expect(statuses).toContain('belum_ada_jam_tayang');
    expect(by('menunggu-plotting').workflowStatus).toBe('menunggu_plotting');
    expect(by('diplot-belum-mulai').workflowStatus).toBe('to_do');
    expect(by('diplot-belum-mulai').mulaiAt).toBeNull();
    // produksi berjalan dengan hitung mundur
    const prod = by('produksi-pause-pending');
    expect(prod.workflowStatus).toBe('on_progress');
    const pt = prod.tahap.find(t => t.tahap === 'produksi')!;
    expect(pt.batasAt!.getTime()).toBeGreaterThan(S.getTime());
    expect(pt.mulaiAt!.getTime()).toBeLessThanOrEqual(S.getTime());
    // tiga tahap approval
    expect(by('approval-hm').workflowStatus).toBe('pending_head_multimedia');
    expect(by('approval-dm').workflowStatus).toBe('pending_head_dm');
    expect(by('approval-manager').workflowStatus).toBe('pending_manager_smbd');
    expect(by('menunggu-unggah').workflowStatus).toBe('waiting_publish');
    // selesai On-time dan Over
    const ontime = by('done-ontime');
    const over = by('done-over');
    expect(ontime.workflowStatus).toBe('done');
    expect(ontime.kelebihanTayangMenit).toBe(0);
    expect(ontime.tahap.find(t => t.tahap === 'unggah')!.hasil).toBe('on_time');
    expect(over.workflowStatus).toBe('done');
    expect(over.kelebihanTayangMenit).toBe(20);
    expect(over.tahap.find(t => t.tahap === 'unggah')!.hasil).toBe('over');
    expect(over.tahap.find(t => t.tahap === 'unggah')!.overMenit).toBe(20);
    // Revisi: yang berjalan dan yang sudah selesai
    const rev = by('revisi');
    expect(rev.workflowStatus).toBe('rejected_head_dm');
    expect(rev.tahap.filter(t => t.tahap === 'revisi' && !t.selesaiAt)).toHaveLength(1);
    expect(rev.tahap.find(t => t.tahap === 'revisi')!.batasAt!.getTime()).toBeGreaterThan(S.getTime());
    const dr = by('done-revisi');
    expect(dr.currentAttempt).toBe(2);
    expect(dr.tahap.filter(t => t.tahap === 'revisi')).toHaveLength(1);
    expect(dr.workflowStatus).toBe('done');
    // Pause: pending, disetujui (sedang dijeda), dilanjutkan
    expect(by('produksi-pause-pending').pause!.status).toBe('pending_head_multimedia');
    const paused = by('produksi-pause-aktif');
    expect(paused.pause!.status).toBe('disetujui');
    expect(paused.sedangPause).toBe(true);
    expect(paused.pause!.segmen[0].selesaiAt).toBeNull();
    const resumed = by('produksi-pause-resume');
    expect(resumed.pause!.status).toBe('dilanjutkan');
    expect(resumed.sedangPause).toBe(false);
    expect(resumed.pause!.segmen[0].selesaiAt).not.toBeNull();
    expect(resumed.tahap.find(t => t.tahap === 'produksi')!.batasAt!.getTime()).toBeGreaterThan(S.getTime());
    // Reschedule pending
    expect(seed.reschedules).toHaveLength(1);
    // Non-Sosmed berjalan dan selesai
    expect(by('nonsosmed-progress').workflowStatus).toBe('on_progress');
    expect(by('nonsosmed-done').workflowStatus).toBe('done');
    // kepadatan kalender
    expect(ks.length).toBeGreaterThanOrEqual(18);
  });

  it('status sesuai tahap yang terbuka', () => {
    expect(openTahap(by('approval-hm'))).toEqual(['head_multimedia']);
    expect(openTahap(by('approval-dm'))).toEqual(['head_dm']);
    expect(openTahap(by('approval-manager'))).toEqual(['manager_smbd']);
    expect(openTahap(by('menunggu-unggah'))).toEqual(['unggah']);
    expect(openTahap(by('revisi'))).toEqual(['revisi']);
    expect(openTahap(by('produksi-pause-pending'))).toEqual(['produksi']);
    expect(openTahap(by('done-over'))).toEqual([]);
  });

  it('Jam Tayang: besok atau lebih untuk konten yang belum tayang, dan terpisah minimal satu Waktu Unggah', () => {
    for (const k of sosmed(ks)) {
      if (k.workflowStatus === 'done') {
        expect(k.jamTayang!.getTime()).toBeLessThan(S.getTime());
        continue;
      }
      if (k.jamTayang) expect(cekJamTayangBesok(k.jamTayang, S)).toBeNull();
      else expect(k.tanggalTayang! >= wibDateStr(new Date(S.getTime() + 24 * 3600_000))).toBe(true);
    }
    const withJam = sosmed(ks).filter(k => k.jamTayang);
    for (const k of withJam) {
      const lainnya = withJam.filter(o => o.id !== k.id).map(o => ({ id: o.id, label: o.judul, jamTayang: o.jamTayang, status: o.workflowStatus, kategori: o.kategori }));
      expect(cekJarakJamTayang({ jamTayang: k.jamTayang!, waktuUnggah: WAKTU_TAHAPAN.unggah, lainnya })).toBeNull();
    }
  });

  it('Plotting: Tanggal Produksi sebelum tanggal tayang, produksi tidak sebelum 08:00, rencana tanpa galat', () => {
    for (const k of sosmed(ks).filter(x => x.plottedAt)) {
      expect(k.tanggalProduksi! < wibDateStr(k.jamTayang!)).toBe(true);
      const r = computePlan({
        tanggalProduksi: k.tanggalProduksi!, jamManager: k.jamManager!.toISOString() && hhmm(k.jamManager!), jamTayang: k.jamTayang!,
        durasi: { produksi: BOBOT_MENIT[k.jenis][k.bobot!], ...WAKTU_TAHAPAN }, now: k.plottedAt!,
      });
      expect(r.errors, k.key).toEqual([]);
      const prod = k.plan.find(t => t.tahap === 'produksi')!;
      expect(prod.mulai.getTime()).toBeGreaterThanOrEqual(toWib(k.tanggalProduksi!, WORK_START).getTime());
      expect(k.plottedAt!.getTime()).toBeLessThanOrEqual(S.getTime());
      expect(wibDateStr(k.plottedAt!) <= k.tanggalProduksi!).toBe(true);
      // PIC harus sesuai Master Jenis Konten
      const picJenis: Record<string, string> = { 'Anggri Nugroho': 'Video Reel', 'Galih Rian': 'Video Reel', 'Arif Hendrawan': 'Desain Grafis', 'Ikhlash Agus Saputro': 'Desain Grafis' };
      expect(picJenis[k.pic!]).toBe(k.jenis);
    }
    // konten yang belum tayang: Tanggal Produksi tidak sebelum hari ini
    for (const k of sosmed(ks).filter(x => x.plottedAt && x.workflowStatus !== 'done')) {
      expect(k.tanggalProduksi! >= wibDateStr(S)).toBe(true);
    }
  });

  it('tidak ada produksi PIC yang beririsan', () => {
    const perPic = new Map<string, DemoKonten[]>();
    for (const k of sosmed(ks).filter(x => x.plottedAt)) perPic.set(k.pic!, [...(perPic.get(k.pic!) ?? []), k]);
    for (const [pic, list] of perPic) {
      for (const k of list) {
        const prod = k.plan.find(t => t.tahap === 'produksi')!;
        const lain: JendelaLain[] = list.filter(o => o.id !== k.id).map(o => {
          const p = o.plan.find(t => t.tahap === 'produksi')!;
          return { judul: o.judul, picNama: pic, mulai: p.mulai, selesai: p.selesai };
        });
        expect(picBentrokErrors(prod, lain), `${pic} ${k.key}`).toEqual([]);
      }
    }
  });

  it('Non-Sosmed tanpa Jam Tayang, plotting, tahap SLA, dan platform', () => {
    const ns = ks.filter(k => k.kategori === 'non_sosmed');
    expect(ns).toHaveLength(2);
    for (const k of ns) {
      expect(k.jamTayang).toBeNull();
      expect(k.jamManager).toBeNull();
      expect(k.plottedAt).toBeNull();
      expect(k.bobot).toBeNull();
      expect(k.tahap).toEqual([]);
      expect(k.plan).toEqual([]);
      expect(k.platforms).toEqual([]);
      expect(k.pause).toBeNull();
      expect(k.pic).not.toBeNull();
      expect(cekTanggalNonSosmed({ tanggalProduksi: k.tanggalProduksi, tanggalTarget: k.tanggalTayang, now: k.workflowStatus === 'done' ? new Date(0) : S })).toBeNull();
    }
  });

  it('Reschedule pending: kedua konten boleh dan hasil tukar valid', () => {
    const r = seed.reschedules[0];
    const a = ks.find(k => k.id === r.kontenAId)!;
    const b = ks.find(k => k.id === r.kontenBId)!;
    const toR = (k: DemoKonten) => ({ id: k.id, judul: k.judul, kategori: k.kategori, status: k.workflowStatus, jamTayang: k.jamTayang, mulaiAt: k.mulaiAt });
    expect(kontenBolehReschedule(toR(a))).toBeNull();
    expect(kontenBolehReschedule(toR(b))).toBeNull();
    expect(r.jamALama).toEqual(a.jamTayang);
    expect(r.jamBLama).toEqual(b.jamTayang);
    const lainnya = sosmed(ks).filter(k => k.jamTayang).map(k => ({ id: k.id, label: k.judul, jamTayang: k.jamTayang, status: k.workflowStatus, kategori: k.kategori }));
    expect(validasiTukarJamTayang({ a: toR(a), b: toR(b), now: S, waktuUnggah: WAKTU_TAHAPAN.unggah, lainnya })).toBeNull();
    // tidak ada konten lain yang ikut permintaan pending
    expect(a.workflowStatus === 'menunggu_plotting' || a.workflowStatus === 'to_do').toBe(true);
  });

  it('urutan waktu konsisten dan tidak melewati jam simulasi', () => {
    for (const k of ks) {
      for (const t of k.tahap) {
        if (t.tersediaAt && t.selesaiAt) expect(t.selesaiAt.getTime(), `${k.key} ${t.tahap}`).toBeGreaterThanOrEqual(t.tersediaAt.getTime());
        for (const d of [t.tersediaAt, t.mulaiAt, t.selesaiAt]) if (d) expect(d.getTime()).toBeLessThanOrEqual(S.getTime());
      }
      for (const s of k.submissions) expect(s.at.getTime()).toBeLessThanOrEqual(S.getTime());
      for (const a of k.approvals) expect(a.at.getTime()).toBeLessThanOrEqual(S.getTime());
      if (k.mulaiAt) expect(k.mulaiAt.getTime()).toBeLessThanOrEqual(S.getTime());
      if (k.plottedAt && k.mulaiAt) expect(k.plottedAt.getTime()).toBeLessThanOrEqual(k.mulaiAt.getTime());
    }
    expect(new Set(ks.map(k => k.id)).size).toBe(ks.length);
    expect(new Set(ks.map(k => k.key)).size).toBe(ks.length);
  });

  it('konten yang masih berjalan tidak Over saat reset (kecuali yang memang dirancang)', () => {
    for (const k of ks.filter(x => x.workflowStatus !== 'done')) {
      for (const t of k.tahap.filter(x => x.tersediaAt && !x.selesaiAt && x.batasAt)) {
        expect(t.batasAt!.getTime(), `${k.key} ${t.tahap}`).toBeGreaterThan(S.getTime());
      }
    }
  });

  it('SQL: deterministik dan lengkap', () => {
    const a = buildDemoSeedSql(realNow);
    expect(buildDemoSeedSql(realNow)).toBe(a);
    expect((a.match(/^INSERT INTO konten \(/gm) ?? []).length).toBe(ks.length);
    expect((a.match(/^INSERT INTO konten_reschedule/gm) ?? []).length).toBe(1);
    expect((a.match(/^INSERT INTO konten_pause \(/gm) ?? []).length).toBe(3);
    expect(a).toContain('UPDATE sim_clock');
    expect(a).not.toMatch(/undefined|NaN|Invalid/);
  });
});

function hhmm(d: Date): string {
  const w = new Date(d.getTime() + 7 * 3600_000);
  return `${String(w.getUTCHours()).padStart(2, '0')}:${String(w.getUTCMinutes()).padStart(2, '0')}`;
}

describe('seed demo, reset berulang', () => {
  it('bentuk data sama pada tanggal reset berbeda', () => {
    const shape = (d: Date) => buildDemoSeed(d).kontens.map(k => [k.key, k.workflowStatus, k.tahap.length, k.approvals.length, k.pause?.status ?? null]);
    expect(shape(RESETS[0])).toEqual(shape(RESETS[2]));
    expect(shape(RESETS[0])).toEqual(shape(RESETS[0]));
  });

  it('konstanta master sama dengan seed.sql', () => {
    const sql = readFileSync(join(__dirname, 'seed.sql'), 'utf-8');
    const bobot = [...sql.matchAll(/\('(Video Reel|Desain Grafis)',\s*'(major|minor)',\s*(\d+)\)/g)];
    expect(bobot).toHaveLength(4);
    for (const m of bobot) expect(BOBOT_MENIT[m[1] as 'Video Reel'][m[2] as 'major']).toBe(Number(m[3]));
    const rev = [...sql.matchAll(/\('(Video Reel|Desain Grafis)',\s*'(Minor|Major)',\s*(\d+)\)/g)];
    expect(rev).toHaveLength(4);
    for (const m of rev) expect(REVISI_MENIT[m[1] as 'Video Reel'][m[2] as 'Minor']).toBe(Number(m[3]));
    for (const t of ['head_multimedia', 'head_dm', 'manager_smbd', 'unggah']) {
      expect(sql).toMatch(new RegExp(`\\('${t}',\\s*15,`));
    }
  });
});

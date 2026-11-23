'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import StatusBadge from '../../../components/StatusBadge';
import MultiSelect from '../../../components/MultiSelect';
import { Detail, Section, TextBox } from '../../../components/Section';
import { USER_ROLES, formatKontenKode, formatPicLabel } from '@/lib/pic-utils';
import { TAHAP_LABEL, TahapKode, WORK_END, WORK_START, fmtDurasi, fmtWib, toWib, wibDateStr, wibHHmm } from '@/lib/sla';
import { useClockRefresh } from '@/lib/use-clock-refresh';

const inputCls = 'w-full border border-slate-300 rounded-lg px-3 py-2.5 text-sm bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-shadow';

type PlotData = {
  konten: { id: number; judul: string; workflow_status: string; jenis_konten_id: number | null; jenis_konten_nama: string | null; jam_tayang: string | null; materi: string | null; referensi_konten: string | null; perlu_plot_ulang: boolean };
  now: string;
  pic_options: { id: number; nama: string }[];
  bobot_options: { id: number; bobot: 'major' | 'minor'; durasi_menit: number }[];
  waktu_tahapan: { head_multimedia: number; head_dm: number; manager_smbd: number; unggah: number };
  usulan: { pic_ids: number[]; bobot_id: number | null; tanggal_produksi: string | null; jam_manager: string | null; tanggal_default: string | null };
};

type PlanRow = { tahap: TahapKode; durasi: number; mulai: string; selesai: string };
type Preview = { plan: PlanRow[]; errors: string[]; warnings: string[] };

const BAR_COLOR: Record<string, string> = {
  produksi: 'bg-blue-500',
  head_multimedia: 'bg-amber-500',
  head_dm: 'bg-orange-500',
  manager_smbd: 'bg-rose-500',
  unggah: 'bg-violet-500',
};

const fmtTgl = (iso: string) => wibDateStr(new Date(iso)).split('-').reverse().join('-');

function Bar({ plan }: { plan: PlanRow[] }) {
  const items = plan.filter(p => p.tahap !== 'unggah');
  if (!items.length) return null;
  const day = wibDateStr(new Date(items[0].mulai));
  const t0 = Math.min(toWib(day, WORK_START).getTime(), ...items.map(p => new Date(p.mulai).getTime()));
  const t1 = Math.max(toWib(day, WORK_END).getTime(), ...items.map(p => new Date(p.selesai).getTime()));
  const pct = (t: number) => ((t - t0) / (t1 - t0)) * 100;
  const kerjaMulai = pct(toWib(day, WORK_START).getTime());
  const kerjaSelesai = pct(toWib(day, WORK_END).getTime());
  return (
    <div className="mt-4">
      <div className="relative h-8 rounded-md bg-slate-100 overflow-hidden">
        <div className="absolute top-0 bottom-0 bg-emerald-50 border-x border-emerald-200" style={{ left: `${kerjaMulai}%`, width: `${kerjaSelesai - kerjaMulai}%` }} title={`Jam kerja ${WORK_START}-${WORK_END}`} />
        {items.map(p => (
          <div
            key={p.tahap}
            className={`absolute top-1 bottom-1 rounded ${BAR_COLOR[p.tahap]} opacity-90`}
            style={{ left: `${pct(new Date(p.mulai).getTime())}%`, width: `${Math.max(pct(new Date(p.selesai).getTime()) - pct(new Date(p.mulai).getTime()), 0.8)}%` }}
            title={`${TAHAP_LABEL[p.tahap]} ${wibHHmm(new Date(p.mulai))}-${wibHHmm(new Date(p.selesai))}`}
          />
        ))}
      </div>
      <div className="flex justify-between text-[11px] text-slate-400 mt-1">
        <span>{wibHHmm(new Date(t0))}</span>
        <span>{fmtTgl(items[0].mulai)} · area hijau = jam kerja {WORK_START}-{WORK_END}</span>
        <span>{wibHHmm(new Date(t1))}</span>
      </div>
    </div>
  );
}

export default function PlottingPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [data, setData] = useState<PlotData | null>(null);
  const [userId, setUserId] = useState('');
  const [picIds, setPicIds] = useState<number[]>([]);
  const [bobotId, setBobotId] = useState('');
  const [tanggal, setTanggal] = useState('');
  const [jamManager, setJamManager] = useState('');
  const [preview, setPreview] = useState<Preview | null>(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [inited, setInited] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch(`/api/konten/${id}/plotting`, { cache: 'no-store' });
    if (!res.ok) return;
    const d: PlotData = await res.json();
    setData(d);
    setInited(prev => {
      if (!prev) {
        setPicIds(d.usulan.pic_ids);
        setBobotId(d.usulan.bobot_id ? String(d.usulan.bobot_id) : '');
        setTanggal(d.usulan.tanggal_produksi ?? '');
        setJamManager(d.usulan.jam_manager ?? '');
      }
      return true;
    });
  }, [id]);

  useEffect(() => { load(); setUserId(localStorage.getItem('active_user_id') ?? ''); }, [load]);
  useEffect(() => {
    const h = () => setUserId(localStorage.getItem('active_user_id') ?? '');
    window.addEventListener('user-changed', h);
    return () => window.removeEventListener('user-changed', h);
  }, []);
  useClockRefresh(load);

  const body = useMemo(
    () => ({ user_id: userId, pic_ids: picIds, bobot_id: Number(bobotId), tanggal_produksi: tanggal, jam_manager: jamManager }),
    [userId, picIds, bobotId, tanggal, jamManager]
  );

  // pratinjau jadwal (hitung mundur dari jam Manager) setiap input berubah
  useEffect(() => {
    if (!inited || !userId) return;
    const t = setTimeout(async () => {
      if (!tanggal || !jamManager || !bobotId) { setPreview(null); return; }
      const res = await fetch(`/api/konten/${id}/plotting`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...body, preview: true }),
      });
      if (res.ok) setPreview(await res.json());
      else {
        const j = await res.json().catch(() => ({}));
        setPreview(j.errors ? { plan: j.plan ?? [], errors: j.errors, warnings: j.warnings ?? [] } : null);
      }
    }, 300);
    return () => clearTimeout(t);
  }, [inited, id, body, tanggal, jamManager, bobotId, userId, data?.now]);

  async function save() {
    setError('');
    setSaving(true);
    const res = await fetch(`/api/konten/${id}/plotting`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const j = await res.json();
    setSaving(false);
    if (!res.ok) {
      setError(j.error ?? 'Gagal menyimpan plotting');
      if (j.errors) setPreview({ plan: j.plan ?? [], errors: j.errors, warnings: j.warnings ?? [] });
      return;
    }
    window.dispatchEvent(new Event('konten-changed'));
    router.push('/konten');
  }

  if (!data) return <p className="text-sm text-slate-400 pt-10">Memuat...</p>;

  const role = USER_ROLES[userId] ?? '';
  const boleh = role === 'head_multimedia';
  const k = data.konten;
  const bisaDiplot = ['menunggu_plotting', 'to_do'].includes(k.workflow_status);
  const bobot = data.bobot_options.find(b => String(b.id) === bobotId);
  const paling = bobot
    ? (() => {
        const m = toWib('2000-01-01', WORK_START).getTime() + (bobot.durasi_menit + data.waktu_tahapan.head_multimedia + data.waktu_tahapan.head_dm) * 60_000;
        return wibHHmm(new Date(m));
      })()
    : null;

  return (
    <div className="max-w-3xl mx-auto space-y-5">
      <div>
        <button onClick={() => router.push('/konten')} className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-slate-600 mb-3 cursor-pointer">
          <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" /></svg>
          Kembali
        </button>
        <h1 className="text-2xl font-bold text-slate-900">Plotting Staff</h1>
        <p className="text-sm text-slate-400 mt-0.5">Pilih PIC, bobot task, tanggal produksi, dan jam approval Manager. Sistem menghitung jadwal mundur dari jam Manager.</p>
      </div>

      <Section
        title="Informasi Konten"
        icon={<svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>}
        right={<StatusBadge status={k.workflow_status} />}
      >
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-x-8 gap-y-4">
            <div className="col-span-2"><Detail label="Judul" value={k.judul} /></div>
            <Detail label="Kode" value={formatKontenKode({ id: k.id, jenis_konten_nama: k.jenis_konten_nama, tanggal_tayang: k.jam_tayang ? wibDateStr(new Date(k.jam_tayang)) : '' })} />
            <Detail label="Jenis Konten" value={k.jenis_konten_nama} />
            <Detail label="Tanggal Tayang" value={k.jam_tayang ? fmtTgl(k.jam_tayang) : null} />
            <Detail label="Jam Tayang (WIB)" value={k.jam_tayang ? wibHHmm(new Date(k.jam_tayang)) : 'Belum diset oleh Head Digital Marketing'} />
          </div>
          <TextBox label="Referensi Konten" value={k.referensi_konten} />
          <TextBox label="Materi" value={k.materi} />
          <p className="text-xs text-slate-500">Waktu simulasi: <strong>{fmtWib(data.now)}</strong></p>
          {k.perlu_plot_ulang && (
            <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
              Jam tayang berubah dan jadwal lama tidak valid lagi. PIC, bobot, dan jam Manager sebelumnya ditampilkan sebagai usulan; sesuaikan lalu simpan.
            </p>
          )}
        </div>
      </Section>

      {!boleh && (
        <p className="text-sm text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2.5">
          Plotting hanya bisa dilakukan Head Multimedia. Pilih user Ridlo S. Nugroho di sidebar.
        </p>
      )}
      {!bisaDiplot && (
        <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2.5">
          {k.workflow_status === 'belum_ada_jam_tayang' ? 'Jam tayang belum diset oleh Head Digital Marketing.' : 'Produksi sudah dimulai, plotting tidak bisa diubah.'}
        </p>
      )}

      {boleh && bisaDiplot && (
        <>
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 space-y-5">
            <div>
              <p className="block text-sm font-medium text-slate-700 mb-1.5">PIC (boleh lebih dari satu) <span className="text-red-500">*</span></p>
              <MultiSelect
                options={data.pic_options.map(p => ({ value: p.id, label: formatPicLabel(p.nama) }))}
                value={picIds}
                onChange={setPicIds}
                placeholder="-- Pilih PIC --"
              />
              <p className="text-xs text-slate-400 mt-1.5">
                {data.pic_options.length === 0
                  ? `Belum ada PIC untuk jenis konten ${data.konten.jenis_konten_nama ?? 'ini'}. Atur di Master Jenis Konten.`
                  : `Hanya PIC yang terdaftar untuk jenis konten ${data.konten.jenis_konten_nama ?? 'ini'} yang bisa dipilih.`}
              </p>
              {picIds.length > 1 && <p className="text-xs text-slate-400 mt-1.5">Semua PIC memakai satu blok waktu produksi yang sama; bentrok dicek per PIC.</p>}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">Bobot task <span className="text-red-500">*</span></label>
                <select className={inputCls} value={bobotId} onChange={e => setBobotId(e.target.value)}>
                  <option value="">-- Pilih --</option>
                  {data.bobot_options.map(b => (
                    <option key={b.id} value={b.id}>{b.bobot === 'major' ? 'Major' : 'Minor'} ({fmtDurasi(b.durasi_menit)})</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">Tanggal produksi <span className="text-red-500">*</span></label>
                <input
                  type="date"
                  className={inputCls}
                  value={tanggal}
                  min={data ? wibDateStr(new Date(data.now)) : undefined}
                  max={data?.usulan.tanggal_default ? wibDateStr(new Date(new Date(`${data.usulan.tanggal_default}T00:00:00+07:00`).getTime() - 86_400_000)) : undefined}
                  onChange={e => setTanggal(e.target.value)}
                />
                <p className="text-xs text-slate-400 mt-1">Harus lebih awal dari tanggal tayang dan tidak boleh sudah lewat.</p>
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">Jam approval Manager (WIB) <span className="text-red-500">*</span></label>
                <input type="time" className={inputCls} value={jamManager} onChange={e => setJamManager(e.target.value)} />
              </div>
            </div>
            {paling && (
              <p className="text-xs text-slate-500">
                Dengan bobot ini, jam Manager paling awal pada tanggal produksi adalah <strong>{paling}</strong> (produksi tidak boleh dimulai sebelum {WORK_START}).
              </p>
            )}
          </div>

          {preview && (
            <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5">
              <h2 className="text-sm font-semibold text-slate-800 mb-3">Simulasi jadwal (dihitung mundur dari jam Manager)</h2>
              {preview.errors.length > 0 && (
                <div className="mb-3 space-y-1.5">
                  {preview.errors.map(e => (
                    <p key={e} className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{e}</p>
                  ))}
                </div>
              )}
              {preview.plan.length > 0 && (
                <>
                  <div className="overflow-hidden rounded-lg border border-slate-200">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="bg-blue-900 text-white text-left">
                          <th className="px-3 py-2 text-xs uppercase tracking-wide font-semibold">Tahap</th>
                          <th className="px-3 py-2 text-xs uppercase tracking-wide font-semibold">Mulai</th>
                          <th className="px-3 py-2 text-xs uppercase tracking-wide font-semibold">Selesai</th>
                          <th className="px-3 py-2 text-xs uppercase tracking-wide font-semibold">Durasi</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {preview.plan.map(p => (
                          <tr key={p.tahap}>
                            <td className="px-3 py-2 font-medium text-slate-700">{TAHAP_LABEL[p.tahap]}</td>
                            <td className="px-3 py-2 text-slate-600 tabular-nums">
                              {wibHHmm(new Date(p.mulai))}
                              <span className="block text-[11px] text-slate-400">{fmtTgl(p.mulai)}</span>
                            </td>
                            <td className="px-3 py-2 text-slate-600 tabular-nums">
                              {wibHHmm(new Date(p.selesai))}{p.tahap === 'unggah' ? ' (jam tayang)' : ''}
                              <span className="block text-[11px] text-slate-400">{fmtTgl(p.selesai)}</span>
                            </td>
                            <td className="px-3 py-2 text-slate-500">{fmtDurasi(p.durasi)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {(() => {
                    const mgr = preview.plan.find(p => p.tahap === 'manager_smbd');
                    const up = preview.plan.find(p => p.tahap === 'unggah');
                    if (!mgr || !up) return null;
                    const jeda = (new Date(up.mulai).getTime() - new Date(mgr.selesai).getTime()) / 60_000;
                    if (jeda <= 0) return null;
                    return (
                      <p className="text-xs text-slate-500 mt-3">
                        Jeda antara selesai approval Manager ({wibHHmm(new Date(mgr.selesai))}, {fmtTgl(mgr.selesai)}) dan jadwal upload ({wibHHmm(new Date(up.mulai))}, {fmtTgl(up.mulai)}):{' '}
                        <strong>{fmtDurasi(jeda)}</strong>. Jeda ini bukan pekerjaan siapa pun dan tidak dihitung SLA.
                      </p>
                    );
                  })()}
                  <Bar plan={preview.plan} />
                </>
              )}
              {preview.warnings.length > 0 && (
                <div className="mt-3 space-y-1.5">
                  {preview.warnings.map(w => (
                    <p key={w} className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">Peringatan: {w}</p>
                  ))}
                  <p className="text-[11px] text-slate-400">Peringatan tidak menghalangi penyimpanan.</p>
                </div>
              )}
            </div>
          )}

          {error && <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{error}</p>}
          <div className="flex gap-2 justify-end">
            <button onClick={() => router.push('/konten')} className="px-4 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-600 hover:bg-slate-50 cursor-pointer transition-colors">Batal</button>
            <button
              onClick={save}
              disabled={saving || !preview || preview.errors.length > 0 || picIds.length === 0}
              className="px-4 py-2 text-sm font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-50 cursor-pointer transition-colors"
            >
              {saving ? 'Menyimpan...' : 'Simpan Plotting'}
            </button>
          </div>
        </>
      )}
    </div>
  );
}

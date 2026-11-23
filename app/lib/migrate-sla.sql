-- Migration: Service Level Waktu Approval Task Kalender Konten
-- Sifat: tambahan saja (CREATE ... IF NOT EXISTS, ADD COLUMN IF NOT EXISTS), aman dijalankan berulang.
-- Satu-satunya perubahan data lama: konten berstatus to_do yang belum diplot menjadi belum_ada_jam_tayang.
-- Jalankan lewat GET /api/migrate-sla

-- 1. Jam simulasi (satu baris)
CREATE TABLE IF NOT EXISTS sim_clock (
  id             INT PRIMARY KEY DEFAULT 1,
  offset_seconds BIGINT NOT NULL DEFAULT 0,
  frozen_at      TIMESTAMPTZ,
  CONSTRAINT sim_clock_single CHECK (id = 1)
);
ALTER TABLE sim_clock ADD COLUMN IF NOT EXISTS frozen_at TIMESTAMPTZ;
INSERT INTO sim_clock (id, offset_seconds) VALUES (1, 0) ON CONFLICT (id) DO NOTHING;

-- 2. Master durasi
CREATE TABLE IF NOT EXISTS master_waktu_tahapan (
  id           SERIAL PRIMARY KEY,
  tahapan      VARCHAR(30) NOT NULL UNIQUE,
  durasi_menit INT NOT NULL CHECK (durasi_menit > 0),
  updated_by   VARCHAR(100),
  updated_at   TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS master_bobot_task (
  id              SERIAL PRIMARY KEY,
  bobot           VARCHAR(10) NOT NULL CHECK (bobot IN ('major', 'minor')),
  jenis_konten_id INT NOT NULL REFERENCES master_jenis_konten(id) ON DELETE CASCADE,
  durasi_menit    INT NOT NULL CHECK (durasi_menit > 0),
  created_by      VARCHAR(100),
  created_at      TIMESTAMPTZ DEFAULT NOW(),
  updated_by      VARCHAR(100),
  updated_at      TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE (bobot, jenis_konten_id)
);

CREATE TABLE IF NOT EXISTS master_durasi_revisi (
  id              SERIAL PRIMARY KEY,
  tingkat         VARCHAR(50) NOT NULL,
  jenis_konten_id INT NOT NULL REFERENCES master_jenis_konten(id) ON DELETE CASCADE,
  durasi_menit    INT NOT NULL CHECK (durasi_menit > 0),
  created_by      VARCHAR(100),
  created_at      TIMESTAMPTZ DEFAULT NOW(),
  updated_by      VARCHAR(100),
  updated_at      TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE (tingkat, jenis_konten_id)
);

-- 3. Kolom baru pada konten
ALTER TABLE konten ADD COLUMN IF NOT EXISTS jam_tayang              TIMESTAMPTZ;
ALTER TABLE konten ADD COLUMN IF NOT EXISTS jam_manager             TIMESTAMPTZ;
ALTER TABLE konten ADD COLUMN IF NOT EXISTS bobot_id                INT REFERENCES master_bobot_task(id) ON DELETE SET NULL;
ALTER TABLE konten ADD COLUMN IF NOT EXISTS plotted_at              TIMESTAMPTZ;
ALTER TABLE konten ADD COLUMN IF NOT EXISTS plotted_by              INT REFERENCES users(id);
ALTER TABLE konten ADD COLUMN IF NOT EXISTS plotting_warnings       JSONB NOT NULL DEFAULT '[]';
ALTER TABLE konten ADD COLUMN IF NOT EXISTS perlu_plot_ulang        BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE konten ADD COLUMN IF NOT EXISTS mulai_at                TIMESTAMPTZ;
ALTER TABLE konten ADD COLUMN IF NOT EXISTS current_attempt         INT NOT NULL DEFAULT 1;
ALTER TABLE konten ADD COLUMN IF NOT EXISTS kelebihan_tayang_menit  INT;
ALTER TABLE konten ALTER COLUMN workflow_status SET DEFAULT 'belum_ada_jam_tayang';

-- Edit link saat menunggu review tidak lagi menimpa waktu submit asli
ALTER TABLE konten_link_submissions ADD COLUMN IF NOT EXISTS edited_at TIMESTAMPTZ;

-- 4. PIC jamak per konten dan rangkaian tahap SLA
CREATE TABLE IF NOT EXISTS konten_pic (
  konten_id INT REFERENCES konten(id) ON DELETE CASCADE,
  pic_id    INT REFERENCES master_pic(id),
  PRIMARY KEY (konten_id, pic_id)
);

CREATE TABLE IF NOT EXISTS konten_tahap (
  id              SERIAL PRIMARY KEY,
  konten_id       INT NOT NULL REFERENCES konten(id) ON DELETE CASCADE,
  attempt         INT NOT NULL DEFAULT 1,
  tahap           VARCHAR(30) NOT NULL,
  durasi_menit    INT NOT NULL,
  tingkat_revisi  VARCHAR(50),
  rencana_mulai   TIMESTAMPTZ,
  rencana_selesai TIMESTAMPTZ,
  tersedia_at     TIMESTAMPTZ,
  mulai_at        TIMESTAMPTZ,
  selesai_at      TIMESTAMPTZ,
  batas_at        TIMESTAMPTZ,
  hasil           VARCHAR(10),
  over_menit      INT,
  keputusan       VARCHAR(10),
  actor_user_id   INT REFERENCES users(id),
  created_at      TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS konten_tahap_konten_idx ON konten_tahap (konten_id, attempt);

-- 5. Data awal: master durasi (nilai awal dari dokumen konsep)
INSERT INTO master_waktu_tahapan (tahapan, durasi_menit, updated_by) VALUES
  ('head_multimedia', 15, 'Sistem'),
  ('head_dm',         15, 'Sistem'),
  ('manager_smbd',    15, 'Sistem'),
  ('unggah',          15, 'Sistem')
ON CONFLICT (tahapan) DO NOTHING;

INSERT INTO master_bobot_task (bobot, jenis_konten_id, durasi_menit, created_by, updated_by)
SELECT b.bobot, j.id, b.durasi, 'Sistem', 'Sistem'
FROM (VALUES
  ('Video Reel',    'major', 180),
  ('Video Reel',    'minor', 120),
  ('Desain Grafis', 'major', 120),
  ('Desain Grafis', 'minor',  60)
) AS b(jenis, bobot, durasi)
JOIN master_jenis_konten j ON j.nama = b.jenis
ON CONFLICT (bobot, jenis_konten_id) DO NOTHING;

INSERT INTO master_durasi_revisi (tingkat, jenis_konten_id, durasi_menit, created_by, updated_by)
SELECT r.tingkat, j.id, r.durasi, 'Sistem', 'Sistem'
FROM (VALUES
  ('Video Reel',    'Minor', 30),
  ('Video Reel',    'Major', 60),
  ('Desain Grafis', 'Minor', 30),
  ('Desain Grafis', 'Major', 60)
) AS r(jenis, tingkat, durasi)
JOIN master_jenis_konten j ON j.nama = r.jenis
ON CONFLICT (tingkat, jenis_konten_id) DO NOTHING;

-- 6. Staff multimedia tambahan (calon PIC jamak)
INSERT INTO users (id, name, role) VALUES (7, 'Ikhlash', 'tim_multimedia') ON CONFLICT (id) DO NOTHING;
INSERT INTO users (id, name, role) VALUES (8, 'Galih',   'tim_multimedia') ON CONFLICT (id) DO NOTHING;
SELECT setval(pg_get_serial_sequence('users', 'id'), (SELECT MAX(id) FROM users));
INSERT INTO master_pic (nama)
SELECT 'Ikhlash' WHERE NOT EXISTS (SELECT 1 FROM master_pic WHERE nama IN ('Ikhlash', 'Ikhlash Agus Saputro'));
INSERT INTO master_pic (nama)
SELECT 'Galih' WHERE NOT EXISTS (SELECT 1 FROM master_pic WHERE nama IN ('Galih', 'Galih Rian'));

-- 7. Data lama: PIC tunggal ke tabel PIC jamak; konten to_do yang belum diplot kembali ke awal alur
INSERT INTO konten_pic (konten_id, pic_id)
SELECT id, pic_id FROM konten WHERE pic_id IS NOT NULL
ON CONFLICT DO NOTHING;

UPDATE konten SET workflow_status = 'belum_ada_jam_tayang'
WHERE workflow_status = 'to_do' AND plotted_at IS NULL;

-- 8. Jendela upload Staff Sosmed = [jam tayang - durasi, jam tayang]. Rencana lama dihitung dari selesai Manager;
--    sesuaikan rencana_mulai tahap unggah agar sama dengan model baru (idempoten).
UPDATE konten_tahap
SET rencana_mulai = rencana_selesai - (durasi_menit * INTERVAL '1 minute')
WHERE tahap = 'unggah'
  AND rencana_selesai IS NOT NULL
  AND rencana_mulai IS DISTINCT FROM rencana_selesai - (durasi_menit * INTERVAL '1 minute');

-- 9. Nama staff sesuai data riil: Staff Sosmed jadi satu user (Rahmat); Video Reel = Anggri Nugroho, Galih Rian;
--    Desain Grafis = Arif Hendrawan, Ikhlash Agus Saputro. Ganti nama di tempat agar relasi konten lama tetap (idempoten).
UPDATE users SET name = 'Anggri Nugroho' WHERE id = 1 AND name = 'Anggri';
UPDATE users SET name = 'Rahmat' WHERE id = 2 AND name = 'Putri';
UPDATE users SET name = 'Arif Hendrawan', role = 'tim_multimedia' WHERE id = 3 AND name = 'Sikin';
UPDATE users SET name = 'Ikhlash Agus Saputro' WHERE id = 7 AND name = 'Ikhlash';
UPDATE users SET name = 'Galih Rian' WHERE id = 8 AND name = 'Galih';

UPDATE master_pic SET nama = 'Anggri Nugroho' WHERE nama = 'Anggri' AND NOT EXISTS (SELECT 1 FROM master_pic WHERE nama = 'Anggri Nugroho');
UPDATE master_pic SET nama = 'Arif Hendrawan' WHERE nama = 'Putri' AND NOT EXISTS (SELECT 1 FROM master_pic WHERE nama = 'Arif Hendrawan');
UPDATE master_pic SET nama = 'Ikhlash Agus Saputro' WHERE nama = 'Ikhlash' AND NOT EXISTS (SELECT 1 FROM master_pic WHERE nama = 'Ikhlash Agus Saputro');
UPDATE master_pic SET nama = 'Galih Rian' WHERE nama = 'Galih' AND NOT EXISTS (SELECT 1 FROM master_pic WHERE nama = 'Galih Rian');

DELETE FROM master_jenis_konten_pic;
INSERT INTO master_jenis_konten_pic (jenis_konten_id, pic_id)
SELECT j.id, p.id FROM master_jenis_konten j, master_pic p
WHERE (j.nama = 'Video Reel'    AND p.nama IN ('Anggri Nugroho', 'Galih Rian'))
   OR (j.nama = 'Desain Grafis' AND p.nama IN ('Arif Hendrawan', 'Ikhlash Agus Saputro'));

DELETE FROM master_pic p WHERE p.nama = 'Sikin'
  AND NOT EXISTS (SELECT 1 FROM konten_pic kp WHERE kp.pic_id = p.id)
  AND NOT EXISTS (SELECT 1 FROM konten k WHERE k.pic_id = p.id);

-- 10. Riwayat perubahan master Service Level (siapa, kapan, dari apa menjadi apa). Tanpa FK agar riwayat data yang dihapus tetap ada.
CREATE TABLE IF NOT EXISTS master_sla_riwayat (
  id         SERIAL PRIMARY KEY,
  kind       VARCHAR(20) NOT NULL,
  record_id  INT NOT NULL,
  aksi       VARCHAR(10) NOT NULL,
  perubahan  JSONB NOT NULL DEFAULT '[]',
  oleh       VARCHAR(100),
  waktu      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS master_sla_riwayat_idx ON master_sla_riwayat (kind, record_id, waktu DESC);

-- 11. Master Waktu Notifikasi: tiga pengingat tetap (tanpa tambah/hapus), menit sebelum batas dan saklar aktif.
CREATE TABLE IF NOT EXISTS master_waktu_notifikasi (
  id            SERIAL PRIMARY KEY,
  jenis         VARCHAR(20) NOT NULL UNIQUE CHECK (jenis IN ('produksi', 'approval', 'unggah')),
  menit_sebelum INT NOT NULL CHECK (menit_sebelum > 0),
  aktif         BOOLEAN NOT NULL DEFAULT TRUE,
  updated_by    VARCHAR(100),
  updated_at    TIMESTAMPTZ DEFAULT NOW()
);
INSERT INTO master_waktu_notifikasi (jenis, menit_sebelum, aktif, updated_by) VALUES
  ('produksi', 15, TRUE, 'Sistem'),
  ('approval',  5, TRUE, 'Sistem'),
  ('unggah',    5, TRUE, 'Sistem')
ON CONFLICT (jenis) DO NOTHING;

-- Kategori Konten (Sosmed / Non-Sosmed). Tanggal Target Non-Sosmed memakai kolom tanggal_tayang dan opsional, jadi boleh kosong.
ALTER TABLE konten ADD COLUMN IF NOT EXISTS kategori VARCHAR(12) NOT NULL DEFAULT 'sosmed';
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'konten_kategori_check') THEN
    ALTER TABLE konten ADD CONSTRAINT konten_kategori_check CHECK (kategori IN ('sosmed', 'non_sosmed'));
  END IF;
END $$;
ALTER TABLE konten ALTER COLUMN tanggal_tayang DROP NOT NULL;

-- 12. Pause: permintaan jeda produksi (dua tahap approval) dan segmen jeda. Tambahan saja, idempoten.
ALTER TABLE konten ADD COLUMN IF NOT EXISTS sedang_pause BOOLEAN NOT NULL DEFAULT FALSE;

CREATE TABLE IF NOT EXISTS konten_pause (
  id             SERIAL PRIMARY KEY,
  konten_id      INT NOT NULL REFERENCES konten(id) ON DELETE CASCADE,
  attempt        INT NOT NULL DEFAULT 1,
  tahap          VARCHAR(30) NOT NULL,
  pic_user_id    INT NOT NULL REFERENCES users(id),
  alasan         TEXT NOT NULL,
  status         VARCHAR(30) NOT NULL DEFAULT 'pending_head_multimedia',
  diajukan_at    TIMESTAMPTZ NOT NULL,
  sisa_menit     INT,
  disetujui_at   TIMESTAMPTZ,
  dilanjutkan_at TIMESTAMPTZ,
  created_at     TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS konten_pause_konten_idx ON konten_pause (konten_id, status);

CREATE TABLE IF NOT EXISTS konten_pause_tahap (
  id               SERIAL PRIMARY KEY,
  pause_id         INT NOT NULL REFERENCES konten_pause(id) ON DELETE CASCADE,
  role             VARCHAR(30) NOT NULL,
  keputusan        VARCHAR(10) NOT NULL CHECK (keputusan IN ('approve', 'reject')),
  alasan           TEXT,
  approver_user_id INT REFERENCES users(id),
  diputuskan_at    TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS konten_pause_segmen (
  id          SERIAL PRIMARY KEY,
  pause_id    INT NOT NULL REFERENCES konten_pause(id) ON DELETE CASCADE,
  konten_id   INT NOT NULL REFERENCES konten(id) ON DELETE CASCADE,
  pic_user_id INT NOT NULL REFERENCES users(id),
  mulai_at    TIMESTAMPTZ NOT NULL,
  selesai_at  TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS konten_pause_segmen_konten_idx ON konten_pause_segmen (konten_id);

-- 13. Reschedule: permintaan pertukaran Jam Tayang dua konten (satu tahap, Manager BDSM). Tambahan saja, idempoten.
CREATE TABLE IF NOT EXISTS konten_reschedule (
  id                SERIAL PRIMARY KEY,
  konten_a_id       INT NOT NULL REFERENCES konten(id) ON DELETE CASCADE,
  konten_b_id       INT NOT NULL REFERENCES konten(id) ON DELETE CASCADE,
  requester_user_id INT NOT NULL REFERENCES users(id),
  requester_role    VARCHAR(30) NOT NULL,
  alasan            TEXT NOT NULL,
  status            VARCHAR(20) NOT NULL DEFAULT 'menunggu' CHECK (status IN ('menunggu', 'disetujui', 'ditolak')),
  jam_a_lama        TIMESTAMPTZ NOT NULL,
  jam_b_lama        TIMESTAMPTZ NOT NULL,
  diajukan_at       TIMESTAMPTZ NOT NULL,
  approver_user_id  INT REFERENCES users(id),
  alasan_keputusan  TEXT,
  diputuskan_at     TIMESTAMPTZ,
  hasil             JSONB,
  created_at        TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS konten_reschedule_status_idx ON konten_reschedule (status);

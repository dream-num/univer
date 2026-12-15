import { describe, expect, it } from 'vitest';
import {
    BAGIAN_STUDIO,
    barisAkun,
    bisaDibuka,
    bolehBagian,
    cariBagian,
    hostServer,
    labelLencana,
    labelPeran,
    petunjukBelumSiap,
} from '../sidik/bagian';

const SUPER_ADMIN = ['workbook.lihat', 'workbook.impor'];

describe('Studio sections', () => {
    it('groups the sidebar as LEMBAR KERJA, DATA LAB, AKUN, LAINNYA (the old screens keep their keys, only label and group change)', () => {
        expect(BAGIAN_STUDIO.map((b) => b.label)).toEqual([
            'Beranda',
            'Lembar kerja alat',
            'Rumus & hitung',
            'Master Excel',
            'Peta foto kamera',
            'Kelola Data',
            'Alat',
            'Standar & acuan per alat',
            'Kemampuan (CMC)',
            'Pelanggan',
            'Data lain',
            'Pengguna',
            'Akun menunggu',
            'Pengajuan akun',
            'Sesi & sertifikat',
            'Rumus',
            'Pengesahan',
            'Impor',
            'Saklar fitur',
            'Uji alur',
            'Pengaturan',
        ]);
    });

    it('marks only the built sections as ready', () => {
        expect(BAGIAN_STUDIO.filter((b) => b.siap).map((b) => b.kunci)).toEqual(['beranda', 'lembarKerjaAlat', 'lembarHitung', 'workbookAlat', 'formulir', 'kelolaData', 'kelolaAlat', 'standarAlat', 'kelolaKemampuan', 'kelolaPelanggan', 'kelolaDataLain', 'kelolaPengguna', 'akunMenunggu', 'pengajuanAkun', 'sesiSertifikat', 'rumus', 'pengesahan', 'impor', 'saklarFitur', 'ujiAlur', 'pengaturan']);
    });

    it('finds a section by key', () => {
        expect(cariBagian('workbookAlat').label).toBe('Master Excel');
    });
});

describe('Studio section badges and tooltips', () => {
    it('shows no badge on a ready section', () => {
        expect(labelLencana(cariBagian('beranda'))).toBeNull();
    });

    it('shows the planned stage, or "Belum" when none is planned', () => {
        expect(labelLencana(cariBagian('pengesahan'))).toBeNull();
        expect(labelLencana(cariBagian('pengaturan'))).toBeNull();
        expect(labelLencana(cariBagian('standarAlat'))).toBeNull();
        expect(labelLencana(cariBagian('lembarHitung'))).toBeNull();
        // A section that is not built yet shows its stage (checked on a copy: Pengesahan and Lembar Hitung are built now).
        expect(labelLencana({ ...cariBagian('lembarHitung'), siap: false, tahap: 'S4' })).toBe('S4');
    });

    it('says honestly why a section is dimmed', () => {
        expect(petunjukBelumSiap({ ...cariBagian('lembarHitung'), siap: false, tahap: 'S4' })).toBe('Belum tersedia. Dibangun di Tahap 4.');
        // A section with no planned stage says so (no section is in that state at the moment, so the text is checked on a copy).
        expect(petunjukBelumSiap({ ...cariBagian('lembarHitung'), siap: false, tahap: undefined })).toBe('Belum tersedia. Bagian ini belum dijadwalkan di Studio web.');
    });
});

describe('Studio section access', () => {
    it('opens Standar & acuan per alat for the Super Admin only (the writes are Super Admin only on the server)', () => {
        const acuan = cariBagian('standarAlat');
        expect(bisaDibuka(acuan, [], 'super_admin')).toBe(true);
        expect(bisaDibuka(acuan, [], 'admin')).toBe(false);
        expect(bisaDibuka(acuan, [], 'teknisi')).toBe(false);
        expect(bisaDibuka(acuan, null, 'super_admin')).toBe(false);
        expect(bisaDibuka(acuan, [])).toBe(false);
    });

    it('opens Beranda for any signed-in account', () => {
        expect(bolehBagian(cariBagian('beranda'), [])).toBe(true);
    });

    it('needs the permission the server names', () => {
        expect(bolehBagian(cariBagian('workbookAlat'), SUPER_ADMIN)).toBe(true);
        expect(bolehBagian(cariBagian('workbookAlat'), ['workbook.impor'])).toBe(false);
        expect(bolehBagian(cariBagian('impor'), ['workbook.lihat'])).toBe(false);
    });

    it('fails closed without a session', () => {
        expect(bolehBagian(cariBagian('beranda'), null)).toBe(false);
        expect(bolehBagian(cariBagian('workbookAlat'), null)).toBe(false);
    });

    it('opens a section only when it is built and allowed', () => {
        expect(bisaDibuka(cariBagian('workbookAlat'), SUPER_ADMIN)).toBe(true);
        expect(bisaDibuka(cariBagian('workbookAlat'), [])).toBe(false);
        // Allowed by the server does not open a section that is not built.
        expect(bisaDibuka({ ...cariBagian('pengesahan'), siap: false }, SUPER_ADMIN)).toBe(false);
        expect(bisaDibuka(cariBagian('pengesahan'), SUPER_ADMIN)).toBe(true);
    });

    it('opens the equipment section for the role Super Admin only, whatever the permission list says', () => {
        const alat = cariBagian('kelolaAlat');
        expect(bolehBagian(alat, SUPER_ADMIN, 'super_admin')).toBe(true);
        expect(bolehBagian(alat, [], 'super_admin')).toBe(true);
        expect(bolehBagian(alat, SUPER_ADMIN, 'admin')).toBe(false);
        expect(bolehBagian(alat, SUPER_ADMIN, 'teknisi')).toBe(false);
        expect(bisaDibuka(alat, SUPER_ADMIN, 'super_admin')).toBe(true);
        expect(bisaDibuka(alat, SUPER_ADMIN, 'admin')).toBe(false);
    });

    it('fails closed for the equipment section when the role is missing or the session is gone', () => {
        const alat = cariBagian('kelolaAlat');
        expect(bolehBagian(alat, SUPER_ADMIN)).toBe(false);
        expect(bolehBagian(alat, SUPER_ADMIN, null)).toBe(false);
        expect(bolehBagian(alat, null, 'super_admin')).toBe(false);
        expect(bisaDibuka(alat, null, 'super_admin')).toBe(false);
    });

    it('lets a role on a section that names no role (the role does not widen other sections)', () => {
        expect(bolehBagian(cariBagian('workbookAlat'), SUPER_ADMIN, 'admin')).toBe(true);
        expect(bolehBagian(cariBagian('workbookAlat'), ['workbook.impor'], 'super_admin')).toBe(false);
    });
});

describe('Studio account line', () => {
    it('uses the lab names of the roles', () => {
        expect(labelPeran('super_admin')).toBe('Super Admin');
        expect(labelPeran('admin')).toBe('Master Data');
        expect(labelPeran('teknisi')).toBe('Teknisi');
        expect(labelPeran('viewer')).toBe('Viewer');
        expect(labelPeran('peran_baru')).toBe('peran_baru');
    });

    it('joins role, employee ID and a non-production environment', () => {
        expect(barisAkun({ peran: 'admin', idPegawai: 'STU-0001' })).toBe('Master Data · STU-0001');
        expect(barisAkun({ peran: 'admin', idPegawai: 'STU-0001', lingkungan: 'staging' })).toBe(
            'Master Data · STU-0001 · STAGING'
        );
    });

    it('hides the environment in production and skips a missing employee ID', () => {
        expect(barisAkun({ peran: 'viewer', idPegawai: null, lingkungan: 'production' })).toBe('Viewer');
        expect(barisAkun({ peran: 'viewer', lingkungan: ' Prod ' })).toBe('Viewer');
    });
});

describe('Studio server host', () => {
    it('keeps only the host', () => {
        expect(hostServer('https://sidik-calibration-api.onrender.com')).toBe('sidik-calibration-api.onrender.com');
        expect(hostServer('http://127.0.0.1:8000/api')).toBe('127.0.0.1:8000');
    });

    it('returns an empty text for something that is no URL', () => {
        expect(hostServer('')).toBe('');
        expect(hostServer('bukan url')).toBe('');
    });
});

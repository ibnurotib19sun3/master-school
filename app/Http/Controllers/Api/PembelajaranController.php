<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Pembelajaran;
use App\Models\TahunAjaran;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class PembelajaranController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $perPage = min(max((int) $request->input('per_page', 100), 1), 500);

        $query = Pembelajaran::query()->with([
            'tahunAjaran:id,nama,semester,is_aktif',
            'rombel:id,nama,kelas_id,jurusan_id',
            'rombel.kelas:id,nama,tingkat,jenjang',
            'rombel.jurusan:id,kode,nama',
            'jurusan:id,kode,nama',
            'mataPelajaran:id,kode,nama,kkm,jurusan_id',
            'guru:id,user_id,nip,nuptk,gelar_depan,gelar_belakang',
            'guru.user:id,name,username,email',
        ]);

        if ($request->filled('is_aktif')) {
            $query->where('is_aktif', $request->boolean('is_aktif'));
        } else {
            $query->where('is_aktif', true);
        }

        if ($request->filled('tahun_ajaran')) {
            $tahun = trim((string) $request->input('tahun_ajaran'));
            $query->whereHas('tahunAjaran', fn ($q) => $q->where('nama', $tahun));
        } elseif (! $request->boolean('all_years')) {
            if ($tahunAktif = TahunAjaran::aktif()) {
                $query->where('tahun_ajaran_id', $tahunAktif->id);
            }
        }

        if ($request->filled('rombel_id')) {
            $query->where('rombel_id', (int) $request->input('rombel_id'));
        }

        if ($request->filled('rombel')) {
            $rombel = trim((string) $request->input('rombel'));
            $query->whereHas('rombel', fn ($q) => $q->where('nama', $rombel));
        }

        if ($request->filled('nip')) {
            $nip = trim((string) $request->input('nip'));
            $query->whereHas('guru', fn ($q) => $q->where('nip', $nip));
        }

        $items = $query->orderBy('id')->paginate($perPage)->withQueryString();

        $items->getCollection()->transform(fn (Pembelajaran $p) => [
            'id' => $p->id,
            'tahun_ajaran' => $p->tahunAjaran?->nama,
            'semester' => $p->tahunAjaran?->semester,
            'is_aktif' => (bool) $p->is_aktif,
            'rombel' => $p->rombel ? [
                'id' => $p->rombel->id,
                'nama' => $p->rombel->nama,
                'tingkat' => $p->rombel->kelas?->tingkat,
                'kelas' => $p->rombel->kelas?->nama,
                'jenjang' => $p->rombel->kelas?->jenjang,
                'jurusan_kode' => $p->rombel->jurusan?->kode,
                'jurusan_nama' => $p->rombel->jurusan?->nama,
            ] : null,
            'jurusan' => $p->jurusan ? [
                'id' => $p->jurusan->id,
                'kode' => $p->jurusan->kode,
                'nama' => $p->jurusan->nama,
            ] : null,
            'mata_pelajaran' => $p->mataPelajaran ? [
                'id' => $p->mataPelajaran->id,
                'kode' => $p->mataPelajaran->kode,
                'nama' => $p->mataPelajaran->nama,
                'kkm' => $p->mataPelajaran->kkm,
            ] : null,
            'guru' => $p->guru ? [
                'id' => $p->guru->id,
                'user_id' => $p->guru->user_id,
                'nip' => $p->guru->nip,
                'nuptk' => $p->guru->nuptk,
                'nama' => $p->guru->user?->name,
                'nama_lengkap' => $p->guru->nama_lengkap,
                'username' => $p->guru->user?->username,
                'email' => $p->guru->user?->email,
            ] : null,
        ]);

        return response()->json($items);
    }
}
